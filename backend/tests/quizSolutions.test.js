const {
  getQuizSolutionStatus,
  sanitizeQuestionsForStudent,
  sanitizeResponsesForStudent
} = require('../utils/quizSolutions');

function createMockSupabase({ quiz, permissions = [], attempts = [], users = [], permMissingCol = false }) {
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
});
