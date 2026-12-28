const { matchesStudentClass } = require('./classHelper');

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

/**
 * Computes whether solutions (and correct answers/explanations) should be visible
 * to a given student for a quiz, along with submission progress stats.
 *
 * Unlock rules (for a student who HAS submitted):
 * 1. Admin released solutions globally for the quiz (`quizzes.solutions_released === true`)
 * 2. Admin enabled solutions specifically for this student (`quiz_permissions.solutions_enabled === true`)
 * 3. ALL assigned students for this quiz have submitted an attempt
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
      canViewSolutions: false,
      reason: 'quiz_not_found',
      solutionsReleased: false,
      studentSolutionsEnabled: false,
      allSubmitted: false,
      submittedCount: 0,
      totalAssigned: 0,
      assignedStudentIds: [],
      submittedStudentIds: [],
      permissionSolutionsMap: {}
    };
  }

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
  const assignedSet = new Set();
  permissions.forEach((p) => {
    if (!p.student_id) return;
    assignedSet.add(p.student_id);
    permissionSolutionsMap[p.student_id] = Boolean(p.solutions_enabled);
  });

  // Fallback: if no explicit quiz_permissions rows exist, use class-eligible students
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

  // Fetch attempts for this quiz (distinct student IDs who submitted)
  const { data: attemptsData } = await supabase
    .from('quiz_attempts')
    .select('student_id')
    .eq('quiz_id', quizId);

  const submittedStudentIdsSet = new Set();
  (attemptsData || []).forEach((a) => {
    if (a.student_id) submittedStudentIdsSet.add(a.student_id);
  });

  // Count how many assigned students have submitted
  let submittedAssignedCount = 0;
  assignedSet.forEach((sid) => {
    if (submittedStudentIdsSet.has(sid)) {
      submittedAssignedCount += 1;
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

  return {
    canViewSolutions,
    reason,
    solutionsReleased,
    studentSolutionsEnabled,
    allSubmitted,
    submittedCount: submittedAssignedCount,
    totalAssigned,
    assignedStudentIds: Array.from(assignedSet),
    submittedStudentIds: Array.from(submittedStudentIdsSet),
    permissionSolutionsMap
  };
}

/**
 * Public-safe status object sent to student clients (omits other students' IDs).
 */
function toPublicSolutionStatus(status) {
  return {
    canViewSolutions: Boolean(status.canViewSolutions),
    reason: status.reason,
    solutionsReleased: Boolean(status.solutionsReleased),
    studentSolutionsEnabled: Boolean(status.studentSolutionsEnabled),
    allSubmitted: Boolean(status.allSubmitted),
    submittedCount: status.submittedCount || 0,
    totalAssigned: status.totalAssigned || 0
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
  getQuizSolutionStatus,
  toPublicSolutionStatus,
  sanitizeQuestionsForStudent,
  sanitizeResponsesForStudent
};
