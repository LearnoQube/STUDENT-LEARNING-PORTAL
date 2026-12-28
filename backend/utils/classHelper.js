const STANDARD_CLASSES = ['Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10'];
const STUDENT_CLASS_OPTIONS = [...STANDARD_CLASSES, 'Graduated'];

/**
 * Returns the academic year label (e.g. "2025-2026") using April as the
 * start of a new academic year.
 * @param {Date|string|number} [date]
 * @returns {string}
 */
function getAcademicYear(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const year = Number.isNaN(d.getTime()) ? new Date().getFullYear() : d.getFullYear();
  const month = Number.isNaN(d.getTime()) ? new Date().getMonth() : d.getMonth(); // 0-indexed (3 = April)
  return month >= 3 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

/**
 * Advances an academic year string (e.g. "2025-2026" -> "2026-2027").
 * Falls back to getAcademicYear() if input cannot be parsed.
 * @param {string|null|undefined} academicYear
 * @returns {string}
 */
function getNextAcademicYear(academicYear) {
  if (typeof academicYear === 'string') {
    const match = academicYear.trim().match(/^(\d{4})-(\d{4})$/);
    if (match) {
      const start = parseInt(match[1], 10);
      return `${start + 1}-${start + 2}`;
    }
  }
  return getAcademicYear();
}

/**
 * Validates and canonicalizes a single student class option (Class 6..10 or Graduated).
 * Returns '' if invalid.
 * @param {string} value
 * @returns {string}
 */
function canonicalizeStudentClass(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  const matched = STUDENT_CLASS_OPTIONS.find(
    (cls) => cls.toLowerCase() === trimmed.toLowerCase()
  );
  return matched || '';
}

/**
 * Returns the next class in progression (Class 6 -> Class 7, ..., Class 10 -> Graduated).
 * Returns null when already Graduated or unrecognized.
 * @param {string|null|undefined} currentClass
 * @returns {string|null}
 */
function getNextClass(currentClass) {
  const canonical = canonicalizeStudentClass(String(currentClass || ''));
  if (!canonical || canonical === 'Graduated') return null;
  const idx = STANDARD_CLASSES.indexOf(canonical);
  if (idx === -1) return null;
  if (idx === STANDARD_CLASSES.length - 1) return 'Graduated';
  return STANDARD_CLASSES[idx + 1];
}

function canonicalizeClassName(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.toLowerCase() === 'all classes' || trimmed.toLowerCase() === 'all') {
    return 'All Classes';
  }
  const matchedStandard = STANDARD_CLASSES.find(
    (cls) => cls.toLowerCase() === trimmed.toLowerCase()
  );
  return matchedStandard || trimmed;
}

/**
 * Converts a single class string, comma-separated class string, or array of classes
 * into an ordered, deduplicated array of class names.
 * Returns [] when input represents "All Classes" or is empty.
 * @param {string|string[]|null|undefined} input
 * @returns {string[]}
 */
function parseClassList(input) {
  if (!input) return [];

  const rawItems = Array.isArray(input)
    ? input
    : String(input).split(',');

  const normalized = [];
  const seen = new Set();

  for (const raw of rawItems) {
    const item = canonicalizeClassName(String(raw ?? ''));
    if (!item) continue;
    if (item === 'All Classes') {
      return [];
    }
    const key = item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      normalized.push(item);
    }
  }

  return normalized.sort((a, b) => {
    const idxA = STANDARD_CLASSES.indexOf(a);
    const idxB = STANDARD_CLASSES.indexOf(b);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b);
  });
}

/**
 * Normalizes a class selection (string, comma-separated string, or array) into
 * the database string format (e.g. "Class 6, Class 7" or "All Classes" or null).
 * @param {string|string[]|null|undefined} input
 * @param {{ defaultValue?: string|null }} [options]
 * @returns {string|null}
 */
function normalizeClassSelection(input, { defaultValue = null } = {}) {
  if (input === undefined || input === null) {
    return defaultValue;
  }

  const rawItems = Array.isArray(input)
    ? input
    : String(input).split(',');

  const cleaned = rawItems
    .map((item) => canonicalizeClassName(String(item ?? '')))
    .filter(Boolean);

  if (cleaned.length === 0) {
    return defaultValue;
  }

  if (cleaned.some((item) => item === 'All Classes')) {
    return 'All Classes';
  }

  const unique = parseClassList(cleaned);
  return unique.length > 0 ? unique.join(', ') : defaultValue;
}

/**
 * Checks whether a student in `studentClass` should see a resource assigned to `resourceClass`.
 * @param {string|string[]|null|undefined} resourceClass
 * @param {string|null|undefined} studentClass
 * @returns {boolean}
 */
function matchesStudentClass(resourceClass, studentClass) {
  if (!studentClass || !String(studentClass).trim()) {
    return true;
  }

  const targetClasses = parseClassList(resourceClass);
  if (targetClasses.length === 0) {
    return true;
  }

  const studentNorm = String(studentClass).trim().toLowerCase();
  return targetClasses.some((cls) => cls.toLowerCase() === studentNorm);
}

module.exports = {
  STANDARD_CLASSES,
  STUDENT_CLASS_OPTIONS,
  getAcademicYear,
  getNextAcademicYear,
  canonicalizeClassName,
  canonicalizeStudentClass,
  getNextClass,
  parseClassList,
  normalizeClassSelection,
  matchesStudentClass
};
