const {
  normalizeTimestamp,
  parseScheduledStartAt,
  isQuizNotStartedYet,
  decorateQuizSchedule,
  buildNotStartedPayload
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

  test('isQuizNotStartedYet enforces future start time only for competitive quizzes', () => {
    const now = new Date('2026-12-29T10:00:00Z').getTime();

    expect(
      isQuizNotStartedYet({ is_competitive: true, scheduled_start_at: '2026-12-29T12:00:00' }, now)
    ).toBe(true);

    expect(
      isQuizNotStartedYet({ is_competitive: true, scheduled_start_at: '2026-12-29T10:00:00Z' }, now)
    ).toBe(false);

    expect(
      isQuizNotStartedYet({ is_competitive: true, scheduled_start_at: '2026-12-29T08:00:00Z' }, now)
    ).toBe(false);

    expect(
      isQuizNotStartedYet({ is_competitive: true, scheduled_start_at: null }, now)
    ).toBe(false);

    expect(
      isQuizNotStartedYet({ is_competitive: false, scheduled_start_at: '2026-12-29T12:00:00Z' }, now)
    ).toBe(false);
  });

  test('decorateQuizSchedule and buildNotStartedPayload normalize scheduled_start_at and redact questions', () => {
    const raw = {
      id: 'q1',
      title: 'Math Olympiad',
      subject: 'Maths',
      is_competitive: true,
      scheduled_start_at: '2026-12-30T05:00:00',
      questions: [{ id: 'question-1' }]
    };

    expect(decorateQuizSchedule(raw).scheduled_start_at).toBe('2026-12-30T05:00:00Z');

    const payload = buildNotStartedPayload(raw);
    expect(payload.code).toBe('QUIZ_NOT_STARTED');
    expect(payload.scheduled_start_at).toBe('2026-12-30T05:00:00Z');
    expect(payload.quiz.scheduled_start_at).toBe('2026-12-30T05:00:00Z');
    expect(payload.quiz.questions).toBeUndefined();
  });
});
