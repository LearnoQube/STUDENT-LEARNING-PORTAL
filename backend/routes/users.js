const express = require('express');
const { v4: uuidv4 } = require('uuid');
const supabase = require('../utils/supabase');
const { authenticateToken, authorizeRole } = require('../middleware/auth');
const {
  STUDENT_CLASS_OPTIONS,
  getAcademicYear,
  getNextAcademicYear,
  canonicalizeStudentClass,
  getNextClass
} = require('../utils/classHelper');
const { isMissingColumnError } = require('../utils/quizSolutions');
const fs = require('fs');
const path = require('path');

const router = express.Router();

/**
 * Updates a student's class/academic year, optionally archives active subscriptions
 * and inserts a fresh closed reset record (requiring a new subscription for the new class),
 * and posts a student notification.
 */
async function promoteStudentRecord(student, newClass, academicYear, resetSubscription = true) {
  const nowIso = new Date().toISOString();
  const previousClass = student.class || null;
  const targetYear = academicYear || getNextAcademicYear(student.academic_year) || getAcademicYear();

  // 1. Update user's class (with fallback if new columns aren't migrated yet)
  const updatePayload = {
    class: newClass,
    academic_year: targetYear,
    class_updated_at: nowIso,
    updated_at: nowIso
  };

  let { data: updatedUser, error: userUpdateErr } = await supabase
    .from('users')
    .update(updatePayload)
    .eq('id', student.id)
    .select('id, full_name, email, role, class, academic_year, class_updated_at')
    .single();

  if (userUpdateErr && (isMissingColumnError(userUpdateErr, 'academic_year') || isMissingColumnError(userUpdateErr, 'class_updated_at'))) {
    const retry = await supabase
      .from('users')
      .update({ class: newClass, updated_at: nowIso })
      .eq('id', student.id)
      .select('id, full_name, email, role, class')
      .single();
    updatedUser = retry.data ? { ...retry.data, academic_year: targetYear, class_updated_at: nowIso } : null;
    userUpdateErr = retry.error;
  }

  if (userUpdateErr) {
    throw new Error(userUpdateErr.message);
  }

  let subscriptionReset = false;

  // 2. Archive existing active subscriptions and insert a reset record for the new class
  if (resetSubscription) {
    const { data: activeSubs } = await supabase
      .from('subscriptions')
      .select('id, student_class, academic_year, end_date')
      .eq('student_id', student.id)
      .eq('is_active', true);

    if (activeSubs && activeSubs.length > 0) {
      for (const sub of activeSubs) {
        const archiveUpdate = {
          is_active: false,
          end_date: nowIso
        };
        // Preserve the class/year on legacy rows that lacked student_class
        if (!sub.student_class && previousClass) {
          archiveUpdate.student_class = previousClass;
        }
        if (!sub.academic_year && student.academic_year) {
          archiveUpdate.academic_year = student.academic_year;
        }
        const { error: archErr } = await supabase
          .from('subscriptions')
          .update(archiveUpdate)
          .eq('id', sub.id);

        if (archErr && (isMissingColumnError(archErr, 'student_class') || isMissingColumnError(archErr, 'academic_year'))) {
          await supabase
            .from('subscriptions')
            .update({ is_active: false, end_date: nowIso })
            .eq('id', sub.id);
        }
      }
    }

    // Insert a closed reset marker tagged with the new class so /my-subscription reports Expired
    // instead of auto-creating a new Free Trial
    const resetRow = {
      id: uuidv4(),
      student_id: student.id,
      subscription_type: 'free',
      plan_name: 'Class Promotion Reset',
      start_date: nowIso,
      end_date: nowIso,
      is_active: false,
      subscribed_subjects: [],
      student_class: newClass,
      academic_year: targetYear
    };

    const { error: resetInsertErr } = await supabase
      .from('subscriptions')
      .insert([resetRow]);

    if (resetInsertErr && (isMissingColumnError(resetInsertErr, 'student_class') || isMissingColumnError(resetInsertErr, 'academic_year'))) {
      const { student_class, academic_year, ...legacyReset } = resetRow;
      const retryReset = await supabase.from('subscriptions').insert([legacyReset]);
      if (retryReset.error) {
        console.warn('Failed to insert legacy subscription reset row:', retryReset.error.message);
      } else {
        subscriptionReset = true;
      }
    } else if (resetInsertErr) {
      console.warn('Failed to insert subscription reset row:', resetInsertErr.message);
    } else {
      subscriptionReset = true;
    }
  }

  // 3. Best-effort notification to the student
  try {
    const classMsg = newClass === 'Graduated'
      ? `Congratulations! Your account has been marked as Graduated for academic year ${targetYear}.`
      : `Your class has been updated from ${previousClass || 'Unassigned'} to ${newClass} (${targetYear}).`;
    const subMsg = resetSubscription && newClass !== 'Graduated'
      ? ` Your previous subscription has been closed — please subscribe for ${newClass} to unlock premium content.`
      : (resetSubscription ? ' Your previous subscription has been closed.' : '');

    await supabase
      .from('notifications')
      .insert([
        {
          student_id: student.id,
          text: `${classMsg}${subMsg}`,
          type: 'info',
          is_read: false
        }
      ]);
  } catch (notifErr) {
    console.warn('Could not create promotion notification:', notifErr.message);
  }

  return {
    student: updatedUser,
    previousClass,
    newClass,
    academicYear: targetYear,
    subscriptionReset
  };
}

// Admin: Get all students
router.get('/all-students', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    let { data, error } = await supabase
      .from('users')
      .select('id, full_name, email, role, class, academic_year, class_updated_at')
      .eq('role', 'student')
      .order('full_name', { ascending: true });

    if (error && (isMissingColumnError(error, 'academic_year') || isMissingColumnError(error, 'class_updated_at'))) {
      const retry = await supabase
        .from('users')
        .select('id, full_name, email, role, class')
        .eq('role', 'student')
        .order('full_name', { ascending: true });
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    res.json(data || []);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Get all users (for admin analytics)
router.get('/all-users', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    let { data, error } = await supabase
      .from('users')
      .select('id, full_name, email, role, created_at, class, academic_year, class_updated_at')
      .order('created_at', { ascending: false });

    if (error && (isMissingColumnError(error, 'academic_year') || isMissingColumnError(error, 'class_updated_at'))) {
      const retry = await supabase
        .from('users')
        .select('id, full_name, email, role, created_at, class')
        .order('created_at', { ascending: false });
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    res.json(data || []);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get current user profile
router.get('/me', authenticateToken, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', req.user.id)
      .single();

    if (error) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Bulk promote students (single class -> target class, OR all classes in one snapshot)
router.post('/promote', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const {
      fromClass,
      toClass,
      promoteAll = false,
      academicYear,
      resetSubscription = true
    } = req.body;

    const targetAcademicYear = academicYear && String(academicYear).trim()
      ? String(academicYear).trim()
      : getAcademicYear();

    // Fetch snapshot of all students first so no student is ever double-promoted
    let { data: students, error } = await supabase
      .from('users')
      .select('id, full_name, email, role, class, academic_year')
      .eq('role', 'student');

    if (error && isMissingColumnError(error, 'academic_year')) {
      const retry = await supabase
        .from('users')
        .select('id, full_name, email, role, class')
        .eq('role', 'student');
      students = retry.data;
      error = retry.error;
    }

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    const targets = [];

    if (promoteAll) {
      for (const student of (students || [])) {
        const nextClass = getNextClass(student.class);
        if (nextClass) {
          targets.push({ student, newClass: nextClass });
        }
      }
    } else {
      const canonicalFrom = canonicalizeStudentClass(String(fromClass || ''));
      const canonicalTo = canonicalizeStudentClass(String(toClass || ''));

      if (!canonicalFrom || !canonicalTo) {
        return res.status(400).json({
          error: `Please provide valid fromClass and toClass values (${STUDENT_CLASS_OPTIONS.join(', ')}).`
        });
      }

      if (canonicalFrom === canonicalTo) {
        return res.status(400).json({ error: 'Source and target class cannot be the same.' });
      }

      for (const student of (students || [])) {
        if (canonicalizeStudentClass(String(student.class || '')) === canonicalFrom) {
          targets.push({ student, newClass: canonicalTo });
        }
      }
    }

    if (targets.length === 0) {
      return res.json({
        message: 'No eligible students found to promote.',
        promotedCount: 0,
        resetSubscriptionsCount: 0,
        promotions: []
      });
    }

    const promotions = [];
    const errors = [];
    let resetSubscriptionsCount = 0;

    for (const { student, newClass } of targets) {
      try {
        const result = await promoteStudentRecord(student, newClass, targetAcademicYear, Boolean(resetSubscription));
        promotions.push({
          id: student.id,
          full_name: student.full_name,
          previousClass: result.previousClass,
          newClass: result.newClass,
          academicYear: result.academicYear,
          subscriptionReset: result.subscriptionReset
        });
        if (result.subscriptionReset) resetSubscriptionsCount += 1;
      } catch (err) {
        errors.push({ id: student.id, full_name: student.full_name, error: err.message });
      }
    }

    res.json({
      message: `Promoted ${promotions.length} student${promotions.length === 1 ? '' : 's'} for academic year ${targetAcademicYear}${resetSubscription ? ' and reset subscriptions for the new class' : ''}.`,
      promotedCount: promotions.length,
      resetSubscriptionsCount,
      failedCount: errors.length,
      promotions,
      errors
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Update individual student's class (with optional subscription reset)
router.put('/:id/class', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const studentId = req.params.id;
    const { newClass, academicYear, resetSubscription = true } = req.body;

    const canonicalNewClass = canonicalizeStudentClass(String(newClass || ''));
    if (!canonicalNewClass) {
      return res.status(400).json({
        error: `Invalid class. Allowed values: ${STUDENT_CLASS_OPTIONS.join(', ')}`
      });
    }

    let { data: student, error: lookupError } = await supabase
      .from('users')
      .select('id, full_name, email, role, class, academic_year')
      .eq('id', studentId)
      .single();

    if (lookupError && isMissingColumnError(lookupError, 'academic_year')) {
      const retry = await supabase
        .from('users')
        .select('id, full_name, email, role, class')
        .eq('id', studentId)
        .single();
      student = retry.data;
      lookupError = retry.error;
    }

    if (lookupError || !student) {
      return res.status(404).json({ error: 'Student not found' });
    }

    if (student.role !== 'student') {
      return res.status(400).json({ error: 'Only student accounts can be assigned or promoted to a class.' });
    }

    const targetAcademicYear = academicYear && String(academicYear).trim()
      ? String(academicYear).trim()
      : getNextAcademicYear(student.academic_year);

    if (student.class === canonicalNewClass && (!academicYear || student.academic_year === targetAcademicYear)) {
      return res.json({
        message: `Student is already in ${canonicalNewClass} (${student.academic_year || targetAcademicYear}).`,
        student,
        subscriptionReset: false
      });
    }

    const shouldReset = Boolean(resetSubscription) && student.class !== canonicalNewClass;
    const result = await promoteStudentRecord(student, canonicalNewClass, targetAcademicYear, shouldReset);

    res.json({
      message: shouldReset
        ? `Updated ${student.full_name} from ${result.previousClass || 'Unassigned'} to ${result.newClass} (${result.academicYear}) and reset subscription for the new class.`
        : `Updated ${student.full_name} to ${result.newClass} (${result.academicYear}).`,
      student: result.student,
      previousClass: result.previousClass,
      newClass: result.newClass,
      academicYear: result.academicYear,
      subscriptionReset: result.subscriptionReset
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Delete student/user
router.delete('/:id', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const studentId = req.params.id;

    // 1. Delete student attempts (quiz_attempts)
    const { error: attemptsError } = await supabase
      .from('quiz_attempts')
      .delete()
      .eq('student_id', studentId);

    if (attemptsError) {
      console.warn('Failed to delete student quiz attempts:', attemptsError.message);
    }

    // 2. Delete student quiz permissions
    const { error: permError } = await supabase
      .from('quiz_permissions')
      .delete()
      .eq('student_id', studentId);

    if (permError) {
      console.warn('Failed to delete student quiz permissions:', permError.message);
    }

    // 3. Delete student subscriptions from Supabase
    const { error: subsError } = await supabase
      .from('subscriptions')
      .delete()
      .eq('student_id', studentId);

    if (subsError) {
      console.warn('Failed to delete student subscriptions:', subsError.message);
    }

    // 4. Finally delete the user/student
    const { error: userError } = await supabase
      .from('users')
      .delete()
      .eq('id', studentId);

    if (userError) {
      return res.status(400).json({ error: userError.message });
    }

    res.json({ message: 'Student and all related records deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin: Update student details and subscription
router.put('/:id/subscription', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const studentId = req.params.id;
    const { name, email, plan, status, subjects = [] } = req.body;

    // 1. Update user details
    const { error: userError } = await supabase
      .from('users')
      .update({
        full_name: name,
        email: email,
        updated_at: new Date()
      })
      .eq('id', studentId);

    if (userError) {
      return res.status(400).json({ error: userError.message });
    }

    // 2. Manage Subscription
    const subscription_type = plan === 'Premium Plan' ? 'premium' : 'free';
    const plan_name = plan === 'Premium Plan' ? 'Monthly Premium' : 'Free Trial';
    
    // Calculate dates
    const start = new Date();
    const end = new Date(start);
    if (plan === 'Premium Plan') {
      end.setMonth(start.getMonth() + 1); // Default to monthly if admin edits
    } else {
      end.setDate(start.getDate() + 14); // 14 days for Free Trial
    }
    
    // If status is expired, make the end_date yesterday so it is expired
    if (status === 'Expired') {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      end.setTime(yesterday.getTime());
    }

    // Check if there is an existing subscription
    const { data: existing, error: existError } = await supabase
      .from('subscriptions')
      .select('*')
      .eq('student_id', studentId)
      .limit(1);

    if (existError) {
      return res.status(400).json({ error: existError.message });
    }

    let subscriptionResult;
    if (existing && existing.length > 0) {
      // Update existing subscription
      const { data: updateData, error: updateError } = await supabase
        .from('subscriptions')
        .update({
          subscription_type,
          end_date: end,
          is_active: status === 'Active' || status === 'Free Trial',
          plan_name,
          subscribed_subjects: subjects
        })
        .eq('id', existing[0].id)
        .select();

      if (updateError) {
        return res.status(400).json({ error: updateError.message });
      }
      subscriptionResult = updateData?.[0];
    } else {
      // Create new subscription
      const { data: insertData, error: insertError } = await supabase
        .from('subscriptions')
        .insert([
          {
            student_id: studentId,
            subscription_type,
            is_active: status === 'Active' || status === 'Free Trial',
            start_date: start,
            end_date: end,
            plan_name,
            subscribed_subjects: subjects
          }
        ])
        .select();

      if (insertError) {
        return res.status(400).json({ error: insertError.message });
      }
      subscriptionResult = insertData?.[0];
    }

    res.json({
      message: 'Student subscription updated successfully',
      student: {
        id: studentId,
        name,
        email,
        plan,
        status,
        subjects,
        expiryDate: end.toLocaleDateString()
      }
    });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
