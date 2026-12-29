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
