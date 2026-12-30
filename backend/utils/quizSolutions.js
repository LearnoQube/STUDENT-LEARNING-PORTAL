const { matchesStudentClass } = require('./classHelper');
const { isMissingTableError, normalizeTimestamp } = require('./quizSchedule');

const isMissingColumnError = (error, columnName) => {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  const code = String(error.code || '');
  const col = String(columnName || '').toLowerCase();
  return (
    ((code === 'PGRST204' || code === '42703') && msg.includes(col)) ||
    (msg.includes(col) && (msg.includes('column') || msg.includes('schema cache')))
  );
};

const isLeaderboardEnabled = (quiz) => {
  if (!quiz) return true;
  if (quiz.show_leaderboard === undefined || quiz.show_leaderboard === null) return true;
  return Boolean(quiz.show_leaderboard);
};

const isFinishedAttempt = (attempt) => {
  if (!attempt) return false;
  if (!attempt.status) return true;
  return attempt.status === 'submitted' || attempt.status === 'graded';
};

const parseUtcMs = (ts) => {
  const normalized = normalizeTimestamp(ts);
  if (!normalized) return null;
  const ms = new Date(normalized).getTime();
  return Number.isFinite(ms) ? ms : null;
};

/**
 * Computes time taken by a student to finish a quiz in milliseconds.
 * Returns null if timestamps are missing/invalid; clamps negative skew to 0.
 */
function computeAttemptTimeTakenMs(attempt) {
  if (!attempt) return null;
  const startMs = parseUtcMs(attempt.started_at);
  const endMs = parseUtcMs(attempt.submitted_at);
  if (startMs === null || endMs === null) return null;
  return Math.max(0, endMs - startMs);
}

/**
 * Computes time taken in whole seconds (rounded). Returns 0 if unavailable.
 */
function computeAttemptTimeTakenSeconds(attempt) {
  const ms = computeAttemptTimeTakenMs(attempt);
  if (ms === null) return 0;
  return Math.round(ms / 1000);
}

/**
 * Computes competitive rankings across all participating students for a quiz.
 *
 * Ranking rules:
 * 1. Deduplicate by student_id (keeps the latest finished attempt by submitted_at DESC).
 * 2. Sort by marksObtained DESC (higher marks rank higher).
 * 3. Tie-breaker: timeTakenMs ASC (faster student ranks higher; valid times beat null).
 * 4. Standard competition ranking (1, 2, 2, 4): identical marks AND identical timeTakenMs share a rank.
 */
function computeCompetitiveRankings(attempts = [], options = {}) {
  const { registrationMap = null } = options;

  const latestByStudent = new Map();
  (attempts || []).forEach((attempt) => {
    if (!attempt || !attempt.student_id || !isFinishedAttempt(attempt)) return;
    const prev = latestByStudent.get(attempt.student_id);
    if (!prev) {
      latestByStudent.set(attempt.student_id, attempt);
      return;
    }
    const prevMs = parseUtcMs(prev.submitted_at) ?? -Infinity;
    const curMs = parseUtcMs(attempt.submitted_at) ?? -Infinity;
    if (curMs > prevMs) {
      latestByStudent.set(attempt.student_id, attempt);
    }
  });

  const entries = Array.from(latestByStudent.values()).map((attempt) => {
    const marksObtained = Number(attempt.marks_obtained ?? 0);
    const totalMarks = Number(attempt.total_marks ?? 0);
    const rawPct = attempt.percentage;
    const percentage =
      rawPct !== undefined && rawPct !== null && Number.isFinite(Number(rawPct))
        ? Number(rawPct)
        : totalMarks > 0
          ? (marksObtained / totalMarks) * 100
          : 0;
    const timeTakenMs = computeAttemptTimeTakenMs(attempt);
    const timeTaken = timeTakenMs !== null ? Math.round(timeTakenMs / 1000) : null;
    const submittedAtMs = parseUtcMs(attempt.submitted_at);
    const reg = registrationMap ? registrationMap[attempt.student_id] : null;
    const slotNumber = reg && Number.isFinite(Number(reg.slot_number)) ? Number(reg.slot_number) : null;

    return {
      attemptId: attempt.id || null,
      studentId: attempt.student_id,
      fullName: attempt.users?.full_name || attempt.full_name || 'Student',
      marksObtained,
      totalMarks,
      percentage: Number(percentage.toFixed(2)),
      isPassed: Boolean(attempt.is_passed),
      timeTakenMs,
      timeTaken,
      submittedAtMs,
      slotNumber
    };
  });

  entries.sort((a, b) => {
    // 1. Higher marks first
    if (b.marksObtained !== a.marksObtained) {
      return b.marksObtained - a.marksObtained;
    }
    // 2. Faster completion time first (nulls last)
    const aHasTime = a.timeTakenMs !== null;
    const bHasTime = b.timeTakenMs !== null;
    if (aHasTime && bHasTime && a.timeTakenMs !== b.timeTakenMs) {
      return a.timeTakenMs - b.timeTakenMs;
    }
    if (aHasTime !== bHasTime) {
      return aHasTime ? -1 : 1;
    }
    // 3. Deterministic tie order: earlier submission, then studentId
    const aSub = a.submittedAtMs ?? Infinity;
    const bSub = b.submittedAtMs ?? Infinity;
    if (aSub !== bSub) {
      return aSub - bSub;
    }
    return String(a.studentId).localeCompare(String(b.studentId));
  });

  const totalParticipants = entries.length;
  const rankCounts = new Map();
  const marksCounts = new Map();
  let lastPosition = 1;

  // First pass: assign standard competition ranks (1, 2, 2, 4)
  const rankings = entries.map((entry, idx) => {
    let position = idx + 1;
    if (idx > 0) {
      const prev = entries[idx - 1];
      const sameMarks = entry.marksObtained === prev.marksObtained;
      const sameTime = entry.timeTakenMs === prev.timeTakenMs;
      if (sameMarks && sameTime) {
        position = lastPosition;
      }
    }
    lastPosition = position;
    rankCounts.set(position, (rankCounts.get(position) || 0) + 1);
    marksCounts.set(entry.marksObtained, (marksCounts.get(entry.marksObtained) || 0) + 1);

    return {
      ...entry,
      position,
      totalParticipants
    };
  });

  const byStudentId = {};
  const enrichedRankings = rankings.map((entry) => {
    const tiedCount = rankCounts.get(entry.position) || 1;
    const sameMarksCount = marksCounts.get(entry.marksObtained) || 1;
    const enriched = {
      ...entry,
      tiedCount,
      isTied: tiedCount > 1,
      tieBrokenByTime: sameMarksCount > 1 && tiedCount < sameMarksCount
    };
    byStudentId[entry.studentId] = enriched;
    return enriched;
  });

  return {
    totalParticipants,
    rankings: enrichedRankings,
    byStudentId
  };
}

/**
 * Public-safe competitive standings sent to students once results are published.
 * Omits emails and raw student IDs; flags the requesting student with `isCurrentUser`.
 */
function toPublicCompetitiveStandings(rankingsResult, currentStudentId) {
  if (!rankingsResult || !Array.isArray(rankingsResult.rankings)) return [];
  return rankingsResult.rankings.map((entry) => ({
    position: entry.position,
    totalParticipants: entry.totalParticipants,
    fullName: entry.fullName || 'Student',
    marksObtained: entry.marksObtained,
    totalMarks: entry.totalMarks,
    percentage: entry.percentage,
    timeTaken: entry.timeTaken ?? 0,
    timeTakenMs: entry.timeTakenMs,
    slotNumber: entry.slotNumber ?? null,
    isCurrentUser: Boolean(currentStudentId && entry.studentId === currentStudentId),
    isTied: Boolean(entry.isTied),
    tieBrokenByTime: Boolean(entry.tieBrokenByTime)
  }));
}

/**
 * Returns the requesting student's ranking summary, or null if not found.
 */
function getStudentCompetitiveStanding(rankingsResult, studentId) {
  if (!rankingsResult || !rankingsResult.byStudentId || !studentId) return null;
  const entry = rankingsResult.byStudentId[studentId];
  if (!entry) return null;
  return {
    position: entry.position,
    totalParticipants: entry.totalParticipants,
    marksObtained: entry.marksObtained,
    totalMarks: entry.totalMarks,
    percentage: entry.percentage,
    timeTaken: entry.timeTaken ?? 0,
    timeTakenMs: entry.timeTakenMs,
    slotNumber: entry.slotNumber ?? null,
    tiedCount: entry.tiedCount || 1,
    isTied: Boolean(entry.isTied),
    tieBrokenByTime: Boolean(entry.tieBrokenByTime)
  };
}

/**
 * Computes whether solutions (and for competitive quizzes, results/marks/questions/rankings)
 * should be visible to a given student for a quiz, along with slot/submission progress stats.
 *
 * For competitive quizzes with slot registrations (`quiz_registrations`), the participant
 * pool is ALL registered students across ALL slots.
 *
 * Unlock rules (for a student who HAS submitted):
 * 1. Admin released globally for the quiz (`quizzes.solutions_released === true`)
 * 2. Admin enabled specifically for this student (`quiz_permissions.solutions_enabled === true`)
 * 3. ALL assigned/registered students (across all slots for competitive quizzes) have submitted
 */
async function getQuizSolutionStatus(supabase, quizOrId, studentId, options = {}) {
  const { isAdmin = false, hasSubmitted = null } = options;

  let quiz = typeof quizOrId === 'object' && quizOrId !== null ? quizOrId : null;
  const quizId = quiz ? quiz.id : quizOrId;

  if (!quiz) {
    const { data } = await supabase
      .from('quizzes')
      .select('*')
      .eq('id', quizId)
      .single();
    quiz = data || null;
  }

  if (!quiz) {
    return {
      isCompetitive: false,
      showLeaderboard: true,
      canViewSolutions: false,
      resultsPublished: false,
      reason: 'quiz_not_found',
      solutionsReleased: false,
      studentSolutionsEnabled: false,
      allSubmitted: false,
      submittedCount: 0,
      totalSubmitted: 0,
      totalAssigned: 0,
      totalSlots: 0,
      completedSlots: 0,
      assignedStudentIds: [],
      submittedStudentIds: [],
      permissionSolutionsMap: {},
      registrationMap: {}
    };
  }

  const isCompetitive = Boolean(quiz.is_competitive);

  // Fetch quiz_permissions (handle missing solutions_enabled column gracefully)
  let permissions = [];
  let permRes = await supabase
    .from('quiz_permissions')
    .select('student_id, solutions_enabled')
    .eq('quiz_id', quizId);

  if (permRes.error && isMissingColumnError(permRes.error, 'solutions_enabled')) {
    permRes = await supabase
      .from('quiz_permissions')
      .select('student_id')
      .eq('quiz_id', quizId);
    permissions = (permRes.data || []).map((p) => ({ ...p, solutions_enabled: false }));
  } else {
    permissions = permRes.data || [];
  }

  const permissionSolutionsMap = {};
  const permissionAssignedSet = new Set();
  permissions.forEach((p) => {
    if (!p.student_id) return;
    permissionAssignedSet.add(p.student_id);
    permissionSolutionsMap[p.student_id] = Boolean(p.solutions_enabled);
  });

  // For competitive quizzes, check slot registrations across ALL slots
  const registrationMap = {};
  const registeredAssignedSet = new Set();
  const slotGroups = new Map();

  if (isCompetitive) {
    const regRes = await supabase
      .from('quiz_registrations')
      .select('student_id, slot_number, slot_start_at, slot_end_at')
      .eq('quiz_id', quizId);

    if (!regRes.error && Array.isArray(regRes.data) && regRes.data.length > 0) {
      regRes.data.forEach((reg) => {
        if (!reg || !reg.student_id) return;
        registeredAssignedSet.add(reg.student_id);
        registrationMap[reg.student_id] = reg;

        const slotNum = Number(reg.slot_number) || 1;
        if (!slotGroups.has(slotNum)) {
          slotGroups.set(slotNum, {
            slotNumber: slotNum,
            studentIds: new Set(),
            slotEndAt: reg.slot_end_at || null
          });
        }
        slotGroups.get(slotNum).studentIds.add(reg.student_id);
      });
    } else if (regRes.error && !isMissingTableError(regRes.error, 'quiz_registrations')) {
      console.error('Error fetching quiz registrations for solution status:', regRes.error);
    }
  }

  // Choose participant pool:
  // - Competitive quiz WITH slot registrations -> ALL registered students across ALL slots
  // - Otherwise -> quiz_permissions (or fallback to class-eligible students)
  const assignedSet = registeredAssignedSet.size > 0
    ? new Set(registeredAssignedSet)
    : new Set(permissionAssignedSet);

  if (assignedSet.size === 0) {
    const { data: studentsData } = await supabase
      .from('users')
      .select('id, class')
      .eq('role', 'student');
    (studentsData || [])
      .filter((s) => matchesStudentClass(quiz.class, s.class))
      .forEach((s) => {
        assignedSet.add(s.id);
      });
  }

  // Fetch attempts for this quiz (distinct student IDs who submitted/finished)
  const { data: attemptsData } = await supabase
    .from('quiz_attempts')
    .select('student_id, status')
    .eq('quiz_id', quizId);

  const submittedStudentIdsSet = new Set();
  (attemptsData || []).forEach((a) => {
    if (a && a.student_id && isFinishedAttempt(a)) {
      submittedStudentIdsSet.add(a.student_id);
    }
  });

  // Count how many assigned students have submitted
  let submittedAssignedCount = 0;
  assignedSet.forEach((sid) => {
    if (submittedStudentIdsSet.has(sid)) {
      submittedAssignedCount += 1;
    }
  });

  // Slot-level completion tracking
  const totalSlots = slotGroups.size;
  let completedSlots = 0;
  slotGroups.forEach((group) => {
    let slotSubmitted = 0;
    group.studentIds.forEach((sid) => {
      if (submittedStudentIdsSet.has(sid)) slotSubmitted += 1;
    });
    if (group.studentIds.size > 0 && slotSubmitted >= group.studentIds.size) {
      completedSlots += 1;
    }
  });

  const totalAssigned = assignedSet.size;
  const allSubmitted = totalAssigned > 0 && submittedAssignedCount >= totalAssigned;
  const solutionsReleased = Boolean(quiz.solutions_released);
  const studentSolutionsEnabled = Boolean(studentId && permissionSolutionsMap[studentId]);

  const studentHasSubmitted =
    hasSubmitted !== null ? Boolean(hasSubmitted) : Boolean(studentId && submittedStudentIdsSet.has(studentId));

  let canViewSolutions = false;
  let reason = 'locked';

  if (isAdmin) {
    canViewSolutions = true;
    reason = 'admin';
  } else if (!studentHasSubmitted) {
    canViewSolutions = false;
    reason = 'not_submitted';
  } else if (solutionsReleased) {
    canViewSolutions = true;
    reason = 'admin_released_all';
  } else if (studentSolutionsEnabled) {
    canViewSolutions = true;
    reason = 'admin_enabled_student';
  } else if (allSubmitted) {
    canViewSolutions = true;
    reason = 'all_submitted';
  }

  // For competitive quizzes, marks/results/questions/rankings stay hidden until unlocked.
  // For non-competitive quizzes, marks remain visible immediately after submission.
  const resultsPublished = isCompetitive ? canViewSolutions : true;

  return {
    isCompetitive,
    showLeaderboard: isLeaderboardEnabled(quiz),
    canViewSolutions,
    resultsPublished,
    reason,
    solutionsReleased,
    studentSolutionsEnabled,
    allSubmitted,
    submittedCount: submittedAssignedCount,
    totalSubmitted: submittedStudentIdsSet.size,
    totalAssigned,
    totalSlots,
    completedSlots,
    assignedStudentIds: Array.from(assignedSet),
    submittedStudentIds: Array.from(submittedStudentIdsSet),
    permissionSolutionsMap,
    registrationMap
  };
}

/**
 * Public-safe status object sent to student clients (omits other students' IDs).
 */
function toPublicSolutionStatus(status) {
  return {
    isCompetitive: Boolean(status.isCompetitive),
    showLeaderboard: status.showLeaderboard !== undefined ? Boolean(status.showLeaderboard) : true,
    canViewSolutions: Boolean(status.canViewSolutions),
    resultsPublished: status.resultsPublished !== undefined ? Boolean(status.resultsPublished) : Boolean(status.canViewSolutions),
    reason: status.reason,
    solutionsReleased: Boolean(status.solutionsReleased),
    studentSolutionsEnabled: Boolean(status.studentSolutionsEnabled),
    allSubmitted: Boolean(status.allSubmitted),
    submittedCount: status.submittedCount || 0,
    totalSubmitted: status.totalSubmitted || status.submittedCount || 0,
    totalAssigned: status.totalAssigned || 0,
    totalSlots: status.totalSlots || 0,
    completedSlots: status.completedSlots || 0
  };
}

/**
 * Strip solution / answer-key fields from quiz questions when a student
 * is not yet permitted to view solutions.
 */
function sanitizeQuestionsForStudent(questions, canViewSolutions) {
  if (!Array.isArray(questions)) return [];
  if (canViewSolutions) return questions;

  return questions.map((q) => {
    const {
      correct_answer,
      explanation,
      quiz_options,
      options,
      ...rest
    } = q;

    const sourceOptions = Array.isArray(quiz_options)
      ? quiz_options
      : Array.isArray(options)
        ? options
        : [];
    const isMultipleChoice = !q.question_type || q.question_type === 'multiple_choice';
    const isMultipleSelect =
      isMultipleChoice && sourceOptions.filter((o) => Boolean(o && o.is_correct)).length > 1;

    const sanitizedOptions = Array.isArray(quiz_options)
      ? quiz_options.map(({ is_correct, ...optRest }) => optRest)
      : undefined;

    const sanitizedLegacyOptions = Array.isArray(options)
      ? options.map(({ is_correct, ...optRest }) => optRest)
      : undefined;

    return {
      ...rest,
      ...(isMultipleChoice ? { is_multiple_select: isMultipleSelect } : {}),
      ...(sanitizedOptions !== undefined ? { quiz_options: sanitizedOptions } : {}),
      ...(sanitizedLegacyOptions !== undefined ? { options: sanitizedLegacyOptions } : {})
    };
  });
}

/**
 * Strip grading / answer-key fields from student_responses when solutions are locked.
 */
function sanitizeResponsesForStudent(responses, canViewSolutions) {
  if (!Array.isArray(responses)) return [];
  if (canViewSolutions) return responses;

  return responses.map((r) => {
    const {
      is_correct,
      marks_obtained,
      quiz_questions,
      quiz_options,
      ...rest
    } = r;

    let safeQuestion;
    if (quiz_questions && typeof quiz_questions === 'object') {
      const { correct_answer, explanation, ...qRest } = quiz_questions;
      safeQuestion = qRest;
    }

    let safeOption;
    if (quiz_options && typeof quiz_options === 'object') {
      const { is_correct: optIsCorrect, ...oRest } = quiz_options;
      safeOption = oRest;
    }

    return {
      ...rest,
      ...(safeQuestion !== undefined ? { quiz_questions: safeQuestion } : {}),
      ...(safeOption !== undefined ? { quiz_options: safeOption } : {})
    };
  });
}

module.exports = {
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
};
