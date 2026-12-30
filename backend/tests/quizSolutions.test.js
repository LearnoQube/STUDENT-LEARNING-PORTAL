const {
  getQuizSolutionStatus,
  toPublicSolutionStatus,
  isLeaderboardEnabled,
  sanitizeQuestionsForStudent,
  sanitizeResponsesForStudent,
  computeAttemptTimeTakenMs,
  computeAttemptTimeTakenSeconds,
  computeCompetitiveRankings,
  toPublicCompetitiveStandings,
  getStudentCompetitiveStanding
} = require('../utils/quizSolutions');

function createMockSupabase({ quiz, permissions = [], registrations = [], attempts = [], users = [], permMissingCol = false, regMissingTable = false }) {
  return {
    from(table) {
      let selectedCols = '*';
      let filters = {};
      const builder = {
        select(cols) {
          selectedCols = cols || '*';
          return builder;
        },
        eq(col, val) {
          filters[col] = val;
          return builder;
        },
        async single() {
          if (table === 'quizzes') {
            return { data: quiz, error: null };
          }
          return { data: null, error: null };
        },
        then(resolve, reject) {
          if (table === 'quiz_permissions') {
            if (permMissingCol && selectedCols.includes('solutions_enabled')) {
              return Promise.resolve({
                data: null,
                error: { code: '42703', message: 'column quiz_permissions.solutions_enabled does not exist' }
              }).then(resolve, reject);
            }
            const filtered = permissions.filter((p) => !filters.quiz_id || p.quiz_id === filters.quiz_id);
            return Promise.resolve({ data: filtered, error: null }).then(resolve, reject);
          }
          if (table === 'quiz_registrations') {
            if (regMissingTable) {
              return Promise.resolve({
                data: null,
                error: { code: 'PGRST205', message: "Could not find the table 'public.quiz_registrations' in the schema cache" }
              }).then(resolve, reject);
            }
            const filtered = registrations.filter((r) => !filters.quiz_id || r.quiz_id === filters.quiz_id);
            return Promise.resolve({ data: filtered, error: null }).then(resolve, reject);
          }
          if (table === 'quiz_attempts') {
            const filtered = attempts.filter((a) => !filters.quiz_id || a.quiz_id === filters.quiz_id);
            return Promise.resolve({ data: filtered, error: null }).then(resolve, reject);
          }
          if (table === 'users') {
            const filtered = users.filter((u) => !filters.role || u.role === filters.role);
            return Promise.resolve({ data: filtered, error: null }).then(resolve, reject);
          }
          return Promise.resolve({ data: [], error: null }).then(resolve, reject);
        }
      };
      return builder;
    }
  };
}

describe('quizSolutions helper', () => {
  test('locks solutions until ALL assigned students submit', async () => {
    const supabase = createMockSupabase({
      quiz: { id: 'q1', class: 'All Classes', solutions_released: false },
      permissions: [
        { quiz_id: 'q1', student_id: 's1', solutions_enabled: false },
        { quiz_id: 'q1', student_id: 's2', solutions_enabled: false }
      ],
      attempts: [{ quiz_id: 'q1', student_id: 's1' }]
    });

    const s1Status = await getQuizSolutionStatus(supabase, 'q1', 's1');
    expect(s1Status.canViewSolutions).toBe(false);
    expect(s1Status.reason).toBe('locked');
    expect(s1Status.submittedCount).toBe(1);
    expect(s1Status.totalAssigned).toBe(2);
    expect(s1Status.allSubmitted).toBe(false);
  });

  test('unlocks solutions automatically when ALL assigned students have submitted', async () => {
    const supabase = createMockSupabase({
      quiz: { id: 'q1', class: 'All Classes', solutions_released: false },
      permissions: [
        { quiz_id: 'q1', student_id: 's1', solutions_enabled: false },
        { quiz_id: 'q1', student_id: 's2', solutions_enabled: false }
      ],
      attempts: [
        { quiz_id: 'q1', student_id: 's1' },
        { quiz_id: 'q1', student_id: 's2' }
      ]
    });

    const s1Status = await getQuizSolutionStatus(supabase, 'q1', 's1');
    expect(s1Status.canViewSolutions).toBe(true);
    expect(s1Status.reason).toBe('all_submitted');
    expect(s1Status.allSubmitted).toBe(true);
  });

  test('allows admin to enable solutions for ONE specific student who submitted', async () => {
    const supabase = createMockSupabase({
      quiz: { id: 'q1', class: 'All Classes', solutions_released: false },
      permissions: [
        { quiz_id: 'q1', student_id: 's1', solutions_enabled: true },
        { quiz_id: 'q1', student_id: 's2', solutions_enabled: false },
        { quiz_id: 'q1', student_id: 's3', solutions_enabled: true }
      ],
      attempts: [
        { quiz_id: 'q1', student_id: 's1' },
        { quiz_id: 'q1', student_id: 's2' }
      ]
    });

    const s1Status = await getQuizSolutionStatus(supabase, 'q1', 's1');
    expect(s1Status.canViewSolutions).toBe(true);
    expect(s1Status.reason).toBe('admin_enabled_student');

    const s2Status = await getQuizSolutionStatus(supabase, 'q1', 's2');
    expect(s2Status.canViewSolutions).toBe(false);

    // Student who has NOT submitted still cannot see solutions even if enabled
    const s3Status = await getQuizSolutionStatus(supabase, 'q1', 's3');
    expect(s3Status.canViewSolutions).toBe(false);
    expect(s3Status.reason).toBe('not_submitted');
  });

  test('allows admin global release for everyone who submitted', async () => {
    const supabase = createMockSupabase({
      quiz: { id: 'q1', class: 'All Classes', solutions_released: true },
      permissions: [
        { quiz_id: 'q1', student_id: 's1', solutions_enabled: false },
        { quiz_id: 'q1', student_id: 's2', solutions_enabled: false }
      ],
      attempts: [{ quiz_id: 'q1', student_id: 's1' }]
    });

    const s1Status = await getQuizSolutionStatus(supabase, 'q1', 's1');
    expect(s1Status.canViewSolutions).toBe(true);
    expect(s1Status.reason).toBe('admin_released_all');

    const s2Status = await getQuizSolutionStatus(supabase, 'q1', 's2');
    expect(s2Status.canViewSolutions).toBe(false);
    expect(s2Status.reason).toBe('not_submitted');
  });

  test('gracefully falls back when solutions_enabled column is missing', async () => {
    const supabase = createMockSupabase({
      quiz: { id: 'q1', class: 'All Classes', solutions_released: false },
      permissions: [
        { quiz_id: 'q1', student_id: 's1' },
        { quiz_id: 'q1', student_id: 's2' }
      ],
      attempts: [{ quiz_id: 'q1', student_id: 's1' }],
      permMissingCol: true
    });

    const s1Status = await getQuizSolutionStatus(supabase, 'q1', 's1');
    expect(s1Status.canViewSolutions).toBe(false);
    expect(s1Status.submittedCount).toBe(1);
    expect(s1Status.totalAssigned).toBe(2);
  });

  test('sanitizes questions and responses when locked and preserves them when unlocked', () => {
    const questions = [
      {
        id: 'qq1',
        question_text: '2+2?',
        correct_answer: 'B',
        explanation: 'Two plus two equals four.',
        quiz_options: [
          { id: 'o1', option_text: '3', is_correct: false },
          { id: 'o2', option_text: '4', is_correct: true }
        ]
      }
    ];
    const responses = [
      {
        id: 'r1',
        question_id: 'qq1',
        selected_option_id: 'o2',
        is_correct: true,
        marks_obtained: 1,
        quiz_questions: { id: 'qq1', correct_answer: 'B', explanation: 'Two plus two equals four.' },
        quiz_options: { id: 'o2', is_correct: true, option_text: '4' }
      }
    ];

    const lockedQs = sanitizeQuestionsForStudent(questions, false);
    expect(lockedQs[0].correct_answer).toBeUndefined();
    expect(lockedQs[0].explanation).toBeUndefined();
    expect(lockedQs[0].quiz_options[1].is_correct).toBeUndefined();

    const lockedRs = sanitizeResponsesForStudent(responses, false);
    expect(lockedRs[0].is_correct).toBeUndefined();
    expect(lockedRs[0].marks_obtained).toBeUndefined();
    expect(lockedRs[0].quiz_questions.correct_answer).toBeUndefined();
    expect(lockedRs[0].quiz_questions.explanation).toBeUndefined();
    expect(lockedRs[0].quiz_options.is_correct).toBeUndefined();

    const unlockedQs = sanitizeQuestionsForStudent(questions, true);
    expect(unlockedQs[0].explanation).toBe('Two plus two equals four.');
    expect(unlockedQs[0].quiz_options[1].is_correct).toBe(true);
  });

  test('preserves is_multiple_select flag when solutions are locked without leaking answer key', () => {
    const questions = [
      {
        id: 'qq-multi',
        question_type: 'multiple_choice',
        question_text: 'Select prime numbers',
        correct_answer: 'A, C',
        explanation: '2 and 5 are prime.',
        quiz_options: [
          { id: 'o1', option_text: '2', is_correct: true },
          { id: 'o2', option_text: '4', is_correct: false },
          { id: 'o3', option_text: '5', is_correct: true }
        ]
      },
      {
        id: 'qq-single',
        question_type: 'multiple_choice',
        question_text: '2+2?',
        correct_answer: 'B',
        quiz_options: [
          { id: 'o4', option_text: '3', is_correct: false },
          { id: 'o5', option_text: '4', is_correct: true }
        ]
      },
      {
        id: 'qq-legacy',
        question_type: 'multiple_choice',
        question_text: 'Select vowels',
        options: [
          { id: 'o6', option_text: 'A', is_correct: true },
          { id: 'o7', option_text: 'B', is_correct: false },
          { id: 'o8', option_text: 'E', is_correct: true }
        ]
      },
      {
        id: 'qq-short',
        question_type: 'short_answer',
        question_text: 'Capital of France?',
        correct_answer: 'Paris'
      }
    ];

    const lockedQs = sanitizeQuestionsForStudent(questions, false);

    expect(lockedQs[0].is_multiple_select).toBe(true);
    expect(lockedQs[0].correct_answer).toBeUndefined();
    expect(lockedQs[0].explanation).toBeUndefined();
    lockedQs[0].quiz_options.forEach((opt) => {
      expect(opt.is_correct).toBeUndefined();
    });

    expect(lockedQs[1].is_multiple_select).toBe(false);
    lockedQs[1].quiz_options.forEach((opt) => {
      expect(opt.is_correct).toBeUndefined();
    });

    expect(lockedQs[2].is_multiple_select).toBe(true);
    lockedQs[2].options.forEach((opt) => {
      expect(opt.is_correct).toBeUndefined();
    });

    expect(lockedQs[3].is_multiple_select).toBeUndefined();
  });

  test('competitive quiz locks results until ALL students in ALL slots finish', async () => {
    const baseQuiz = { id: 'cq1', class: 'All Classes', is_competitive: true, solutions_released: false };
    const registrations = [
      { quiz_id: 'cq1', student_id: 's1', slot_number: 1, slot_end_at: '2026-12-30T12:00:00Z' },
      { quiz_id: 'cq1', student_id: 's2', slot_number: 1, slot_end_at: '2026-12-30T12:00:00Z' },
      { quiz_id: 'cq1', student_id: 's3', slot_number: 2, slot_end_at: '2026-12-30T13:15:00Z' }
    ];
    // Extra student in quiz_permissions who did NOT register should NOT block results
    const permissions = [
      { quiz_id: 'cq1', student_id: 's1', solutions_enabled: false },
      { quiz_id: 'cq1', student_id: 's2', solutions_enabled: false },
      { quiz_id: 'cq1', student_id: 's3', solutions_enabled: false },
      { quiz_id: 'cq1', student_id: 'unregistered-student', solutions_enabled: false }
    ];

    // Slot 1 finished, Slot 2 NOT finished -> still locked
    const sbPartial = createMockSupabase({
      quiz: baseQuiz,
      permissions,
      registrations,
      attempts: [
        { quiz_id: 'cq1', student_id: 's1', status: 'graded' },
        { quiz_id: 'cq1', student_id: 's2', status: 'graded' }
      ]
    });
    const partialStatus = await getQuizSolutionStatus(sbPartial, baseQuiz, 's1', { hasSubmitted: true });
    expect(partialStatus.isCompetitive).toBe(true);
    expect(partialStatus.resultsPublished).toBe(false);
    expect(partialStatus.canViewSolutions).toBe(false);
    expect(partialStatus.allSubmitted).toBe(false);
    expect(partialStatus.submittedCount).toBe(2);
    expect(partialStatus.totalAssigned).toBe(3);
    expect(partialStatus.totalSlots).toBe(2);
    expect(partialStatus.completedSlots).toBe(1);

    // All students in all slots finished -> unlocked immediately (ignores unregistered student)
    const sbAllDone = createMockSupabase({
      quiz: baseQuiz,
      permissions,
      registrations,
      attempts: [
        { quiz_id: 'cq1', student_id: 's1', status: 'graded' },
        { quiz_id: 'cq1', student_id: 's2', status: 'graded' },
        { quiz_id: 'cq1', student_id: 's3', status: 'graded' }
      ]
    });
    const doneStatus = await getQuizSolutionStatus(sbAllDone, baseQuiz, 's1', { hasSubmitted: true });
    expect(doneStatus.resultsPublished).toBe(true);
    expect(doneStatus.canViewSolutions).toBe(true);
    expect(doneStatus.allSubmitted).toBe(true);
    expect(doneStatus.completedSlots).toBe(2);
    expect(doneStatus.totalSlots).toBe(2);

    const pub = toPublicSolutionStatus(doneStatus);
    expect(pub.resultsPublished).toBe(true);
    expect(pub.totalSlots).toBe(2);
    expect(pub.completedSlots).toBe(2);
  });

  test('non-competitive quiz keeps resultsPublished true even when solutions are locked', async () => {
    const supabase = createMockSupabase({
      quiz: { id: 'q1', class: 'All Classes', is_competitive: false, solutions_released: false },
      permissions: [
        { quiz_id: 'q1', student_id: 's1', solutions_enabled: false },
        { quiz_id: 'q1', student_id: 's2', solutions_enabled: false }
      ],
      attempts: [{ quiz_id: 'q1', student_id: 's1', status: 'graded' }]
    });

    const status = await getQuizSolutionStatus(supabase, 'q1', 's1', { hasSubmitted: true });
    expect(status.isCompetitive).toBe(false);
    expect(status.canViewSolutions).toBe(false);
    expect(status.resultsPublished).toBe(true);
  });

  test('computeAttemptTimeTakenMs handles UTC normalization, skew clamp, and missing values', () => {
    expect(
      computeAttemptTimeTakenMs({
        started_at: '2026-12-30T11:00:00',
        submitted_at: '2026-12-30T11:05:30.500Z'
      })
    ).toBe(330500);
    expect(
      computeAttemptTimeTakenSeconds({
        started_at: '2026-12-30T11:00:00Z',
        submitted_at: '2026-12-30T11:05:30.600Z'
      })
    ).toBe(331);
    // Negative skew clamps to 0
    expect(
      computeAttemptTimeTakenMs({
        started_at: '2026-12-30T12:00:00Z',
        submitted_at: '2026-12-30T11:59:55Z'
      })
    ).toBe(0);
    // Missing timestamps -> null ms / 0 seconds
    expect(computeAttemptTimeTakenMs({ started_at: null, submitted_at: '2026-12-30T11:00:00Z' })).toBeNull();
    expect(computeAttemptTimeTakenSeconds({})).toBe(0);
  });

  test('computeCompetitiveRankings orders by marks DESC, then time taken ASC, with competition ties', () => {
    const attempts = [
      {
        id: 'a1',
        student_id: 's-alice',
        users: { full_name: 'Alice', email: 'alice@example.com' },
        marks_obtained: 18,
        total_marks: 20,
        percentage: 90,
        started_at: '2026-12-30T11:00:00.000Z',
        submitted_at: '2026-12-30T11:10:00.800Z', // 600.8s (slower than Bob!)
        status: 'graded'
      },
      {
        id: 'a2',
        student_id: 's-bob',
        users: { full_name: 'Bob', email: 'bob@example.com' },
        marks_obtained: 18,
        total_marks: 20,
        percentage: 90,
        started_at: '2026-12-30T12:15:00.000Z',
        submitted_at: '2026-12-30T12:25:00.200Z', // 600.2s (faster -> Rank 2!)
        status: 'graded'
      },
      {
        id: 'a3',
        student_id: 's-carol',
        users: { full_name: 'Carol', email: 'carol@example.com' },
        marks_obtained: 20,
        total_marks: 20,
        percentage: 100,
        started_at: '2026-12-30T11:00:00.000Z',
        submitted_at: '2026-12-30T11:45:00.000Z', // 2700s (highest marks -> Rank 1!)
        status: 'graded'
      },
      {
        id: 'a4',
        student_id: 's-dave',
        users: { full_name: 'Dave', email: 'dave@example.com' },
        marks_obtained: 15,
        total_marks: 20,
        percentage: 75,
        started_at: '2026-12-30T11:00:00.000Z',
        submitted_at: '2026-12-30T11:08:00.000Z', // 480s
        status: 'graded'
      },
      {
        id: 'a5',
        student_id: 's-eve',
        users: { full_name: 'Eve', email: 'eve@example.com' },
        marks_obtained: 15,
        total_marks: 20,
        percentage: 75,
        started_at: '2026-12-30T11:00:00.000Z',
        submitted_at: '2026-12-30T11:08:00.000Z', // exact tie with Dave -> both Rank 4
        status: 'graded'
      },
      {
        id: 'a6',
        student_id: 's-frank',
        users: { full_name: 'Frank', email: 'frank@example.com' },
        marks_obtained: 12,
        total_marks: 20,
        percentage: 60,
        started_at: '2026-12-30T11:00:00.000Z',
        submitted_at: '2026-12-30T11:05:00.000Z',
        status: 'graded'
      }
    ];

    const regMap = {
      's-alice': { slot_number: 1 },
      's-bob': { slot_number: 2 },
      's-carol': { slot_number: 1 }
    };

    const result = computeCompetitiveRankings(attempts, { registrationMap: regMap });
    expect(result.totalParticipants).toBe(6);

    // Carol: 20 marks -> #1
    expect(result.byStudentId['s-carol'].position).toBe(1);
    expect(result.byStudentId['s-carol'].slotNumber).toBe(1);

    // Bob vs Alice: both 18 marks, Bob took 600.2s vs Alice 600.8s -> Bob #2, Alice #3
    expect(result.byStudentId['s-bob'].position).toBe(2);
    expect(result.byStudentId['s-bob'].tieBrokenByTime).toBe(true);
    expect(result.byStudentId['s-bob'].slotNumber).toBe(2);
    expect(result.byStudentId['s-alice'].position).toBe(3);
    expect(result.byStudentId['s-alice'].tieBrokenByTime).toBe(true);

    // Dave & Eve: both 15 marks & 480s -> both #4 (tied)
    expect(result.byStudentId['s-dave'].position).toBe(4);
    expect(result.byStudentId['s-dave'].isTied).toBe(true);
    expect(result.byStudentId['s-dave'].tiedCount).toBe(2);
    expect(result.byStudentId['s-eve'].position).toBe(4);
    expect(result.byStudentId['s-eve'].isTied).toBe(true);

    // Frank: 12 marks -> #6 (competition ranking skips #5)
    expect(result.byStudentId['s-frank'].position).toBe(6);

    // Public standings omit emails and raw student IDs
    const pub = toPublicCompetitiveStandings(result, 's-bob');
    expect(pub).toHaveLength(6);
    expect(pub[1].fullName).toBe('Bob');
    expect(pub[1].isCurrentUser).toBe(true);
    expect(pub[0].isCurrentUser).toBe(false);
    expect(pub[1].email).toBeUndefined();
    expect(pub[1].studentId).toBeUndefined();

    const bobStanding = getStudentCompetitiveStanding(result, 's-bob');
    expect(bobStanding.position).toBe(2);
    expect(bobStanding.totalParticipants).toBe(6);
  });

  test('computeCompetitiveRankings handles duplicate attempts and null times cleanly', () => {
    const attempts = [
      {
        id: 'old-a1',
        student_id: 's1',
        marks_obtained: 20,
        total_marks: 20,
        started_at: '2026-12-30T11:00:00Z',
        submitted_at: '2026-12-30T11:05:00Z',
        status: 'graded'
      },
      {
        id: 'new-a1',
        student_id: 's1',
        marks_obtained: 10,
        total_marks: 20,
        started_at: null,
        submitted_at: '2026-12-30T11:20:00Z',
        status: 'graded'
      },
      {
        id: 'a2',
        student_id: 's2',
        marks_obtained: 10,
        total_marks: 20,
        started_at: '2026-12-30T11:00:00Z',
        submitted_at: '2026-12-30T11:12:00Z',
        status: 'graded'
      }
    ];

    const result = computeCompetitiveRankings(attempts);
    expect(result.totalParticipants).toBe(2);
    // s1 uses latest attempt (10 marks, null time), s2 has 10 marks with valid time -> s2 ranks #1
    expect(result.byStudentId['s2'].position).toBe(1);
    expect(result.byStudentId['s1'].position).toBe(2);
  });

  test('isLeaderboardEnabled defaults to true and respects explicit false', () => {
    expect(isLeaderboardEnabled(null)).toBe(true);
    expect(isLeaderboardEnabled({})).toBe(true);
    expect(isLeaderboardEnabled({ show_leaderboard: null })).toBe(true);
    expect(isLeaderboardEnabled({ show_leaderboard: true })).toBe(true);
    expect(isLeaderboardEnabled({ show_leaderboard: false })).toBe(false);
  });

  test('getQuizSolutionStatus and toPublicSolutionStatus expose showLeaderboard flag', async () => {
    const supabase = createMockSupabase({
      quiz: { id: 'q-lb-off', is_competitive: false, show_leaderboard: false, class: 'All Classes' },
      users: [{ id: 's1', role: 'student', class: 'Class 10' }],
      attempts: [{ quiz_id: 'q-lb-off', student_id: 's1', status: 'graded' }]
    });

    const status = await getQuizSolutionStatus(supabase, 'q-lb-off', 's1');
    expect(status.showLeaderboard).toBe(false);
    expect(toPublicSolutionStatus(status).showLeaderboard).toBe(false);
  });
});
