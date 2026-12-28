const express = require('express');
const supabase = require('../utils/supabase');
const { authenticateToken, authorizeRole } = require('../middleware/auth');
const { getAcademicYear } = require('../utils/classHelper');
const { isMissingColumnError } = require('../utils/quizSolutions');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const path = require('path');

const router = express.Router();
// Create or Update Subscription (Student)
router.post('/', authenticateToken, authorizeRole(['student']), async (req, res) => {
  try {
    const { subscription_type = 'free', plan_name = 'Free Trial', subjects = [] } = req.body;
    const studentClass = req.user.class || null;
    const academicYear = req.user.academic_year || getAcademicYear();

    // 1. Insert/Update active subscription in Supabase for tracking (scoped by class & academic year)
    let subscriptionResult;
    const start = new Date();
    const end = new Date(start);
    if (plan_name === 'Yearly Premium') {
      end.setFullYear(start.getFullYear() + 1);
    } else if (plan_name === 'Monthly Premium') {
      end.setMonth(start.getMonth() + 1);
    } else {
      end.setDate(start.getDate() + 14); // 14 days for Free Trial
    }

    try {
      let { data: existing, error: existError } = await supabase
        .from('subscriptions')
        .select('*')
        .eq('student_id', req.user.id)
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(1);

      const sameClassAndYear = existing && existing.length > 0 && (
        (!existing[0].student_class || existing[0].student_class === studentClass) &&
        (!existing[0].academic_year || existing[0].academic_year === academicYear)
      );

      if (!existError && existing && existing.length > 0 && sameClassAndYear) {
        // Update existing active subscription for the same class/year
        const updatePayload = {
          subscription_type,
          end_date: end,
          created_at: new Date(),
          plan_name,
          subscribed_subjects: subjects,
          student_class: studentClass,
          academic_year: academicYear
        };

        let { data: updateData, error: updateError } = await supabase
          .from('subscriptions')
          .update(updatePayload)
          .eq('id', existing[0].id)
          .select();

        if (updateError && (isMissingColumnError(updateError, 'student_class') || isMissingColumnError(updateError, 'academic_year'))) {
          const { student_class, academic_year, ...legacyUpdate } = updatePayload;
          const retry = await supabase
            .from('subscriptions')
            .update(legacyUpdate)
            .eq('id', existing[0].id)
            .select();
          updateData = retry.data;
          updateError = retry.error;
        }

        if (!updateError && updateData) {
          subscriptionResult = updateData[0];
        }
      } else if (!existError && existing && existing.length > 0) {
        // Deactivate old-class active subscription before inserting a new row so history is preserved
        await supabase
          .from('subscriptions')
          .update({ is_active: false, end_date: start })
          .eq('id', existing[0].id);
      }

      if (!subscriptionResult) {
        // Create new active subscription tagged with current class & academic year
        const insertPayload = {
          id: uuidv4(),
          student_id: req.user.id,
          subscription_type,
          is_active: true,
          start_date: start,
          end_date: end,
          plan_name,
          subscribed_subjects: subjects,
          student_class: studentClass,
          academic_year: academicYear
        };

        let { data: insertData, error: insertError } = await supabase
          .from('subscriptions')
          .insert([insertPayload])
          .select();

        if (insertError && (isMissingColumnError(insertError, 'student_class') || isMissingColumnError(insertError, 'academic_year'))) {
          const { student_class, academic_year, ...legacyInsert } = insertPayload;
          const retry = await supabase
            .from('subscriptions')
            .insert([legacyInsert])
            .select();
          insertData = retry.data;
          insertError = retry.error;
        }

        if (!insertError && insertData) {
          subscriptionResult = insertData[0];
        }
      }
    } catch (dbErr) {
      console.warn('Supabase subscription sync failed:', dbErr.message);
    }

    // Standardize result structure
    const finalSubscription = {
      id: subscriptionResult?.id || uuidv4(),
      student_id: req.user.id,
      subscription_type,
      is_active: true,
      start_date: subscriptionResult?.start_date || start,
      end_date: subscriptionResult?.end_date || end,
      active_plan: plan_name,
      subscribed_subjects: subjects,
      student_class: subscriptionResult?.student_class || studentClass,
      academic_year: subscriptionResult?.academic_year || academicYear
    };

    res.status(201).json({ 
      message: 'Subscription created successfully', 
      subscription: finalSubscription 
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get Subscription Pricing values
router.get('/prices', authenticateToken, async (req, res) => {
  try {
    const settingsPath = path.join(__dirname, '../utils/admin_settings.json');
    let monthly = 299;
    let yearly = 2499;
    let subject_prices_monthly = { Telugu: 30, Hindi: 30, English: 30, Maths: 50, Physics: 40, Chemistry: 40, Biology: 40, Social: 39 };
    let subject_prices_yearly = { Telugu: 250, Hindi: 250, English: 250, Maths: 450, Physics: 350, Chemistry: 350, Biology: 350, Social: 199 };
    
    // Try to get from Supabase first
    try {
      const { data, error } = await supabase
        .from('admin_settings')
        .select('*')
        .limit(1);
        
      if (!error && data && data.length > 0) {
        monthly = data[0].subscription_monthly ?? 299;
        yearly = data[0].subscription_yearly ?? 2499;
        subject_prices_monthly = data[0].subject_prices_monthly ?? subject_prices_monthly;
        subject_prices_yearly = data[0].subject_prices_yearly ?? subject_prices_yearly;
        
        // Also merge local if columns are not in DB
        if (!data[0].subject_prices_monthly || !data[0].subject_prices_yearly) {
          if (fs.existsSync(settingsPath)) {
            const fileData = fs.readFileSync(settingsPath, 'utf8');
            const parsed = JSON.parse(fileData);
            subject_prices_monthly = parsed.subject_prices_monthly ?? subject_prices_monthly;
            subject_prices_yearly = parsed.subject_prices_yearly ?? subject_prices_yearly;
          }
        }
        
        return res.json({ 
          subscription_monthly: monthly, 
          subscription_yearly: yearly,
          subject_prices_monthly,
          subject_prices_yearly
        });
      }
    } catch (e) {
      console.warn("Supabase settings fetch failed for pricing:", e.message);
    }
    
    if (fs.existsSync(settingsPath)) {
      const fileData = fs.readFileSync(settingsPath, 'utf8');
      const parsed = JSON.parse(fileData);
      monthly = parsed.subscription_monthly ?? 299;
      yearly = parsed.subscription_yearly ?? 2499;
      subject_prices_monthly = parsed.subject_prices_monthly ?? subject_prices_monthly;
      subject_prices_yearly = parsed.subject_prices_yearly ?? subject_prices_yearly;
    }
    res.json({ 
      subscription_monthly: monthly, 
      subscription_yearly: yearly,
      subject_prices_monthly,
      subject_prices_yearly
    });
  } catch (err) {
    res.json({ 
      subscription_monthly: 299, 
      subscription_yearly: 2499,
      subject_prices_monthly: { Telugu: 30, Hindi: 30, English: 30, Maths: 50, Physics: 40, Chemistry: 40, Biology: 40, Social: 39 },
      subject_prices_yearly: { Telugu: 250, Hindi: 250, English: 250, Maths: 450, Physics: 350, Chemistry: 350, Biology: 350, Social: 199 }
    });
  }
});

// Get Student's Subscription
router.get('/my-subscription', authenticateToken, async (req, res) => {
  try {
    const defaultSubjects = ['Telugu', 'Hindi', 'English', 'Maths', 'Physics', 'Chemistry', 'Biology', 'Social'];

    // Fetch all subscriptions for this student ordered newest first (latest = current, rest = history)
    let { data, error } = await supabase
      .from('subscriptions')
      .select('*')
      .eq('student_id', req.user.id)
      .order('created_at', { ascending: false });

    if (error) {
      return res.status(400).json({ error: error.message });
    }

    if (!data || data.length === 0) {
      // Auto-create initial 14-day Free Trial subscription with empty subjects
      const start = new Date();
      const end = new Date(start);
      end.setDate(start.getDate() + 14);
      const trialPayload = {
        id: uuidv4(),
        student_id: req.user.id,
        subscription_type: 'free',
        plan_name: 'Free Trial',
        start_date: start,
        end_date: end,
        is_active: true,
        subscribed_subjects: [],
        student_class: req.user.class || null,
        academic_year: req.user.academic_year || getAcademicYear()
      };

      let { data: newSub, error: insertErr } = await supabase
        .from('subscriptions')
        .insert([trialPayload])
        .select();

      if (insertErr && (isMissingColumnError(insertErr, 'student_class') || isMissingColumnError(insertErr, 'academic_year'))) {
        const { student_class, academic_year, ...legacyTrial } = trialPayload;
        const retry = await supabase.from('subscriptions').insert([legacyTrial]).select();
        newSub = retry.data;
        insertErr = retry.error;
      }

      if (!insertErr && newSub && newSub.length > 0) {
        data = newSub;
      }
    }

    if (!data || data.length === 0) {
      return res.status(404).json({ error: 'No active subscription found' });
    }

    const subscription = data[0];
    const now = new Date();
    const isExpired = !subscription.is_active || (subscription.end_date && new Date(subscription.end_date) < now);
    const isFree = subscription.plan_name === 'Free Trial' || subscription.subscription_type === 'free';
    
    // Proactively sync database if subscription is expired but is_active was true
    if (isExpired && subscription.is_active) {
      supabase
        .from('subscriptions')
        .update({ is_active: false })
        .eq('id', subscription.id)
        .then(() => {})
        .catch(err => console.warn('Could not update expired subscription in DB:', err.message));
    }

    const previousSubscriptions = data
      .slice(1)
      .filter((s) => s.plan_name !== 'Class Promotion Reset')
      .map((s) => ({
        id: s.id,
        plan_name: s.plan_name || (s.subscription_type === 'premium' ? 'Premium Plan' : 'Free Trial'),
        subscription_type: s.subscription_type,
        subscribed_subjects: s.subscribed_subjects || [],
        student_class: s.student_class || null,
        academic_year: s.academic_year || null,
        start_date: s.start_date,
        end_date: s.end_date,
        is_active: Boolean(s.is_active)
      }));

    const result = {
      id: subscription.id,
      student_id: subscription.student_id,
      subscription_type: subscription.subscription_type,
      is_active: !isExpired,
      start_date: subscription.start_date,
      end_date: subscription.end_date,
      active_plan: isExpired ? 'Expired' : (subscription.plan_name || 'Free Trial'),
      reset_reason: subscription.plan_name === 'Class Promotion Reset' ? 'class_promotion' : null,
      student_class: subscription.student_class || req.user.class || null,
      academic_year: subscription.academic_year || req.user.academic_year || null,
      subscribed_subjects: (isFree || isExpired) ? [] : (subscription.subscribed_subjects || []),
      subscription_history: previousSubscriptions
    };

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Upgrade Subscription (Legacy support)
router.put('/:subscriptionId', authenticateToken, async (req, res) => {
  try {
    const { subscription_type, plan_name = 'Monthly Premium', subjects = [] } = req.body;

    const start = new Date();
    const end = new Date(start);
    if (plan_name === 'Yearly Premium') {
      end.setFullYear(start.getFullYear() + 1);
    } else if (plan_name === 'Monthly Premium') {
      end.setMonth(start.getMonth() + 1);
    } else {
      end.setDate(start.getDate() + 14);
    }

    const { data, error } = await supabase
      .from('subscriptions')
      .update({
        subscription_type,
        end_date: end,
        created_at: new Date(),
        plan_name,
        subscribed_subjects: subjects
      })
      .eq('id', req.params.subscriptionId)
      .eq('student_id', req.user.id)
      .select();
      
    if (error) {
      return res.status(400).json({ error: error.message });
    }

    res.json({ 
      message: 'Subscription upgraded successfully', 
      subscription: {
        id: req.params.subscriptionId,
        student_id: req.user.id,
        subscription_type,
        is_active: true,
        active_plan: plan_name,
        subscribed_subjects: subjects
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
