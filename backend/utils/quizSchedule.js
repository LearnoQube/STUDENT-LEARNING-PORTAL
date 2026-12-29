/**
 * Utilities for competitive quiz scheduled start date/time handling.
 */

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

const isQuizNotStartedYet = (quiz, nowMs = Date.now()) => {
  if (!quiz || !quiz.is_competitive || !quiz.scheduled_start_at) {
    return false;
  }
  const normalized = normalizeTimestamp(quiz.scheduled_start_at);
  if (!normalized) return false;
  const startMs = new Date(normalized).getTime();
  return !isNaN(startMs) && nowMs < startMs;
};

const decorateQuizSchedule = (quiz) => {
  if (!quiz) return quiz;
  return {
    ...quiz,
    scheduled_start_at: normalizeTimestamp(quiz.scheduled_start_at)
  };
};

const buildNotStartedPayload = (quiz) => {
  const scheduledStartAt = normalizeTimestamp(quiz?.scheduled_start_at);
  return {
    error: 'This competitive quiz has not started yet.',
    code: 'QUIZ_NOT_STARTED',
    scheduled_start_at: scheduledStartAt,
    quiz: {
      id: quiz.id,
      title: quiz.title,
      description: quiz.description,
      subject: quiz.subject,
      total_questions: quiz.total_questions,
      passing_score: quiz.passing_score,
      time_limit_minutes: quiz.time_limit_minutes,
      is_competitive: Boolean(quiz.is_competitive),
      scheduled_start_at: scheduledStartAt
    }
  };
};

module.exports = {
  normalizeTimestamp,
  parseScheduledStartAt,
  isQuizNotStartedYet,
  decorateQuizSchedule,
  buildNotStartedPayload
};
