const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { v4: uuidv4 } = require('uuid');
const supabase = require('../utils/supabase');
const { sendOtpEmail, sendPasswordResetOtpEmail, sendWelcomeEmail } = require('../utils/email');
const { createRegistrationNotification } = require('../utils/notificationHelper');
const { getAcademicYear } = require('../utils/classHelper');
const { isMissingColumnError } = require('../utils/quizSolutions');
const {
  normalizeEmail,
  isValidEmailFormat,
  escapeIlike,
  hasValidMailDomain,
  generateOtp,
  createVerificationToken,
  verifyOtpToken,
  createPasswordResetToken,
  verifyPasswordResetToken,
  markVerificationTokenUsed
} = require('../utils/emailVerification');

const router = express.Router();

const otpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many verification code requests. Please wait a few minutes and try again.' }
});

const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many registration attempts. Please wait a few minutes and try again.' }
});

const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many password reset attempts. Please wait a few minutes and try again.' }
});

// Send Email Verification OTP
router.post('/send-otp', otpLimiter, async (req, res) => {
  try {
    const { email, full_name } = req.body;
    const normalizedEmail = normalizeEmail(email);

    if (!normalizedEmail) {
      return res.status(400).json({ error: 'Email is required' });
    }

    if (!isValidEmailFormat(normalizedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }

    const domainCheck = await hasValidMailDomain(normalizedEmail);
    if (!domainCheck.valid) {
      return res.status(400).json({ error: domainCheck.reason });
    }

    // Prevent sending OTP for an already registered account (case-insensitive)
    const { data: existingUsers, error: lookupError } = await supabase
      .from('users')
      .select('id')
      .ilike('email', escapeIlike(normalizedEmail))
      .limit(1);

    if (lookupError) {
      return res.status(500).json({ error: 'Unable to verify email availability right now' });
    }

    if (existingUsers && existingUsers.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const otp = generateOtp();
    const { verificationToken, expiresInSeconds } = createVerificationToken(normalizedEmail, otp);
    const { isTestMode } = await sendOtpEmail(normalizedEmail, otp, full_name);

    res.json({
      message: isTestMode
        ? 'Verification code generated. Check the backend console for the preview link.'
        : 'Verification code sent to your email address.',
      email: normalizedEmail,
      verificationToken,
      expiresInSeconds,
      isTestMode
    });
  } catch (err) {
    console.error('Error in send-otp:', err);
    res.status(500).json({ error: 'Failed to send verification code. Please try again.' });
  }
});

// Register User (requires verified OTP)
router.post('/register', registerLimiter, async (req, res) => {
  try {
    const { email, password, full_name, class: userClass, otp, verificationToken } = req.body;
    const role = 'student'; // Force role to student for public registration
    const normalizedEmail = normalizeEmail(email);

    if (!normalizedEmail || !password || !full_name) {
      return res.status(400).json({ error: 'Email, password, and full name are required' });
    }

    if (!isValidEmailFormat(normalizedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }

    if (!otp || !verificationToken) {
      return res.status(400).json({ error: 'Please verify your email with the 6-digit OTP code before registering' });
    }

    const otpCheck = verifyOtpToken({
      verificationToken,
      email: normalizedEmail,
      otp
    });

    if (!otpCheck.ok) {
      const payload = { error: otpCheck.error };
      if (typeof otpCheck.attemptsRemaining === 'number') {
        payload.attemptsRemaining = otpCheck.attemptsRemaining;
      }
      return res.status(otpCheck.status).json(payload);
    }

    // Re-check email uniqueness case-insensitively before creating user
    const { data: existingUsers, error: lookupError } = await supabase
      .from('users')
      .select('id')
      .ilike('email', escapeIlike(normalizedEmail))
      .limit(1);

    if (lookupError) {
      return res.status(500).json({ error: 'Unable to verify email availability right now' });
    }

    if (existingUsers && existingUsers.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const sessionId = uuidv4();
    const hashedPassword = await bcrypt.hash(password, 10);
    const currentAcademicYear = getAcademicYear();

    let { data, error } = await supabase
      .from('users')
      .insert([
        {
          email: normalizedEmail,
          password_hash: hashedPassword,
          full_name: String(full_name).trim(),
          role,
          class: userClass,
          academic_year: currentAcademicYear,
          current_session_id: sessionId
        }
      ])
      .select();

    if (error && isMissingColumnError(error, 'academic_year')) {
      const retry = await supabase
        .from('users')
        .insert([
          {
            email: normalizedEmail,
            password_hash: hashedPassword,
            full_name: String(full_name).trim(),
            role,
            class: userClass,
            current_session_id: sessionId
          }
        ])
        .select();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    // Mark OTP session token as consumed so it cannot be reused
    markVerificationTokenUsed(otpCheck.jti, otpCheck.expiresAt);

    // Create JWT token
    const token = jwt.sign(
      {
        id: data[0].id,
        email: data[0].email,
        role: data[0].role,
        class: data[0].class,
        academic_year: data[0].academic_year || currentAcademicYear,
        current_session_id: sessionId
      },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    // Auto-create initial Free Trial subscription
    try {
      const start = new Date();
      const end = new Date(start);
      end.setDate(start.getDate() + 14);

      const subPayload = {
        id: uuidv4(),
        student_id: data[0].id,
        subscription_type: 'free',
        plan_name: 'Free Trial',
        start_date: start,
        end_date: end,
        is_active: true,
        subscribed_subjects: [],
        student_class: data[0].class,
        academic_year: data[0].academic_year || currentAcademicYear
      };

      const { error: subErr } = await supabase
        .from('subscriptions')
        .insert([subPayload]);

      if (subErr && (isMissingColumnError(subErr, 'student_class') || isMissingColumnError(subErr, 'academic_year'))) {
        const { student_class, academic_year, ...legacySub } = subPayload;
        await supabase.from('subscriptions').insert([legacySub]);
      }
    } catch (subErr) {
      console.error('Error creating default free trial subscription:', subErr);
    }

    // Automatically grant permissions to all existing published quizzes for the newly registered student
    try {
      const { data: publishedQuizzes } = await supabase
        .from('quizzes')
        .select('id')
        .eq('is_published', true);

      if (publishedQuizzes && publishedQuizzes.length > 0) {
        const permissionsData = publishedQuizzes.map(quiz => ({
          id: uuidv4(),
          quiz_id: quiz.id,
          student_id: data[0].id,
          granted_at: new Date()
        }));

        const { error: permError } = await supabase
          .from('quiz_permissions')
          .insert(permissionsData);

        if (permError) {
          console.error('Error automatically enabling quizzes for new student:', permError);
        }
      }
    } catch (permErr) {
      console.error('Error in automatic quiz permission assignment during registration:', permErr);
    }

    // Asynchronously dispatch the student welcome confirmation email
    try {
      sendWelcomeEmail(data[0].email, data[0].full_name)
        .catch(err => console.error('Asynchronous welcome email dispatch failed:', err));
    } catch (emailErr) {
      console.error('Error in triggering welcome email:', emailErr);
    }

    // Asynchronously trigger registration notification for admin users
    try {
      createRegistrationNotification({ fullName: data[0].full_name, email: data[0].email })
        .catch(err => console.error('Asynchronous admin registration notification failed:', err));
    } catch (notifErr) {
      console.error('Error in triggering registration notification:', notifErr);
    }

    res.status(201).json({
      message: 'User registered successfully',
      user: data[0],
      token
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Login User
router.post('/login', async (req, res) => {
  try {
    const { email, password, loginType = 'courses' } = req.body;
    const normalizedEmail = normalizeEmail(email);

    if (!normalizedEmail || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const { data, error } = await supabase
      .from('users')
      .select('*')
      .ilike('email', escapeIlike(normalizedEmail))
      .single();

    if (error || !data) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const passwordMatch = await bcrypt.compare(password, data.password_hash);

    if (!passwordMatch) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const sessionId = uuidv4();
    
    // Update current_session_id in database to invalidate other devices
    const { error: updateError } = await supabase
      .from('users')
      .update({ current_session_id: sessionId })
      .eq('id', data.id);

    if (updateError) {
      return res.status(500).json({ error: 'Failed to update session' });
    }

    const token = jwt.sign(
      {
        id: data.id,
        email: data.email,
        role: data.role,
        class: data.class,
        academic_year: data.academic_year || null,
        loginType,
        current_session_id: sessionId
      },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      message: 'Login successful',
      user: {
        id: data.id,
        email: data.email,
        full_name: data.full_name,
        role: data.role,
        class: data.class,
        academic_year: data.academic_year || null,
        loginType
      },
      token
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Forgot Password - Step 1: Send OTP to registered email
router.post('/forgot-password/send-otp', otpLimiter, async (req, res) => {
  try {
    const { email } = req.body;
    const normalizedEmail = normalizeEmail(email);

    if (!normalizedEmail) {
      return res.status(400).json({ error: 'Email is required' });
    }

    if (!isValidEmailFormat(normalizedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }

    const { data: existingUsers, error: lookupError } = await supabase
      .from('users')
      .select('id, email, full_name')
      .ilike('email', escapeIlike(normalizedEmail))
      .limit(1);

    if (lookupError) {
      return res.status(500).json({ error: 'Unable to verify account right now' });
    }

    if (!existingUsers || existingUsers.length === 0) {
      return res.status(404).json({ error: 'No account found with this email address' });
    }

    const user = existingUsers[0];
    const otp = generateOtp();
    const { verificationToken, expiresInSeconds } = createVerificationToken(normalizedEmail, otp, 'password_reset');
    const { isTestMode } = await sendPasswordResetOtpEmail(normalizedEmail, otp, user.full_name || '');

    res.json({
      message: isTestMode
        ? 'Password reset code generated. Check the backend console for the OTP or preview link.'
        : 'Password reset code sent to your email address.',
      email: normalizedEmail,
      verificationToken,
      expiresInSeconds,
      isTestMode
    });
  } catch (err) {
    console.error('Error in forgot-password/send-otp:', err);
    res.status(500).json({ error: 'Failed to send password reset code. Please try again.' });
  }
});

// Forgot Password - Step 2: Verify OTP and issue short-lived reset token
router.post('/forgot-password/verify-otp', passwordResetLimiter, async (req, res) => {
  try {
    const { email, otp, verificationToken } = req.body;
    const normalizedEmail = normalizeEmail(email);

    if (!normalizedEmail || !otp || !verificationToken) {
      return res.status(400).json({ error: 'Email, OTP code, and verification session are required' });
    }

    if (!isValidEmailFormat(normalizedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }

    const otpCheck = verifyOtpToken({
      verificationToken,
      email: normalizedEmail,
      otp,
      purpose: 'password_reset'
    });

    if (!otpCheck.ok) {
      const payload = { error: otpCheck.error };
      if (typeof otpCheck.attemptsRemaining === 'number') {
        payload.attemptsRemaining = otpCheck.attemptsRemaining;
      }
      return res.status(otpCheck.status).json(payload);
    }

    const { data: existingUsers, error: lookupError } = await supabase
      .from('users')
      .select('id, email')
      .ilike('email', escapeIlike(normalizedEmail))
      .limit(1);

    if (lookupError) {
      return res.status(500).json({ error: 'Unable to verify account right now' });
    }

    if (!existingUsers || existingUsers.length === 0) {
      return res.status(404).json({ error: 'No account found with this email address' });
    }

    // Consume OTP token so it cannot be reused
    markVerificationTokenUsed(otpCheck.jti, otpCheck.expiresAt);

    const { resetToken, expiresInSeconds } = createPasswordResetToken(normalizedEmail, existingUsers[0].id);

    res.json({
      message: 'Verification successful. Please enter your new password.',
      email: normalizedEmail,
      resetToken,
      expiresInSeconds
    });
  } catch (err) {
    console.error('Error in forgot-password/verify-otp:', err);
    res.status(500).json({ error: 'Failed to verify OTP. Please try again.' });
  }
});

// Forgot Password - Step 3: Set new password using verified reset token
router.post('/forgot-password/reset', passwordResetLimiter, async (req, res) => {
  try {
    const { email, resetToken, newPassword } = req.body;
    const normalizedEmail = normalizeEmail(email);

    if (!normalizedEmail || !resetToken || !newPassword) {
      return res.status(400).json({ error: 'Email, reset session, and new password are required' });
    }

    if (!isValidEmailFormat(normalizedEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }

    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long' });
    }

    const tokenCheck = verifyPasswordResetToken({
      resetToken,
      email: normalizedEmail
    });

    if (!tokenCheck.ok) {
      return res.status(tokenCheck.status).json({ error: tokenCheck.error });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    const { data: updatedUsers, error: updateError } = await supabase
      .from('users')
      .update({
        password_hash: hashedPassword,
        current_session_id: uuidv4(),
        updated_at: new Date().toISOString()
      })
      .eq('id', tokenCheck.userId)
      .ilike('email', escapeIlike(normalizedEmail))
      .select('id');

    if (updateError) {
      return res.status(500).json({ error: 'Failed to update password. Please try again.' });
    }

    if (!updatedUsers || updatedUsers.length === 0) {
      return res.status(404).json({ error: 'Account not found' });
    }

    // Consume reset token so it cannot be reused
    markVerificationTokenUsed(tokenCheck.jti, tokenCheck.expiresAt);

    res.json({
      message: 'Password reset successfully. You can now log in with your new password.'
    });
  } catch (err) {
    console.error('Error in forgot-password/reset:', err);
    res.status(500).json({ error: 'Failed to reset password. Please try again.' });
  }
});

// Get User Profile
router.get('/profile', async (req, res) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
      return res.status(401).json({ error: 'Token required' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', decoded.id)
      .single();

    if (error) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Enforce concurrent login check for students
    if (data.role === 'student' && data.current_session_id !== decoded.current_session_id) {
      return res.status(401).json({ error: 'Session invalidated. Logged in from another device.' });
    }

    res.json({
      ...data,
      loginType: decoded.loginType || 'courses'
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get all users (Admin only)
router.get('/users', async (req, res) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.status(401).json({ error: 'Token required' });
    
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });

    let { data, error } = await supabase
      .from('users')
      .select('id, full_name, email, role, class, academic_year, class_updated_at')
      .order('created_at', { ascending: false });

    if (error && (isMissingColumnError(error, 'academic_year') || isMissingColumnError(error, 'class_updated_at'))) {
      const retry = await supabase
        .from('users')
        .select('id, full_name, email, role, class')
        .order('created_at', { ascending: false });
      data = retry.data;
      error = retry.error;
    }

    if (error) throw error;
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update user role (Admin only)
router.put('/users/:id/role', async (req, res) => {
  try {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.status(401).json({ error: 'Token required' });
    
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });

    const { role } = req.body;
    if (!['student', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    const { data, error } = await supabase
      .from('users')
      .update({ role })
      .eq('id', req.params.id)
      .select('id, full_name, email, role');

    if (error) throw error;
    res.json(data[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
