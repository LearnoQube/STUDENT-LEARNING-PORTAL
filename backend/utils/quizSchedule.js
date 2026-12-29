/**
 * Utilities for competitive quiz scheduled start date/time,
 * 24-hour advance registration, and automatic slot-wise assignment.
 */

const DEFAULT_SLOT_CAPACITY = 50;
const DEFAULT_SLOT_GAP_MINUTES = 15;
const DEFAULT_DURATION_MINUTES = 30;
const REGISTRATION_CUTOFF_HOURS = 24;
const REGISTRATION_CUTOFF_MS = REGISTRATION_CUTOFF_HOURS * 60 * 60 * 1000;

const normalizeTimestamp = (ts) => {
  if (!ts) return null;
  if (ts instanceof Date) {
    return isNaN(ts.getTime()) ? null : ts.toISOString();
  }
  const str = String(ts).trim();
  if (!str) return null;
  const normalized = !str.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(str) ? `${str}Z` : str;
  const parsed = new Date(normalized);
  if (isNaN(parsed.getTime())) return null;
  return normalized;
};

const parseScheduledStartAt = (value) => {
  if (value === undefined || value === null || String(value).trim() === '') {
    return { value: null, error: null };
  }
  const str = String(value).trim();
  const parsed = new Date(str);
  if (isNaN(parsed.getTime())) {
    return { value: null, error: 'Invalid quiz start date and time.' };
  }
  return { value: parsed.toISOString(), error: null };
};

const parseSlotConfig = ({ slot_capacity, slot_gap_minutes } = {}) => {
  let capacity = DEFAULT_SLOT_CAPACITY;
  let gapMinutes = DEFAULT_SLOT_GAP_MINUTES;
  let hasCustomCapacity = false;
  let hasCustomGap = false;

  if (slot_capacity !== undefined && slot_capacity !== null && String(slot_capacity).trim() !== '') {
    const parsedCap = Number(slot_capacity);
    if (!Number.isInteger(parsedCap) || parsedCap < 1) {
      return { capacity: null, gapMinutes: null, error: 'Students per slot must be a positive whole number.' };
    }
    capacity = parsedCap;
    hasCustomCapacity = parsedCap !== DEFAULT_SLOT_CAPACITY;
  }

  if (slot_gap_minutes !== undefined && slot_gap_minutes !== null && String(slot_gap_minutes).trim() !== '') {
    const parsedGap = Number(slot_gap_minutes);
    if (!Number.isInteger(parsedGap) || parsedGap < 0) {
      return { capacity: null, gapMinutes: null, error: 'Gap between slots must be 0 or a positive whole number of minutes.' };
    }
    gapMinutes = parsedGap;
    hasCustomGap = parsedGap !== DEFAULT_SLOT_GAP_MINUTES;
  }

  return {
    capacity,
    gapMinutes,
    hasCustomConfig: hasCustomCapacity || hasCustomGap,
    error: null
  };
};

const getSlotConfig = (quiz) => {
  const rawCap = Number(quiz?.slot_capacity);
  const rawGap = Number(quiz?.slot_gap_minutes);
  const rawDur = Number(quiz?.time_limit_minutes);

  const capacity = Number.isInteger(rawCap) && rawCap >= 1 ? rawCap : DEFAULT_SLOT_CAPACITY;
  const gapMinutes = Number.isInteger(rawGap) && rawGap >= 0 ? rawGap : DEFAULT_SLOT_GAP_MINUTES;
  const durationMinutes = Number.isFinite(rawDur) && rawDur > 0 ? rawDur : DEFAULT_DURATION_MINUTES;

  return {
    capacity,
    gapMinutes,
    durationMinutes,
    stepMinutes: durationMinutes + gapMinutes
  };
};

const requiresRegistration = (quiz) => {
  return Boolean(quiz && quiz.is_competitive && normalizeTimestamp(quiz.scheduled_start_at));
};

const getDefaultRegistrationEndAt = (quiz) => {
  if (!requiresRegistration(quiz)) return null;
  const startIso = normalizeTimestamp(quiz.scheduled_start_at);
  const startMs = new Date(startIso).getTime();
  if (isNaN(startMs)) return null;
  return new Date(startMs - REGISTRATION_CUTOFF_MS).toISOString();
};

const hasCustomRegistrationDeadline = (quiz) => {
  if (!requiresRegistration(quiz)) return false;
  return Boolean(normalizeTimestamp(quiz?.registration_end_at));
};

const getRegistrationEndAt = (quiz) => {
  if (!requiresRegistration(quiz)) return null;
  const overrideIso = normalizeTimestamp(quiz.registration_end_at);
  if (overrideIso) {
    return new Date(overrideIso).toISOString();
  }
  return getDefaultRegistrationEndAt(quiz);
};

const isRegistrationOpen = (quiz, nowMs = Date.now()) => {
  const regEndIso = getRegistrationEndAt(quiz);
  if (!regEndIso) return false;
  const regEndMs = new Date(regEndIso).getTime();
  return !isNaN(regEndMs) && nowMs < regEndMs;
};

const computeSlotWindow = (quiz, slotNumber) => {
  const startIso = normalizeTimestamp(quiz?.scheduled_start_at);
  if (!startIso) return null;
  const baseMs = new Date(startIso).getTime();
  if (isNaN(baseMs)) return null;

  const slot = Math.max(1, parseInt(slotNumber, 10) || 1);
  const { durationMinutes, stepMinutes } = getSlotConfig(quiz);
  const slotStartMs = baseMs + (slot - 1) * stepMinutes * 60 * 1000;
  const slotEndMs = slotStartMs + durationMinutes * 60 * 1000;

  return {
    slot_number: slot,
    slot_start_at: new Date(slotStartMs).toISOString(),
    slot_end_at: new Date(slotEndMs).toISOString()
  };
};

const findNextAvailableSlotNumber = (existingSlotNumbers = [], capacity = DEFAULT_SLOT_CAPACITY) => {
  const cap = Math.max(1, parseInt(capacity, 10) || DEFAULT_SLOT_CAPACITY);
  const counts = new Map();
  for (const raw of existingSlotNumbers) {
    const slot = parseInt(raw, 10);
    if (!Number.isInteger(slot) || slot < 1) continue;
    counts.set(slot, (counts.get(slot) || 0) + 1);
  }

  let candidate = 1;
  while ((counts.get(candidate) || 0) >= cap) {
    candidate += 1;
  }
  return candidate;
};

const normalizeRegistration = (reg) => {
  if (!reg) return null;
  return {
    ...reg,
    slot_number: Number(reg.slot_number),
    slot_start_at: normalizeTimestamp(reg.slot_start_at),
    slot_end_at: normalizeTimestamp(reg.slot_end_at),
    registered_at: normalizeTimestamp(reg.registered_at)
  };
};

const getEffectiveStartAt = (quiz, registration = null) => {
  if (registration && registration.slot_start_at) {
    return normalizeTimestamp(registration.slot_start_at);
  }
  return normalizeTimestamp(quiz?.scheduled_start_at);
};

const isQuizNotStartedYet = (quiz, nowMs = Date.now(), registration = null) => {
  if (!quiz || !quiz.is_competitive) {
    return false;
  }
  const effectiveStart = getEffectiveStartAt(quiz, registration);
  if (!effectiveStart) return false;
  const startMs = new Date(effectiveStart).getTime();
  return !isNaN(startMs) && nowMs < startMs;
};

const decorateQuizSchedule = (quiz) => {
  if (!quiz) return quiz;
  const scheduledStartAt = normalizeTimestamp(quiz.scheduled_start_at);
  const { capacity, gapMinutes } = getSlotConfig(quiz);
  const needsReg = Boolean(quiz.is_competitive && scheduledStartAt);
  const defaultRegEnd = needsReg ? getDefaultRegistrationEndAt(quiz) : null;
  const effectiveRegEnd = needsReg ? getRegistrationEndAt(quiz) : null;
  const hasCustomDeadline = needsReg ? hasCustomRegistrationDeadline(quiz) : false;
  return {
    ...quiz,
    scheduled_start_at: scheduledStartAt,
    slot_capacity: capacity,
    slot_gap_minutes: gapMinutes,
    requires_registration: needsReg,
    registration_end_at: effectiveRegEnd,
    default_registration_end_at: defaultRegEnd,
    has_custom_registration_deadline: hasCustomDeadline,
    registration_open: needsReg ? isRegistrationOpen(quiz) : false,
    quiz_date: scheduledStartAt ? new Date(scheduledStartAt).toISOString().slice(0, 10) : null
  };
};

/**
 * Decorates a competitive quiz for student/public responses.
 * - BEFORE registration: strictly hides `scheduled_start_at` and only exposes
 *   `quiz_date` and `registration_end_at`.
 * - AFTER registration: exposes the student's assigned slot and `slot_start_at`
 *   (also mirrored in `scheduled_start_at`).
 */
const decorateCompetitiveQuizForStudent = (quiz, registration = null, nowMs = Date.now()) => {
  if (!quiz) return quiz;
  if (!requiresRegistration(quiz)) {
    return {
      ...quiz,
      scheduled_start_at: normalizeTimestamp(quiz.scheduled_start_at),
      requires_registration: false,
      is_registered: false,
      registration_end_at: null,
      has_custom_registration_deadline: false,
      registration_open: false,
      quiz_date: null,
      registration: null
    };
  }

  const baseStartIso = normalizeTimestamp(quiz.scheduled_start_at);
  const regEndIso = getRegistrationEndAt(quiz);
  const hasCustomDeadline = hasCustomRegistrationDeadline(quiz);
  const regOpen = isRegistrationOpen(quiz, nowMs);
  const { capacity, gapMinutes } = getSlotConfig(quiz);
  const quizDate = baseStartIso ? new Date(baseStartIso).toISOString().slice(0, 10) : null;
  const normalizedReg = normalizeRegistration(registration);

  if (normalizedReg) {
    return {
      ...quiz,
      requires_registration: true,
      is_registered: true,
      registration_end_at: regEndIso,
      has_custom_registration_deadline: hasCustomDeadline,
      registration_open: regOpen,
      quiz_date: quizDate,
      slot_capacity: capacity,
      slot_gap_minutes: gapMinutes,
      scheduled_start_at: normalizedReg.slot_start_at,
      registration: normalizedReg
    };
  }

  return {
    ...quiz,
    requires_registration: true,
    is_registered: false,
    registration_end_at: regEndIso,
    has_custom_registration_deadline: hasCustomDeadline,
    registration_open: regOpen,
    quiz_date: quizDate,
    slot_capacity: capacity,
    slot_gap_minutes: gapMinutes,
    scheduled_start_at: null,
    registration: null
  };
};

const buildRegistrationRequiredPayload = (quiz, nowMs = Date.now()) => {
  const baseStartIso = normalizeTimestamp(quiz?.scheduled_start_at);
  const regEndIso = getRegistrationEndAt(quiz);
  const hasCustomDeadline = hasCustomRegistrationDeadline(quiz);
  const regOpen = isRegistrationOpen(quiz, nowMs);
  const quizDate = baseStartIso ? new Date(baseStartIso).toISOString().slice(0, 10) : null;

  return {
    error: regOpen
      ? 'Please register for this competitive quiz before starting.'
      : 'Registration for this competitive quiz is closed.',
    code: regOpen ? 'REGISTRATION_REQUIRED' : 'REGISTRATION_CLOSED',
    registration_end_at: regEndIso,
    has_custom_registration_deadline: hasCustomDeadline,
    registration_open: regOpen,
    quiz_date: quizDate,
    quiz: {
      id: quiz.id,
      title: quiz.title,
      description: quiz.description,
      subject: quiz.subject,
      total_questions: quiz.total_questions,
      passing_score: quiz.passing_score,
      time_limit_minutes: quiz.time_limit_minutes,
      is_competitive: Boolean(quiz.is_competitive),
      requires_registration: true,
      is_registered: false,
      registration_end_at: regEndIso,
      has_custom_registration_deadline: hasCustomDeadline,
      registration_open: regOpen,
      quiz_date: quizDate,
      scheduled_start_at: null
    }
  };
};

const buildNotStartedPayload = (quiz, registration = null) => {
  const normalizedReg = normalizeRegistration(registration);
  const scheduledStartAt = getEffectiveStartAt(quiz, normalizedReg);
  return {
    error: 'This competitive quiz has not started yet.',
    code: 'QUIZ_NOT_STARTED',
    scheduled_start_at: scheduledStartAt,
    slot_number: normalizedReg ? normalizedReg.slot_number : null,
    slot_start_at: normalizedReg ? normalizedReg.slot_start_at : scheduledStartAt,
    slot_end_at: normalizedReg ? normalizedReg.slot_end_at : null,
    registration: normalizedReg,
    quiz: {
      id: quiz.id,
      title: quiz.title,
      description: quiz.description,
      subject: quiz.subject,
      total_questions: quiz.total_questions,
      passing_score: quiz.passing_score,
      time_limit_minutes: quiz.time_limit_minutes,
      is_competitive: Boolean(quiz.is_competitive),
      scheduled_start_at: scheduledStartAt,
      is_registered: Boolean(normalizedReg),
      registration: normalizedReg
    }
  };
};

const isMissingTableError = (error, tableName) => {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  const code = String(error.code || '');
  const tbl = String(tableName || '').toLowerCase();
  return (
    ((code === 'PGRST205' || code === '42P01') && msg.includes(tbl)) ||
    (msg.includes(tbl) && (msg.includes('does not exist') || msg.includes('schema cache') || msg.includes('could not find the table')))
  );
};

const isMissingRpcError = (error, fnName) => {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  const code = String(error.code || '');
  const fn = String(fnName || '').toLowerCase();
  return (
    ((code === 'PGRST202' || code === '42883') && msg.includes(fn)) ||
    (msg.includes(fn) && (msg.includes('could not find the function') || msg.includes('does not exist')))
  );
};

module.exports = {
  DEFAULT_SLOT_CAPACITY,
  DEFAULT_SLOT_GAP_MINUTES,
  DEFAULT_DURATION_MINUTES,
  REGISTRATION_CUTOFF_HOURS,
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
  normalizeRegistration,
  getEffectiveStartAt,
  isQuizNotStartedYet,
  decorateQuizSchedule,
  decorateCompetitiveQuizForStudent,
  buildRegistrationRequiredPayload,
  buildNotStartedPayload,
  isMissingTableError,
  isMissingRpcError
};
