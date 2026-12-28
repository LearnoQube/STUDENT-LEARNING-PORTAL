-- Migration: Add academic_year and class promotion tracking to users, subscriptions, and quiz_attempts
-- Run this script in the Supabase SQL Editor.
-- Safe to run multiple times (idempotent).

-- 1. Track academic year and last class promotion date on users
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS academic_year VARCHAR(20),
  ADD COLUMN IF NOT EXISTS class_updated_at TIMESTAMP;

-- 2. Scope subscriptions by student class and academic year (preserves old-class history on promotion)
ALTER TABLE subscriptions
  ADD COLUMN IF NOT EXISTS student_class VARCHAR(50),
  ADD COLUMN IF NOT EXISTS academic_year VARCHAR(20);

-- 3. Preserve historical class and academic year on quiz_attempts
ALTER TABLE quiz_attempts
  ADD COLUMN IF NOT EXISTS student_class VARCHAR(50),
  ADD COLUMN IF NOT EXISTS academic_year VARCHAR(20);

-- 4. Helpful indexes
CREATE INDEX IF NOT EXISTS idx_users_class ON users(class);
CREATE INDEX IF NOT EXISTS idx_subscriptions_student_class_year
  ON subscriptions(student_id, student_class, academic_year);
CREATE INDEX IF NOT EXISTS idx_attempts_student_class_year
  ON quiz_attempts(student_id, student_class, academic_year);

-- 5. Backfill existing records (April–March academic year convention)
UPDATE users
SET academic_year = CASE
  WHEN EXTRACT(MONTH FROM COALESCE(created_at, CURRENT_TIMESTAMP)) >= 4
    THEN EXTRACT(YEAR FROM COALESCE(created_at, CURRENT_TIMESTAMP))::INT::TEXT
         || '-' ||
         (EXTRACT(YEAR FROM COALESCE(created_at, CURRENT_TIMESTAMP))::INT + 1)::TEXT
  ELSE (EXTRACT(YEAR FROM COALESCE(created_at, CURRENT_TIMESTAMP))::INT - 1)::TEXT
       || '-' ||
       EXTRACT(YEAR FROM COALESCE(created_at, CURRENT_TIMESTAMP))::INT::TEXT
END
WHERE academic_year IS NULL AND role = 'student';

UPDATE subscriptions s
SET
  student_class = COALESCE(s.student_class, u.class),
  academic_year = COALESCE(
    s.academic_year,
    CASE
      WHEN EXTRACT(MONTH FROM COALESCE(s.start_date, s.created_at, CURRENT_TIMESTAMP)) >= 4
        THEN EXTRACT(YEAR FROM COALESCE(s.start_date, s.created_at, CURRENT_TIMESTAMP))::INT::TEXT
             || '-' ||
             (EXTRACT(YEAR FROM COALESCE(s.start_date, s.created_at, CURRENT_TIMESTAMP))::INT + 1)::TEXT
      ELSE (EXTRACT(YEAR FROM COALESCE(s.start_date, s.created_at, CURRENT_TIMESTAMP))::INT - 1)::TEXT
           || '-' ||
           EXTRACT(YEAR FROM COALESCE(s.start_date, s.created_at, CURRENT_TIMESTAMP))::INT::TEXT
    END
  )
FROM users u
WHERE s.student_id = u.id
  AND (s.student_class IS NULL OR s.academic_year IS NULL);

UPDATE quiz_attempts qa
SET
  student_class = COALESCE(qa.student_class, u.class),
  academic_year = COALESCE(
    qa.academic_year,
    CASE
      WHEN EXTRACT(MONTH FROM COALESCE(qa.submitted_at, qa.started_at, qa.created_at, CURRENT_TIMESTAMP)) >= 4
        THEN EXTRACT(YEAR FROM COALESCE(qa.submitted_at, qa.started_at, qa.created_at, CURRENT_TIMESTAMP))::INT::TEXT
             || '-' ||
             (EXTRACT(YEAR FROM COALESCE(qa.submitted_at, qa.started_at, qa.created_at, CURRENT_TIMESTAMP))::INT + 1)::TEXT
      ELSE (EXTRACT(YEAR FROM COALESCE(qa.submitted_at, qa.started_at, qa.created_at, CURRENT_TIMESTAMP))::INT - 1)::TEXT
           || '-' ||
           EXTRACT(YEAR FROM COALESCE(qa.submitted_at, qa.started_at, qa.created_at, CURRENT_TIMESTAMP))::INT::TEXT
    END
  )
FROM users u
WHERE qa.student_id = u.id
  AND (qa.student_class IS NULL OR qa.academic_year IS NULL);
