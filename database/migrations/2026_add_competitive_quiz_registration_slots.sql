-- Migration: Add slot-wise registration for competitive quizzes
-- Run this script in the Supabase SQL Editor.
-- Safe to run multiple times (idempotent).

-- 1. Optional slot configuration columns on quizzes (defaults: 50 students/slot, 15 min gap)
ALTER TABLE quizzes
  ADD COLUMN IF NOT EXISTS slot_capacity INT NOT NULL DEFAULT 50;

ALTER TABLE quizzes
  ADD COLUMN IF NOT EXISTS slot_gap_minutes INT NOT NULL DEFAULT 15;

ALTER TABLE quizzes
  ADD COLUMN IF NOT EXISTS registration_end_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'quizzes_slot_capacity_positive'
  ) THEN
    ALTER TABLE quizzes
      ADD CONSTRAINT quizzes_slot_capacity_positive CHECK (slot_capacity >= 1);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'quizzes_slot_gap_non_negative'
  ) THEN
    ALTER TABLE quizzes
      ADD CONSTRAINT quizzes_slot_gap_non_negative CHECK (slot_gap_minutes >= 0);
  END IF;
END $$;

-- 2. Competitive quiz registrations table (stores each student's assigned slot)
CREATE TABLE IF NOT EXISTS quiz_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot_number INT NOT NULL CHECK (slot_number >= 1),
  slot_start_at TIMESTAMPTZ NOT NULL,
  slot_end_at TIMESTAMPTZ NOT NULL,
  registered_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(quiz_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_quiz_registrations_quiz ON quiz_registrations(quiz_id);
CREATE INDEX IF NOT EXISTS idx_quiz_registrations_student ON quiz_registrations(student_id);
CREATE INDEX IF NOT EXISTS idx_quiz_registrations_quiz_slot ON quiz_registrations(quiz_id, slot_number);

-- 3. Atomic slot assignment function (prevents race conditions between 50th and 51st students)
CREATE OR REPLACE FUNCTION register_for_competitive_quiz(
  p_quiz_id UUID,
  p_student_id UUID
)
RETURNS TABLE (
  id UUID,
  quiz_id UUID,
  student_id UUID,
  slot_number INT,
  slot_start_at TIMESTAMPTZ,
  slot_end_at TIMESTAMPTZ,
  registered_at TIMESTAMPTZ,
  already_registered BOOLEAN
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_quiz RECORD;
  v_existing RECORD;
  v_reg_end TIMESTAMPTZ;
  v_capacity INT;
  v_gap_minutes INT;
  v_duration_minutes INT;
  v_step_minutes INT;
  v_slot_number INT;
  v_slot_start TIMESTAMPTZ;
  v_slot_end TIMESTAMPTZ;
  v_inserted RECORD;
  v_slot_row RECORD;
  v_expected_slot INT := 1;
  v_found_slot BOOLEAN := FALSE;
BEGIN
  -- Serialize registrations per quiz within this transaction
  PERFORM pg_advisory_xact_lock(hashtext(p_quiz_id::text));

  SELECT q.id, q.is_competitive, q.is_published, q.scheduled_start_at,
         q.registration_end_at, q.time_limit_minutes, q.slot_capacity, q.slot_gap_minutes
    INTO v_quiz
    FROM quizzes q
   WHERE q.id = p_quiz_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'QUIZ_NOT_FOUND';
  END IF;

  IF NOT COALESCE(v_quiz.is_competitive, FALSE) THEN
    RAISE EXCEPTION 'NOT_COMPETITIVE_QUIZ';
  END IF;

  IF NOT COALESCE(v_quiz.is_published, FALSE) THEN
    RAISE EXCEPTION 'QUIZ_NOT_PUBLISHED';
  END IF;

  IF v_quiz.scheduled_start_at IS NULL THEN
    RAISE EXCEPTION 'REGISTRATION_NOT_REQUIRED';
  END IF;

  -- Return existing registration if the student already registered
  SELECT r.id, r.quiz_id, r.student_id, r.slot_number,
         r.slot_start_at, r.slot_end_at, r.registered_at
    INTO v_existing
    FROM quiz_registrations r
   WHERE r.quiz_id = p_quiz_id AND r.student_id = p_student_id;

  IF FOUND THEN
    RETURN QUERY SELECT
      v_existing.id,
      v_existing.quiz_id,
      v_existing.student_id,
      v_existing.slot_number,
      v_existing.slot_start_at,
      v_existing.slot_end_at,
      v_existing.registered_at,
      TRUE;
    RETURN;
  END IF;

  -- Use manual override if admin set one; otherwise default to 24 hours before quiz start time
  v_reg_end := COALESCE(v_quiz.registration_end_at, v_quiz.scheduled_start_at - INTERVAL '24 hours');
  IF NOW() >= v_reg_end THEN
    RAISE EXCEPTION 'REGISTRATION_CLOSED';
  END IF;

  v_capacity := GREATEST(COALESCE(v_quiz.slot_capacity, 50), 1);
  v_gap_minutes := GREATEST(COALESCE(v_quiz.slot_gap_minutes, 15), 0);
  v_duration_minutes := GREATEST(COALESCE(NULLIF(v_quiz.time_limit_minutes, 0), 30), 1);
  v_step_minutes := v_duration_minutes + v_gap_minutes;

  -- Find the lowest slot number with fewer than v_capacity registrations
  FOR v_slot_row IN
    SELECT r.slot_number AS snum, COUNT(*)::INT AS scount
      FROM quiz_registrations r
     WHERE r.quiz_id = p_quiz_id
     GROUP BY r.slot_number
     ORDER BY r.slot_number ASC
  LOOP
    IF v_slot_row.snum > v_expected_slot THEN
      v_slot_number := v_expected_slot;
      v_found_slot := TRUE;
      EXIT;
    END IF;

    IF v_slot_row.scount < v_capacity THEN
      v_slot_number := v_slot_row.snum;
      v_found_slot := TRUE;
      EXIT;
    END IF;

    v_expected_slot := v_slot_row.snum + 1;
  END LOOP;

  IF NOT v_found_slot THEN
    v_slot_number := v_expected_slot;
  END IF;

  v_slot_start := v_quiz.scheduled_start_at + ((v_slot_number - 1) * v_step_minutes) * INTERVAL '1 minute';
  v_slot_end := v_slot_start + v_duration_minutes * INTERVAL '1 minute';

  INSERT INTO quiz_registrations (quiz_id, student_id, slot_number, slot_start_at, slot_end_at)
  VALUES (p_quiz_id, p_student_id, v_slot_number, v_slot_start, v_slot_end)
  RETURNING quiz_registrations.id, quiz_registrations.quiz_id, quiz_registrations.student_id,
            quiz_registrations.slot_number, quiz_registrations.slot_start_at,
            quiz_registrations.slot_end_at, quiz_registrations.registered_at
    INTO v_inserted;

  RETURN QUERY SELECT
    v_inserted.id,
    v_inserted.quiz_id,
    v_inserted.student_id,
    v_inserted.slot_number,
    v_inserted.slot_start_at,
    v_inserted.slot_end_at,
    v_inserted.registered_at,
    FALSE;
END;
$$;
