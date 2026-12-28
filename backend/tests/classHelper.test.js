const {
  parseClassList,
  normalizeClassSelection,
  matchesStudentClass,
  getAcademicYear,
  getNextAcademicYear,
  canonicalizeStudentClass,
  getNextClass
} = require('../utils/classHelper');

describe('classHelper utility', () => {
  test('normalizeClassSelection handles arrays, comma-separated strings, and single values', () => {
    expect(normalizeClassSelection(['Class 8', 'Class 6'])).toBe('Class 6, Class 8');
    expect(normalizeClassSelection(['Class 6', 'Class 7', 'Class 8'])).toBe('Class 6, Class 7, Class 8');
    expect(normalizeClassSelection('class 9, class 7, class 9')).toBe('Class 7, Class 9');
    expect(normalizeClassSelection('Class 6')).toBe('Class 6');
    expect(normalizeClassSelection(['All Classes'])).toBe('All Classes');
    expect(normalizeClassSelection(['Class 6', 'All Classes'])).toBe('All Classes');
    expect(normalizeClassSelection([])).toBeNull();
    expect(normalizeClassSelection('')).toBeNull();
    expect(normalizeClassSelection(undefined, { defaultValue: 'All Classes' })).toBe('All Classes');
  });

  test('parseClassList extracts sorted unique classes and returns empty array for All Classes', () => {
    expect(parseClassList('Class 9, Class 6, Class 7')).toEqual(['Class 6', 'Class 7', 'Class 9']);
    expect(parseClassList(['Class 10', 'Class 6'])).toEqual(['Class 6', 'Class 10']);
    expect(parseClassList('All Classes')).toEqual([]);
    expect(parseClassList(null)).toEqual([]);
  });

  test('matchesStudentClass matches single, multi-class, and All Classes resources', () => {
    expect(matchesStudentClass('Class 6, Class 7, Class 8', 'Class 7')).toBe(true);
    expect(matchesStudentClass('Class 6, Class 7, Class 8', 'class 8')).toBe(true);
    expect(matchesStudentClass('Class 6, Class 7, Class 8', 'Class 9')).toBe(false);
    expect(matchesStudentClass('Class 6', 'Class 6')).toBe(true);
    expect(matchesStudentClass('Class 6', 'Class 7')).toBe(false);
    expect(matchesStudentClass('All Classes', 'Class 10')).toBe(true);
    expect(matchesStudentClass(null, 'Class 6')).toBe(true);
    expect(matchesStudentClass('Class 6', null)).toBe(true);
    expect(matchesStudentClass('Class 10', 'Graduated')).toBe(false);
  });

  test('getAcademicYear uses April as the new academic year boundary', () => {
    expect(getAcademicYear(new Date('2026-03-31'))).toBe('2025-2026');
    expect(getAcademicYear(new Date('2026-04-01'))).toBe('2026-2027');
    expect(getAcademicYear(new Date('2026-12-28'))).toBe('2026-2027');
  });

  test('getNextAcademicYear advances valid year ranges', () => {
    expect(getNextAcademicYear('2025-2026')).toBe('2026-2027');
    expect(getNextAcademicYear('2026-2027')).toBe('2027-2028');
  });

  test('canonicalizeStudentClass and getNextClass handle Class 6-10 and Graduated', () => {
    expect(canonicalizeStudentClass('class 9')).toBe('Class 9');
    expect(canonicalizeStudentClass('graduated')).toBe('Graduated');
    expect(canonicalizeStudentClass('Class 12')).toBe('');

    expect(getNextClass('Class 6')).toBe('Class 7');
    expect(getNextClass('Class 9')).toBe('Class 10');
    expect(getNextClass('Class 10')).toBe('Graduated');
    expect(getNextClass('Graduated')).toBeNull();
    expect(getNextClass('')).toBeNull();
  });
});
