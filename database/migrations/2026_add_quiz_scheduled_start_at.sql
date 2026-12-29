-- Migration: Add optional scheduled start date/time for competitive quizzes
-- Run this script in the Supabase SQL Editor.
-- Safe to run multiple times (idempotent).

ALTER TABLE quizzes
  ADD COLUMN IF NOT EXISTS scheduled_start_at TIMESTAMPTZ;
