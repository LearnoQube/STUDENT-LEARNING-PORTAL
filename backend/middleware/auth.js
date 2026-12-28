const jwt = require('jsonwebtoken');
const supabase = require('../utils/supabase');
const { isMissingColumnError } = require('../utils/quizSolutions');

const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, process.env.JWT_SECRET, async (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token' });
    }

    // Enforce concurrent login check and load fresh class/academic_year for students
    if (user && user.role === 'student') {
      try {
        let { data, error } = await supabase
          .from('users')
          .select('current_session_id, class, academic_year')
          .eq('id', user.id)
          .single();

        if (error && isMissingColumnError(error, 'academic_year')) {
          const fallback = await supabase
            .from('users')
            .select('current_session_id, class')
            .eq('id', user.id)
            .single();
          data = fallback.data;
          error = fallback.error;
        }

        if (error || !data || data.current_session_id !== user.current_session_id) {
          return res.status(401).json({ error: 'Session invalidated. Logged in from another device.' });
        }

        req.user = {
          ...user,
          class: data.class !== undefined ? data.class : user.class,
          academic_year: data.academic_year !== undefined ? data.academic_year : (user.academic_year || null)
        };
        return next();
      } catch (dbErr) {
        console.error('Session verification error:', dbErr);
        return res.status(500).json({ error: 'Internal server error during session verification' });
      }
    }

    req.user = user;
    next();
  });
};

const authorizeRole = (allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Access denied' });
    }
    next();
  };
};

module.exports = { authenticateToken, authorizeRole };
