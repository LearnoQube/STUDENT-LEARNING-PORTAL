const express = require('express');
const supabase = require('../utils/supabase');
const { authenticateToken, authorizeRole } = require('../middleware/auth');
const { v4: uuidv4 } = require('uuid');
const multer = require('multer');
const { extractTextFromDocument, parseQuestionsFromText, hasIncompleteVisualQuestions } = require('../utils/documentParser');
const { normalizeClassSelection, parseClassList, matchesStudentClass, getAcademicYear } = require('../utils/classHelper');
const {
  isMissingColumnError,
  isLeaderboardEnabled,
  isFinishedAttempt,
  computeAttemptTimeTakenMs,
  computeAttemptTimeTakenSeconds,
  computeCompetitiveRankings,
  toPublicCompetitiveStandings,
  getStudentCompetitiveStanding,
  getQuizSolutionStatus,
  toPublicSolutionStatus,
  sanitizeQuestionsForStudent,
  sanitizeResponsesForStudent
} = require('../utils/quizSolutions');
const {
  parseScheduledStartAt,
  parseSlotConfig,
  getSlotConfig,
  requiresRegistration,
  getRegistrationEndAt,
  isRegistrationOpen,
  computeSlotWindow,
  findNextAvailableSlotNumber,
  normalizeRegistration,
  isQuizNotStartedYet,
  decorateQuizSchedule,
  decorateCompetitiveQuizForStudent,
  buildRegistrationRequiredPayload,
  buildNotStartedPayload,
  isMissingTableError,
  isMissingRpcError
} = require('../utils/quizSchedule');

const REGISTRATION_MIGRATION_MSG =
  "Database table 'quiz_registrations' is missing. Run database/migrations/2026_add_competitive_quiz_registration_slots.sql in the Supabase SQL Editor.";

const DEADLINE_OVERRIDE_MIGRATION_MSG =
  "Database column 'quizzes.registration_end_at' is missing. Run database/migrations/2026_add_quiz_registration_deadline_override.sql in the Supabase SQL Editor.";

const SHOW_LEADERBOARD_MIGRATION_MSG =
  "Database column 'quizzes.show_leaderboard' is missing. Run database/migrations/2026_add_quiz_show_leaderboard.sql in the Supabase SQL Editor.";

const insertQuizWithSchemaFallback = async (payload, parsedStart, parsedSlot, explicitShowLeaderboardFalse = false) => {
  let currentPayload = { ...payload };
  let res = await supabase.from('quizzes').insert([currentPayload]).select();

  if (res.error && isMissingColumnError(res.error, 'show_leaderboard')) {
    if (explicitShowLeaderboardFalse) {
      return {
        data: null,
        error: {
          message: SHOW_LEADERBOARD_MIGRATION_MSG
        }
      };
    }
    const { show_leaderboard: _lb, ...withoutLeaderboardCol } = currentPayload;
    currentPayload = withoutLeaderboardCol;
    res = await supabase.from('quizzes').insert([currentPayload]).select();
  }

  if (
    res.error &&
    (isMissingColumnError(res.error, 'slot_capacity') ||
      isMissingColumnError(res.error, 'slot_gap_minutes'))
  ) {
    if (parsedSlot?.hasCustomConfig) {
      return {
        data: null,
        error: {
          message:
            "Database columns 'quizzes.slot_capacity'/'slot_gap_minutes' are missing. Run database/migrations/2026_add_competitive_quiz_registration_slots.sql in the Supabase SQL Editor."
        }
      };
    }
    const { slot_capacity: _c, slot_gap_minutes: _g, ...withoutSlotCols } = currentPayload;
    currentPayload = withoutSlotCols;
    res = await supabase.from('quizzes').insert([currentPayload]).select();
  }

  if (res.error && isMissingColumnError(res.error, 'scheduled_start_at')) {
    if (parsedStart?.value) {
      return {
        data: null,
        error: {
          message:
            "Database column 'quizzes.scheduled_start_at' is missing. Run this SQL in Supabase SQL Editor: ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS scheduled_start_at TIMESTAMPTZ;"
        }
      };
    }
    const { scheduled_start_at: _unused, ...legacyPayload } = currentPayload;
    currentPayload = legacyPayload;
    res = await supabase.from('quizzes').insert([currentPayload]).select();
  }

  return res;
};

const fetchStudentRegistration = async (quizId, studentId) => {
  const res = await supabase
    .from('quiz_registrations')
    .select('*')
    .eq('quiz_id', quizId)
    .eq('student_id', studentId)
    .maybeSingle();

  if (res.error) {
    if (isMissingTableError(res.error, 'quiz_registrations')) {
      return { registration: null, missingTable: true, error: null };
    }
    return { registration: null, missingTable: false, error: res.error };
  }

  return {
    registration: normalizeRegistration(res.data || null),
    missingTable: false,
    error: null
  };
};

const fetchStudentRegistrationsMap = async (studentId, quizIds = []) => {
  if (!studentId || !Array.isArray(quizIds) || quizIds.length === 0) {
    return { map: {}, missingTable: false };
  }
  const res = await supabase
    .from('quiz_registrations')
    .select('*')
    .eq('student_id', studentId)
    .in('quiz_id', quizIds);

  if (res.error) {
    if (isMissingTableError(res.error, 'quiz_registrations')) {
      return { map: {}, missingTable: true };
    }
    console.error('Error fetching student quiz registrations:', res.error);
    return { map: {}, missingTable: false };
  }

  const map = {};
  (res.data || []).forEach((reg) => {
    if (reg && reg.quiz_id) {
      map[reg.quiz_id] = normalizeRegistration(reg);
    }
  });
  return { map, missingTable: false };
};

const fetchRegistrationCountsMap = async (quizIds = []) => {
  if (!Array.isArray(quizIds) || quizIds.length === 0) {
    return {};
  }
  const res = await supabase
    .from('quiz_registrations')
    .select('quiz_id')
    .in('quiz_id', quizIds);

  if (res.error) {
    if (!isMissingTableError(res.error, 'quiz_registrations')) {
      console.error('Error fetching registration counts:', res.error);
    }
    return {};
  }

  const counts = {};
  (res.data || []).forEach((row) => {
    if (row && row.quiz_id) {
      counts[row.quiz_id] = (counts[row.quiz_id] || 0) + 1;
    }
  });
  return counts;
};

const registerStudentWithFallback = async (quiz, studentId) => {
  // Primary path: atomic PostgreSQL RPC function (serializes concurrent registrations per quiz)
  const rpcRes = await supabase.rpc('register_for_competitive_quiz', {
    p_quiz_id: quiz.id,
    p_student_id: studentId
  });

  if (!rpcRes.error) {
    const row = Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data;
    if (row) {
      return {
        registration: normalizeRegistration({
          id: row.id,
          quiz_id: row.quiz_id,
          student_id: row.student_id,
          slot_number: row.slot_number,
          slot_start_at: row.slot_start_at,
          slot_end_at: row.slot_end_at,
          registered_at: row.registered_at
        }),
        alreadyRegistered: Boolean(row.already_registered),
        error: null,
        status: 200
      };
    }
  } else if (!isMissingRpcError(rpcRes.error, 'register_for_competitive_quiz')) {
    const msg = String(rpcRes.error.message || '');
    if (msg.includes('REGISTRATION_CLOSED')) {
      return {
        registration: null,
        alreadyRegistered: false,
        error: 'Registration for this competitive quiz is closed.',
        code: 'REGISTRATION_CLOSED',
        status: 400
      };
    }
    if (msg.includes('QUIZ_NOT_FOUND')) {
      return { registration: null, error: 'Quiz not found', status: 404 };
    }
    if (msg.includes('NOT_COMPETITIVE_QUIZ')) {
      return { registration: null, error: 'Registration is only required for competitive quizzes.', status: 400 };
    }
    if (msg.includes('QUIZ_NOT_PUBLISHED')) {
      return { registration: null, error: 'This quiz is not published.', status: 400 };
    }
    if (msg.includes('REGISTRATION_NOT_REQUIRED')) {
      return { registration: null, error: 'This competitive quiz does not have a scheduled start time.', status: 400 };
    }
    if (isMissingTableError(rpcRes.error, 'quiz_registrations')) {
      return { registration: null, error: REGISTRATION_MIGRATION_MSG, status: 400 };
    }
    return { registration: null, error: rpcRes.error.message, status: 400 };
  }

  // Fallback path if SQL table exists but RPC function was not created yet
  const existing = await fetchStudentRegistration(quiz.id, studentId);
  if (existing.missingTable) {
    return { registration: null, error: REGISTRATION_MIGRATION_MSG, status: 400 };
  }
  if (existing.error) {
    return { registration: null, error: existing.error.message, status: 400 };
  }
  if (existing.registration) {
    return {
      registration: existing.registration,
      alreadyRegistered: true,
      error: null,
      status: 200
    };
  }

  if (!isRegistrationOpen(quiz)) {
    return {
      registration: null,
      alreadyRegistered: false,
      error: 'Registration for this competitive quiz is closed.',
      code: 'REGISTRATION_CLOSED',
      status: 400
    };
  }

  const { capacity } = getSlotConfig(quiz);
  const { data: allRegs, error: listErr } = await supabase
    .from('quiz_registrations')
    .select('slot_number')
    .eq('quiz_id', quiz.id);

  if (listErr) {
    if (isMissingTableError(listErr, 'quiz_registrations')) {
      return { registration: null, error: REGISTRATION_MIGRATION_MSG, status: 400 };
    }
    return { registration: null, error: listErr.message, status: 400 };
  }

  const slotNumber = findNextAvailableSlotNumber(
    (allRegs || []).map((r) => r.slot_number),
    capacity
  );
  const window = computeSlotWindow(quiz, slotNumber);

  const insertRes = await supabase
    .from('quiz_registrations')
    .insert([{
      id: uuidv4(),
      quiz_id: quiz.id,
      student_id: studentId,
      slot_number: window.slot_number,
      slot_start_at: window.slot_start_at,
      slot_end_at: window.slot_end_at,
      registered_at: new Date().toISOString()
    }])
    .select()
    .single();

  if (insertRes.error) {
    if (insertRes.error.code === '23505') {
      const refetch = await fetchStudentRegistration(quiz.id, studentId);
      if (refetch.registration) {
        return {
          registration: refetch.registration,
          alreadyRegistered: true,
          error: null,
          status: 200
        };
      }
    }
    return { registration: null, error: insertRes.error.message, status: 400 };
  }

  return {
    registration: normalizeRegistration(insertRes.data),
    alreadyRegistered: false,
    error: null,
    status: 201
  };
};

const router = express.Router();

const path = require('path');

// Setup multer for file uploads (PDF, TXT, DOCX, and Question Sheet Images)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedMimes = [
      'application/pdf',
      'text/plain',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/png',
      'image/jpeg',
      'image/jpg',
      'image/webp'
    ];
    const allowedExts = ['.pdf', '.txt', '.docx', '.png', '.jpg', '.jpeg', '.webp'];
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (allowedMimes.includes(file.mimetype) || allowedExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Allowed: PDF, TXT, DOCX, PNG, JPG, WEBP'));
    }
  }
});

// Combine optional text + diagram image into Markdown-compatible text column
const composeRichText = (text, imageUrl) => {
  const cleanText = (text || '').trim();
  const cleanImg = (imageUrl || '').trim();
  if (!cleanImg) return cleanText;
  const imgTag = `![diagram](${cleanImg})`;
  return cleanText ? `${cleanText}\n${imgTag}` : imgTag;
};

// Filter questions array by comma/range string (e.g. "1-5, 8, 10-12")
const filterByQuestionNumbers = (questions, numbersStr) => {
  if (!numbersStr || !String(numbersStr).trim()) return questions;
  const requestedNumbers = new Set();
  String(numbersStr)
    .split(',')
    .forEach((part) => {
      const trimmed = part.trim();
      if (trimmed.includes('-')) {
        const [start, end] = trimmed.split('-').map((n) => parseInt(n.trim(), 10));
        if (!isNaN(start) && !isNaN(end) && start <= end) {
          for (let i = start; i <= end; i++) requestedNumbers.add(i);
        }
      } else {
        const num = parseInt(trimmed, 10);
        if (!isNaN(num)) requestedNumbers.add(num);
      }
    });
  if (requestedNumbers.size === 0) return questions;
  return questions.filter((_, idx) => requestedNumbers.has(idx + 1));
};

const normalizeVisibility = (visibility) => {
  const norm = String(visibility || '').trim().toLowerCase();
  if (norm === 'public' || norm === 'free' || norm === 'public (free)') {
    return 'Public';
  }
  return 'Premium Only';
};

// Helper to check if a quiz is publicly accessible without a paid subscription
const isQuizPublic = (quiz) => normalizeVisibility(quiz?.visibility) === 'Public';

const isMissingVisibilityColumnError = (error) => {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  const code = String(error.code || '');
  return (
    ((code === 'PGRST204' || code === '42703') && msg.includes('visibility')) ||
    (msg.includes('visibility') && (msg.includes('column') || msg.includes('schema cache')))
  );
};

const insertQuestionsWithExplanationFallback = async (questionsData) => {
  const { error } = await supabase
    .from('quiz_questions')
    .insert(questionsData);

  if (error && isMissingColumnError(error, 'explanation')) {
    const stripped = questionsData.map(({ explanation, ...rest }) => rest);
    const retry = await supabase
      .from('quiz_questions')
      .insert(stripped);
    return {
      error: retry.error,
      warning: "Database column 'quiz_questions.explanation' is missing, so solutions were not saved. Run: ALTER TABLE quiz_questions ADD COLUMN IF NOT EXISTS explanation TEXT;"
    };
  }

  return { error, warning: null };
};

const decorateQuizForAdmin = (quiz) => {
  if (!quiz) return quiz;
  const visibility = normalizeVisibility(quiz.visibility);
  return decorateQuizSchedule({
    ...quiz,
    visibility,
    is_premium: visibility !== 'Public',
    solutions_released: Boolean(quiz.solutions_released),
    show_leaderboard: isLeaderboardEnabled(quiz)
  });
};

const subjectsMatch = (a, b) => {
  const aNorm = String(a || '').toLowerCase().trim();
  const bNorm = String(b || '').toLowerCase().trim();
  return (
    aNorm === bNorm ||
    ((aNorm === 'social' || aNorm === 'social studies') &&
      (bNorm === 'social' || bNorm === 'social studies'))
  );
};

const redactLockedQuizForStudent = (quiz) => ({
  id: quiz.id,
  title: quiz.title,
  description: quiz.description,
  total_questions: quiz.total_questions,
  passing_score: quiz.passing_score,
  time_limit_minutes: quiz.time_limit_minutes,
  subject: quiz.subject,
  class: quiz.class,
  is_published: quiz.is_published,
  is_competitive: quiz.is_competitive,
  show_leaderboard: isLeaderboardEnabled(quiz),
  visibility: normalizeVisibility(quiz.visibility),
  is_premium: true,
  is_locked: true,
  attempt: null,
  created_at: quiz.created_at,
  updated_at: quiz.updated_at
});

// Helper to fetch and compute competitive quiz rankings across all participating students
const fetchCompetitiveRankingsForQuiz = async (quizId, registrationMap = null) => {
  const { data: allAttempts, error } = await supabase
    .from('quiz_attempts')
    .select(`
      id,
      student_id,
      started_at,
      submitted_at,
      total_marks,
      marks_obtained,
      percentage,
      is_passed,
      status,
      users:student_id (full_name)
    `)
    .eq('quiz_id', quizId);

  if (error) {
    console.error('Error fetching competitive rankings:', error);
    return { totalParticipants: 0, rankings: [], byStudentId: {} };
  }

  return computeCompetitiveRankings(allAttempts || [], { registrationMap });
};

// Build a redacted attempt object when competitive quiz results are not yet published
const buildPendingCompetitiveAttempt = (attempt) => ({
  id: attempt?.id || null,
  status: 'submitted',
  results_published: false
});

// Helper to ensure database UTC timestamps have Z indicator
const normalizeAttempt = (a) => {
  if (!a) return a;
  const fix = (ts) => (ts && typeof ts === 'string' && !ts.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(ts)) ? `${ts}Z` : ts;
  return {
    ...a,
    started_at: fix(a.started_at),
    submitted_at: fix(a.submitted_at),
    created_at: fix(a.created_at)
  };
};

// Create Quiz (Admin Only)
router.post('/', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    let {
      title,
      description,
      total_questions,
      passing_score,
      passing_marks,
      time_limit_minutes,
      duration,
      subject,
      questions,
      visibility,
      is_competitive,
      show_leaderboard,
      scheduled_start_at,
      slot_capacity,
      slot_gap_minutes
    } = req.body;

    const quizId = uuidv4();

    // Map passing marks/score
    const finalPassingScore = passing_score !== undefined ? passing_score : (passing_marks !== undefined ? passing_marks : 50);

    // Map time limit / duration
    let finalTimeLimit = time_limit_minutes;
    if (finalTimeLimit === undefined && duration !== undefined) {
      const parsedDuration = parseInt(String(duration).replace(/[^0-9]/g, ''), 10);
      finalTimeLimit = isNaN(parsedDuration) ? 30 : parsedDuration;
    }
    if (finalTimeLimit === undefined) {
      finalTimeLimit = 30;
    }

    // Capitalize subject to match DB and UI filters
    if (subject) {
      const subLower = subject.toLowerCase();
      if (subLower === 'telugu') subject = 'Telugu';
      else if (subLower === 'hindi') subject = 'Hindi';
      else if (subLower === 'english') subject = 'English';
      else if (subLower === 'maths') subject = 'Maths';
      else if (subLower === 'physics') subject = 'Physics';
      else if (subLower === 'chemistry') subject = 'Chemistry';
      else if (subLower === 'biology') subject = 'Biology';
      else if (subLower === 'social' || subLower === 'social studies') subject = 'Social';
    }

    const finalTotalQuestions = total_questions !== undefined ? total_questions : (questions ? questions.length : 0);
    const normalizedQuizClass = normalizeClassSelection(req.body.classes ?? req.body.class ?? req.body.quizClass);
    const normalizedVisibility = normalizeVisibility(visibility);
    const isComp = Boolean(is_competitive);
    const explicitShowLeaderboardFalse = show_leaderboard === false || show_leaderboard === 'false';
    const normalizedShowLeaderboard = show_leaderboard === undefined || show_leaderboard === null
      ? true
      : !explicitShowLeaderboardFalse && Boolean(show_leaderboard);
    const parsedStart = isComp
      ? parseScheduledStartAt(scheduled_start_at)
      : { value: null, error: null };

    if (parsedStart.error) {
      return res.status(400).json({ error: parsedStart.error });
    }

    const parsedSlot = isComp
      ? parseSlotConfig({ slot_capacity, slot_gap_minutes })
      : { capacity: 50, gapMinutes: 15, hasCustomConfig: false, error: null };

    if (parsedSlot.error) {
      return res.status(400).json({ error: parsedSlot.error });
    }

    const quizInsertPayload = {
      id: quizId,
      title,
      description: description || '',
      created_by: req.user.id,
      total_questions: finalTotalQuestions,
      passing_score: finalPassingScore,
      time_limit_minutes: finalTimeLimit,
      subject,
      class: normalizedQuizClass,
      visibility: normalizedVisibility,
      is_published: true, // Manual quizzes are published immediately
      is_competitive: isComp,
      show_leaderboard: normalizedShowLeaderboard,
      scheduled_start_at: parsedStart.value,
      slot_capacity: parsedSlot.capacity,
      slot_gap_minutes: parsedSlot.gapMinutes
    };

    const { data: quizData, error: quizError } = await insertQuizWithSchemaFallback(
      quizInsertPayload,
      parsedStart,
      parsedSlot,
      explicitShowLeaderboardFalse
    );

    if (quizError) {
      if (isMissingVisibilityColumnError(quizError)) {
        return res.status(400).json({
          error: "Database column 'quizzes.visibility' is missing. Run this SQL in Supabase SQL Editor: ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS visibility VARCHAR(50) DEFAULT 'Premium Only';"
        });
      }
      return res.status(400).json({ error: quizError.message });
    }

    let schemaWarning = null;
    // Insert questions if provided
    if (questions && questions.length > 0) {
      const questionsData = [];
      const optionsData = [];

      questions.forEach((q, idx) => {
        const questionId = uuidv4();

        const rawQuestionText = q.question_text || q.questionText || '';
        const questionText = composeRichText(rawQuestionText, q.questionImage || q.question_image);
        const questionType = q.question_type || q.questionType || 'multiple_choice';
        const marks = q.marks !== undefined ? q.marks : 1;
        const correctAnswer = q.correct_answer || q.correctAnswer || 'A';
        const explanationText = composeRichText(q.explanation || '', q.explanationImage || q.explanation_image);

        questionsData.push({
          id: questionId,
          quiz_id: quizId,
          question_text: questionText,
          question_type: questionType,
          marks: marks,
          correct_answer: correctAnswer,
          explanation: explanationText,
          order_number: idx + 1
        });

        // Map options for MCQ
        if (questionType === 'multiple_choice') {
          let opts = [];
          if (q.options) {
            opts = q.options.map(opt => ({
              text: composeRichText(opt.text || opt.option_text || '', opt.image || opt.image_url),
              is_correct: opt.is_correct || false
            }));
          } else {
            // Check for flat properties from frontend (optionA, optionB, etc.)
            const correctLetters = String(correctAnswer).split(',').map(s => s.trim().toUpperCase());
            if (q.optionA !== undefined || q.optionAImage) opts.push({ text: composeRichText(q.optionA, q.optionAImage), is_correct: correctLetters.includes('A') });
            if (q.optionB !== undefined || q.optionBImage) opts.push({ text: composeRichText(q.optionB, q.optionBImage), is_correct: correctLetters.includes('B') });
            if (q.optionC !== undefined || q.optionCImage) opts.push({ text: composeRichText(q.optionC, q.optionCImage), is_correct: correctLetters.includes('C') });
            if (q.optionD !== undefined || q.optionDImage) opts.push({ text: composeRichText(q.optionD, q.optionDImage), is_correct: correctLetters.includes('D') });
          }

          opts.forEach((opt, oIdx) => {
            optionsData.push({
              id: uuidv4(),
              question_id: questionId,
              option_text: opt.text,
              is_correct: opt.is_correct,
              order_number: oIdx + 1
            });
          });
        }
      });

      const { error: questionsError, warning: qWarning } = await insertQuestionsWithExplanationFallback(questionsData);

      if (questionsError) {
        return res.status(400).json({ error: questionsError.message });
      }
      if (qWarning) {
        schemaWarning = qWarning;
      }

      if (optionsData.length > 0) {
        const { error: optionsError } = await supabase
          .from('quiz_options')
          .insert(optionsData);

        if (optionsError) {
          return res.status(400).json({ error: optionsError.message });
        }
      }
    }

    // Automatically enable the quiz for all existing students
    try {
      const { data: studentsData } = await supabase
        .from('users')
        .select('id, class')
        .eq('role', 'student');

      const eligibleStudents = (studentsData || []).filter(student =>
        matchesStudentClass(normalizedQuizClass, student.class)
      );

      if (eligibleStudents.length > 0) {
        const permissionsData = eligibleStudents.map(student => ({
          id: uuidv4(),
          quiz_id: quizId,
          student_id: student.id,
          granted_at: new Date()
        }));

        const { error: permError } = await supabase
          .from('quiz_permissions')
          .insert(permissionsData);

        if (permError) {
          console.error('Error automatically enabling quiz for students:', permError);
        }
      }
    } catch (permErr) {
      console.error('Error in automatic quiz enablement:', permErr);
    }

    // Trigger notification asynchronously for subscribed students
    const { createUploadNotification } = require('../utils/notificationHelper');
    createUploadNotification({
      subject,
      title,
      resourceType: 'quiz',
      resourceId: quizId
    }).catch(err => console.error('Error dispatching quiz upload notification:', err));

    res.status(201).json({
      message: 'Quiz created successfully',
      quiz: decorateQuizSchedule(quizData[0]),
      ...(schemaWarning ? { warning: schemaWarning } : {})
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get All Published Quizzes
router.get('/', async (req, res) => {
  try {
    // Check if user is authenticated (has token)
    const token = req.headers.authorization?.split(' ')[1];
    let userId = null;
    let userRole = null;
    let studentClass = null;
    let loginType = 'courses';

    // If authenticated, decode token to get user info
    if (token) {
      const jwt = require('jsonwebtoken');
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
        userId = decoded.id;
        userRole = decoded.role;
        studentClass = decoded.class;
        loginType = decoded.loginType || 'courses';
      } catch (e) {
        // Invalid token, continue as anonymous
      }
    }

    // If admin, return all published quizzes
    if (userRole === 'admin') {
      const { data, error } = await supabase
        .from('quizzes')
        .select('*')
        .eq('is_published', true)
        .order('created_at', { ascending: false });

      if (error) {
        return res.status(400).json({ error: error.message });
      }

      const compIds = (data || []).filter((q) => q.is_competitive).map((q) => q.id);
      const regCounts = await fetchRegistrationCountsMap(compIds);

      return res.json((data || []).map((q) => ({
        ...decorateQuizForAdmin(q),
        registered_count: regCounts[q.id] || 0
      })));
    }

    // If authenticated student, return published quizzes and permitted quizzes
    if (userId && userRole === 'student') {
      // If loginType === 'quiz', only show competitive quizzes
      if (loginType === 'quiz') {
        const { data: competitiveQuizzes, error } = await supabase
          .from('quizzes')
          .select('*')
          .eq('is_published', true)
          .eq('is_competitive', true)
          .order('created_at', { ascending: false });

        if (error) {
          return res.status(400).json({ error: error.message });
        }

        const quizIds = (competitiveQuizzes || []).map((q) => q.id);

        // Fetch all attempts and registrations for this student in parallel
        const [{ data: attempts }, { map: registrationsMap }] = await Promise.all([
          supabase
            .from('quiz_attempts')
            .select('quiz_id, status, is_passed, percentage, id')
            .eq('student_id', userId),
          fetchStudentRegistrationsMap(userId, quizIds)
        ]);

        const attemptsMap = {};
        if (attempts) {
          attempts.forEach(att => {
            attemptsMap[att.quiz_id] = att;
          });
        }

        const enrichedCompetitiveQuizzes = await Promise.all(
          (competitiveQuizzes || []).map(async (q) => {
            const attempt = attemptsMap[q.id] || null;
            const registration = registrationsMap[q.id] || null;
            const leaderboardEnabled = isLeaderboardEnabled(q);
            let decoratedAttempt = null;

            if (attempt) {
              const solStatus = await getQuizSolutionStatus(supabase, q, userId, { hasSubmitted: true });
              if (solStatus.resultsPublished) {
                let standing = null;
                if (leaderboardEnabled) {
                  const rankingsResult = await fetchCompetitiveRankingsForQuiz(q.id, solStatus.registrationMap);
                  standing = getStudentCompetitiveStanding(rankingsResult, userId);
                }
                decoratedAttempt = {
                  id: attempt.id,
                  status: attempt.status,
                  is_passed: attempt.is_passed,
                  percentage: attempt.percentage,
                  results_published: true,
                  ...(standing ? { position: standing.position, total_participants: standing.totalParticipants } : {})
                };
              } else {
                decoratedAttempt = buildPendingCompetitiveAttempt(attempt);
              }
            }

            return decorateCompetitiveQuizForStudent({
              ...q,
              show_leaderboard: leaderboardEnabled,
              attempt: decoratedAttempt
            }, registration);
          })
        );

        return res.json(enrichedCompetitiveQuizzes);
      }

      // Check if student is an active paid subscriber (still show locked quizzes so students can subscribe)
      const { isPaidSubscriber, getPaidSubscribedSubjects } = require('../utils/subscriptionHelper');
      const isPaid = await isPaidSubscriber(userId);
      const paidSubjects = isPaid ? await getPaidSubscribedSubjects(userId) : [];

      // 1. Fetch all published quizzes directly
      const { data: publishedQuizzes, error: pubError } = await supabase
        .from('quizzes')
        .select('*')
        .eq('is_published', true)
        .order('created_at', { ascending: false });

      if (pubError) {
        return res.status(400).json({ error: pubError.message });
      }

      // 2. Also fetch any quizzes specifically permitted to this student in quiz_permissions
      const { data: permittedQuizzes } = await supabase
        .from('quiz_permissions')
        .select('quiz_id, quizzes(*)')
        .eq('student_id', userId);

      // Merge candidate quizzes, deduplicating by quiz id
      const quizzesMap = new Map();
      (publishedQuizzes || []).forEach(q => {
        if (q && q.id) quizzesMap.set(q.id, q);
      });
      (permittedQuizzes || []).forEach(p => {
        if (p && p.quizzes && p.quizzes.id) quizzesMap.set(p.quizzes.id, p.quizzes);
      });
      const candidateQuizzes = Array.from(quizzesMap.values());

      // Fetch all attempts for this student to attach attempt status
      const { data: attempts } = await supabase
        .from('quiz_attempts')
        .select('quiz_id, status, is_passed, percentage, id')
        .eq('student_id', userId);

      // Create a map of quiz_id -> latest attempt
      const attemptsMap = {};
      if (attempts) {
        attempts.forEach(att => {
          attemptsMap[att.quiz_id] = att;
        });
      }

      // Always read fresh class from users table so promotions take effect immediately (ignoring stale JWT class)
      const { data: userData } = await supabase
        .from('users')
        .select('class')
        .eq('id', userId)
        .single();
      if (userData && userData.class !== undefined) {
        studentClass = userData.class;
      }

      // Return class-matching non-competitive quizzes, marking unsubscribed ones as locked
      const matchingQuizzes = candidateQuizzes.filter(q => {
        if (!q) return false;

        // Strictly do NOT show competitive quizzes in course login (show only in quiz portal login)
        if (q.is_competitive) {
          return false;
        }

        // Must be published OR explicitly permitted
        const isExplicitlyPermitted = (permittedQuizzes || []).some(p => p.quiz_id === q.id);
        if (!q.is_published && !isExplicitlyPermitted) {
          return false;
        }

        // Filter by class only if both student and quiz have specific class(es) assigned
        if (!matchesStudentClass(q.class, studentClass)) {
          return false;
        }

        return true;
      });

      const quizzes = await Promise.all(
        matchingQuizzes.map(async (q) => {
          const hasAccess =
            isQuizPublic(q) || (isPaid && paidSubjects.some(s => subjectsMatch(s, q.subject)));

          if (!hasAccess) {
            return redactLockedQuizForStudent(q);
          }

          const attempt = attemptsMap[q.id] || null;
          const leaderboardEnabled = isLeaderboardEnabled(q);
          let standing = null;
          if (attempt && leaderboardEnabled) {
            const rankingsResult = await fetchCompetitiveRankingsForQuiz(q.id, null);
            standing = getStudentCompetitiveStanding(rankingsResult, userId);
          }

          return {
            ...q,
            visibility: normalizeVisibility(q.visibility),
            show_leaderboard: leaderboardEnabled,
            is_premium: !isQuizPublic(q),
            is_locked: false,
            attempt: attempt ? {
              id: attempt.id,
              status: attempt.status,
              is_passed: attempt.is_passed,
              percentage: attempt.percentage,
              ...(standing ? { position: standing.position, total_participants: standing.totalParticipants } : {})
            } : null
          };
        })
      );

      return res.json(quizzes);
    }

    // Unauthenticated or unknown role - return competitive quizzes with start time redacted
    const { data: competitiveQuizzes, error } = await supabase
      .from('quizzes')
      .select('*')
      .eq('is_published', true)
      .eq('is_competitive', true)
      .order('created_at', { ascending: false });

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    return res.json((competitiveQuizzes || []).map((q) => decorateCompetitiveQuizForStudent(q, null)));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Register Student for a Scheduled Competitive Quiz (Slot-Wise, 24h Cutoff)
router.post('/:id/register', authenticateToken, authorizeRole(['student']), async (req, res) => {
  try {
    if (req.user.loginType !== 'quiz') {
      return res.status(403).json({
        error: 'Access denied. Competitive quiz registration is only available through the quiz portal.'
      });
    }

    const quizId = req.params.id;
    const { data: quizData, error: quizError } = await supabase
      .from('quizzes')
      .select('*')
      .eq('id', quizId)
      .single();

    if (quizError || !quizData) {
      return res.status(404).json({ error: 'Quiz not found' });
    }

    if (!quizData.is_competitive) {
      return res.status(400).json({ error: 'Separate registration is only required for competitive quizzes.' });
    }

    if (!quizData.is_published) {
      return res.status(400).json({ error: 'This competitive quiz is not published.' });
    }

    if (!requiresRegistration(quizData)) {
      return res.status(400).json({ error: 'This competitive quiz does not require advance slot registration.' });
    }

    const result = await registerStudentWithFallback(quizData, req.user.id);
    if (result.error) {
      return res.status(result.status || 400).json({
        error: result.error,
        ...(result.code ? { code: result.code } : {})
      });
    }

    const decoratedQuiz = decorateCompetitiveQuizForStudent(quizData, result.registration);
    return res.status(result.alreadyRegistered ? 200 : 201).json({
      message: result.alreadyRegistered
        ? `You are already registered in Slot ${result.registration.slot_number}.`
        : `Registered successfully! You are assigned to Slot ${result.registration.slot_number}.`,
      already_registered: Boolean(result.alreadyRegistered),
      registration: result.registration,
      quiz: decoratedQuiz
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Get Slot-Wise Registrations for a Competitive Quiz
router.get('/:id/registrations', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const quizId = req.params.id;
    const { data: quizData, error: quizError } = await supabase
      .from('quizzes')
      .select('*')
      .eq('id', quizId)
      .single();

    if (quizError || !quizData) {
      return res.status(404).json({ error: 'Quiz not found' });
    }

    const { data: regs, error: regError } = await supabase
      .from('quiz_registrations')
      .select(`
        id,
        quiz_id,
        student_id,
        slot_number,
        slot_start_at,
        slot_end_at,
        registered_at,
        users:student_id (full_name, email, class)
      `)
      .eq('quiz_id', quizId)
      .order('slot_number', { ascending: true })
      .order('registered_at', { ascending: true });

    if (regError) {
      if (isMissingTableError(regError, 'quiz_registrations')) {
        return res.status(400).json({ error: REGISTRATION_MIGRATION_MSG });
      }
      return res.status(400).json({ error: regError.message });
    }

    const { capacity, gapMinutes, durationMinutes } = getSlotConfig(quizData);
    const normalizedRegs = (regs || []).map(normalizeRegistration);
    const slotMap = new Map();

    normalizedRegs.forEach((reg) => {
      if (!slotMap.has(reg.slot_number)) {
        slotMap.set(reg.slot_number, {
          slot_number: reg.slot_number,
          slot_start_at: reg.slot_start_at,
          slot_end_at: reg.slot_end_at,
          capacity,
          count: 0,
          students: []
        });
      }
      const group = slotMap.get(reg.slot_number);
      group.count += 1;
      group.students.push({
        id: reg.id,
        student_id: reg.student_id,
        full_name: reg.users?.full_name || 'Student',
        email: reg.users?.email || '',
        class: reg.users?.class || '',
        registered_at: reg.registered_at
      });
    });

    const slots = Array.from(slotMap.values()).sort((a, b) => a.slot_number - b.slot_number);

    return res.json({
      quiz: {
        ...decorateQuizSchedule(quizData),
        duration_minutes: durationMinutes,
        slot_capacity: capacity,
        slot_gap_minutes: gapMinutes,
        registration_end_at: getRegistrationEndAt(quizData)
      },
      total_registered: normalizedRegs.length,
      slots,
      registrations: normalizedRegs
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Change a Registered Student's Slot Manually
router.put('/:id/registrations/:studentId/slot', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const { id: quizId, studentId } = req.params;
    const rawSlot = Number(req.body?.slot_number);

    if (!Number.isInteger(rawSlot) || rawSlot < 1) {
      return res.status(400).json({ error: 'slot_number must be a positive whole number.' });
    }

    const { data: quizData, error: quizError } = await supabase
      .from('quizzes')
      .select('*')
      .eq('id', quizId)
      .single();

    if (quizError || !quizData) {
      return res.status(404).json({ error: 'Quiz not found' });
    }

    if (!requiresRegistration(quizData)) {
      return res.status(400).json({ error: 'Slot management is only available for scheduled competitive quizzes.' });
    }

    const existingRes = await fetchStudentRegistration(quizId, studentId);
    if (existingRes.missingTable) {
      return res.status(400).json({ error: REGISTRATION_MIGRATION_MSG });
    }
    if (existingRes.error) {
      return res.status(400).json({ error: existingRes.error.message });
    }
    if (!existingRes.registration) {
      return res.status(404).json({ error: 'Student registration not found for this quiz.' });
    }

    const newWindow = computeSlotWindow(quizData, rawSlot);
    if (!newWindow) {
      return res.status(400).json({ error: 'Unable to compute slot timing for this quiz.' });
    }

    const { data: updatedRow, error: updateError } = await supabase
      .from('quiz_registrations')
      .update({
        slot_number: newWindow.slot_number,
        slot_start_at: newWindow.slot_start_at,
        slot_end_at: newWindow.slot_end_at
      })
      .eq('quiz_id', quizId)
      .eq('student_id', studentId)
      .select()
      .single();

    if (updateError) {
      return res.status(400).json({ error: updateError.message });
    }

    // Check current seat count in target slot so admin knows if it exceeded nominal capacity
    const { capacity } = getSlotConfig(quizData);
    const { count: targetSlotCount } = await supabase
      .from('quiz_registrations')
      .select('id', { count: 'exact', head: true })
      .eq('quiz_id', quizId)
      .eq('slot_number', newWindow.slot_number);

    const slotCount = Number(targetSlotCount || 0);
    const exceedsCapacity = slotCount > capacity;

    return res.json({
      message: exceedsCapacity
        ? `Student moved to Slot ${newWindow.slot_number} (${slotCount}/${capacity} seats — exceeds normal capacity).`
        : `Student moved to Slot ${newWindow.slot_number}.`,
      registration: normalizeRegistration(updatedRow),
      slot_count: slotCount,
      slot_capacity: capacity,
      exceeds_capacity: exceedsCapacity
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Manually Extend / Override (or Reset) Competitive Quiz Registration Deadline
router.put('/:id/registration-deadline', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const quizId = req.params.id;
    const rawDeadline = req.body?.registration_end_at;

    const { data: quizData, error: quizError } = await supabase
      .from('quizzes')
      .select('*')
      .eq('id', quizId)
      .single();

    if (quizError || !quizData) {
      return res.status(404).json({ error: 'Quiz not found' });
    }

    if (!requiresRegistration(quizData)) {
      return res.status(400).json({ error: 'Registration deadline can only be updated for scheduled competitive quizzes.' });
    }

    let nextDeadline = null;
    if (rawDeadline !== undefined && rawDeadline !== null && String(rawDeadline).trim() !== '') {
      const parsed = new Date(String(rawDeadline).trim());
      if (isNaN(parsed.getTime())) {
        return res.status(400).json({ error: 'Invalid registration deadline date and time.' });
      }
      nextDeadline = parsed.toISOString();
    }

    const { data: updatedRows, error: updateError } = await supabase
      .from('quizzes')
      .update({
        registration_end_at: nextDeadline,
        updated_at: new Date()
      })
      .eq('id', quizId)
      .select();

    if (updateError) {
      if (isMissingColumnError(updateError, 'registration_end_at')) {
        return res.status(400).json({ error: DEADLINE_OVERRIDE_MIGRATION_MSG });
      }
      return res.status(400).json({ error: updateError.message });
    }

    const updatedQuiz = updatedRows && updatedRows[0] ? decorateQuizForAdmin(updatedRows[0]) : decorateQuizForAdmin({ ...quizData, registration_end_at: nextDeadline });

    return res.json({
      message: nextDeadline
        ? 'Registration deadline updated successfully.'
        : 'Registration deadline reset to default (24 hours before quiz start time).',
      quiz: updatedQuiz
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Edit Competitive Quiz Exam Start Date & Time (and recalculate all existing slot windows)
router.put('/:id/schedule', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const quizId = req.params.id;
    const rawStart = req.body?.scheduled_start_at;

    const { data: quizData, error: quizError } = await supabase
      .from('quizzes')
      .select('*')
      .eq('id', quizId)
      .single();

    if (quizError || !quizData) {
      return res.status(404).json({ error: 'Quiz not found' });
    }

    if (!quizData.is_competitive) {
      return res.status(400).json({ error: 'Exam start date & time can only be edited for competitive quizzes.' });
    }

    if (rawStart === undefined || rawStart === null || String(rawStart).trim() === '') {
      return res.status(400).json({ error: 'Please provide a valid exam start date and time.' });
    }

    const parsedStart = parseScheduledStartAt(rawStart);
    if (parsedStart.error || !parsedStart.value) {
      return res.status(400).json({ error: parsedStart.error || 'Invalid quiz start date and time.' });
    }

    const { data: updatedRows, error: updateError } = await supabase
      .from('quizzes')
      .update({
        scheduled_start_at: parsedStart.value,
        updated_at: new Date()
      })
      .eq('id', quizId)
      .select();

    if (updateError) {
      if (isMissingColumnError(updateError, 'scheduled_start_at')) {
        return res.status(400).json({
          error: "Database column 'quizzes.scheduled_start_at' is missing. Run this SQL in Supabase SQL Editor: ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS scheduled_start_at TIMESTAMPTZ;"
        });
      }
      return res.status(400).json({ error: updateError.message });
    }

    const updatedRawQuiz = updatedRows && updatedRows[0]
      ? updatedRows[0]
      : { ...quizData, scheduled_start_at: parsedStart.value };

    // Automatically recalculate slot_start_at and slot_end_at for all registered students
    let updatedRegistrationsCount = 0;
    const regsRes = await supabase
      .from('quiz_registrations')
      .select('id, slot_number')
      .eq('quiz_id', quizId);

    if (!regsRes.error && Array.isArray(regsRes.data) && regsRes.data.length > 0) {
      const slotNumbers = Array.from(new Set(regsRes.data.map((r) => Number(r.slot_number)).filter((n) => Number.isInteger(n) && n >= 1)));
      for (const slotNum of slotNumbers) {
        const win = computeSlotWindow(updatedRawQuiz, slotNum);
        if (!win) continue;
        const { error: slotUpdateErr } = await supabase
          .from('quiz_registrations')
          .update({
            slot_start_at: win.slot_start_at,
            slot_end_at: win.slot_end_at
          })
          .eq('quiz_id', quizId)
          .eq('slot_number', slotNum);
        if (slotUpdateErr) {
          console.error(`Error updating slot ${slotNum} timings for quiz ${quizId}:`, slotUpdateErr);
        }
      }
      updatedRegistrationsCount = regsRes.data.length;
    } else if (regsRes.error && !isMissingTableError(regsRes.error, 'quiz_registrations')) {
      console.error('Error fetching registrations while rescheduling quiz:', regsRes.error);
    }

    return res.json({
      message: updatedRegistrationsCount > 0
        ? `Exam start date & time updated. Recalculated slot times for ${updatedRegistrationsCount} registered student${updatedRegistrationsCount === 1 ? '' : 's'}.`
        : 'Exam start date & time updated successfully.',
      updated_registrations: updatedRegistrationsCount,
      quiz: decorateQuizForAdmin(updatedRawQuiz)
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get Quiz Details with Questions
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const { data: quizData, error: quizError } = await supabase
      .from('quizzes')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (quizError || !quizData) {
      return res.status(404).json({ error: 'Quiz not found' });
    }

    let studentRegistration = null;
    let studentHasSubmittedAttempt = false;

    // Security guard for students
    if (req.user && req.user.role === 'student') {
      if (req.user.loginType === 'quiz') {
        if (!quizData.is_competitive) {
          return res.status(403).json({ error: 'Access denied. This quiz is only available through the courses portal.' });
        }

        const { data: existingAttemptRows } = await supabase
          .from('quiz_attempts')
          .select('id, status')
          .eq('quiz_id', quizData.id)
          .eq('student_id', req.user.id);
        studentHasSubmittedAttempt = (existingAttemptRows || []).some(isFinishedAttempt);

        if (requiresRegistration(quizData)) {
          const regRes = await fetchStudentRegistration(quizData.id, req.user.id);
          if (regRes.error) {
            return res.status(400).json({ error: regRes.error.message });
          }

          if (regRes.missingTable) {
            // Legacy fallback before SQL migration is applied
            if (!studentHasSubmittedAttempt && isQuizNotStartedYet(quizData)) {
              return res.status(403).json(buildNotStartedPayload(quizData));
            }
          } else {
            studentRegistration = regRes.registration;
            if (!studentRegistration) {
              // Allow students who already submitted an attempt (legacy) to check result status
              if (!studentHasSubmittedAttempt) {
                return res.status(403).json(buildRegistrationRequiredPayload(quizData));
              }
            } else if (!studentHasSubmittedAttempt && isQuizNotStartedYet(quizData, Date.now(), studentRegistration)) {
              return res.status(403).json(buildNotStartedPayload(quizData, studentRegistration));
            }
          }
        } else if (!studentHasSubmittedAttempt && isQuizNotStartedYet(quizData)) {
          return res.status(403).json(buildNotStartedPayload(quizData));
        }
      } else {
        // In courses portal: strictly deny access to competitive quizzes
        if (quizData.is_competitive) {
          return res.status(403).json({ error: 'Access denied. Competitive quizzes are only available through the quiz portal.' });
        }

        // In courses portal: only active paid subscribers can access non-public tests
        if (!isQuizPublic(quizData)) {
          const { isPaidSubscriber, getPaidSubscribedSubjects } = require('../utils/subscriptionHelper');
          const isPaid = await isPaidSubscriber(req.user.id);
          const paidSubjects = isPaid ? await getPaidSubscribedSubjects(req.user.id) : [];
          const isSubscribedToSubject = paidSubjects.some(s => subjectsMatch(s, quizData.subject));

          if (!isPaid || !isSubscribedToSubject) {
            return res.status(403).json({
              error: 'Subscribe to attempt this quiz',
              code: 'SUBSCRIPTION_REQUIRED',
              quiz: redactLockedQuizForStudent(quizData)
            });
          }
        }
      }
    }

    const isAdmin = req.user && req.user.role === 'admin';
    const solStatus = await getQuizSolutionStatus(
      supabase,
      quizData,
      req.user?.id,
      { isAdmin, hasSubmitted: isAdmin ? null : studentHasSubmittedAttempt }
    );

    const responseQuiz = isAdmin
      ? decorateQuizSchedule(quizData)
      : (req.user?.loginType === 'quiz'
          ? decorateCompetitiveQuizForStudent(quizData, studentRegistration)
          : decorateQuizSchedule(quizData));

    // Competitive quiz confidentiality: once a student submits, DO NOT return questions,
    // options, marks, or answers until results are published (all students in all slots finish
    // or admin releases results).
    if (!isAdmin && quizData.is_competitive && studentHasSubmittedAttempt && !solStatus.resultsPublished) {
      return res.json({
        id: responseQuiz.id,
        title: responseQuiz.title,
        description: responseQuiz.description,
        subject: responseQuiz.subject,
        is_competitive: true,
        show_leaderboard: isLeaderboardEnabled(quizData),
        is_published: responseQuiz.is_published,
        time_limit_minutes: responseQuiz.time_limit_minutes,
        has_submitted: true,
        results_published: false,
        questions: [],
        solutionsStatus: toPublicSolutionStatus(solStatus)
      });
    }

    const { data: questionsData, error: questionsError } = await supabase
      .from('quiz_questions')
      .select('*, quiz_options(*)')
      .eq('quiz_id', req.params.id)
      .order('order_number');

    if (questionsError) {
      return res.status(400).json({ error: questionsError.message });
    }

    const safeQuestions = isAdmin
      ? questionsData
      : sanitizeQuestionsForStudent(questionsData, solStatus.canViewSolutions);

    res.json({
      ...responseQuiz,
      show_leaderboard: isLeaderboardEnabled(quizData),
      results_published: Boolean(solStatus.resultsPublished),
      questions: safeQuestions,
      solutionsStatus: toPublicSolutionStatus(solStatus)
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Submit Quiz Answers
router.post('/:id/submit', authenticateToken, authorizeRole(['student']), async (req, res) => {
  try {
    const quizId = req.params.id;

    // Security guard: verify student is allowed to take this test
    if (req.user.loginType === 'quiz') {
      let qCheckRes = await supabase
        .from('quizzes')
        .select('id, title, description, subject, total_questions, passing_score, time_limit_minutes, is_competitive, scheduled_start_at, slot_capacity, slot_gap_minutes')
        .eq('id', quizId)
        .single();
      if (
        qCheckRes.error &&
        (isMissingColumnError(qCheckRes.error, 'slot_capacity') ||
          isMissingColumnError(qCheckRes.error, 'slot_gap_minutes'))
      ) {
        qCheckRes = await supabase
          .from('quizzes')
          .select('id, title, description, subject, total_questions, passing_score, time_limit_minutes, is_competitive, scheduled_start_at')
          .eq('id', quizId)
          .single();
      }
      if (qCheckRes.error && isMissingColumnError(qCheckRes.error, 'scheduled_start_at')) {
        qCheckRes = await supabase
          .from('quizzes')
          .select('is_competitive')
          .eq('id', quizId)
          .single();
      }
      const qCheck = qCheckRes.data;
      if (!qCheck || !qCheck.is_competitive) {
        return res.status(403).json({ error: 'Access denied. This quiz is only available through the courses portal.' });
      }
      if (requiresRegistration(qCheck)) {
        const regRes = await fetchStudentRegistration(quizId, req.user.id);
        if (regRes.error) {
          return res.status(400).json({ error: regRes.error.message });
        }
        if (regRes.missingTable) {
          if (isQuizNotStartedYet(qCheck)) {
            return res.status(403).json(buildNotStartedPayload(qCheck));
          }
        } else {
          if (!regRes.registration) {
            return res.status(403).json(buildRegistrationRequiredPayload(qCheck));
          }
          if (isQuizNotStartedYet(qCheck, Date.now(), regRes.registration)) {
            return res.status(403).json(buildNotStartedPayload(qCheck, regRes.registration));
          }
        }
      } else if (isQuizNotStartedYet(qCheck)) {
        return res.status(403).json(buildNotStartedPayload(qCheck));
      }
    } else {
      const { data: qCheck } = await supabase.from('quizzes').select('subject, is_competitive, visibility').eq('id', quizId).single();
      if (qCheck?.is_competitive) {
        return res.status(403).json({ error: 'Access denied. Competitive quizzes are only available through the quiz portal.' });
      }

      if (!isQuizPublic(qCheck)) {
        const { isPaidSubscriber, getPaidSubscribedSubjects } = require('../utils/subscriptionHelper');
        const isPaid = await isPaidSubscriber(req.user.id);
        const paidSubjects = isPaid ? await getPaidSubscribedSubjects(req.user.id) : [];
        const isSubscribedToSubject = paidSubjects.some(s => subjectsMatch(s, qCheck?.subject));

        if (!isPaid || !isSubscribedToSubject) {
          return res.status(403).json({
            error: 'Subscribe to attempt this quiz',
            code: 'SUBSCRIPTION_REQUIRED'
          });
        }
      }
    }

    const { answers, startedAt } = req.body; // answers: [{question_id, option_id_or_text}, ...]

    // Create quiz attempt (tagged with student's current class & academic year for history preservation)
    const attemptId = uuidv4();
    const submittedNow = new Date();
    const parsedStartedAt = startedAt ? new Date(startedAt) : submittedNow;
    const safeStartedAt =
      isNaN(parsedStartedAt.getTime()) || parsedStartedAt > submittedNow
        ? submittedNow
        : parsedStartedAt;

    const attemptInsertPayload = {
      id: attemptId,
      student_id: req.user.id,
      quiz_id: quizId,
      status: 'submitted',
      started_at: safeStartedAt,
      submitted_at: submittedNow,
      student_class: req.user.class || null,
      academic_year: req.user.academic_year || getAcademicYear()
    };

    let { data: attemptData, error: attemptError } = await supabase
      .from('quiz_attempts')
      .insert([attemptInsertPayload])
      .select();

    if (attemptError && (isMissingColumnError(attemptError, 'student_class') || isMissingColumnError(attemptError, 'academic_year'))) {
      const { student_class, academic_year, ...legacyAttempt } = attemptInsertPayload;
      const retry = await supabase
        .from('quiz_attempts')
        .insert([legacyAttempt])
        .select();
      attemptData = retry.data;
      attemptError = retry.error;
    }

    if (attemptError) {
      return res.status(400).json({ error: attemptError.message });
    }

    // Get quiz details
    const { data: quizData } = await supabase
      .from('quizzes')
      .select('*')
      .eq('id', quizId)
      .single();

    if (!quizData) {
      return res.status(400).json({ error: 'Quiz not found' });
    }

    // Get all questions with correct answers
    const { data: questionsData } = await supabase
      .from('quiz_questions')
      .select('*, quiz_options(*)')
      .eq('quiz_id', quizId);

    if (!questionsData || questionsData.length === 0) {
      return res.status(400).json({ error: 'No questions found for this quiz' });
    }

    let totalMarks = 0;
    let marksObtained = 0;
    const responses = [];

    console.log('📝 GRADING:', {
      answersCount: answers?.length,
      questionsCount: questionsData?.length,
      answerSample: answers?.[0]
    });

    // Grade each answer
    for (const answer of answers) {
      const question = questionsData.find(q => q.id === answer.question_id);
      if (!question) continue;

      totalMarks += question.marks || 1;
      let isCorrect = false;
      let marksForThisQuestion = 0;

      let finalSelectedOptionId = null;
      let finalgetTextResponse = answer.text_response || null;

      if (question.question_type === 'multiple_choice') {
        const correctOptions = question.quiz_options.filter(o => o.is_correct).map(o => o.id);

        if (correctOptions.length > 1) {
          // Multiple select mode
          const selectedOptionIds = Array.isArray(answer.option_id) ? answer.option_id : [answer.option_id].filter(Boolean);

          if (selectedOptionIds.length === correctOptions.length && selectedOptionIds.every(id => correctOptions.includes(id))) {
            isCorrect = true;
          }
          // Store array as JSON string in text_response to bypass UUID schema restriction on selected_option_id
          finalgetTextResponse = JSON.stringify(selectedOptionIds);
        } else {
          // Single select mode
          const selectedOption = question.quiz_options.find(o => o.id === answer.option_id);
          isCorrect = Boolean(selectedOption && selectedOption.is_correct);
          finalSelectedOptionId = answer.option_id || null;
        }
      } else if (question.question_type === 'true_false' || question.question_type === 'short_answer') {
        isCorrect = Boolean(answer.text_response && question.correct_answer && answer.text_response.toLowerCase() === question.correct_answer.toLowerCase());
      }

      if (isCorrect) {
        marksForThisQuestion = question.marks || 1;
        marksObtained += marksForThisQuestion;
      }

      responses.push({
        id: uuidv4(),
        quiz_attempt_id: attemptId,
        question_id: answer.question_id,
        selected_option_id: finalSelectedOptionId || null,
        text_response: finalgetTextResponse || null,
        is_correct: Boolean(isCorrect),
        marks_obtained: marksForThisQuestion || 0
      });
    }

    // Insert responses
    const { error: responsesError } = await supabase
      .from('student_responses')
      .insert(responses);

    if (responsesError) {
      return res.status(400).json({ error: responsesError.message });
    }

    // Calculate percentage
    const percentage = totalMarks > 0 ? (marksObtained / totalMarks) * 100 : 0;
    const isPassed = percentage >= (quizData.passing_score || 50);

    // Calculate time taken
    const timeTakenMs = attemptData && attemptData[0]
      ? computeAttemptTimeTakenMs(attemptData[0])
      : 0;
    const timeTaken = attemptData && attemptData[0]
      ? computeAttemptTimeTakenSeconds(attemptData[0])
      : 0;

    console.log('📊 QUIZ GRADING:', {
      quizId,
      totalMarks,
      marksObtained,
      percentage: percentage.toFixed(2),
      isPassed,
      passingScore: quizData.passing_score,
      attemptId,
      timeTaken
    });

    // Update quiz attempt with results
    const { data: updatedAttempt, error: updateError } = await supabase
      .from('quiz_attempts')
      .update({
        total_marks: totalMarks,
        marks_obtained: marksObtained,
        percentage: percentage,
        is_passed: isPassed,
        status: 'graded'
      })
      .eq('id', attemptId)
      .select();

    if (updateError) {
      return res.status(400).json({ error: updateError.message });
    }

    // Fetch inserted responses with related data for frontend display
    const { data: insertedResponses } = await supabase
      .from('student_responses')
      .select('*, quiz_questions(*), quiz_options(*)')
      .eq('quiz_attempt_id', attemptId);

    const solStatus = await getQuizSolutionStatus(
      supabase,
      quizData,
      req.user.id,
      { hasSubmitted: true }
    );

    // For competitive quizzes: hide marks, percentage, pass/fail, time taken, ranking,
    // questions, and responses until ALL students in ALL slots finish (or admin releases).
    const leaderboardEnabled = isLeaderboardEnabled(quizData);
    if (quizData.is_competitive && !solStatus.resultsPublished) {
      return res.json({
        message: 'Quiz submitted successfully. Results will be published after everyone finishes the exam.',
        resultsPublished: false,
        show_leaderboard: leaderboardEnabled,
        attempt: buildPendingCompetitiveAttempt(updatedAttempt[0]),
        result: null,
        responses: [],
        ranking: null,
        standings: [],
        solutionsStatus: toPublicSolutionStatus(solStatus)
      });
    }

    let ranking = null;
    let standings = [];
    if (solStatus.resultsPublished && leaderboardEnabled) {
      const rankingsResult = await fetchCompetitiveRankingsForQuiz(quizId, solStatus.registrationMap);
      ranking = getStudentCompetitiveStanding(rankingsResult, req.user.id);
      standings = toPublicCompetitiveStandings(rankingsResult, req.user.id);
    }

    const safeResponses = sanitizeResponsesForStudent(insertedResponses, solStatus.canViewSolutions);

    const resultPayload = {
      message: 'Quiz submitted successfully',
      resultsPublished: true,
      show_leaderboard: leaderboardEnabled,
      attempt: normalizeAttempt(updatedAttempt[0]),
      result: {
        totalMarks,
        marksObtained,
        percentage: percentage.toFixed(2),
        isPassed,
        timeTaken,
        timeTakenMs,
        ...(ranking ? { position: ranking.position, totalParticipants: ranking.totalParticipants } : {})
      },
      ranking,
      standings,
      responses: safeResponses,
      solutionsStatus: toPublicSolutionStatus(solStatus)
    };

    console.log('📤 SENDING RESPONSE:', {
      result: resultPayload.result,
      attemptKeys: Object.keys(resultPayload.attempt || {}),
      responsesCount: insertedResponses?.length || 0
    });

    res.json(resultPayload);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get Student's Quiz Attempt
router.get('/:id/attempt/:attemptId', authenticateToken, async (req, res) => {
  try {
    const { data: attemptData, error: attemptError } = await supabase
      .from('quiz_attempts')
      .select('*')
      .eq('id', req.params.attemptId)
      .eq('student_id', req.user.id)
      .single();

    if (attemptError) {
      return res.status(404).json({ error: 'Attempt not found' });
    }

    const isAdmin = req.user && req.user.role === 'admin';
    const solStatus = await getQuizSolutionStatus(
      supabase,
      attemptData.quiz_id || req.params.id,
      req.user.id,
      { isAdmin, hasSubmitted: true }
    );

    if (!isAdmin && solStatus.isCompetitive && !solStatus.resultsPublished) {
      return res.json({
        resultsPublished: false,
        attempt: buildPendingCompetitiveAttempt(attemptData),
        responses: [],
        ranking: null,
        solutionsStatus: toPublicSolutionStatus(solStatus)
      });
    }

    const { data: responses, error: responsesError } = await supabase
      .from('student_responses')
      .select('*')
      .eq('quiz_attempt_id', req.params.attemptId);

    if (responsesError) {
      return res.status(400).json({ error: responsesError.message });
    }

    const safeResponses = isAdmin
      ? responses
      : sanitizeResponsesForStudent(responses, solStatus.canViewSolutions);

    res.json({
      resultsPublished: Boolean(solStatus.resultsPublished),
      attempt: normalizeAttempt(attemptData),
      responses: safeResponses,
      solutionsStatus: toPublicSolutionStatus(solStatus)
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get all attempts for a student on a specific quiz
router.get('/:id/my-attempts', authenticateToken, authorizeRole(['student', 'admin']), async (req, res) => {
  try {
    if (req.user && req.user.role === 'student') {
      const { data: qCheck } = await supabase.from('quizzes').select('is_competitive').eq('id', req.params.id).single();
      if (req.user.loginType === 'quiz') {
        if (!qCheck?.is_competitive) {
          return res.status(403).json({ error: 'Access denied. This quiz is only available through the courses portal.' });
        }
      } else {
        if (qCheck?.is_competitive) {
          return res.status(403).json({ error: 'Access denied. Competitive quizzes are only available through the quiz portal.' });
        }
      }
    }

    const { data: attempts, error } = await supabase
      .from('quiz_attempts')
      .select('*')
      .eq('quiz_id', req.params.id)
      .eq('student_id', req.user.id)
      .order('submitted_at', { ascending: false });

    if (error) return res.status(400).json({ error: error.message });

    if (attempts && attempts.length > 0) {
      const latestAttempt = attempts[0];
      const isAdmin = req.user && req.user.role === 'admin';
      const solStatus = await getQuizSolutionStatus(
        supabase,
        req.params.id,
        req.user.id,
        { isAdmin, hasSubmitted: true }
      );

      // For competitive quizzes: do not expose marks, percentage, pass/fail, time taken,
      // ranking, or responses until all students in all slots finish (or admin releases).
      const leaderboardEnabled = Boolean(solStatus.showLeaderboard);
      if (!isAdmin && solStatus.isCompetitive && !solStatus.resultsPublished) {
        return res.json([{
          resultsPublished: false,
          show_leaderboard: leaderboardEnabled,
          attempt: buildPendingCompetitiveAttempt(latestAttempt),
          result: null,
          responses: [],
          ranking: null,
          standings: [],
          solutionsStatus: toPublicSolutionStatus(solStatus)
        }]);
      }

      // Fetch responses for the latest attempt to populate results screen
      const { data: responses } = await supabase
        .from('student_responses')
        .select('*, quiz_questions(*), quiz_options(*)')
        .eq('quiz_attempt_id', latestAttempt.id);

      const safeResponses = isAdmin
        ? responses
        : sanitizeResponsesForStudent(responses, solStatus.canViewSolutions);

      let ranking = null;
      let standings = [];
      if ((solStatus.resultsPublished || isAdmin) && (isAdmin || leaderboardEnabled)) {
        const rankingsResult = await fetchCompetitiveRankingsForQuiz(req.params.id, solStatus.registrationMap);
        ranking = getStudentCompetitiveStanding(rankingsResult, req.user.id);
        standings = toPublicCompetitiveStandings(rankingsResult, req.user.id);
      }

      const timeTakenMs = computeAttemptTimeTakenMs(latestAttempt);
      const timeTaken = computeAttemptTimeTakenSeconds(latestAttempt);

      const result = {
        totalMarks: latestAttempt.total_marks,
        marksObtained: latestAttempt.marks_obtained,
        percentage: latestAttempt.percentage,
        isPassed: latestAttempt.is_passed,
        timeTaken,
        timeTakenMs,
        ...(ranking ? { position: ranking.position, totalParticipants: ranking.totalParticipants } : {})
      };

      console.log('📥 FETCHING MY-ATTEMPTS:', {
        attemptId: latestAttempt.id,
        dbPercentage: latestAttempt.percentage,
        dbTotalMarks: latestAttempt.total_marks,
        dbMarksObtained: latestAttempt.marks_obtained,
        timeTaken: result.timeTaken,
        canViewSolutions: solStatus.canViewSolutions,
        resultsPublished: solStatus.resultsPublished,
        showLeaderboard: leaderboardEnabled,
        position: ranking?.position ?? null,
        result
      });

      res.json([{
        resultsPublished: true,
        show_leaderboard: leaderboardEnabled,
        attempt: normalizeAttempt(latestAttempt),
        result,
        ranking,
        standings,
        responses: safeResponses,
        solutionsStatus: toPublicSolutionStatus(solStatus)
      }]);
    } else {
      res.json([]);
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Get all attempts for a specific quiz
router.get('/:id/all-attempts', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    // Get attempts with student info
    const { data: attempts, error } = await supabase
      .from('quiz_attempts')
      .select(`
        *,
        users:student_id (full_name, email)
      `)
      .eq('quiz_id', req.params.id)
      .order('submitted_at', { ascending: false });

    if (error) return res.status(400).json({ error: error.message });

    // Fetch all responses for these attempts to show exactly what they answered
    const attemptIds = attempts.map(a => a.id);
    let allResponses = [];

    if (attemptIds.length > 0) {
      const { data: responses, error: respError } = await supabase
        .from('student_responses')
        .select(`
          *,
          quiz_questions(question_text, correct_answer),
          quiz_options(option_text, is_correct)
        `)
        .in('quiz_attempt_id', attemptIds);

      if (!respError && responses) {
        allResponses = responses;
      }
    }

    const solStatus = await getQuizSolutionStatus(
      supabase,
      req.params.id,
      null,
      { isAdmin: true }
    );

    const rankingsResult = computeCompetitiveRankings(attempts || [], {
      registrationMap: solStatus.registrationMap
    });

    const enrichedAttempts = (attempts || []).map((a) => {
      const rankingEntry = rankingsResult ? rankingsResult.byStudentId[a.student_id] : null;
      const reg = solStatus.registrationMap ? solStatus.registrationMap[a.student_id] : null;
      const timeTakenMs = computeAttemptTimeTakenMs(a);
      const timeTaken = computeAttemptTimeTakenSeconds(a);
      return {
        ...normalizeAttempt(a),
        solutions_enabled: Boolean(solStatus.permissionSolutionsMap[a.student_id]),
        time_taken: timeTaken,
        time_taken_ms: timeTakenMs,
        slot_number: reg ? Number(reg.slot_number) : null,
        position: rankingEntry ? rankingEntry.position : null,
        total_participants: rankingEntry ? rankingEntry.totalParticipants : null,
        is_tied: rankingEntry ? Boolean(rankingEntry.isTied) : false,
        tie_broken_by_time: rankingEntry ? Boolean(rankingEntry.tieBrokenByTime) : false
      };
    });

    enrichedAttempts.sort((a, b) => {
      const aPos = a.position ?? Infinity;
      const bPos = b.position ?? Infinity;
      if (aPos !== bPos) return aPos - bPos;
      const aTime = a.time_taken_ms ?? Infinity;
      const bTime = b.time_taken_ms ?? Infinity;
      return aTime - bTime;
    });

    res.json({
      attempts: enrichedAttempts,
      responses: allResponses,
      is_competitive: solStatus.isCompetitive,
      show_leaderboard: Boolean(solStatus.showLeaderboard),
      solutions_released: solStatus.solutionsReleased,
      all_submitted: solStatus.allSubmitted,
      submitted_count: solStatus.submittedCount,
      total_assigned: solStatus.totalAssigned,
      total_slots: solStatus.totalSlots,
      completed_slots: solStatus.completedSlots,
      total_participants: rankingsResult ? rankingsResult.totalParticipants : enrichedAttempts.length,
      student_solutions: solStatus.permissionSolutionsMap
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Delete an attempt to give access to write again
router.delete('/attempt/:attemptId', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    // First delete responses
    await supabase.from('student_responses').delete().eq('quiz_attempt_id', req.params.attemptId);
    // Then delete attempt
    const { error } = await supabase.from('quiz_attempts').delete().eq('id', req.params.attemptId);

    if (error) return res.status(400).json({ error: error.message });
    res.json({ message: 'Attempt deleted successfully, student can retake.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Extract Questions from Document (PDF, DOCX, TXT, or Image)
router.post('/extract-questions', authenticateToken, authorizeRole(['admin']), upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const isImageFile = req.file.mimetype.startsWith('image/');
    const subject = req.body.subject || 'General Science';
    const useAi = req.body.use_ai === 'true' || req.body.use_ai === true;

    // Handle uploaded image sheets (PNG/JPG/WEBP) directly via Vision OCR + manual crop fallback
    if (isImageFile) {
      const dataUrl = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
      const { extractQuestionsFromImages, hasGroqKey } = require('../utils/groq');

      if (!hasGroqKey()) {
        return res.json({
          success: true,
          questions_count: 0,
          questions: [],
          manual_crop_only: true,
          source_pages: [dataUrl],
          message: 'Groq Vision key not configured. Use the interactive page cropper to attach question and option diagrams.'
        });
      }

      try {
        let questions = await extractQuestionsFromImages([dataUrl], subject);
        if (req.body.question_numbers && !useAi) {
          questions = filterByQuestionNumbers(questions, req.body.question_numbers);
        }

        return res.json({
          success: true,
          questions_count: questions.length,
          questions,
          source_pages: [dataUrl],
          needs_crop: true,
          message: questions.length > 0
            ? `Extracted ${questions.length} visual questions. Review diagrams and answers before publishing.`
            : 'No questions auto-detected. You can crop questions manually from the uploaded image.'
        });
      } catch (visionErr) {
        return res.json({
          success: true,
          questions_count: 0,
          questions: [],
          manual_crop_only: true,
          source_pages: [dataUrl],
          warning: visionErr.message,
          message: 'Automatic visual extraction failed; you can crop diagrams manually from the image.'
        });
      }
    }

    // Save non-image document temporarily for text/DOCX extraction
    const fs = require('fs');
    const tempDir = path.join(__dirname, '../temp');

    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }

    const tempFilePath = path.join(tempDir, `${uuidv4()}_${path.basename(req.file.originalname)}`);
    fs.writeFileSync(tempFilePath, req.file.buffer);

    try {
      const text = await extractTextFromDocument(tempFilePath, req.file.mimetype);
      const ext = path.extname(req.file.originalname || '').toLowerCase();
      const isPdf = req.file.mimetype === 'application/pdf' || ext === '.pdf';
      const { generateQuizFromText, hasGroqKey } = require('../utils/groq');

      const sampleRandom = (arr, n) => {
        const copy = [...arr];
        for (let i = copy.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy.slice(0, Math.max(1, n));
      };

      let questions = [];
      let rawParsedCount = 0;
      let warningMsg = '';

      if (useAi) {
        const count = parseInt(req.body.question_numbers, 10) || 5;
        const parsedFromBank = parseQuestionsFromText(text);

        if (hasGroqKey()) {
          try {
            questions = await generateQuizFromText(text, count, subject);
          } catch (aiErr) {
            console.warn('AI quiz generation failed, falling back to local parser:', aiErr.message);
            warningMsg = aiErr.message;
            if (parsedFromBank.length > 0) {
              questions = sampleRandom(parsedFromBank, count);
            }
          }
        } else if (parsedFromBank.length > 0) {
          // Offline / no-API-key fallback: randomly sample from parsed question bank
          questions = sampleRandom(parsedFromBank, count);
        } else if (isPdf) {
          fs.unlinkSync(tempFilePath);
          return res.json({
            success: false,
            requires_visual_extraction: true,
            questions_count: 0,
            questions: [],
            warning: 'GROQ_API_KEY is not configured. Switching to visual page cropper.',
            message: 'PDF appears to contain visual/diagram questions and no Groq API key is configured. Switching to interactive page cropper...'
          });
        } else {
          fs.unlinkSync(tempFilePath);
          return res.status(400).json({
            error: 'Groq API key is not configured for AI generation from raw notes. Uncheck "Generate Random Questions", upload a formatted question bank (1., A)/B) or (a)/(b), Answer:/Sol.), or configure GROQ_API_KEY in backend/.env.'
          });
        }
      } else {
        questions = parseQuestionsFromText(text);
        rawParsedCount = questions.length;
      }

      if (req.body.question_numbers && !useAi) {
        questions = filterByQuestionNumbers(questions, req.body.question_numbers);
      }

      fs.unlinkSync(tempFilePath);

      const incompleteVisuals = isPdf && !useAi && hasIncompleteVisualQuestions(questions);

      if (questions.length === 0) {
        if (isPdf) {
          // Signal frontend to render PDF pages with pdfjs-dist and call /extract-visual
          return res.json({
            success: false,
            requires_visual_extraction: true,
            questions_count: 0,
            questions: [],
            warning: warningMsg || undefined,
            message: 'PDF appears to contain diagram-based or non-standard text questions. Switching to visual page extraction...'
          });
        }
        if (useAi && warningMsg) {
          return res.status(400).json({
            error: `AI quiz generation failed (${warningMsg}) and no formatted questions were found in the document.`
          });
        }
        if (!useAi && rawParsedCount > 0 && req.body.question_numbers) {
          return res.status(400).json({
            error: `Found ${rawParsedCount} question(s), but none matched the requested question numbers (${req.body.question_numbers}).`
          });
        }
        if (!text || !text.trim()) {
          return res.status(400).json({
            error: 'No readable text found in the uploaded document. If it only contains scanned images, upload it as a PDF or PNG/JPG image.'
          });
        }
        return res.status(400).json({
          error: 'No questions found. Please ensure questions are in numbered format (1., 2., etc.) with options (A), B) or (a), (b), etc.)'
        });
      }

      res.json({
        success: true,
        questions_count: questions.length,
        questions,
        requires_visual_extraction: incompleteVisuals,
        warning: warningMsg || undefined,
        message: incompleteVisuals
          ? `Found ${questions.length} questions, some with missing diagram options. Enhancing with visual extraction...`
          : `Found ${questions.length} questions. Review and confirm before creating quiz.`
      });
    } catch (parseError) {
      if (fs.existsSync(tempFilePath)) {
        fs.unlinkSync(tempFilePath);
      }
      throw parseError;
    }
  } catch (err) {
    res.status(500).json({ error: 'Failed to extract questions: ' + err.message });
  }
});

// Extract Visual/Diagram Questions from Rendered Page Images (PDF pages or image sheets)
router.post('/extract-visual', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const { pages, question_numbers, subject } = req.body;
    if (!Array.isArray(pages) || pages.length === 0) {
      return res.status(400).json({ error: 'No rendered page images provided.' });
    }

    const { extractQuestionsFromImages, hasGroqKey } = require('../utils/groq');
    if (!hasGroqKey()) {
      return res.json({
        success: true,
        questions_count: 0,
        questions: [],
        manual_crop_only: true,
        message: 'Groq Vision key not configured. Use the interactive page cropper to attach diagrams.'
      });
    }

    try {
      let questions = await extractQuestionsFromImages(pages, subject || 'Science');
      if (question_numbers) {
        questions = filterByQuestionNumbers(questions, question_numbers);
      }

      return res.json({
        success: true,
        questions_count: questions.length,
        questions,
        needs_crop: true,
        message: questions.length > 0
          ? `Extracted ${questions.length} visual questions. Review and adjust cropped diagrams before publishing.`
          : 'No questions could be auto-detected from the pages. You can build and crop diagrams manually.'
      });
    } catch (visionErr) {
      return res.json({
        success: true,
        questions_count: 0,
        questions: [],
        manual_crop_only: true,
        warning: visionErr.message,
        message: 'Automatic visual extraction is unavailable; use "Crop from Page" to capture diagrams manually.'
      });
    }
  } catch (err) {
    res.status(500).json({ error: 'Visual extraction failed: ' + err.message });
  }
});

// Create Quiz from Extracted Questions
router.post('/from-document', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const { title, description, passing_score, time_limit_minutes, subject, questions, visibility, is_competitive, show_leaderboard, scheduled_start_at, slot_capacity, slot_gap_minutes } = req.body;

    if (!title || !questions || questions.length === 0) {
      return res.status(400).json({ error: 'Title and questions are required' });
    }

    const quizId = uuidv4();

    // Capitalize subject to match DB and UI filters
    let quizSubject = subject;
    if (quizSubject) {
      const subLower = quizSubject.toLowerCase();
      if (subLower === 'telugu') quizSubject = 'Telugu';
      else if (subLower === 'hindi') quizSubject = 'Hindi';
      else if (subLower === 'english') quizSubject = 'English';
      else if (subLower === 'maths') quizSubject = 'Maths';
      else if (subLower === 'physics') quizSubject = 'Physics';
      else if (subLower === 'chemistry') quizSubject = 'Chemistry';
      else if (subLower === 'biology') quizSubject = 'Biology';
      else if (subLower === 'social' || subLower === 'social studies') quizSubject = 'Social';
    }

    const normalizedQuizClass = normalizeClassSelection(req.body.classes ?? req.body.class ?? req.body.quizClass);
    const normalizedVisibility = normalizeVisibility(visibility);
    const isComp = Boolean(is_competitive);
    const explicitShowLeaderboardFalse = show_leaderboard === false || show_leaderboard === 'false';
    const normalizedShowLeaderboard = show_leaderboard === undefined || show_leaderboard === null
      ? true
      : !explicitShowLeaderboardFalse && Boolean(show_leaderboard);
    const parsedStart = isComp
      ? parseScheduledStartAt(scheduled_start_at)
      : { value: null, error: null };

    if (parsedStart.error) {
      return res.status(400).json({ error: parsedStart.error });
    }

    const parsedSlot = isComp
      ? parseSlotConfig({ slot_capacity, slot_gap_minutes })
      : { capacity: 50, gapMinutes: 15, hasCustomConfig: false, error: null };

    if (parsedSlot.error) {
      return res.status(400).json({ error: parsedSlot.error });
    }

    const fromDocPayload = {
      id: quizId,
      title,
      description,
      created_by: req.user.id,
      total_questions: questions.length,
      passing_score: passing_score || 50,
      time_limit_minutes: time_limit_minutes || 30,
      subject: quizSubject,
      class: normalizedQuizClass,
      visibility: normalizedVisibility,
      is_published: true,
      is_competitive: isComp,
      show_leaderboard: normalizedShowLeaderboard,
      scheduled_start_at: parsedStart.value,
      slot_capacity: parsedSlot.capacity,
      slot_gap_minutes: parsedSlot.gapMinutes
    };

    // Create quiz
    const { data: quizData, error: quizError } = await insertQuizWithSchemaFallback(
      fromDocPayload,
      parsedStart,
      parsedSlot,
      explicitShowLeaderboardFalse
    );

    if (quizError) {
      if (isMissingVisibilityColumnError(quizError)) {
        return res.status(400).json({
          error: "Database column 'quizzes.visibility' is missing. Run this SQL in Supabase SQL Editor: ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS visibility VARCHAR(50) DEFAULT 'Premium Only';"
        });
      }
      return res.status(400).json({ error: quizError.message });
    }

    // Insert questions and options
    let questionsData = [];
    let optionsData = [];

    for (let idx = 0; idx < questions.length; idx++) {
      const q = questions[idx];
      const questionId = uuidv4();
      const richQuestionText = composeRichText(q.question_text || q.questionText, q.questionImage || q.question_image);
      const explanationText = composeRichText(q.explanation || '', q.explanationImage || q.explanation_image);

      questionsData.push({
        id: questionId,
        quiz_id: quizId,
        question_text: richQuestionText,
        question_type: q.question_type || 'multiple_choice',
        marks: q.marks || 1,
        correct_answer: q.correct_answer,
        explanation: explanationText,
        order_number: idx + 1
      });

      // Add options if multiple choice
      if (q.options && q.options.length > 0) {
        q.options.forEach((opt, oIdx) => {
          optionsData.push({
            id: uuidv4(),
            question_id: questionId,
            option_text: composeRichText(opt.text || opt.option_text, opt.image || opt.image_url),
            is_correct: opt.is_correct || false,
            order_number: oIdx + 1
          });
        });
      }
    }

    // Insert all questions
    const { error: questionsError, warning: schemaWarning } = await insertQuestionsWithExplanationFallback(questionsData);

    if (questionsError) {
      return res.status(400).json({ error: questionsError.message });
    }

    // Insert all options
    if (optionsData.length > 0) {
      const { error: optionsError } = await supabase
        .from('quiz_options')
        .insert(optionsData);

      if (optionsError) {
        return res.status(400).json({ error: optionsError.message });
      }
    }

    // Automatically enable the quiz for all existing students
    try {
      const { data: studentsData } = await supabase
        .from('users')
        .select('id, class')
        .eq('role', 'student');

      const eligibleStudents = (studentsData || []).filter(student =>
        matchesStudentClass(normalizedQuizClass, student.class)
      );

      if (eligibleStudents.length > 0) {
        const permissionsData = eligibleStudents.map(student => ({
          id: uuidv4(),
          quiz_id: quizId,
          student_id: student.id,
          granted_at: new Date()
        }));

        const { error: permError } = await supabase
          .from('quiz_permissions')
          .insert(permissionsData);

        if (permError) {
          console.error('Error automatically enabling quiz for students:', permError);
        }
      }
    } catch (permErr) {
      console.error('Error in automatic quiz enablement:', permErr);
    }

    res.status(201).json({
      message: 'Quiz created successfully from document',
      quiz: decorateQuizSchedule(quizData[0]),
      questions_count: questions.length,
      ...(schemaWarning ? { warning: schemaWarning } : {})
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Get all quizzes (published and unpublished)
router.get('/admin/all-quizzes', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('quizzes')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    const compIds = (data || []).filter((q) => q.is_competitive).map((q) => q.id);
    const regCounts = await fetchRegistrationCountsMap(compIds);

    res.json((data || []).map((q) => ({
      ...decorateQuizForAdmin(q),
      registered_count: regCounts[q.id] || 0
    })));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Delete a quiz
router.delete('/:id', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const quizId = req.params.id;

    // Verify quiz exists
    const { data: quizData, error: quizError } = await supabase
      .from('quizzes')
      .select('id, title')
      .eq('id', quizId)
      .single();

    if (quizError || !quizData) {
      return res.status(404).json({ error: 'Quiz not found' });
    }

    // To prevent PostgreSQL foreign key constraint errors, we manually delete all related records in order:
    
    // 1. Fetch all quiz attempts
    const { data: attempts } = await supabase
      .from('quiz_attempts')
      .select('id')
      .eq('quiz_id', quizId);
    
    const attemptIds = attempts?.map(a => a.id) || [];

    // 2. Fetch all quiz questions
    const { data: questions } = await supabase
      .from('quiz_questions')
      .select('id')
      .eq('quiz_id', quizId);
    
    const questionIds = questions?.map(q => q.id) || [];

    // 3. Delete student responses linked to attempts or questions
    if (attemptIds.length > 0) {
      await supabase
        .from('student_responses')
        .delete()
        .in('quiz_attempt_id', attemptIds);
    }
    
    if (questionIds.length > 0) {
      await supabase
        .from('student_responses')
        .delete()
        .in('question_id', questionIds);
    }

    // 4. Delete quiz attempts
    await supabase
      .from('quiz_attempts')
      .delete()
      .eq('quiz_id', quizId);

    // 5. Delete quiz permissions
    await supabase
      .from('quiz_permissions')
      .delete()
      .eq('quiz_id', quizId);

    // 5b. Delete quiz registrations (if table exists)
    await supabase
      .from('quiz_registrations')
      .delete()
      .eq('quiz_id', quizId);

    // 6. Delete quiz options
    if (questionIds.length > 0) {
      await supabase
        .from('quiz_options')
        .delete()
        .in('question_id', questionIds);
    }

    // 7. Delete quiz questions
    await supabase
      .from('quiz_questions')
      .delete()
      .eq('quiz_id', quizId);

    // 8. Finally delete the quiz itself
    const { error: deleteError } = await supabase
      .from('quizzes')
      .delete()
      .eq('id', quizId);

    if (deleteError) {
      return res.status(400).json({ error: deleteError.message });
    }

    res.json({ message: `Quiz "${quizData.title}" and all related student records have been deleted successfully` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Get students with access to a quiz
router.get('/:id/permissions', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const quizId = req.params.id;

    // Get quiz details
    const { data: quizData, error: quizError } = await supabase
      .from('quizzes')
      .select('id, title')
      .eq('id', quizId)
      .single();

    if (quizError || !quizData) {
      return res.status(404).json({ error: 'Quiz not found' });
    }

    // Get students with permission to this quiz (handle missing solutions_enabled gracefully)
    let permissions = [];
    let permRes = await supabase
      .from('quiz_permissions')
      .select(`
        id,
        student_id,
        solutions_enabled,
        users:student_id (full_name, email),
        granted_at
      `)
      .eq('quiz_id', quizId)
      .order('granted_at', { ascending: false });

    if (permRes.error && isMissingColumnError(permRes.error, 'solutions_enabled')) {
      permRes = await supabase
        .from('quiz_permissions')
        .select(`
          id,
          student_id,
          users:student_id (full_name, email),
          granted_at
        `)
        .eq('quiz_id', quizId)
        .order('granted_at', { ascending: false });
      permissions = (permRes.data || []).map((p) => ({ ...p, solutions_enabled: false }));
    } else if (permRes.error) {
      return res.status(400).json({ error: permRes.error.message });
    } else {
      permissions = permRes.data || [];
    }

    const solStatus = await getQuizSolutionStatus(supabase, quizId, null, { isAdmin: true });
    const submittedSet = new Set(solStatus.submittedStudentIds || []);

    const enrichedStudents = permissions.map((p) => ({
      ...p,
      solutions_enabled: Boolean(p.solutions_enabled),
      has_submitted: submittedSet.has(p.student_id)
    }));

    res.json({
      quiz: quizData,
      students: enrichedStudents,
      total_students: enrichedStudents.length,
      solutions_released: solStatus.solutionsReleased,
      all_submitted: solStatus.allSubmitted,
      submitted_count: solStatus.submittedCount,
      total_assigned: solStatus.totalAssigned
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Enable quiz for specific students
router.post('/:id/enable-for-students', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const quizId = req.params.id;
    const { student_ids } = req.body; // Array of student IDs

    if (!student_ids || !Array.isArray(student_ids) || student_ids.length === 0) {
      return res.status(400).json({ error: 'student_ids array is required' });
    }

    // Verify quiz exists
    const { data: quizData, error: quizError } = await supabase
      .from('quizzes')
      .select('id, title')
      .eq('id', quizId)
      .single();

    if (quizError || !quizData) {
      return res.status(404).json({ error: 'Quiz not found' });
    }

    // Verify all students exist
    const { data: studentsData, error: studentsError } = await supabase
      .from('users')
      .select('id')
      .in('id', student_ids)
      .eq('role', 'student');

    if (studentsError || !studentsData || studentsData.length !== student_ids.length) {
      return res.status(400).json({ error: 'One or more students not found' });
    }

    // Insert permissions (ignore duplicates if they already exist)
    // Insert one by one and skip duplicates
    let successCount = 0;
    let skippedCount = 0;

    for (const studentId of student_ids) {
      const permissionId = uuidv4();
      const { error } = await supabase
        .from('quiz_permissions')
        .insert([{
          id: permissionId,
          quiz_id: quizId,
          student_id: studentId,
          granted_at: new Date()
        }]);

      if (error) {
        // Check if it's a unique constraint error (already exists)
        if (error.code === '23505' || error.message.includes('duplicate') || error.message.includes('unique')) {
          skippedCount++;
        } else {
          // Log other errors but continue
          console.error(`Error adding permission for student ${studentId}:`, error);
        }
      } else {
        successCount++;
      }
    }

    const skippedMessage = skippedCount > 0 ? ` (${skippedCount} already had access)` : '';
    res.json({
      message: `Quiz enabled for ${successCount} students${skippedMessage}`,
      quiz: quizData.title,
      students_enabled: successCount,
      skipped: skippedCount
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Remove quiz access from a student
router.delete('/:id/permissions/:studentId', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const { id: quizId, studentId } = req.params;

    const { error } = await supabase
      .from('quiz_permissions')
      .delete()
      .eq('quiz_id', quizId)
      .eq('student_id', studentId);

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    res.json({ message: 'Student access to quiz has been removed' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Release or hide solutions for everyone who submits a quiz
router.put('/:id/solutions-release', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const quizId = req.params.id;
    const released = Boolean(req.body.released);

    const { data, error } = await supabase
      .from('quizzes')
      .update({ solutions_released: released, updated_at: new Date() })
      .eq('id', quizId)
      .select();

    if (error) {
      if (isMissingColumnError(error, 'solutions_released')) {
        return res.status(400).json({
          error: "Database column 'quizzes.solutions_released' is missing. Run this SQL in Supabase SQL Editor: ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS solutions_released BOOLEAN DEFAULT FALSE;"
        });
      }
      return res.status(400).json({ error: error.message });
    }

    if (!data || data.length === 0) {
      return res.status(404).json({ error: 'Quiz not found' });
    }

    const solStatus = await getQuizSolutionStatus(supabase, data[0], null, { isAdmin: true });

    res.json({
      message: released
        ? 'Solutions released for all students who submit this quiz.'
        : 'Solutions set back to locked until all assigned students submit.',
      solutions_released: Boolean(data[0].solutions_released),
      all_submitted: solStatus.allSubmitted,
      submitted_count: solStatus.submittedCount,
      total_assigned: solStatus.totalAssigned,
      quiz: decorateQuizForAdmin(data[0])
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Enable or disable solutions for a specific student on a quiz
router.put('/:id/students/:studentId/solutions', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const { id: quizId, studentId } = req.params;
    const enabled = Boolean(req.body.enabled);

    const { data: existing, error: fetchError } = await supabase
      .from('quiz_permissions')
      .select('id')
      .eq('quiz_id', quizId)
      .eq('student_id', studentId)
      .maybeSingle();

    if (fetchError) {
      return res.status(400).json({ error: fetchError.message });
    }

    let opError = null;
    if (existing) {
      const { error } = await supabase
        .from('quiz_permissions')
        .update({ solutions_enabled: enabled })
        .eq('id', existing.id);
      opError = error;
    } else {
      const { error } = await supabase
        .from('quiz_permissions')
        .insert([{
          id: uuidv4(),
          quiz_id: quizId,
          student_id: studentId,
          solutions_enabled: enabled,
          granted_at: new Date()
        }]);
      opError = error;
    }

    if (opError) {
      if (isMissingColumnError(opError, 'solutions_enabled')) {
        return res.status(400).json({
          error: "Database column 'quiz_permissions.solutions_enabled' is missing. Run this SQL in Supabase SQL Editor: ALTER TABLE quiz_permissions ADD COLUMN IF NOT EXISTS solutions_enabled BOOLEAN DEFAULT FALSE;"
        });
      }
      return res.status(400).json({ error: opError.message });
    }

    res.json({
      message: enabled
        ? 'Solutions enabled for this student.'
        : 'Individual solution access removed for this student.',
      quiz_id: quizId,
      student_id: studentId,
      solutions_enabled: enabled
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Show or hide leaderboard rankings for a specific quiz
router.put('/:id/leaderboard', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const quizId = req.params.id;
    const rawVal = req.body?.show_leaderboard;
    const showLeaderboard = rawVal === undefined ? true : Boolean(rawVal);

    const { data, error } = await supabase
      .from('quizzes')
      .update({ show_leaderboard: showLeaderboard, updated_at: new Date() })
      .eq('id', quizId)
      .select();

    if (error) {
      if (isMissingColumnError(error, 'show_leaderboard')) {
        return res.status(400).json({ error: SHOW_LEADERBOARD_MIGRATION_MSG });
      }
      return res.status(400).json({ error: error.message });
    }

    if (!data || data.length === 0) {
      return res.status(404).json({ error: 'Quiz not found' });
    }

    res.json({
      message: showLeaderboard
        ? 'Leaderboard enabled for this quiz.'
        : 'Leaderboard hidden for this quiz.',
      show_leaderboard: Boolean(data[0].show_leaderboard),
      quiz: decorateQuizForAdmin(data[0])
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Update quiz visibility (Public / Premium Only)
router.put('/:id/visibility', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const quizId = req.params.id;
    const normalizedVisibility = normalizeVisibility(req.body.visibility);

    const { data, error } = await supabase
      .from('quizzes')
      .update({ visibility: normalizedVisibility, updated_at: new Date() })
      .eq('id', quizId)
      .select();

    if (error) {
      if (isMissingVisibilityColumnError(error)) {
        return res.status(400).json({
          error: "Database column 'quizzes.visibility' is missing. Run this SQL in Supabase SQL Editor: ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS visibility VARCHAR(50) DEFAULT 'Premium Only';"
        });
      }
      return res.status(400).json({ error: error.message });
    }

    if (!data || data.length === 0) {
      return res.status(404).json({ error: 'Quiz not found' });
    }

    res.json({
      message: `Quiz set to ${normalizedVisibility === 'Public' ? 'Free (Public)' : 'Premium Only'}`,
      quiz: decorateQuizForAdmin(data[0])
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Unpublish a quiz
router.put('/:id/unpublish', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const quizId = req.params.id;

    // Verify quiz exists
    const { data: quizData, error: quizError } = await supabase
      .from('quizzes')
      .select('id, title, is_published')
      .eq('id', quizId)
      .single();

    if (quizError || !quizData) {
      return res.status(404).json({ error: 'Quiz not found' });
    }

    if (!quizData.is_published) {
      return res.status(400).json({ error: 'Quiz is already unpublished' });
    }

    // Update quiz to unpublished
    const { error: updateError } = await supabase
      .from('quizzes')
      .update({ is_published: false, updated_at: new Date() })
      .eq('id', quizId);

    if (updateError) {
      return res.status(400).json({ error: updateError.message });
    }

    res.json({ message: `Quiz "${quizData.title}" has been unpublished successfully` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Publish a quiz
router.put('/:id/publish', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const quizId = req.params.id;

    // Verify quiz exists
    const { data: quizData, error: quizError } = await supabase
      .from('quizzes')
      .select('id, title, is_published')
      .eq('id', quizId)
      .single();

    if (quizError || !quizData) {
      return res.status(404).json({ error: 'Quiz not found' });
    }

    if (quizData.is_published) {
      return res.status(400).json({ error: 'Quiz is already published' });
    }

    // Update quiz to published
    const { error: updateError } = await supabase
      .from('quizzes')
      .update({ is_published: true, updated_at: new Date() })
      .eq('id', quizId);

    if (updateError) {
      return res.status(400).json({ error: updateError.message });
    }

    // Automatically enable the quiz for all existing students in the same class upon publication
    try {
      const { data: quizDetails } = await supabase
        .from('quizzes')
        .select('class')
        .eq('id', quizId)
        .single();

      let studentQuery = supabase
        .from('users')
        .select('id')
        .eq('role', 'student');

      const targetClasses = parseClassList(quizDetails?.class);
      if (targetClasses.length > 0) {
        studentQuery = studentQuery.in('class', targetClasses);
      }

      const { data: studentsData } = await studentQuery;

      if (studentsData && studentsData.length > 0) {
        const permissionsData = studentsData.map(student => ({
          id: uuidv4(),
          quiz_id: quizId,
          student_id: student.id,
          granted_at: new Date()
        }));

        // Insert individually to gracefully skip any pre-existing permissions
        for (const perm of permissionsData) {
          await supabase
            .from('quiz_permissions')
            .insert([perm])
            .select()
            .maybeSingle();
        }
      }
    } catch (permErr) {
      console.error('Error automatically enabling quiz on publish:', permErr);
    }

    res.json({ message: `Quiz "${quizData.title}" has been published successfully` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// Admin: Enable quiz for all students
router.post('/:id/enable-for-all-students', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const quizId = req.params.id;

    // Verify quiz exists
    const { data: quizData, error: quizError } = await supabase
      .from('quizzes')
      .select('id, title, class')
      .eq('id', quizId)
      .single();

    if (quizError || !quizData) {
      return res.status(404).json({ error: 'Quiz not found' });
    }

    // Get all students matching the quiz class
    let studentQuery = supabase
      .from('users')
      .select('id')
      .eq('role', 'student');

    const targetClasses = parseClassList(quizData?.class);
    if (targetClasses.length > 0) {
      studentQuery = studentQuery.in('class', targetClasses);
    }

    const { data: studentsData, error: studentsError } = await studentQuery;

    if (studentsError) {
      return res.status(400).json({ error: studentsError.message });
    }

    if (!studentsData || studentsData.length === 0) {
      return res.json({
        message: 'No students found to enable quiz for',
        quiz: quizData.title,
        students_enabled: 0
      });
    }

    // Insert permissions for all students (skip duplicates)
    let successCount = 0;
    let skippedCount = 0;

    for (const student of studentsData) {
      const permissionId = uuidv4();
      const { error } = await supabase
        .from('quiz_permissions')
        .insert([{
          id: permissionId,
          quiz_id: quizId,
          student_id: student.id,
          granted_at: new Date()
        }]);

      if (error) {
        // Check if it's a unique constraint error (already exists)
        if (error.code === '23505' || error.message.includes('duplicate') || error.message.includes('unique')) {
          skippedCount++;
        } else {
          console.error(`Error adding permission for student ${student.id}:`, error);
        }
      } else {
        successCount++;
      }
    }

    const skippedMessage = skippedCount > 0 ? ` (${skippedCount} already had access)` : '';
    res.json({
      message: `Quiz enabled for all ${successCount} students${skippedMessage}`,
      quiz: quizData.title,
      students_enabled: successCount,
      skipped: skippedCount,
      total_students: studentsData.length
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
