const express = require('express');
const supabase = require('../utils/supabase');
const { authenticateToken, authorizeRole } = require('../middleware/auth');
const { getQuizSolutionStatus } = require('../utils/quizSolutions');

const router = express.Router();

// Filter out unpublished competitive quiz attempts so marks are never leaked early
const filterPublishedLeaderboardAttempts = async (attempts = []) => {
  const competitiveQuizIds = Array.from(
    new Set(
      (attempts || [])
        .filter((a) => a.quizzes?.is_competitive && a.quiz_id)
        .map((a) => a.quiz_id)
    )
  );
  if (competitiveQuizIds.length === 0) return attempts || [];

  const publishedMap = {};
  await Promise.all(
    competitiveQuizIds.map(async (quizId) => {
      const status = await getQuizSolutionStatus(supabase, quizId, null, { isAdmin: false, hasSubmitted: true });
      publishedMap[quizId] = Boolean(status.solutionsReleased || status.allSubmitted);
    })
  );

  return (attempts || []).filter((a) => {
    if (!a.quizzes?.is_competitive) return true;
    return Boolean(publishedMap[a.quiz_id]);
  });
};

// Get Leaderboard (Admin Only — students see only individual quiz ranks inside each quiz)
router.get('/', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    // Query to get student rankings based on quiz performance
    const { data: rawData, error } = await supabase
      .from('quiz_attempts')
      .select('quiz_id, student_id, users(full_name, email), quizzes:quiz_id(is_competitive), total_marks, marks_obtained, percentage')
      .eq('status', 'graded')
      .order('marks_obtained', { ascending: false });

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    const data = await filterPublishedLeaderboardAttempts(rawData || []);

    // Aggregate results by student
    const leaderboard = {};
    data.forEach(attempt => {
      const studentId = attempt.student_id;
      if (!leaderboard[studentId]) {
        leaderboard[studentId] = {
          student_id: studentId,
          full_name: attempt.users?.full_name,
          email: attempt.users?.email,
          totalMarks: 0,
          totalQuestionsMarks: 0,
          quizzesCompleted: 0,
          averagePercentage: 0
        };
      }
      leaderboard[studentId].totalMarks += attempt.marks_obtained || 0;
      leaderboard[studentId].totalQuestionsMarks += attempt.total_marks || 0;
      leaderboard[studentId].quizzesCompleted += 1;
    });

    // Calculate average percentage and rank
    const leaderboardArray = Object.values(leaderboard)
      .map(std => ({
        ...std,
        averagePercentage: std.totalQuestionsMarks > 0 
          ? ((std.totalMarks / std.totalQuestionsMarks) * 100).toFixed(2)
          : 0
      }))
      .sort((a, b) => b.averagePercentage - a.averagePercentage)
      .map((std, idx) => ({
        ...std,
        rank: idx + 1
      }));

    res.json(leaderboardArray);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get Student's Rank (Admin Only — students see only individual quiz ranks inside each quiz)
router.get('/student/:studentId', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const { data: rawData, error } = await supabase
      .from('quiz_attempts')
      .select('quiz_id, student_id, users(full_name, email), quizzes:quiz_id(is_competitive), total_marks, marks_obtained, percentage')
      .eq('student_id', req.params.studentId)
      .eq('status', 'graded');

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    const data = await filterPublishedLeaderboardAttempts(rawData || []);

    let totalMarks = 0;
    let totalQuestionsMarks = 0;
    let quizzesCompleted = 0;

    data.forEach(attempt => {
      totalMarks += attempt.marks_obtained || 0;
      totalQuestionsMarks += attempt.total_marks || 0;
      quizzesCompleted += 1;
    });

    const averagePercentage = totalQuestionsMarks > 0
      ? ((totalMarks / totalQuestionsMarks) * 100).toFixed(2)
      : 0;

    res.json({
      student_id: req.params.studentId,
      full_name: data[0]?.users?.full_name || 'Unknown',
      email: data[0]?.users?.email || 'Unknown',
      totalMarks,
      quizzesCompleted,
      averagePercentage
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
