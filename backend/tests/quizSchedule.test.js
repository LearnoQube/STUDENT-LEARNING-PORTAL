const {
  normalizeTimestamp,
  parseScheduledStartAt,
  parseSlotConfig,
  getSlotConfig,
  requiresRegistration,
  getDefaultRegistrationEndAt,
  hasCustomRegistrationDeadline,
  getRegistrationEndAt,
  isRegistrationOpen,
  computeSlotWindow,
  findNextAvailableSlotNumber,
  isQuizNotStartedYet,
  decorateQuizSchedule,
  decorateCompetitiveQuizForStudent,
  buildRegistrationRequiredPayload,
  buildNotStartedPayload,
  isMissingTableError,
  isMissingRpcError
} = require('../utils/quizSchedule');

describe('quizSchedule utilities', () => {
  test('normalizeTimestamp appends Z to naive UTC timestamps', () => {
    expect(normalizeTimestamp('2026-12-30T05:00:00')).toBe('2026-12-30T05:00:00Z');
    expect(normalizeTimestamp('2026-12-30T05:00:00Z')).toBe('2026-12-30T05:00:00Z');
    expect(normalizeTimestamp('2026-12-30T10:30:00+05:30')).toBe('2026-12-30T10:30:00+05:30');
    expect(normalizeTimestamp(null)).toBeNull();
    expect(normalizeTimestamp('')).toBeNull();
    expect(normalizeTimestamp('not-a-date')).toBeNull();
  });

  test('parseScheduledStartAt handles empty, valid, and invalid inputs', () => {
    expect(parseScheduledStartAt(null)).toEqual({ value: null, error: null });
    expect(parseScheduledStartAt('')).toEqual({ value: null, error: null });
    expect(parseScheduledStartAt(undefined)).toEqual({ value: null, error: null });

    const valid = parseScheduledStartAt('2026-12-30T10:30:00Z');
    expect(valid.error).toBeNull();
    expect(valid.value).toBe('2026-12-30T10:30:00.000Z');

    const invalid = parseScheduledStartAt('invalid-datetime');
    expect(invalid.value).toBeNull();
    expect(invalid.error).toMatch(/invalid/i);
  });

  test('parseSlotConfig defaults to 50 students and 15 min gap and validates input', () => {
    expect(parseSlotConfig({})).toEqual({
      capacity: 50,
      gapMinutes: 15,
      hasCustomConfig: false,
      error: null
    });

    expect(parseSlotConfig({ slot_capacity: '30', slot_gap_minutes: '10' })).toEqual({
      capacity: 30,
      gapMinutes: 10,
      hasCustomConfig: true,
      error: null
    });

    expect(parseSlotConfig({ slot_capacity: '0' }).error).toMatch(/positive/i);
    expect(parseSlotConfig({ slot_gap_minutes: '-5' }).error).toMatch(/gap/i);
    expect(parseSlotConfig({ slot_capacity: '12.5' }).error).toMatch(/positive/i);
  });

  test('registration closes exactly 24 hours before quiz start time', () => {
    // 4:30 PM IST on Dec 30 = 11:00 AM UTC on Dec 30
    const quiz = {
      id: 'q1',
      is_competitive: true,
      scheduled_start_at: '2026-12-30T11:00:00.000Z',
      time_limit_minutes: 60
    };

    expect(requiresRegistration(quiz)).toBe(true);
    expect(requiresRegistration({ is_competitive: true, scheduled_start_at: null })).toBe(false);
    expect(requiresRegistration({ is_competitive: false, scheduled_start_at: '2026-12-30T11:00:00.000Z' })).toBe(false);

    // Registration end: Dec 29, 4:30 PM IST = 11:00 AM UTC
    expect(getRegistrationEndAt(quiz)).toBe('2026-12-29T11:00:00.000Z');

    // 1 second before deadline -> open
    expect(isRegistrationOpen(quiz, new Date('2026-12-29T10:59:59.000Z').getTime())).toBe(true);
    // Exact deadline -> closed
    expect(isRegistrationOpen(quiz, new Date('2026-12-29T11:00:00.000Z').getTime())).toBe(false);
    // After deadline -> closed
    expect(isRegistrationOpen(quiz, new Date('2026-12-29T12:00:00.000Z').getTime())).toBe(false);
  });

  test('computeSlotWindow assigns exact 1hr + 15min gap slots (4:30 -> 5:45 -> 7:00)', () => {
    // Base start: 4:30 PM IST = 11:00 UTC, duration 60 mins, default gap 15 mins, capacity 50
    const quiz = {
      scheduled_start_at: '2026-12-30T11:00:00.000Z',
      time_limit_minutes: 60
    };

    expect(getSlotConfig(quiz)).toEqual({
      capacity: 50,
      gapMinutes: 15,
      durationMinutes: 60,
      stepMinutes: 75
    });

    // Slot 1: 4:30 PM - 5:30 PM IST (11:00Z - 12:00Z)
    expect(computeSlotWindow(quiz, 1)).toEqual({
      slot_number: 1,
      slot_start_at: '2026-12-30T11:00:00.000Z',
      slot_end_at: '2026-12-30T12:00:00.000Z'
    });

    // Slot 2 (51st student): 5:45 PM - 6:45 PM IST (12:15Z - 13:15Z)
    expect(computeSlotWindow(quiz, 2)).toEqual({
      slot_number: 2,
      slot_start_at: '2026-12-30T12:15:00.000Z',
      slot_end_at: '2026-12-30T13:15:00.000Z'
    });

    // Slot 3 (101st student): 7:00 PM - 8:00 PM IST (13:30Z - 14:30Z)
    expect(computeSlotWindow(quiz, 3)).toEqual({
      slot_number: 3,
      slot_start_at: '2026-12-30T13:30:00.000Z',
      slot_end_at: '2026-12-30T14:30:00.000Z'
    });
  });

  test('findNextAvailableSlotNumber moves 51st student to slot 2 and fills gaps', () => {
    // Empty -> slot 1
    expect(findNextAvailableSlotNumber([], 50)).toBe(1);

    // 49 in slot 1 -> still slot 1
    expect(findNextAvailableSlotNumber(Array(49).fill(1), 50)).toBe(1);

    // 50 in slot 1 -> 51st goes to slot 2
    expect(findNextAvailableSlotNumber(Array(50).fill(1), 50)).toBe(2);

    // 50 in slot 1, 50 in slot 2 -> 101st goes to slot 3
    expect(findNextAvailableSlotNumber([...Array(50).fill(1), ...Array(50).fill(2)], 50)).toBe(3);

    // If someone cancelled from slot 1 (49 in slot 1, 10 in slot 2) -> backfills slot 1
    expect(findNextAvailableSlotNumber([...Array(49).fill(1), ...Array(10).fill(2)], 50)).toBe(1);
  });

  test('isQuizNotStartedYet enforces assigned slot start time when registered', () => {
    const quiz = {
      is_competitive: true,
      scheduled_start_at: '2026-12-30T11:00:00.000Z'
    };
    const slot2Reg = {
      slot_number: 2,
      slot_start_at: '2026-12-30T12:15:00.000Z',
      slot_end_at: '2026-12-30T13:15:00.000Z'
    };

    // During slot 1 (11:30Z), slot 2 student has NOT started yet
    expect(isQuizNotStartedYet(quiz, new Date('2026-12-30T11:30:00.000Z').getTime(), slot2Reg)).toBe(true);
    // At exact slot 2 start (12:15Z), slot 2 student CAN start
    expect(isQuizNotStartedYet(quiz, new Date('2026-12-30T12:15:00.000Z').getTime(), slot2Reg)).toBe(false);
    // Non-competitive quiz is never blocked
    expect(isQuizNotStartedYet({ is_competitive: false, scheduled_start_at: '2026-12-30T12:15:00Z' }, 0)).toBe(false);
  });

  test('decorateCompetitiveQuizForStudent hides start time before registration and reveals slot time after', () => {
    const quiz = {
      id: 'q1',
      title: 'Physics Olympiad',
      subject: 'Physics',
      is_competitive: true,
      scheduled_start_at: '2026-12-30T11:00:00.000Z',
      time_limit_minutes: 60,
      slot_capacity: 50,
      slot_gap_minutes: 15
    };
    const nowOpen = new Date('2026-12-28T10:00:00.000Z').getTime();

    // Before registration: scheduled_start_at MUST be null
    const unregistered = decorateCompetitiveQuizForStudent(quiz, null, nowOpen);
    expect(unregistered.requires_registration).toBe(true);
    expect(unregistered.is_registered).toBe(false);
    expect(unregistered.scheduled_start_at).toBeNull();
    expect(unregistered.quiz_date).toBe('2026-12-30');
    expect(unregistered.registration_end_at).toBe('2026-12-29T11:00:00.000Z');
    expect(unregistered.registration_open).toBe(true);

    // After registration in slot 2: scheduled_start_at equals slot_start_at
    const reg = {
      id: 'r1',
      quiz_id: 'q1',
      student_id: 's51',
      slot_number: 2,
      slot_start_at: '2026-12-30T12:15:00.000Z',
      slot_end_at: '2026-12-30T13:15:00.000Z',
      registered_at: '2026-12-28T10:00:00.000Z'
    };
    const registered = decorateCompetitiveQuizForStudent(quiz, reg, nowOpen);
    expect(registered.is_registered).toBe(true);
    expect(registered.scheduled_start_at).toBe('2026-12-30T12:15:00.000Z');
    expect(registered.registration.slot_number).toBe(2);
    expect(registered.registration.slot_start_at).toBe('2026-12-30T12:15:00.000Z');
    expect(registered.registration.slot_end_at).toBe('2026-12-30T13:15:00.000Z');
  });

  test('buildRegistrationRequiredPayload and buildNotStartedPayload redact questions properly', () => {
    const raw = {
      id: 'q1',
      title: 'Math Olympiad',
      subject: 'Maths',
      is_competitive: true,
      scheduled_start_at: '2026-12-30T11:00:00.000Z',
      time_limit_minutes: 60,
      questions: [{ id: 'question-1' }]
    };

    const reqOpenPayload = buildRegistrationRequiredPayload(raw, new Date('2026-12-28T10:00:00Z').getTime());
    expect(reqOpenPayload.code).toBe('REGISTRATION_REQUIRED');
    expect(reqOpenPayload.quiz.scheduled_start_at).toBeNull();
    expect(reqOpenPayload.quiz.quiz_date).toBe('2026-12-30');
    expect(reqOpenPayload.registration_end_at).toBe('2026-12-29T11:00:00.000Z');
    expect(reqOpenPayload.quiz.questions).toBeUndefined();

    const reqClosedPayload = buildRegistrationRequiredPayload(raw, new Date('2026-12-29T12:00:00Z').getTime());
    expect(reqClosedPayload.code).toBe('REGISTRATION_CLOSED');
    expect(reqClosedPayload.registration_open).toBe(false);

    const slotReg = {
      slot_number: 2,
      slot_start_at: '2026-12-30T12:15:00.000Z',
      slot_end_at: '2026-12-30T13:15:00.000Z'
    };
    const notStarted = buildNotStartedPayload(raw, slotReg);
    expect(notStarted.code).toBe('QUIZ_NOT_STARTED');
    expect(notStarted.slot_number).toBe(2);
    expect(notStarted.scheduled_start_at).toBe('2026-12-30T12:15:00.000Z');
    expect(notStarted.quiz.questions).toBeUndefined();

    const adminDecorated = decorateQuizSchedule(raw);
    expect(adminDecorated.scheduled_start_at).toBe('2026-12-30T11:00:00.000Z');
    expect(adminDecorated.registration_end_at).toBe('2026-12-29T11:00:00.000Z');
    expect(adminDecorated.slot_capacity).toBe(50);
    expect(adminDecorated.slot_gap_minutes).toBe(15);
  });

  test('missing table and RPC detectors match Supabase/PostgreSQL errors', () => {
    expect(isMissingTableError({ code: 'PGRST205', message: "Could not find the table 'public.quiz_registrations' in the schema cache" }, 'quiz_registrations')).toBe(true);
    expect(isMissingTableError({ code: '42P01', message: 'relation "quiz_registrations" does not exist' }, 'quiz_registrations')).toBe(true);
    expect(isMissingRpcError({ code: 'PGRST202', message: 'Could not find the function public.register_for_competitive_quiz' }, 'register_for_competitive_quiz')).toBe(true);
  });

  test('manual registration deadline override extends registration and keeps default reference', () => {
    const baseQuiz = {
      id: 'q1',
      title: 'Chemistry Challenge',
      is_competitive: true,
      scheduled_start_at: '2026-12-30T11:00:00.000Z',
      registration_end_at: '2026-12-30T06:00:00.000Z', // Extended from Dec 29 11:00Z to Dec 30 06:00Z
      time_limit_minutes: 60
    };

    expect(hasCustomRegistrationDeadline(baseQuiz)).toBe(true);
    expect(getDefaultRegistrationEndAt(baseQuiz)).toBe('2026-12-29T11:00:00.000Z');
    expect(getRegistrationEndAt(baseQuiz)).toBe('2026-12-30T06:00:00.000Z');

    // Past the 24h default cutoff, still OPEN because of admin override
    expect(isRegistrationOpen(baseQuiz, new Date('2026-12-30T01:00:00.000Z').getTime())).toBe(true);
    // Past the extended override, CLOSED
    expect(isRegistrationOpen(baseQuiz, new Date('2026-12-30T06:00:00.000Z').getTime())).toBe(false);

    const adminView = decorateQuizSchedule(baseQuiz);
    expect(adminView.has_custom_registration_deadline).toBe(true);
    expect(adminView.default_registration_end_at).toBe('2026-12-29T11:00:00.000Z');
    expect(adminView.registration_end_at).toBe('2026-12-30T06:00:00.000Z');

    const studentView = decorateCompetitiveQuizForStudent(baseQuiz, null, new Date('2026-12-30T01:00:00.000Z').getTime());
    expect(studentView.has_custom_registration_deadline).toBe(true);
    expect(studentView.registration_open).toBe(true);
    expect(studentView.scheduled_start_at).toBeNull();
    expect(studentView.quiz_date).toBe('2026-12-30');
  });
});
