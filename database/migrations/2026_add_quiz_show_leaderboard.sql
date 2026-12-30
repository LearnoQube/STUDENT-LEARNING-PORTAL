-- Migration: Add per-quiz leaderboard visibility toggle
-- Run this script in the Supabase SQL Editor.
-- Safe to run multiple times (idempotent).

ALTER TABLE quizzes
  ADD COLUMN IF NOT EXISTS show_leaderboard BOOLEAN NOT NULL DEFAULT TRUE;
