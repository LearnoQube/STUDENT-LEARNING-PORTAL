/**
 * Parses a UTC timestamp string or Date object safely, appending 'Z' if PostgreSQL
 * returned a TIMESTAMP without a timezone indicator.
 *
 * @param {string|Date} dateStr - The timestamp to parse.
 * @returns {Date|null} Parsed Date object or null if invalid/empty.
 */
export const parseUtcTimestamp = (dateStr) => {
  if (!dateStr) return null;
  if (dateStr instanceof Date) {
    return isNaN(dateStr.getTime()) ? null : dateStr;
  }
  const str = String(dateStr).trim();
  if (!str) return null;
  const normalized = (!str.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(str)) ? `${str}Z` : str;
  const d = new Date(normalized);
  return isNaN(d.getTime()) ? null : d;
};

/**
 * Formats a submission timestamp string or Date object into a readable local date and time string.
 * Accurately parses UTC timestamps (even if PostgreSQL/Supabase returned them without a trailing 'Z')
 * and converts them properly to the user's local timezone.
 *
 * @param {string|Date} dateStr - The timestamp to format.
 * @returns {string} Formatted date/time (e.g., 'Oct 3, 2026, 4:27 PM') or 'N/A'.
 */
export const formatSubmissionDate = (dateStr) => {
  if (!dateStr) return 'N/A';
  const d = parseUtcTimestamp(dateStr);
  if (!d) return dateStr;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });
};

/**
 * Formats a timestamp into a readable local date string ONLY (no time).
 *
 * @param {string|Date} dateStr - The timestamp to format.
 * @returns {string} Formatted date (e.g., 'Dec 30, 2026') or 'N/A'.
 */
export const formatDateOnly = (dateStr) => {
  if (!dateStr) return 'N/A';
  const d = parseUtcTimestamp(dateStr);
  if (!d) return String(dateStr);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
};

/**
 * Formats a timestamp into a readable local time string ONLY (no date).
 *
 * @param {string|Date} dateStr - The timestamp to format.
 * @returns {string} Formatted time (e.g., '4:30 PM') or 'N/A'.
 */
export const formatTimeOnly = (dateStr) => {
  if (!dateStr) return 'N/A';
  const d = parseUtcTimestamp(dateStr);
  if (!d) return String(dateStr);
  return d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });
};

/**
 * Derives the competitive quiz date (date only, in user's local timezone)
 * from registration_end_at (+24 hours) when using the default 24h cutoff,
 * or from fallbackQuizDate (YYYY-MM-DD) when an admin manually extended the deadline.
 *
 * @param {string|Date} registrationEndAt - The registration cutoff timestamp.
 * @param {string} fallbackQuizDate - Optional YYYY-MM-DD fallback date string.
 * @param {boolean} isCustomDeadline - Whether the admin manually overrode registration_end_at.
 * @returns {string} Formatted local quiz date (e.g., 'Dec 30, 2026') or 'N/A'.
 */
export const formatQuizDateFromRegistrationEnd = (
  registrationEndAt,
  fallbackQuizDate = null,
  isCustomDeadline = false
) => {
  const formatYmd = (ymd) => {
    const [y, m, d] = String(ymd).trim().split('-').map(Number);
    const localDate = new Date(y, m - 1, d);
    return localDate.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  if (isCustomDeadline && fallbackQuizDate && /^\d{4}-\d{2}-\d{2}$/.test(String(fallbackQuizDate).trim())) {
    return formatYmd(fallbackQuizDate);
  }

  const regEnd = parseUtcTimestamp(registrationEndAt);
  if (regEnd && !isCustomDeadline) {
    const quizDay = new Date(regEnd.getTime() + 24 * 60 * 60 * 1000);
    return quizDay.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }
  if (fallbackQuizDate && /^\d{4}-\d{2}-\d{2}$/.test(String(fallbackQuizDate).trim())) {
    return formatYmd(fallbackQuizDate);
  }
  if (regEnd) {
    return regEnd.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }
  return 'N/A';
};

/**
 * Converts a UTC timestamp into a local `YYYY-MM-DDTHH:mm` value for `<input type="datetime-local">`.
 *
 * @param {string|Date} dateStr - The timestamp to convert.
 * @returns {string} Local datetime-local value or empty string.
 */
export const toDatetimeLocalValue = (dateStr) => {
  const d = parseUtcTimestamp(dateStr);
  if (!d) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * Formats the remaining duration until a target timestamp in ms.
 *
 * @param {number} targetMs - Target epoch time in milliseconds.
 * @param {number} nowMs - Current epoch time in milliseconds.
 * @returns {string} Countdown label (e.g., '2d 4h 12m 05s' or '00m 00s').
 */
export const formatCountdown = (targetMs, nowMs = Date.now()) => {
  const diffSec = Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (days > 0) return `${days}d ${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`;
  if (hours > 0) return `${hours}h ${pad(mins)}m ${pad(secs)}s`;
  return `${pad(mins)}m ${pad(secs)}s`;
};
