import React, { useState, useEffect, useCallback, useRef } from 'react';
import { quizAPI } from '../services/api';
import { useDialog } from '../context/DialogContext';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import StudentLayout from '../layouts/StudentLayout';
import PageHeader from '../components/layout/PageHeader';
import GoBackButton from '../components/layout/GoBackButton';
import RichQuizContent from '../components/RichQuizContent';
import SubscriptionPaywallModal from '../components/subscription/SubscriptionPaywallModal';
import {
  Clock,
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Lock,
  Loader2,
  BookOpen,
  RefreshCw,
  Unlock,
  CalendarClock,
  Calendar,
  TicketCheck,
  Trophy,
  Hourglass
} from 'lucide-react';
import {
  formatSubmissionDate,
  formatTimeOnly,
  formatQuizDateFromRegistrationEnd,
  parseUtcTimestamp,
  formatCountdown
} from '../utils/dateHelper';

// Helper function to format seconds (or ms for sub-second tie-breaks) to readable format
const formatTimeTaken = (seconds, timeTakenMs = null, showSubSecond = false) => {
  if (showSubSecond && Number.isFinite(timeTakenMs) && timeTakenMs >= 0) {
    const totalTenths = Math.round(timeTakenMs / 100);
    const totalWholeSecs = Math.floor(totalTenths / 10);
    const tenths = totalTenths % 10;
    const hours = Math.floor(totalWholeSecs / 3600);
    const minutes = Math.floor((totalWholeSecs % 3600) / 60);
    const secs = totalWholeSecs % 60;

    const parts = [];
    if (hours > 0) parts.push(`${hours}h`);
    if (minutes > 0) parts.push(`${minutes}m`);
    parts.push(`${secs}.${tenths}s`);
    return parts.join(' ');
  }
  const safeSecs = Number.isFinite(Number(seconds)) ? Math.max(0, Math.round(Number(seconds))) : 0;
  if (!safeSecs) return '0s';
  const hours = Math.floor(safeSecs / 3600);
  const minutes = Math.floor((safeSecs % 3600) / 60);
  const secs = safeSecs % 60;

  const parts = [];
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (secs > 0 || parts.length === 0) parts.push(`${secs}s`);

  return parts.join(' ');
};

const QuizPage = () => {
  const { id } = useParams();
  const { showAlert } = useDialog();
  const navigate = useNavigate();
  const location = useLocation();
  const loginType = localStorage.getItem('loginType');

  // Determine back path
  const fromDashboard = location.state?.from === 'dashboard';
  const backPath = (fromDashboard && loginType !== 'quiz') ? '/student/dashboard' : '/student/quizzes';
  const backLabel = (fromDashboard && loginType !== 'quiz') ? 'Dashboard' : (loginType === 'quiz' ? 'Quizzes' : 'Tests');

  // Core States
  const [quiz, setQuiz] = useState(null);
  const [error, setError] = useState(null);
  const [lockedQuiz, setLockedQuiz] = useState(null);
  const [notStartedQuiz, setNotStartedQuiz] = useState(null);
  const [registrationQuiz, setRegistrationQuiz] = useState(null);
  const [isRegistering, setIsRegistering] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [refreshTick, setRefreshTick] = useState(0);
  const [currentQuestionIdx, setCurrentQuestionIdx] = useState(0);
  const [answers, setAnswers] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [resultsPublished, setResultsPublished] = useState(true);
  const [result, setResult] = useState(null);
  const [ranking, setRanking] = useState(null);
  const [standings, setStandings] = useState([]);
  const [responses, setResponses] = useState([]);
  const [solutionsStatus, setSolutionsStatus] = useState(null);
  const [checkingSolutions, setCheckingSolutions] = useState(false);
  const [timeLeft, setTimeLeft] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  // eslint-disable-next-line no-unused-vars
  const [attemptId, setAttemptId] = useState(null);
  const [startedAt] = useState(new Date().toISOString());

  const scrollPageToTop = useCallback(() => {
    document.querySelectorAll('[data-scroll-container="true"]').forEach((el) => {
      el.scrollTop = 0;
    });
    window.scrollTo(0, 0);
  }, []);

  // Scroll back to top when switching questions or viewing submitted results
  useEffect(() => {
    scrollPageToTop();
  }, [currentQuestionIdx, submitted, scrollPageToTop]);

  // Submit Quiz Callback
  const handleSubmitQuiz = useCallback(async () => {
    if (submittingRef.current) return;
    try {
      if (!quiz || !quiz.questions) return;
      const token = localStorage.getItem('token');
      if (!token) {
        showAlert('You must be logged in to submit the quiz. Please login and try again.', 'error');
        return;
      }
      submittingRef.current = true;
      setIsSubmitting(true);

      const answersArray = quiz.questions.map((q) => {
        const studentAnswer = answers[q.id];
        return {
          question_id: q.id,
          option_id: q.question_type === 'multiple_choice' ? studentAnswer : null,
          text_response: q.question_type !== 'multiple_choice' ? studentAnswer : null
        };
      });

      const response = await quizAPI.submitQuiz(id, answersArray, startedAt);
      console.log('📊 Submit response:', response.data);
      console.log('📊 Result from response:', response.data.result);

      const nextSolStatus = response.data.solutionsStatus || null;
      const nextPublished =
        response.data.resultsPublished !== undefined
          ? Boolean(response.data.resultsPublished)
          : (nextSolStatus?.resultsPublished !== undefined ? Boolean(nextSolStatus.resultsPublished) : true);

      setAttemptId(response.data.attempt?.id || response.data.id || null);
      setSolutionsStatus(nextSolStatus);
      setResultsPublished(nextPublished);

      if (!nextPublished) {
        setResult(null);
        setRanking(null);
        setStandings([]);
        setResponses([]);
        setSubmitted(true);
        return;
      }

      setResult(response.data.result);
      setRanking(response.data.ranking || null);
      setStandings(response.data.standings || []);
      setResponses(response.data.responses || []);

      // If solutions are already unlocked on submit (e.g. last student or released by admin),
      // re-fetch quiz details so correct answers and explanations are populated immediately.
      if (nextSolStatus?.canViewSolutions) {
        try {
          const refreshedQuiz = await quizAPI.getQuiz(id);
          setQuiz(refreshedQuiz.data);
          if (refreshedQuiz.data.solutionsStatus) {
            setSolutionsStatus(refreshedQuiz.data.solutionsStatus);
          }
        } catch (refreshErr) {
          console.error('Failed to refresh quiz solutions after submit:', refreshErr);
        }
      }

      setSubmitted(true);
    } catch (error) {
      const status = error?.response?.status;
      const serverMsg = error?.response?.data?.error || error?.response?.data?.message;
      console.error('Submit quiz error:', { status, serverMsg, error });
      const alertMsg = serverMsg || error.message || 'Failed to submit quiz';
      showAlert(`Failed to submit quiz: ${alertMsg}`, 'error');
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [quiz, answers, id, startedAt, showAlert]);

  // Fetch Quiz & Attempts
  useEffect(() => {
    const fetchQuiz = async () => {
      try {
        setLoading(true);
        setError(null);
        setLockedQuiz(null);
        setNotStartedQuiz(null);
        setRegistrationQuiz(null);
        // Check if student already attempted
        try {
          const attemptResponse = await quizAPI.getMyAttempts(id);
          console.log('🔍 Full attemptResponse:', attemptResponse);
          console.log('🔍 attemptResponse.data:', attemptResponse.data);
          
          if (attemptResponse.data && attemptResponse.data.length > 0) {
            console.log('🔍 First attempt object:', attemptResponse.data[0]);
            const {
              attempt,
              result,
              responses,
              ranking: attemptRanking,
              standings: attemptStandings,
              resultsPublished: attemptResultsPublished,
              solutionsStatus: attemptSolStatus
            } = attemptResponse.data[0];

            const isPublished =
              attemptResultsPublished !== undefined
                ? Boolean(attemptResultsPublished)
                : (attemptSolStatus?.resultsPublished !== undefined ? Boolean(attemptSolStatus.resultsPublished) : true);

            setAttemptId(attempt?.id || null);
            setResultsPublished(isPublished);

            const response = await quizAPI.getQuiz(id);
            setQuiz(response.data);
            setSolutionsStatus(response.data.solutionsStatus || attemptSolStatus || null);

            if (!isPublished) {
              setResult(null);
              setRanking(null);
              setStandings([]);
              setResponses([]);
            } else {
              setResult(result);
              setRanking(attemptRanking || null);
              setStandings(attemptStandings || []);
              setResponses(responses || []);
            }

            setSubmitted(true);
            setLoading(false);
            return;
          }
        } catch (err) {
          console.error('Error checking previous attempts:', err);
        }

        const response = await quizAPI.getQuiz(id);
        if (response.data.is_competitive && loginType !== 'quiz') {
          setError('Access denied. Competitive quizzes are only available through the quiz portal.');
          return;
        }
        if (!response.data.is_competitive && loginType === 'quiz') {
          setError('Access denied. This quiz is only available through the courses portal.');
          return;
        }
        setQuiz(response.data);
        setSolutionsStatus(response.data.solutionsStatus || null);
        if (response.data.time_limit_minutes) {
          setTimeLeft(response.data.time_limit_minutes * 60);
        }
      } catch (error) {
        console.error('Failed to fetch quiz:', error);
        if (
          error.response?.status === 403 &&
          (error.response?.data?.code === 'REGISTRATION_REQUIRED' ||
            error.response?.data?.code === 'REGISTRATION_CLOSED')
        ) {
          setRegistrationQuiz({
            ...(error.response.data.quiz || { id, title: 'Competitive Quiz' }),
            code: error.response.data.code,
            registration_end_at: error.response.data.registration_end_at || error.response.data.quiz?.registration_end_at,
            has_custom_registration_deadline: Boolean(
              error.response.data.has_custom_registration_deadline ??
              error.response.data.quiz?.has_custom_registration_deadline
            ),
            registration_open: error.response.data.code === 'REGISTRATION_REQUIRED',
            quiz_date: error.response.data.quiz_date || error.response.data.quiz?.quiz_date
          });
          setNowMs(Date.now());
          setQuiz(null);
        } else if (
          error.response?.status === 403 &&
          error.response?.data?.code === 'QUIZ_NOT_STARTED'
        ) {
          setNotStartedQuiz({
            ...(error.response.data.quiz || { id, title: 'Competitive Quiz' }),
            scheduled_start_at: error.response.data.scheduled_start_at || error.response.data.quiz?.scheduled_start_at,
            slot_number: error.response.data.slot_number || error.response.data.registration?.slot_number || null,
            slot_start_at: error.response.data.slot_start_at || error.response.data.registration?.slot_start_at || error.response.data.scheduled_start_at,
            slot_end_at: error.response.data.slot_end_at || error.response.data.registration?.slot_end_at || null
          });
          setNowMs(Date.now());
          setQuiz(null);
        } else if (
          error.response?.status === 403 &&
          error.response?.data?.code === 'SUBSCRIPTION_REQUIRED'
        ) {
          setLockedQuiz(error.response.data.quiz || { id, title: 'Premium Mock Quiz' });
          setQuiz(null);
        } else {
          setError(error.response?.data?.error || 'Subscription required. Mock tests are exclusive to subscribed students.');
        }
      } finally {
        setLoading(false);
      }
    };

    fetchQuiz();
  }, [id, loginType, refreshTick]);

  // Live countdown ticker when waiting for a scheduled competitive quiz to start
  useEffect(() => {
    if (!notStartedQuiz?.scheduled_start_at) return;
    const targetDate = parseUtcTimestamp(notStartedQuiz.scheduled_start_at);
    if (!targetDate) return;
    const targetMs = targetDate.getTime();
    if (Date.now() >= targetMs) {
      setNotStartedQuiz(null);
      setRefreshTick((n) => n + 1);
      return;
    }
    const interval = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= targetMs) {
        clearInterval(interval);
        setNotStartedQuiz(null);
        setRefreshTick((n) => n + 1);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [notStartedQuiz]);

  // Live countdown ticker for registration deadline
  useEffect(() => {
    if (!registrationQuiz?.registration_end_at || !registrationQuiz?.registration_open) return;
    const regEndDate = parseUtcTimestamp(registrationQuiz.registration_end_at);
    if (!regEndDate) return;
    const targetMs = regEndDate.getTime();
    const interval = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= targetMs) {
        clearInterval(interval);
        setRegistrationQuiz((prev) => (prev ? { ...prev, registration_open: false, code: 'REGISTRATION_CLOSED' } : prev));
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [registrationQuiz]);

  const handleRegisterForQuiz = async () => {
    if (isRegistering) return;
    try {
      setIsRegistering(true);
      const res = await quizAPI.registerForQuiz(id);
      const reg = res.data?.registration;
      if (reg?.slot_start_at) {
        const slotWindowText = reg.slot_end_at
          ? `${formatSubmissionDate(reg.slot_start_at)} – ${formatTimeOnly(reg.slot_end_at)}`
          : formatSubmissionDate(reg.slot_start_at);
        showAlert(
          `Registered successfully! You are assigned to Slot ${reg.slot_number}. Your quiz time: ${slotWindowText}`,
          'success'
        );
      } else {
        showAlert(res.data?.message || 'Registered successfully!', 'success');
      }
      setRegistrationQuiz(null);
      setRefreshTick((n) => n + 1);
    } catch (err) {
      const msg = err?.response?.data?.error || 'Failed to register for this quiz.';
      showAlert(msg, 'error');
      setRefreshTick((n) => n + 1);
    } finally {
      setIsRegistering(false);
    }
  };

  // Countdown timer thread
  useEffect(() => {
    if (timeLeft === null || submitted) return;

    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          handleSubmitQuiz();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [timeLeft, submitted, handleSubmitQuiz]);

  const handleAnswerChange = (questionId, value) => {
    setAnswers({
      ...answers,
      [questionId]: value
    });
  };

  const handleClearAnswer = (questionId) => {
    setAnswers((prev) => {
      if (!(questionId in prev)) return prev;
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
  };

  const handleCheckSolutions = async () => {
    try {
      setCheckingSolutions(true);
      const [attemptRes, quizRes] = await Promise.all([
        quizAPI.getMyAttempts(id),
        quizAPI.getQuiz(id)
      ]);
      if (attemptRes.data && attemptRes.data.length > 0) {
        const entry = attemptRes.data[0];
        const nextPublished =
          entry.resultsPublished !== undefined
            ? Boolean(entry.resultsPublished)
            : (entry.solutionsStatus?.resultsPublished !== undefined ? Boolean(entry.solutionsStatus.resultsPublished) : true);

        setResultsPublished(nextPublished);
        if (nextPublished) {
          setResponses(entry.responses || []);
          setResult(entry.result || null);
          setRanking(entry.ranking || null);
          setStandings(entry.standings || []);
        } else {
          setResponses([]);
          setResult(null);
          setRanking(null);
          setStandings([]);
        }
      }
      setQuiz(quizRes.data);
      setSolutionsStatus(
        quizRes.data?.solutionsStatus ||
        attemptRes.data?.[0]?.solutionsStatus ||
        null
      );
    } catch (err) {
      console.error('Failed to check solutions status:', err);
    } finally {
      setCheckingSolutions(false);
    }
  };

  const getOptionLetter = (idx) => String.fromCharCode(65 + idx);

  // ----------------------------------------------------
  // RENDER COMPONENT: LOADING STATE
  // ----------------------------------------------------
  if (loading) {
    return (
      <StudentLayout>
        <div className="h-[500px] rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-saas skeleton-pulse" />
      </StudentLayout>
    );
  }

  // ----------------------------------------------------
  // RENDER COMPONENT: SUBSCRIPTION PAYWALL STATE
  // ----------------------------------------------------
  if (lockedQuiz) {
    return (
      <StudentLayout>
        {loginType !== 'quiz' && <GoBackButton to={backPath} replace={true} />}
        <div className="flex flex-col items-center justify-center py-4 sm:py-8">
          <SubscriptionPaywallModal
            inline
            isOpen
            item={lockedQuiz}
            itemType="quiz"
            onClose={() => navigate(backPath)}
            onSubscribed={() => {
              setLockedQuiz(null);
              setRefreshTick((n) => n + 1);
            }}
          />
        </div>
      </StudentLayout>
    );
  }

  // ----------------------------------------------------
  // RENDER COMPONENT: COMPETITIVE QUIZ REGISTRATION REQUIRED / CLOSED
  // (Before registration: show ONLY quiz date and registration end date & time)
  // ----------------------------------------------------
  if (registrationQuiz) {
    const regEndDate = parseUtcTimestamp(registrationQuiz.registration_end_at);
    const isRegOpen = Boolean(registrationQuiz.registration_open && regEndDate && regEndDate.getTime() > nowMs);
    const quizDateLabel = formatQuizDateFromRegistrationEnd(
      registrationQuiz.registration_end_at,
      registrationQuiz.quiz_date,
      Boolean(registrationQuiz.has_custom_registration_deadline)
    );
    const regCountdown = regEndDate && isRegOpen ? formatCountdown(regEndDate.getTime(), nowMs) : null;

    return (
      <StudentLayout>
        <GoBackButton to={backPath} replace={true} />
        <div className={`bg-white dark:bg-slate-900 rounded-3xl border p-10 md:p-12 text-center shadow-saas max-w-lg mx-auto my-12 ${
          isRegOpen
            ? 'border-indigo-200/80 dark:border-indigo-900/50'
            : 'border-rose-200/80 dark:border-rose-900/50'
        }`}>
          <div className={`w-16 h-16 rounded-2xl border flex items-center justify-center mx-auto mb-4 shadow-sm ${
            isRegOpen
              ? 'bg-indigo-50 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-900/50 text-indigo-600 dark:text-indigo-400'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400'
          }`}>
            {isRegOpen ? <TicketCheck className="w-8 h-8 stroke-2" /> : <Lock className="w-8 h-8 stroke-2" />}
          </div>
          <div className={`inline-block px-3 py-1 rounded-full font-extrabold text-[10px] uppercase tracking-wider mb-2 ${
            isRegOpen
              ? 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300'
              : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
          }`}>
            {isRegOpen ? 'Registration Required' : 'Registration Closed'}
          </div>
          <h4 className="font-black text-slate-850 dark:text-white text-xl leading-tight font-sans">
            {registrationQuiz.title}
          </h4>

          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
            <div className="p-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/25 border border-indigo-200/80 dark:border-indigo-900/40">
              <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                <Calendar className="w-3.5 h-3.5" />
                Quiz Date
              </div>
              <div className="text-sm font-black text-slate-800 dark:text-white mt-1">
                {quizDateLabel}
              </div>
            </div>
            <div className={`p-3.5 rounded-2xl border ${
              isRegOpen
                ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200/80 dark:border-amber-900/40'
                : 'bg-rose-50/70 dark:bg-rose-950/25 border-rose-200/80 dark:border-rose-900/40'
            }`}>
              <div className={`flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider ${
                isRegOpen ? 'text-amber-700 dark:text-amber-400' : 'text-rose-700 dark:text-rose-400'
              }`}>
                <CalendarClock className="w-3.5 h-3.5" />
                Registration Ends
              </div>
              <div className="text-xs font-black text-slate-800 dark:text-white mt-1">
                {formatSubmissionDate(registrationQuiz.registration_end_at)}
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 mt-4 leading-relaxed">
            {isRegOpen
              ? 'Register separately for this competitive quiz to reserve your exam slot. Your assigned quiz start time will be shown immediately after registration.'
              : 'Registration has closed. Because you did not register before the deadline, you cannot participate in this competitive quiz.'}
          </p>

          {regCountdown && (
            <div className="mt-5 inline-flex flex-col items-center px-6 py-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900/40">
              <span className="text-[10px] font-black uppercase tracking-widest text-amber-700 dark:text-amber-400">
                Registration Closes In
              </span>
              <span className="text-2xl font-black font-mono text-amber-700 dark:text-amber-300 mt-1 tabular-nums">
                {regCountdown}
              </span>
            </div>
          )}

          <div className="mt-6 flex items-center justify-center gap-3">
            {isRegOpen && (
              <button
                type="button"
                disabled={isRegistering}
                onClick={handleRegisterForQuiz}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition-colors shadow-md disabled:opacity-60"
              >
                {isRegistering ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Registering...
                  </>
                ) : (
                  <>
                    <TicketCheck className="w-3.5 h-3.5" />
                    Register for Quiz
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate(backPath)}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold text-xs transition-colors"
            >
              Back to {backLabel}
            </button>
          </div>
        </div>
      </StudentLayout>
    );
  }

  // ----------------------------------------------------
  // RENDER COMPONENT: SCHEDULED QUIZ WAITING ROOM
  // ----------------------------------------------------
  if (notStartedQuiz) {
    const targetDate = parseUtcTimestamp(notStartedQuiz.scheduled_start_at);
    const slotEndDate = notStartedQuiz.slot_end_at ? parseUtcTimestamp(notStartedQuiz.slot_end_at) : null;
    const countdownText = targetDate ? formatCountdown(targetDate.getTime(), nowMs) : null;
    return (
      <StudentLayout>
        <GoBackButton to={backPath} replace={true} />
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-amber-200/80 dark:border-amber-900/50 p-10 md:p-12 text-center shadow-saas max-w-lg mx-auto my-12">
          <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto mb-4 shadow-sm">
            <CalendarClock className="w-8 h-8 stroke-2" />
          </div>
          <div className="flex items-center justify-center gap-2 flex-wrap mb-2">
            <div className="inline-block px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-400 font-extrabold text-[10px] uppercase tracking-wider">
              Upcoming Competitive Quiz
            </div>
            {notStartedQuiz.slot_number && (
              <div className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 font-extrabold text-[10px] uppercase tracking-wider">
                <TicketCheck className="w-3 h-3" />
                Registered • Slot {notStartedQuiz.slot_number}
              </div>
            )}
          </div>
          <h4 className="font-black text-slate-850 dark:text-white text-xl leading-tight font-sans">
            {notStartedQuiz.title}
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2.5 leading-relaxed">
            {notStartedQuiz.slot_number
              ? 'You are registered for this competitive quiz. '
              : ''}
            Your quiz {notStartedQuiz.slot_number ? `slot (Slot ${notStartedQuiz.slot_number}) ` : ''}will open automatically on{' '}
            <strong className="text-slate-700 dark:text-slate-200">
              {formatSubmissionDate(notStartedQuiz.scheduled_start_at)}
              {slotEndDate ? ` – ${formatTimeOnly(slotEndDate)}` : ''}
            </strong>.
          </p>
          {countdownText && (
            <div className="mt-6 inline-flex flex-col items-center px-6 py-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900/40">
              <span className="text-[10px] font-black uppercase tracking-widest text-amber-700 dark:text-amber-400">
                {notStartedQuiz.slot_number ? `Slot ${notStartedQuiz.slot_number} Starts In` : 'Starts In'}
              </span>
              <span className="text-2xl font-black font-mono text-amber-700 dark:text-amber-300 mt-1 tabular-nums">
                {countdownText}
              </span>
            </div>
          )}
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setRefreshTick((n) => n + 1)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Check Now
            </button>
            <button
              type="button"
              onClick={() => navigate(backPath)}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold text-xs transition-colors"
            >
              Back to {backLabel}
            </button>
          </div>
        </div>
      </StudentLayout>
    );
  }

  // ----------------------------------------------------
  // RENDER COMPONENT: ACCESS RESTRICTED / ERROR STATE
  // ----------------------------------------------------
  if (error || (!loading && !quiz)) {
    const isPortalMismatch = error && (
      error.includes('quiz portal') || 
      error.includes('courses portal') || 
      error.includes('Competitive quizzes')
    );

    return (
      <StudentLayout>
        {loginType !== 'quiz' && <GoBackButton to={backPath} replace={true} />}
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-10 md:p-12 text-center shadow-saas max-w-lg mx-auto my-12">
          <div className={`w-16 h-16 rounded-2xl ${isPortalMismatch ? 'bg-indigo-50 dark:bg-indigo-955/30 border-indigo-200 dark:border-indigo-900/40 text-indigo-500' : 'bg-amber-50 dark:bg-amber-955/30 border-amber-200 dark:border-amber-900/40 text-amber-500'} border flex items-center justify-center mx-auto mb-4 shadow-sm`}>
            {isPortalMismatch ? <AlertTriangle className="w-8 h-8 stroke-2" /> : <Lock className="w-8 h-8 stroke-2" />}
          </div>
          <div className={`inline-block px-3 py-1 rounded-full ${isPortalMismatch ? 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-400' : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-400'} font-extrabold text-[10px] uppercase tracking-wider mb-2`}>
            {isPortalMismatch ? 'Portal Restriction' : 'Subscription Required'}
          </div>
          <h4 className="font-black text-slate-850 dark:text-white text-xl leading-tight font-sans">
            {isPortalMismatch ? 'Access Restricted' : 'Mock Tests are for Subscribed Students Only'}
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2.5 leading-relaxed max-w-md mx-auto">
            {error || 'This test is exclusive to students with an active paid subscription. Upgrade your subscription plan to unlock full access to all mock tests.'}
          </p>
          {isPortalMismatch ? (
            <button
              onClick={() => navigate('/student/quizzes')}
              className="inline-flex items-center gap-2 mt-6 py-3 px-8 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs tracking-wide transition-smooth shadow-lg shadow-indigo-600/20"
            >
              Back to Tests
            </button>
          ) : (
            <button
              onClick={() => navigate('/student/subscription')}
              className="inline-flex items-center gap-2 mt-6 py-3 px-8 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white font-black text-xs tracking-wide transition-smooth shadow-lg shadow-indigo-600/20"
            >
              Upgrade Subscription
            </button>
          )}
        </div>
      </StudentLayout>
    );
  }

  // ----------------------------------------------------
  // RENDER COMPONENT: COMPETITIVE QUIZ SUBMITTED — RESULTS PENDING
  // (Hide marks, questions, options, responses, and rankings until everyone in all slots finishes)
  // ----------------------------------------------------
  if (submitted && !resultsPublished) {
    const submittedCount = solutionsStatus?.submittedCount ?? 0;
    const totalAssigned = solutionsStatus?.totalAssigned ?? 0;
    const totalSlots = solutionsStatus?.totalSlots ?? 0;
    const completedSlots = solutionsStatus?.completedSlots ?? 0;
    const progressPct = totalAssigned > 0 ? Math.min(100, Math.round((submittedCount / totalAssigned) * 100)) : 0;

    return (
      <StudentLayout>
        {loginType !== 'quiz' && <GoBackButton to={backPath} replace={true} />}

        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-indigo-200/80 dark:border-indigo-900/50 p-8 sm:p-12 text-center shadow-saas max-w-xl mx-auto my-8 sm:my-12 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-indigo-500 via-purple-500 to-amber-500" />

          <div className="w-16 h-16 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-4 shadow-sm">
            <CheckCircle2 className="w-8 h-8 stroke-2" />
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-extrabold text-[10px] uppercase tracking-wider mb-3">
            <Hourglass className="w-3 h-3" />
            Submission Recorded • Results Pending
          </div>

          <h2 className="font-black text-slate-900 dark:text-white text-xl sm:text-2xl leading-tight font-sans">
            {quiz?.title || 'Competitive Quiz'}
          </h2>

          <p className="text-sm font-bold text-slate-700 dark:text-slate-200 mt-4 leading-relaxed">
            Your exam has been submitted successfully. Results will be published after everyone finishes the exam.
          </p>

          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2.5 leading-relaxed max-w-md mx-auto">
            Marks, questions, answers, and rankings are hidden until all students in all slots complete the exam. Once published, you will see your marks, your position among all students who participated (ties broken by time taken), and the question review.
          </p>

          {(totalAssigned > 0 || totalSlots > 0) && (
            <div className="mt-6 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 text-left space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
                <span>Exam Progress</span>
                <span className="font-mono text-indigo-600 dark:text-indigo-400">
                  {totalAssigned > 0 ? `${submittedCount} / ${totalAssigned} submitted` : 'In progress'}
                </span>
              </div>
              {totalAssigned > 0 && (
                <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 transition-all duration-500 rounded-full"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              )}
              {totalSlots > 0 && (
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Slots finished: <strong className="text-slate-700 dark:text-slate-200">{completedSlots} of {totalSlots}</strong>
                </p>
              )}
            </div>
          )}

          <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleCheckSolutions}
              disabled={checkingSolutions}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition-colors shadow-md disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingSolutions ? 'animate-spin' : ''}`} />
              {checkingSolutions ? 'Checking...' : 'Check Results Status'}
            </button>
            <button
              type="button"
              onClick={() => navigate(backPath, { replace: true })}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold text-xs transition-colors"
            >
              Back to {backLabel}
            </button>
          </div>
        </div>
      </StudentLayout>
    );
  }

  // ----------------------------------------------------
  // RENDER COMPONENT: QUIZ SUBMITTED SUMMARY RESULTS
  // ----------------------------------------------------
  if (submitted && result) {
    console.log('📈 RENDERING RESULTS PAGE');
    console.log('📈 Result object:', result);
    console.log('📈 Result percentage:', result?.percentage);
    console.log('📈 Result marksObtained:', result?.marksObtained);
    console.log('📈 Result totalMarks:', result?.totalMarks);
    console.log('📈 Result isPassed:', result?.isPassed);

    const isCompetitiveQuiz = Boolean(quiz?.is_competitive);
    const hasSubSecondTieBreak = Boolean(
      isCompetitiveQuiz &&
      standings.some((s, idx, arr) => {
        if (idx === 0) return false;
        const prev = arr[idx - 1];
        return s.marksObtained === prev.marksObtained && s.timeTaken === prev.timeTaken && s.timeTakenMs !== prev.timeTakenMs;
      })
    );
    const hasAnySlotNumber = standings.some((s) => s.slotNumber !== null && s.slotNumber !== undefined);

    return (
      <StudentLayout>
        {loginType !== 'quiz' && <GoBackButton to={backPath} replace={true} />}

        {/* Results PageHeader */}
        <PageHeader
          title="Assessment Summary Report"
          subtitle={quiz.title}
          parentLabel={loginType === 'quiz' ? null : backLabel}
          parentPath={loginType === 'quiz' ? null : backPath}
          showBackButton={false}
        />

        {/* Inner Results Cards Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

          {/* Left Column: Grade Score badge ring (4 cols) */}
          <div className="lg:col-span-4 space-y-6">
            <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200/80 dark:border-slate-800 shadow-saas text-center space-y-6 relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-indigo-500 to-purple-650" />

              <div>
                <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest block">Grade Score</span>
                <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500 leading-none">
                  🔒 Locked attempt
                </span>
              </div>

              {/* Competitive Position / Rank Highlight */}
              {isCompetitiveQuiz && ranking && (
                <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-50 to-indigo-50 dark:from-amber-950/30 dark:to-indigo-950/30 border border-amber-200/80 dark:border-amber-900/40 space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-amber-700 dark:text-amber-300">
                    <Trophy className="w-3.5 h-3.5" />
                    Your Position
                  </div>
                  <div className="flex items-baseline justify-center gap-1.5">
                    <span className="text-4xl font-black tracking-tight text-slate-900 dark:text-white leading-none">
                      #{ranking.position}
                    </span>
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      of {ranking.totalParticipants}
                    </span>
                  </div>
                  <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    {ranking.isTied
                      ? `Tied with ${ranking.tiedCount - 1} other student${ranking.tiedCount - 1 === 1 ? '' : 's'} (same marks & time)`
                      : ranking.tieBrokenByTime
                        ? 'Tie broken by faster completion time'
                        : 'Among all students who participated'}
                  </p>
                </div>
              )}

              {/* Score Circular ring */}
              <div className="relative w-36 h-36 mx-auto flex items-center justify-center">
                <svg className="w-full h-full transform -rotate-90">
                  <circle cx="72" cy="72" r="62" stroke="rgba(241, 245, 249, 0.1)" strokeWidth="10" fill="transparent" />
                  <circle
                    cx="72"
                    cy="72"
                    r="62"
                    stroke={result?.isPassed ? "#10b981" : "#ef4444"}
                    strokeWidth="10"
                    fill="transparent"
                    strokeDasharray={2 * Math.PI * 62}
                    strokeDashoffset={2 * Math.PI * 62 * (1 - parseFloat(result?.percentage || 0) / 100)}
                    style={{ transition: 'stroke-dashoffset 1s ease-in-out' }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center font-sans">
                  <span className="text-3xl font-black tracking-tighter text-slate-800 dark:text-white leading-none">
                    {Number(result?.percentage || 0).toFixed(1)}%
                  </span>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mt-1 block">
                    Total Accuracy
                  </span>
                </div>
              </div>

              {/* Pass/Fail badge */}
              <div className="space-y-2">
                <div className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-black tracking-wide border shadow-sm ${result?.isPassed
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-100 dark:border-emerald-900 text-emerald-600 dark:text-emerald-450'
                    : 'bg-rose-50 dark:bg-rose-950/30 border-rose-100 dark:border-rose-900 text-rose-600 dark:text-rose-450'
                  }`}>
                  {isCompetitiveQuiz
                    ? (result?.isPassed ? 'PASSED COMPETITIVE QUIZ' : 'COMPLETED COMPETITIVE QUIZ')
                    : (result?.isPassed ? 'PASSED COURSE TEST' : 'FAILED COURSES TEST')}
                </div>

                <div className="space-y-3 mt-3">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
                    Marks Obtained: <strong className="text-slate-800 dark:text-white">{result?.marksObtained ?? 0}</strong> out of <strong className="text-slate-800 dark:text-white">{result?.totalMarks ?? 0}</strong>
                  </div>

                  <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
                    <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400 inline mr-1" />
                    Time Taken:{' '}
                    <strong className="text-slate-800 dark:text-white">
                      {formatTimeTaken(result?.timeTaken, result?.timeTakenMs, hasSubSecondTieBreak)}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <button
                  onClick={() => navigate(backPath, { replace: true })}
                  className="w-full py-3 rounded-2xl bg-indigo-50 dark:bg-indigo-955/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 font-bold text-xs tracking-wide transition-smooth"
                >
                  {fromDashboard ? 'Back to Dashboard' : 'Back to Assessments'}
                </button>
                {loginType !== 'quiz' && (
                  <button
                    onClick={() => navigate('/student/leaderboard')}
                    className="w-full py-3 rounded-2xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-bold text-xs tracking-wide transition-smooth shadow-md"
                  >
                    View Rankings Board
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Standings + Detailed Review Questions list (8 cols) */}
          <div className="lg:col-span-8 min-w-0 space-y-6">
            {isCompetitiveQuiz && standings.length > 0 && (
              <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-saas space-y-4 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h3 className="font-black text-slate-800 dark:text-white text-lg tracking-tight font-sans flex items-center gap-2">
                      <Trophy className="w-5 h-5 text-amber-500" />
                      Competitive Standings
                    </h3>
                    <p className="text-xs font-semibold text-slate-400 dark:text-slate-500 mt-0.5">
                      All {standings.length} participated student{standings.length === 1 ? '' : 's'} ranked by marks (fastest time breaks ties)
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-2xl border border-slate-100 dark:border-slate-800">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px] font-black border-b border-slate-100 dark:border-slate-800">
                        <th className="py-3 px-4 whitespace-nowrap">Position</th>
                        <th className="py-3 px-4">Student</th>
                        {hasAnySlotNumber && (
                          <th className="py-3 px-3 text-center whitespace-nowrap">Slot</th>
                        )}
                        <th className="py-3 px-4 text-center whitespace-nowrap">Marks</th>
                        <th className="py-3 px-4 text-right whitespace-nowrap">Time Taken</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {standings.map((entry, idx) => {
                        const rankBadgeClass =
                          entry.position === 1
                            ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800'
                            : entry.position === 2
                              ? 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'
                              : entry.position === 3
                                ? 'bg-orange-100 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border-orange-300 dark:border-orange-800'
                                : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700';

                        return (
                          <tr
                            key={`${entry.position}-${entry.fullName}-${idx}`}
                            className={
                              entry.isCurrentUser
                                ? 'bg-indigo-50/70 dark:bg-indigo-950/30 font-bold'
                                : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
                            }
                          >
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className={`inline-flex items-center justify-center min-w-[2.25rem] px-2 py-0.5 rounded-lg border text-[11px] font-black font-mono ${rankBadgeClass}`}>
                                #{entry.position}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-slate-800 dark:text-slate-100 font-bold">
                              <span>{entry.fullName}</span>
                              {entry.isCurrentUser && (
                                <span className="ml-2 inline-block px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[9px] font-black uppercase tracking-wider">
                                  You
                                </span>
                              )}
                            </td>
                            {hasAnySlotNumber && (
                              <td className="py-3 px-3 text-center text-slate-500 dark:text-slate-400 font-semibold whitespace-nowrap">
                                {entry.slotNumber ? `Slot ${entry.slotNumber}` : '—'}
                              </td>
                            )}
                            <td className="py-3 px-4 text-center font-mono font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                              {entry.marksObtained} / {entry.totalMarks}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {formatTimeTaken(entry.timeTaken, entry.timeTakenMs, hasSubSecondTieBreak)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            {(() => {
              const canViewSolutions = Boolean(solutionsStatus?.canViewSolutions);
              const submittedCount = solutionsStatus?.submittedCount ?? 0;
              const totalAssigned = solutionsStatus?.totalAssigned ?? 0;
              const unlockReason = solutionsStatus?.reason;

              const unlockMessage =
                unlockReason === 'admin_released_all'
                  ? 'Solutions released by your instructor for everyone.'
                  : unlockReason === 'admin_enabled_student'
                    ? 'Solutions have been enabled for you by your instructor.'
                    : 'All assigned students have submitted. Solutions are now unlocked.';

              return (
                <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-saas space-y-6 min-w-0">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <h3 className="font-black text-slate-800 dark:text-white text-lg tracking-tight font-sans">Review Attempt Responses</h3>
                      <p className="text-xs font-semibold text-slate-400 dark:text-slate-500 mt-0.5">
                        {canViewSolutions
                          ? 'Read correct answers, solutions, and detailed reference notes'
                          : 'Your submitted answers are recorded below. Solutions are currently locked.'}
                      </p>
                    </div>

                    {canViewSolutions ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 text-[10px] font-black uppercase tracking-wider shrink-0">
                        <Unlock className="w-3.5 h-3.5" />
                        Solutions Unlocked
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleCheckSolutions}
                        disabled={checkingSolutions}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 border border-indigo-200 dark:border-indigo-900/50 text-indigo-600 dark:text-indigo-400 text-[11px] font-bold transition-smooth shrink-0 disabled:opacity-60"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${checkingSolutions ? 'animate-spin' : ''}`} />
                        {checkingSolutions ? 'Checking...' : 'Check Status'}
                      </button>
                    )}
                  </div>

                  {/* Solutions Status Banner */}
                  {canViewSolutions ? (
                    <div className="flex items-start gap-3 p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-xs font-semibold">
                      <Unlock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{unlockMessage}</span>
                    </div>
                  ) : (
                    <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-300 text-xs font-semibold">
                      <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="font-black text-amber-900 dark:text-amber-200">
                          Solutions &amp; Correct Answers Are Locked
                        </p>
                        <p className="text-[11px] leading-relaxed text-amber-800/90 dark:text-amber-300/90">
                          {totalAssigned > 0
                            ? `Solutions will unlock automatically once all assigned students submit (${submittedCount} of ${totalAssigned} submitted), or when your instructor enables solutions for you.`
                            : 'Solutions will unlock automatically once your instructor releases them for you.'}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="space-y-6">
                    {quiz.questions.map((question, qIdx) => {
                      const response = responses.find(r => r.question_id === question.id);
                      const isCorrect = canViewSolutions ? Boolean(response?.is_correct) : null;

                      return (
                        <div
                          key={question.id}
                          className={`p-4 sm:p-5 rounded-2xl border transition-smooth min-w-0 ${!canViewSolutions
                              ? 'border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/20'
                              : isCorrect
                                ? 'border-emerald-250/80 dark:border-emerald-900 bg-emerald-50/10 dark:bg-emerald-950/10'
                                : 'border-rose-250/80 dark:border-rose-900 bg-rose-50/10 dark:bg-rose-950/10'
                            }`}
                        >
                          {/* Response header */}
                          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 mb-4 text-xs font-bold font-sans">
                            <div className="flex items-center gap-2">
                              {!canViewSolutions ? (
                                <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                              ) : isCorrect ? (
                                <CheckCircle className="w-5 h-5 text-emerald-500 shrink-0" />
                              ) : (
                                <XCircle className="w-5 h-5 text-rose-500 shrink-0" />
                              )}
                              <span className={!canViewSolutions
                                ? 'text-slate-700 dark:text-slate-300'
                                : isCorrect
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-700 dark:text-rose-455'}>
                                Question {qIdx + 1}
                                {canViewSolutions ? ` (${isCorrect ? 'Correct' : 'Incorrect'})` : ' (Submitted)'}
                              </span>
                            </div>

                            <span className={`px-2.5 py-0.5 rounded-lg border text-[10px] ${!canViewSolutions
                                ? 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                                : isCorrect
                                  ? 'bg-emerald-100 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400'
                                  : 'bg-rose-100 dark:bg-rose-950/50 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400'
                              }`}>
                              {canViewSolutions
                                ? `${response?.marks_obtained || 0}/${question.marks || 1} Marks`
                                : `${question.marks || 1} ${question.marks === 1 ? 'Mark' : 'Marks'}`}
                            </span>
                          </div>

                          {/* Question text */}
                          <div className="text-sm font-extrabold text-slate-800 dark:text-white leading-relaxed font-sans mb-4">
                            <RichQuizContent content={question.question_text} />
                          </div>

                          {/* Options listing */}
                          {question.question_type === 'multiple_choice' ? (
                            <div className="space-y-2">
                              {question.quiz_options && question.quiz_options.map((option, oIdx) => {
                                let selected = response?.selected_option_id === option.id;
                                if (!selected && response?.text_response && response.text_response.startsWith('[')) {
                                  try {
                                    const parsed = JSON.parse(response.text_response);
                                    if (Array.isArray(parsed) && parsed.includes(option.id)) selected = true;
                                  } catch (e) { }
                                }

                                const isCorrectAns = canViewSolutions && Boolean(option.is_correct);

                                return (
                                  <div
                                    key={option.id}
                                    className={`flex flex-wrap sm:flex-nowrap items-center gap-2.5 sm:gap-3 py-3 px-3 sm:px-4 rounded-xl text-xs font-bold border transition-smooth min-w-0 ${!canViewSolutions
                                        ? selected
                                          ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300'
                                          : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                                        : isCorrectAns
                                          ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400'
                                          : selected && !isCorrectAns
                                            ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-900 text-rose-700 dark:text-rose-400'
                                            : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                                      }`}
                                  >
                                    <span className={`order-1 flex items-center justify-center w-6 h-6 rounded-lg text-[10px] font-black shrink-0 border ${!canViewSolutions
                                        ? selected
                                          ? 'bg-indigo-500 text-white border-indigo-400'
                                          : 'bg-slate-50 dark:bg-slate-950 border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                                        : isCorrectAns
                                          ? 'bg-emerald-500 text-white border-emerald-400'
                                          : selected && !isCorrectAns
                                            ? 'bg-rose-500 text-white border-rose-400'
                                            : 'bg-slate-50 dark:bg-slate-950 border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                                      }`}>
                                      {getOptionLetter(oIdx)}
                                    </span>

                                    <div className="order-3 sm:order-2 w-full sm:w-auto sm:flex-1 min-w-0">
                                      <RichQuizContent content={option.option_text} imageClassName="max-h-28" />
                                    </div>

                                    {!canViewSolutions && selected && (
                                      <span className="order-2 sm:order-3 ml-auto text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-300 shrink-0 whitespace-nowrap">
                                        Your Answer
                                      </span>
                                    )}
                                    {canViewSolutions && isCorrectAns && (
                                      <span className="order-2 sm:order-3 ml-auto text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 shrink-0 whitespace-nowrap">
                                        Correct
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 text-xs font-bold font-sans space-y-2">
                              <p className="text-slate-600 dark:text-slate-400">
                                Your Response:{' '}
                                <strong className={!canViewSolutions ? 'text-indigo-600 dark:text-indigo-400' : isCorrect ? 'text-emerald-500' : 'text-rose-500'}>
                                  {response?.text_response || 'No answer'}
                                </strong>
                              </p>
                              {canViewSolutions && (
                                <p className="text-slate-600 dark:text-slate-400">
                                  Correct Answer: <strong className="text-emerald-500">{question.correct_answer}</strong>
                                </p>
                              )}
                            </div>
                          )}

                          {/* Solution / Explanation Block */}
                          {canViewSolutions && question.explanation && question.explanation.trim() !== '' && (
                            <div className="mt-4 p-4 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900/50 space-y-1.5">
                              <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                                <BookOpen className="w-3.5 h-3.5" />
                                Solution / Explanation
                              </div>
                              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 leading-relaxed">
                                <RichQuizContent content={question.explanation} />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      </StudentLayout>
    );
  }

  // ----------------------------------------------------
  // RENDER COMPONENT: ACTIVE QUIZ ATTEMPT INTERACTIVE SOLVER
  // ----------------------------------------------------
  if (!quiz || !quiz.questions || quiz.questions.length === 0) {
    return (
      <StudentLayout>
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-12 text-center border border-slate-200/80 dark:border-slate-800 max-w-sm mx-auto shadow-saas">
          <AlertTriangle className="w-12 h-12 text-rose-500 mx-auto mb-4" />
          <h4 className="font-extrabold text-slate-800 dark:text-white text-lg">No Questions Found</h4>
          <p className="text-xs text-slate-400 mt-2 leading-relaxed">
            This quiz contains no questions. Please back to the assessments list.
          </p>
          <button onClick={() => navigate('/student/quizzes')} className="mt-4 py-2.5 px-6 rounded-xl bg-indigo-600 text-white text-xs font-bold transition-smooth">
            Back to Quizzes
          </button>
        </div>
      </StudentLayout>
    );
  }

  const currentQuestion = quiz.questions[currentQuestionIdx];
  const progress = ((currentQuestionIdx + 1) / quiz.questions.length) * 100;
  const isLastQuestion = currentQuestionIdx === quiz.questions.length - 1;

  const multipleCorrect = currentQuestion.question_type === 'multiple_choice' && (
    Boolean(currentQuestion.is_multiple_select) ||
    Boolean(currentQuestion.quiz_options && currentQuestion.quiz_options.filter(o => o.is_correct).length > 1)
  );

  const formatTimer = (secs) => {
    const mins = Math.floor(secs / 60);
    const remains = secs % 60;
    return `${mins}:${remains.toString().padStart(2, '0')}`;
  };

  const isQuestionAnswered = (questionId) => {
    const val = answers[questionId];
    return Array.isArray(val) ? val.length > 0 : val !== undefined && val !== null && val !== '';
  };

  const answeredCount = quiz.questions.filter((q) => isQuestionAnswered(q.id)).length;

  return (
    <StudentLayout>
      {loginType !== 'quiz' && <GoBackButton to={backPath} replace={true} />}

      {/* Quiz Solver Header */}
      <PageHeader
        title={quiz.title}
        subtitle={`Assessment in progress. Subject: ${quiz.subject}`}
        parentLabel={loginType === 'quiz' ? null : backLabel}
        parentPath={loginType === 'quiz' ? null : backPath}
        showBackButton={false}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">

        {/* Left Column: Core Question card (8 cols) */}
        <div className="lg:col-span-8 min-w-0 space-y-6">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-saas flex flex-col justify-between min-h-[340px] sm:min-h-[380px] relative overflow-hidden min-w-0">
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-indigo-600" />

            {/* Header info */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                  Question {currentQuestionIdx + 1} of {quiz.questions.length}
                </span>

                {/* Pulsing Timer block */}
                {timeLeft !== null && (
                  <div className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-smooth ${timeLeft < 60
                      ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-100 dark:border-rose-900 text-rose-500 animate-pulse'
                      : 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-100 dark:border-indigo-900/50 text-indigo-500 dark:text-indigo-400'
                    }`}>
                    <Clock className="w-3.5 h-3.5" />
                    Timer: {formatTimer(timeLeft)}
                  </div>
                )}
              </div>

              {/* Progress Line */}
              <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className="h-full bg-indigo-500 transition-all duration-300" style={{ width: `${progress}%` }} />
              </div>

              {/* Question Text */}
              <div className="text-base md:text-lg font-black text-slate-800 dark:text-white leading-snug font-sans pt-2">
                <RichQuizContent content={currentQuestion.question_text} />
              </div>
            </div>

            {/* Answer inputs options grid */}
            <div className="py-6 flex-grow flex flex-col justify-center">
              {currentQuestion.question_type === 'multiple_choice' ? (
                <div className="space-y-3">
                  {multipleCorrect && (
                    <p className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                      Multiple answers allowed — select all correct options.
                    </p>
                  )}
                  {currentQuestion.quiz_options && currentQuestion.quiz_options.map((option, oIdx) => {
                    const isChecked = multipleCorrect
                      ? (Array.isArray(answers[currentQuestion.id]) && answers[currentQuestion.id].includes(option.id))
                      : answers[currentQuestion.id] === option.id;

                    return (
                      <button
                        type="button"
                        key={option.id}
                        aria-pressed={isChecked}
                        onClick={() => {
                          if (multipleCorrect) {
                            const curAnswers = Array.isArray(answers[currentQuestion.id]) ? [...answers[currentQuestion.id]] : [];
                            if (!curAnswers.includes(option.id)) {
                              curAnswers.push(option.id);
                            } else {
                              const idx = curAnswers.indexOf(option.id);
                              curAnswers.splice(idx, 1);
                            }
                            handleAnswerChange(currentQuestion.id, curAnswers);
                          } else {
                            handleAnswerChange(
                              currentQuestion.id,
                              answers[currentQuestion.id] === option.id ? null : option.id
                            );
                          }
                        }}
                        className={`flex items-center gap-3 w-full text-left py-3.5 px-4 rounded-2xl text-xs font-bold border transition-smooth group ${isChecked
                            ? 'bg-indigo-50 dark:bg-indigo-950/45 border-indigo-300 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 shadow-sm'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-350 dark:hover:border-slate-700 text-slate-600 dark:text-slate-405'
                          }`}
                      >
                        <span className={`flex items-center justify-center w-6 h-6 rounded-lg text-[10px] font-black shrink-0 border transition-smooth ${isChecked
                            ? 'bg-indigo-500 text-white border-indigo-400'
                            : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 group-hover:bg-slate-100 dark:group-hover:bg-slate-850'
                          }`}>
                          {getOptionLetter(oIdx)}
                        </span>
                        <div className="flex-grow min-w-0">
                          <RichQuizContent content={option.option_text} imageClassName="max-h-28" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <input
                  type="text"
                  value={answers[currentQuestion.id] || ''}
                  onChange={(e) => handleAnswerChange(currentQuestion.id, e.target.value)}
                  placeholder="Enter your short written response here..."
                  className="w-full p-4 text-xs rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950 text-slate-700 dark:text-slate-205 placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-900 focus:ring-4 focus:ring-indigo-500/10 transition-smooth font-bold"
                />
              )}

              {isQuestionAnswered(currentQuestion.id) && (
                <div className="flex justify-end pt-3">
                  <button
                    type="button"
                    onClick={() => handleClearAnswer(currentQuestion.id)}
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:border-rose-200 dark:hover:border-rose-900 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 text-[11px] font-bold transition-smooth disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Clear Response
                  </button>
                </div>
              )}
            </div>

            {/* Pagination buttons */}
            {isLastQuestion ? (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 border-t border-slate-100 dark:border-slate-800 pt-4 sm:pt-5 shrink-0 min-w-0">
                <button
                  type="button"
                  onClick={() => setCurrentQuestionIdx(Math.max(0, currentQuestionIdx - 1))}
                  disabled={currentQuestionIdx === 0 || isSubmitting}
                  className="flex items-center justify-center gap-2 w-full sm:w-auto min-h-[44px] py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-850 text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 font-bold text-xs tracking-wide whitespace-nowrap transition-smooth active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  Previous
                </button>

                <button
                  type="button"
                  onClick={handleSubmitQuiz}
                  disabled={isSubmitting}
                  className="flex items-center justify-center gap-2 w-full sm:w-auto min-h-[46px] sm:min-h-[44px] py-3 sm:py-2.5 px-5 sm:px-6 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-extrabold text-sm sm:text-xs tracking-wide whitespace-nowrap shadow-lg shadow-emerald-500/25 hover:shadow-xl hover:shadow-emerald-500/30 transition-all active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed disabled:active:scale-100"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      Submit Quiz
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2.5 sm:gap-3 border-t border-slate-100 dark:border-slate-800 pt-4 sm:pt-5 shrink-0 min-w-0">
                <button
                  type="button"
                  onClick={() => setCurrentQuestionIdx(Math.max(0, currentQuestionIdx - 1))}
                  disabled={currentQuestionIdx === 0 || isSubmitting}
                  className="flex items-center justify-center gap-1.5 sm:gap-2 min-w-0 min-h-[44px] py-2.5 px-3 sm:px-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-850 text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 font-bold text-xs tracking-wide whitespace-nowrap transition-smooth active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  <span className="sm:hidden">Prev</span>
                  <span className="hidden sm:inline">Previous</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCurrentQuestionIdx(currentQuestionIdx + 1)}
                  className="flex items-center justify-center gap-1.5 sm:gap-2 min-w-0 min-h-[44px] py-2.5 px-3 sm:px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs tracking-wide whitespace-nowrap shadow-md shadow-indigo-600/20 hover:shadow-lg hover:shadow-indigo-600/30 transition-all active:scale-[0.98]"
                >
                  <span className="sm:hidden">Next</span>
                  <span className="hidden sm:inline">Next Question</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Question Navigator Index (4 cols) */}
        <div className="lg:col-span-4 min-w-0 space-y-6">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-saas space-y-5 sm:space-y-6">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-black text-slate-800 dark:text-white text-sm tracking-tight font-sans">Question Navigator Matrix</h3>
                <p className="text-[10px] font-bold text-slate-400 mt-0.5 uppercase tracking-wider">Index Tracker</p>
              </div>
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/50 text-[10px] font-extrabold text-indigo-600 dark:text-indigo-400 whitespace-nowrap shrink-0">
                {answeredCount}/{quiz.questions.length} Done
              </span>
            </div>

            {/* Dot grid */}
            <div className="grid grid-cols-5 gap-3">
              {quiz.questions.map((q, idx) => {
                const isAnswered = isQuestionAnswered(q.id);
                const isCurrent = idx === currentQuestionIdx;

                return (
                  <button
                    key={q.id}
                    onClick={() => setCurrentQuestionIdx(idx)}
                    className={`flex items-center justify-center h-10 rounded-xl text-xs font-black transition-smooth border shadow-sm ${isCurrent
                        ? 'bg-indigo-600 text-white border-indigo-500 shadow-indigo-600/20'
                        : isAnswered
                          ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-900/50'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-400 dark:text-slate-600 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-850 hover:text-slate-600'
                      }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            {/* Grid Legend indicators */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2 text-[9px] font-black uppercase text-slate-400 dark:text-slate-500 tracking-wide text-center">
              <div className="flex flex-col items-center gap-1">
                <span className="w-4 h-4 rounded-md bg-indigo-600 border border-indigo-500 shrink-0" />
                Current
              </div>
              <div className="flex flex-col items-center gap-1">
                <span className="w-4 h-4 rounded-md bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900/50 shrink-0" />
                Answered
              </div>
              <div className="flex flex-col items-center gap-1">
                <span className="w-4 h-4 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shrink-0" />
                Skipped
              </div>
            </div>
          </div>
        </div>
      </div>
    </StudentLayout>
  );
};

export default QuizPage;
