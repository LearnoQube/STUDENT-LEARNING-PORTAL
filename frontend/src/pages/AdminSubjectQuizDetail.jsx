import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ClipboardList,
  Trophy,
  Activity,
  Trash2,
  TicketCheck,
  RefreshCw,
  HelpCircle,
  Clock,
  Users,
  Award,
  Globe,
  Lock,
  CheckCircle2,
  Eye,
  EyeOff
} from 'lucide-react';
import AdminLayout from '../layouts/AdminLayout';
import { useDialog } from '../context/DialogContext';
import { getApiUrl, quizAPI } from '../services/api';
import { formatSubmissionDate } from '../utils/dateHelper';

const VALID_SUBJECTS = ['TELUGU', 'HINDI', 'ENGLISH', 'SOCIAL', 'PHYSICS', 'CHEMISTRY', 'BIOLOGY', 'MATHS'];

const normalizeQuiz = (q, attemptsCount = 0) => {
  if (!q) return null;
  const totalQuestions =
    q.questions !== undefined && !Array.isArray(q.questions)
      ? q.questions
      : q.total_questions ?? (Array.isArray(q.questions) ? q.questions.length : 0);
  return {
    id: q.id,
    title: q.title || 'Untitled Quiz',
    description: q.description || '',
    subject: q.subject || '',
    questions: totalQuestions,
    passRate: q.passRate || `${q.passing_score || 50}%`,
    limit: q.limit || `${q.time_limit_minutes || 30} mins`,
    attempts: q.attempts !== undefined ? q.attempts : attemptsCount,
    status: q.status || (q.is_published ? 'Active' : 'Draft'),
    chapter: q.chapter || '1',
    difficulty: q.difficulty || 'Medium',
    class: q.class || 'All Classes',
    visibility: q.visibility || 'Premium Only',
    solutions_released: Boolean(q.solutions_released),
    show_leaderboard: q.show_leaderboard !== false,
    is_competitive: Boolean(q.is_competitive),
    scheduled_start_at: q.scheduled_start_at || null,
    registration_end_at: q.registration_end_at || null,
    default_registration_end_at: q.default_registration_end_at || null,
    has_custom_registration_deadline: Boolean(q.has_custom_registration_deadline),
    slot_capacity: q.slot_capacity || 50,
    slot_gap_minutes: q.slot_gap_minutes ?? 15,
    registered_count: q.registered_count || 0
  };
};

const AdminSubjectQuizDetail = () => {
  const { subjectName, quizId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { showAlert, showConfirm } = useDialog();

  const currentSubject = (subjectName || '').toUpperCase();
  const subjectSlug = (subjectName || '').toLowerCase();
  const isValid = VALID_SUBJECTS.includes(currentSubject);

  const fallbackBackTo = (() => {
    const params = new URLSearchParams();
    const qt = searchParams.get('quizType');
    const cls = searchParams.get('class');
    if (qt) params.set('quizType', qt);
    if (cls && qt !== 'competitive') params.set('class', cls);
    const qs = params.toString();
    return `/admin/subject/${subjectSlug}/quizzes${qs ? `?${qs}` : ''}`;
  })();

  const backTo = location.state?.backTo || fallbackBackTo;
  const hasInitialQuiz = Boolean(location.state?.quiz);

  const [quiz, setQuiz] = useState(() => normalizeQuiz(location.state?.quiz));
  const [fullQuizData, setFullQuizData] = useState(null);
  const [loading, setLoading] = useState(!hasInitialQuiz);
  const [error, setError] = useState('');
  const [updatingVisibility, setUpdatingVisibility] = useState(false);
  const [updatingLeaderboard, setUpdatingLeaderboard] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadQuiz = useCallback(async () => {
    if (!isValid || !quizId) return;
    setError('');
    const headers = {
      Authorization: `Bearer ${localStorage.getItem('token')}`
    };
    try {
      const [quizRes, attemptsRes] = await Promise.all([
        fetch(`${getApiUrl()}/quizzes/${quizId}`, { headers }),
        fetch(`${getApiUrl()}/quizzes/${quizId}/all-attempts`, { headers }).catch(() => null)
      ]);

      if (!quizRes.ok) {
        const errData = await quizRes.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to load quiz details.');
      }

      const quizData = await quizRes.json();
      setFullQuizData(quizData);

      let attemptsCount = 0;
      if (attemptsRes && attemptsRes.ok) {
        const attData = await attemptsRes.json().catch(() => ({}));
        attemptsCount = attData.attempts ? attData.attempts.length : 0;
      }

      setQuiz((prev) => ({
        ...normalizeQuiz(quizData, attemptsCount),
        registered_count: quizData.registered_count ?? prev?.registered_count ?? 0,
        has_custom_registration_deadline:
          quizData.has_custom_registration_deadline !== undefined
            ? Boolean(quizData.has_custom_registration_deadline)
            : Boolean(prev?.has_custom_registration_deadline),
        default_registration_end_at:
          quizData.default_registration_end_at || prev?.default_registration_end_at || null
      }));
    } catch (err) {
      if (!hasInitialQuiz) {
        setError(err.message || 'Failed to load quiz details.');
      }
    } finally {
      setLoading(false);
    }
  }, [isValid, quizId, hasInitialQuiz]);

  useEffect(() => {
    if (!isValid) {
      navigate('/admin/dashboard');
      return;
    }
    loadQuiz();
  }, [isValid, navigate, loadQuiz]);

  const handleToggleVisibility = async () => {
    if (!quiz || updatingVisibility) return;
    const currentVisibility = quiz.visibility || 'Premium Only';
    const nextVisibility = currentVisibility === 'Public' ? 'Premium Only' : 'Public';
    setUpdatingVisibility(true);
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/${quiz.id}/visibility`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ visibility: nextVisibility })
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to update quiz visibility');
      }
      setQuiz((prev) => ({ ...prev, visibility: nextVisibility }));
      showAlert(
        `Visibility updated to ${nextVisibility === 'Public' ? 'Free (Public)' : 'Premium Only'}.`,
        'success'
      );
    } catch (err) {
      showAlert('Error updating visibility: ' + err.message, 'error');
    } finally {
      setUpdatingVisibility(false);
    }
  };

  const handleToggleLeaderboard = async () => {
    if (!quiz || updatingLeaderboard) return;
    const nextValue = quiz.show_leaderboard === false;
    setUpdatingLeaderboard(true);
    try {
      await quizAPI.toggleLeaderboardVisibility(quiz.id, nextValue);
      setQuiz((prev) => ({ ...prev, show_leaderboard: nextValue }));
      showAlert(
        nextValue
          ? 'Leaderboard enabled for this quiz. Students can see their rank inside the quiz.'
          : 'Leaderboard hidden for this quiz. Students will not see ranks or standings.',
        'success'
      );
    } catch (err) {
      const msg = err?.response?.data?.error || err.message || 'Failed to update leaderboard setting';
      showAlert('Error updating leaderboard setting: ' + msg, 'error');
    } finally {
      setUpdatingLeaderboard(false);
    }
  };

  const handleDeleteQuiz = async () => {
    if (!quiz || deleting) return;
    const confirmed = await showConfirm({
      title: 'Delete Quiz?',
      message: 'Are you sure you want to delete this quiz? This action cannot be undone.',
      confirmText: 'Yes, Delete',
      cancelText: 'Cancel',
      variant: 'danger'
    });
    if (!confirmed) return;

    setDeleting(true);
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/${quiz.id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (!response.ok) {
        throw new Error('Failed to delete quiz');
      }
      showAlert('Quiz deleted successfully', 'success');
      navigate(backTo, { replace: true });
    } catch (err) {
      showAlert('Error deleting quiz: ' + err.message, 'error');
      setDeleting(false);
    }
  };

  const handleOpenQuestions = () => {
    if (!quiz?.id) return;
    navigate(`/admin/subject/${subjectSlug}/quizzes/${quiz.id}/questions${location.search}`, {
      state: { backTo: `${location.pathname}${location.search}`, fullQuizData }
    });
  };

  const handleOpenPerformance = () => {
    if (!quiz?.id) return;
    navigate(`/admin/subject/${subjectSlug}/quizzes/${quiz.id}/performance`, {
      state: { backTo: `${location.pathname}${location.search}`, quiz }
    });
  };

  const handleOpenSlotRegistrations = () => {
    if (!quiz?.id) return;
    navigate(`/admin/subject/${subjectSlug}/quizzes/${quiz.id}/registrations${location.search}`, {
      state: { backTo: `${location.pathname}${location.search}`, quiz }
    });
  };

  if (!isValid) return null;

  const isPublic = (quiz?.visibility || 'Premium Only') === 'Public';
  const isActive = (quiz?.status || 'Active').toLowerCase() === 'active';

  return (
    <AdminLayout
      selectedSubject={currentSubject}
      setSelectedSubject={() => {}}
      searchQuery=""
      setSearchQuery={() => {}}
    >
      <div className="flex flex-col gap-6 pb-12 max-w-4xl">
        {/* Back Button */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(backTo)}
            className="flex items-center gap-1.5 py-2 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400 font-bold text-xs transition-colors shadow-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to {currentSubject} Quizzes
          </button>
        </div>

        {loading ? (
          <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas flex flex-col items-center justify-center py-20 gap-3">
            <RefreshCw className="w-7 h-7 animate-spin text-indigo-500" />
            <span className="text-xs font-black text-slate-400 uppercase tracking-widest">
              Loading Quiz Details...
            </span>
          </div>
        ) : error && !quiz ? (
          <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-rose-200 dark:border-rose-900/40 shadow-saas p-10 text-center space-y-4">
            <p className="text-sm font-bold text-rose-600 dark:text-rose-400">{error}</p>
            <button
              type="button"
              onClick={() => navigate(backTo)}
              className="inline-flex items-center gap-1.5 py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Return to Quizzes List
            </button>
          </div>
        ) : (
          quiz && (
            <>
              {/* Title & Overview Card */}
              <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas p-6 sm:p-8 space-y-4">
                <div className="flex items-start gap-4">
                  <div
                    className={`w-12 h-12 rounded-2xl border flex items-center justify-center shadow-sm shrink-0 ${
                      quiz.is_competitive
                        ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/40 text-amber-600 dark:text-amber-400'
                        : 'bg-emerald-50 dark:bg-slate-900 border-emerald-100 dark:border-indigo-950/40 text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {quiz.is_competitive ? (
                      <Trophy className="w-6 h-6" />
                    ) : (
                      <ClipboardList className="w-6 h-6" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-black text-indigo-500 uppercase tracking-widest">
                        {currentSubject} • Unit {quiz.chapter || '1'} • {quiz.difficulty || 'Medium'} • {quiz.class || 'All Classes'}
                      </span>
                      {quiz.is_competitive ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-amber-700 dark:text-amber-400 text-[9px] font-black uppercase tracking-wider">
                          Competitive
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/50 text-indigo-600 dark:text-indigo-400 text-[9px] font-black uppercase tracking-wider">
                          Normal
                        </span>
                      )}
                    </div>
                    <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white leading-snug break-words">
                      {quiz.title}
                    </h1>
                    {quiz.is_competitive && quiz.scheduled_start_at && (
                      <p className="text-xs font-bold text-amber-600 dark:text-amber-400">
                        Starts: {formatSubmissionDate(quiz.scheduled_start_at)}
                        {quiz.registration_end_at
                          ? ` • Reg. Ends: ${formatSubmissionDate(quiz.registration_end_at)}${
                              quiz.has_custom_registration_deadline ? ' (Extended)' : ''
                            }`
                          : ''}
                        {` • ${quiz.registered_count || 0} reg (${quiz.slot_capacity || 50}/slot, ${
                          quiz.slot_gap_minutes ?? 15
                        }m gap)`}
                      </p>
                    )}
                    {quiz.description && (
                      <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 leading-relaxed whitespace-pre-line break-words">
                        {quiz.description}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Details & Actions Card */}
              <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas p-6 sm:p-8 space-y-6">
                <div className="space-y-1">
                  <span className="text-[10px] font-black text-indigo-500 uppercase tracking-widest">
                    Assessment Properties
                  </span>
                  <h2 className="text-base font-black text-slate-900 dark:text-white tracking-tight">
                    Details &amp; Settings
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {/* Questions Count */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-2">
                    <span className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                      <HelpCircle className="w-3.5 h-3.5" />
                      Questions Count
                    </span>
                    <p className="text-sm font-mono font-black text-slate-800 dark:text-slate-200">
                      {quiz.questions} Qs
                    </p>
                  </div>

                  {/* Duration Limit */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-2">
                    <span className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                      <Clock className="w-3.5 h-3.5" />
                      Duration Limit
                    </span>
                    <p className="text-sm font-mono font-black text-slate-800 dark:text-slate-200">
                      {quiz.limit}
                    </p>
                  </div>

                  {/* Student Attempts */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-2">
                    <span className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                      <Users className="w-3.5 h-3.5" />
                      Student Attempts
                    </span>
                    <p className="text-sm font-mono font-black text-slate-800 dark:text-slate-200">
                      {quiz.attempts || 0} attempts
                    </p>
                  </div>

                  {/* Average Pass Rate */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-2">
                    <span className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                      <Award className="w-3.5 h-3.5" />
                      Average Pass Rate
                    </span>
                    <p className="text-sm font-mono font-black text-emerald-600 dark:text-emerald-400">
                      {quiz.passRate || '50%'}
                    </p>
                  </div>

                  {/* Visibility */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-2">
                    <span className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                      {isPublic ? <Globe className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                      Visibility
                    </span>
                    <div>
                      <button
                        type="button"
                        onClick={handleToggleVisibility}
                        disabled={updatingVisibility}
                        title="Click to toggle Free / Premium"
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider transition-opacity hover:opacity-80 disabled:opacity-50 cursor-pointer ${
                          isPublic
                            ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/40'
                            : 'bg-indigo-50 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-900/40'
                        }`}
                      >
                        {updatingVisibility
                          ? 'Updating...'
                          : isPublic
                          ? 'Free (Public)'
                          : 'Premium Only'}
                      </button>
                    </div>
                  </div>

                  {/* Status */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-2">
                    <span className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Status
                    </span>
                    <div>
                      <span
                        className={`inline-block px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider ${
                          isActive
                            ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/40'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {quiz.status || 'Active'}
                      </span>
                    </div>
                  </div>

                  {/* Quiz Leaderboard */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-2">
                    <span className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                      <Trophy className="w-3.5 h-3.5" />
                      Quiz Leaderboard
                    </span>
                    <div>
                      <button
                        type="button"
                        onClick={handleToggleLeaderboard}
                        disabled={updatingLeaderboard}
                        title="Click to show or hide leaderboard for this quiz"
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider transition-opacity hover:opacity-80 disabled:opacity-50 cursor-pointer ${
                          quiz.show_leaderboard !== false
                            ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/40'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {updatingLeaderboard
                          ? 'Updating...'
                          : quiz.show_leaderboard !== false
                          ? 'Shown'
                          : 'Hidden'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <span className="block text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                    Actions
                  </span>
                  <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
                    <button
                      type="button"
                      onClick={handleOpenQuestions}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black tracking-wide transition-colors shadow-sm"
                    >
                      <Eye className="w-4 h-4" />
                      View Questions
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenPerformance}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl border border-indigo-200 dark:border-indigo-900/40 bg-indigo-50 dark:bg-indigo-950/30 hover:bg-indigo-100 dark:hover:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-xs font-black tracking-wide transition-colors"
                    >
                      <Activity className="w-4 h-4" />
                      Student Performance
                    </button>
                    {quiz.is_competitive && quiz.scheduled_start_at && (
                      <button
                        type="button"
                        onClick={handleOpenSlotRegistrations}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-xs font-black tracking-wide transition-colors"
                      >
                        <TicketCheck className="w-4 h-4" />
                        Slot Registrations ({quiz.registered_count || 0})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleToggleVisibility}
                      disabled={updatingVisibility}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black tracking-wide transition-colors disabled:opacity-50"
                    >
                      {isPublic ? <Lock className="w-4 h-4" /> : <Globe className="w-4 h-4" />}
                      {isPublic ? 'Make Premium Only' : 'Make Free (Public)'}
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleLeaderboard}
                      disabled={updatingLeaderboard}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black tracking-wide transition-colors disabled:opacity-50"
                    >
                      {quiz.show_leaderboard !== false ? <EyeOff className="w-4 h-4" /> : <Trophy className="w-4 h-4" />}
                      {quiz.show_leaderboard !== false ? 'Hide Leaderboard' : 'Show Leaderboard'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteQuiz}
                      disabled={deleting}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl border border-rose-200 dark:border-rose-900/40 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-xs font-black tracking-wide transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                      {deleting ? 'Deleting...' : 'Delete Quiz'}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )
        )}
      </div>
    </AdminLayout>
  );
};

export default AdminSubjectQuizDetail;
