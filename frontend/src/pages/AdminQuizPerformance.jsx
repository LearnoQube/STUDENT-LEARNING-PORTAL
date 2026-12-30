import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronRight,
  ClipboardList,
  Lock,
  Unlock,
  RefreshCw,
  Search,
  Users,
  CheckCircle2,
  XCircle,
  TrendingUp,
  RotateCcw,
  Eye,
  EyeOff,
  Trophy,
  Clock
} from 'lucide-react';
import AdminLayout from '../layouts/AdminLayout';
import { useDialog } from '../context/DialogContext';
import { getApiUrl, quizAPI } from '../services/api';
import { formatSubmissionDate } from '../utils/dateHelper';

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
  if (!safeSecs) return '—';
  const hours = Math.floor(safeSecs / 3600);
  const minutes = Math.floor((safeSecs % 3600) / 60);
  const secs = safeSecs % 60;
  const parts = [];
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (secs > 0 || parts.length === 0) parts.push(`${secs}s`);
  return parts.join(' ');
};

const AdminQuizPerformance = () => {
  const { subjectName, quizId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { showAlert, showConfirm } = useDialog();

  const currentSubject = (subjectName || '').toUpperCase();
  const subjectSlug = (subjectName || '').toLowerCase();
  const backTo = location.state?.backTo || `/admin/subject/${subjectSlug}/quizzes`;

  const [quiz, setQuiz] = useState(location.state?.quiz || null);
  const [attempts, setAttempts] = useState([]);
  const [solutionsMeta, setSolutionsMeta] = useState({
    is_competitive: false,
    show_leaderboard: true,
    solutions_released: false,
    all_submitted: false,
    submitted_count: 0,
    total_assigned: 0,
    total_slots: 0,
    completed_slots: 0
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [updatingSolutionRelease, setUpdatingSolutionRelease] = useState(false);
  const [updatingLeaderboard, setUpdatingLeaderboard] = useState(false);
  const [updatingStudentSolutionId, setUpdatingStudentSolutionId] = useState(null);
  const [resettingAttemptId, setResettingAttemptId] = useState(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'passed' | 'failed'

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError('');

    const headers = {
      Authorization: `Bearer ${localStorage.getItem('token')}`
    };

    try {
      const [quizRes, attemptsRes] = await Promise.all([
        fetch(`${getApiUrl()}/quizzes/${quizId}`, { headers }),
        fetch(`${getApiUrl()}/quizzes/${quizId}/all-attempts`, { headers })
      ]);

      if (quizRes.ok) {
        const quizData = await quizRes.json();
        setQuiz({
          id: quizData.id,
          title: quizData.title,
          subject: quizData.subject,
          questions: quizData.total_questions ?? quizData.questions?.length ?? 0,
          limit: `${quizData.time_limit_minutes || 30} mins`,
          passRate: `${quizData.passing_score || 50}%`,
          chapter: quizData.chapter || '1',
          difficulty: quizData.difficulty || 'Medium',
          class: quizData.class || 'All Classes',
          status: quizData.is_published ? 'Active' : 'Draft',
          is_competitive: Boolean(quizData.is_competitive)
        });
      }

      if (!attemptsRes.ok) {
        const errData = await attemptsRes.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to load student attempts');
      }

      const attemptsData = await attemptsRes.json();
      setAttempts(attemptsData.attempts || []);
      setSolutionsMeta({
        is_competitive: Boolean(attemptsData.is_competitive),
        show_leaderboard: attemptsData.show_leaderboard !== false,
        solutions_released: Boolean(attemptsData.solutions_released),
        all_submitted: Boolean(attemptsData.all_submitted),
        submitted_count: attemptsData.submitted_count ?? 0,
        total_assigned: attemptsData.total_assigned ?? 0,
        total_slots: attemptsData.total_slots ?? 0,
        completed_slots: attemptsData.completed_slots ?? 0
      });
    } catch (err) {
      console.error('Error loading quiz performance:', err);
      setError(err.message || 'Unable to load performance overview.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [quizId]);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const handleToggleLeaderboard = async () => {
    const nextValue = !solutionsMeta.show_leaderboard;
    setUpdatingLeaderboard(true);
    try {
      await quizAPI.toggleLeaderboardVisibility(quizId, nextValue);
      setSolutionsMeta((prev) => ({ ...prev, show_leaderboard: nextValue }));
      showAlert(
        nextValue
          ? 'Leaderboard enabled for this quiz.'
          : 'Leaderboard hidden for this quiz.',
        'success'
      );
    } catch (err) {
      const msg = err?.response?.data?.error || err.message || 'Failed to update leaderboard setting';
      showAlert('Error updating leaderboard setting: ' + msg, 'error');
    } finally {
      setUpdatingLeaderboard(false);
    }
  };

  const handleToggleQuizSolutionsRelease = async () => {
    const nextReleased = !solutionsMeta.solutions_released;
    setUpdatingSolutionRelease(true);
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/${quizId}/solutions-release`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ released: nextReleased })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update solutions release');
      }
      setSolutionsMeta((prev) => ({
        ...prev,
        solutions_released: Boolean(data.solutions_released),
        all_submitted: Boolean(data.all_submitted),
        submitted_count: data.submitted_count ?? prev.submitted_count,
        total_assigned: data.total_assigned ?? prev.total_assigned
      }));
    } catch (err) {
      showAlert('Error updating solutions release: ' + err.message, 'error');
    } finally {
      setUpdatingSolutionRelease(false);
    }
  };

  const handleToggleStudentSolutions = async (attempt) => {
    if (!attempt?.student_id) return;
    const nextEnabled = !attempt.solutions_enabled;
    setUpdatingStudentSolutionId(attempt.student_id);
    try {
      const response = await fetch(
        `${getApiUrl()}/quizzes/${quizId}/students/${attempt.student_id}/solutions`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${localStorage.getItem('token')}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ enabled: nextEnabled })
        }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update student solution access');
      }
      setAttempts((prev) =>
        prev.map((a) =>
          a.student_id === attempt.student_id
            ? { ...a, solutions_enabled: Boolean(data.solutions_enabled) }
            : a
        )
      );
    } catch (err) {
      showAlert('Error updating student solution access: ' + err.message, 'error');
    } finally {
      setUpdatingStudentSolutionId(null);
    }
  };

  const handleResetAttempt = async (attemptId) => {
    const confirmed = await showConfirm({
      title: 'Reset Student Attempt?',
      message:
        "Are you sure you want to reset this student's attempt? This will permanently delete their score and answers, allowing them to retake the quiz.",
      confirmText: 'Yes, Reset',
      cancelText: 'Cancel',
      variant: 'danger'
    });
    if (!confirmed) return;

    setResettingAttemptId(attemptId);
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/attempt/${attemptId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed response');
      }
      showAlert('Student attempt reset successfully.', 'success');
      await loadData(true);
    } catch (err) {
      showAlert('Error resetting attempt: ' + err.message, 'error');
    } finally {
      setResettingAttemptId(null);
    }
  };

  const handleOpenResponse = (attempt) => {
    navigate(`/admin/subject/${subjectSlug}/quizzes/${quizId}/responses/${attempt.id}`, {
      state: {
        backTo: `/admin/subject/${subjectSlug}/quizzes/${quizId}/performance`,
        parentBackTo: backTo,
        attempt,
        quizTitle: quiz?.title
      }
    });
  };

  const summary = useMemo(() => {
    const total = attempts.length;
    const passed = attempts.filter((a) => a.is_passed).length;
    const avgPct =
      total > 0
        ? Math.round(attempts.reduce((sum, a) => sum + (Number(a.percentage) || 0), 0) / total)
        : 0;
    const passPct = total > 0 ? Math.round((passed / total) * 100) : 0;
    return { total, passed, failed: total - passed, avgPct, passPct };
  }, [attempts]);

  const filteredAttempts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return attempts.filter((attempt) => {
      if (statusFilter === 'passed' && !attempt.is_passed) return false;
      if (statusFilter === 'failed' && attempt.is_passed) return false;
      if (!q) return true;
      const name = (attempt.users?.full_name || '').toLowerCase();
      const email = (attempt.users?.email || '').toLowerCase();
      return name.includes(q) || email.includes(q);
    });
  }, [attempts, searchQuery, statusFilter]);

  const unlockedGlobally = solutionsMeta.solutions_released || solutionsMeta.all_submitted;
  const isCompetitive = Boolean(quiz?.is_competitive || solutionsMeta.is_competitive);
  const hasAnySlot = attempts.some((a) => a.slot_number !== null && a.slot_number !== undefined);
  const hasSubSecondTieBreak = useMemo(() => {
    if (!isCompetitive) return false;
    return attempts.some((a, idx, arr) => {
      if (idx === 0) return false;
      const prev = arr[idx - 1];
      return (
        Number(a.marks_obtained) === Number(prev.marks_obtained) &&
        Number(a.time_taken) === Number(prev.time_taken) &&
        a.time_taken_ms !== prev.time_taken_ms
      );
    });
  }, [attempts, isCompetitive]);

  return (
    <AdminLayout>
      <div className="w-full space-y-4 sm:space-y-6 pb-8">
        {/* Top Back Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(backTo)}
            className="inline-flex items-center gap-2 py-2 px-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 font-bold text-xs tracking-wide shadow-sm transition-all cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Quizzes
          </button>

          <button
            type="button"
            disabled={loading || refreshing}
            onClick={() => loadData(true)}
            className="inline-flex items-center gap-2 py-2 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold text-xs transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>

        {/* Full-Width Page Header Card */}
        <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 !p-4 sm:!p-6 shadow-saas">
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-indigo-500 via-purple-500 to-cyan-500" />

          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between !gap-3 lg:!gap-4">
            <div className="space-y-1.5 sm:space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-widest">
                <span>Admin Hub</span>
                <ChevronRight className="w-3 h-3 text-slate-300 shrink-0" />
                <button
                  type="button"
                  onClick={() => navigate(backTo)}
                  className="hover:text-indigo-500 transition-colors cursor-pointer"
                >
                  {currentSubject || 'Subject'}
                </button>
                <ChevronRight className="w-3 h-3 text-slate-300 shrink-0" />
                <span className="text-slate-600 dark:text-slate-300">Performance Overview</span>
              </div>

              <h1 className="text-lg sm:text-2xl md:text-3xl font-extrabold text-slate-800 dark:text-slate-100 tracking-tight leading-snug font-sans">
                Student Performance Overview
              </h1>

              <p className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide break-words">
                Assessment: {quiz?.title || 'Loading assessment...'}
                {quiz?.questions !== undefined ? ` (${quiz.questions} Qs)` : ''}
              </p>
            </div>

            {quiz && (
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
                <span
                  className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl border text-[10px] sm:text-[11px] font-black uppercase tracking-wider ${
                    quiz.is_competitive
                      ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/40 text-amber-700 dark:text-amber-300'
                      : 'bg-indigo-50 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-900/40 text-indigo-700 dark:text-indigo-300'
                  }`}
                >
                  {quiz.is_competitive ? 'Competitive' : 'Normal'}
                </span>
                {quiz.chapter && (
                  <span className="px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] sm:text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Unit {quiz.chapter}
                  </span>
                )}
                {quiz.difficulty && (
                  <span className="px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/40 text-[10px] sm:text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                    {quiz.difficulty}
                  </span>
                )}
                {quiz.limit && (
                  <span className="px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] sm:text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {quiz.limit}
                  </span>
                )}
                {quiz.passRate && (
                  <span className="px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/40 text-[10px] sm:text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    Pass: {quiz.passRate}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Summary KPI Cards */}
        {!loading && !error && (
          <div className="grid grid-cols-2 lg:grid-cols-4 !gap-2.5 sm:!gap-4">
            <div className="!p-3.5 sm:!p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-[10px] font-black uppercase tracking-widest">Submitted</span>
                <Users className="w-4 h-4 text-indigo-500 shrink-0" />
              </div>
              <p className="text-xl sm:text-2xl font-extrabold text-slate-800 dark:text-slate-100 mt-1.5 font-mono">
                {solutionsMeta.total_assigned > 0
                  ? `${solutionsMeta.submitted_count} / ${solutionsMeta.total_assigned}`
                  : summary.total}
              </p>
              <p className="text-[10px] sm:text-[11px] font-semibold text-slate-400 mt-0.5 leading-snug">
                {summary.total} attempt{summary.total === 1 ? '' : 's'} recorded
              </p>
            </div>

            <div className="!p-3.5 sm:!p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-[10px] font-black uppercase tracking-widest">Avg Score</span>
                <TrendingUp className="w-4 h-4 text-cyan-500 shrink-0" />
              </div>
              <p className="text-xl sm:text-2xl font-extrabold text-slate-800 dark:text-slate-100 mt-1.5 font-mono">
                {summary.avgPct}%
              </p>
              <p className="text-[10px] sm:text-[11px] font-semibold text-slate-400 mt-0.5 leading-snug">
                Across submitted attempts
              </p>
            </div>

            <div className="!p-3.5 sm:!p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-[10px] font-black uppercase tracking-widest">Pass Rate</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              </div>
              <p className="text-xl sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1.5 font-mono">
                {summary.passPct}%
              </p>
              <p className="text-[10px] sm:text-[11px] font-semibold text-slate-400 mt-0.5 leading-snug">
                {summary.passed} passed • {summary.failed} failed
              </p>
            </div>

            <div className="!p-3.5 sm:!p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-[10px] font-black uppercase tracking-widest">Solutions</span>
                {unlockedGlobally ? (
                  <Unlock className="w-4 h-4 text-emerald-500 shrink-0" />
                ) : (
                  <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                )}
              </div>
              <p
                className={`text-lg sm:text-xl font-extrabold mt-1.5 ${
                  unlockedGlobally
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {unlockedGlobally ? 'Unlocked' : 'Locked'}
              </p>
              <p className="text-[10px] sm:text-[11px] font-semibold text-slate-400 mt-0.5 leading-snug">
                {solutionsMeta.solutions_released
                  ? 'Released globally'
                  : solutionsMeta.all_submitted
                    ? 'All students submitted'
                    : 'Awaiting submissions'}
              </p>
            </div>
          </div>
        )}

        {/* Solutions Release Control Bar */}
        {!loading && !error && (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between !gap-3 sm:!gap-4 !p-4 sm:!p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  unlockedGlobally
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/40 text-emerald-600 dark:text-emerald-400'
                    : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/40 text-amber-600 dark:text-amber-400'
                }`}
              >
                {unlockedGlobally ? <Unlock className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
              </div>
              <div>
                <p className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                  {isCompetitive
                    ? (solutionsMeta.solutions_released
                        ? 'Results & Solutions Released to Everyone'
                        : solutionsMeta.all_submitted
                          ? 'All Students in All Slots Submitted — Results Published'
                          : 'Results & Solutions Locked Until All Students Finish')
                    : (solutionsMeta.solutions_released
                        ? 'Solutions Released to Everyone'
                        : solutionsMeta.all_submitted
                          ? 'All Assigned Students Submitted — Solutions Unlocked'
                          : 'Solutions Locked Until All Students Submit')}
                </p>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                  {solutionsMeta.total_assigned > 0
                    ? `${solutionsMeta.submitted_count} / ${solutionsMeta.total_assigned} ${isCompetitive && solutionsMeta.total_slots > 0 ? 'registered' : 'assigned'} students submitted${isCompetitive && solutionsMeta.total_slots > 0 ? ` • ${solutionsMeta.completed_slots} / ${solutionsMeta.total_slots} slots finished` : ''}`
                    : 'No assigned students recorded yet'}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={updatingSolutionRelease}
              onClick={handleToggleQuizSolutionsRelease}
              className={`inline-flex items-center justify-center gap-2 w-full sm:w-auto px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider whitespace-nowrap border transition-all shrink-0 cursor-pointer disabled:opacity-50 ${
                solutionsMeta.solutions_released
                  ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/50 text-amber-700 dark:text-amber-300 hover:bg-amber-100'
                  : 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700 shadow-sm'
              }`}
            >
              {solutionsMeta.solutions_released ? (
                <>
                  <Lock className="w-4 h-4" />
                  {updatingSolutionRelease ? 'Updating...' : 'Lock for Everyone'}
                </>
              ) : (
                <>
                  <Unlock className="w-4 h-4" />
                  {updatingSolutionRelease ? 'Updating...' : 'Enable for Everyone'}
                </>
              )}
            </button>
          </div>
        )}

        {/* Per-Quiz Leaderboard Visibility Control Bar */}
        {!loading && !error && (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between !gap-3 sm:!gap-4 !p-4 sm:!p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  solutionsMeta.show_leaderboard
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/40 text-emerald-600 dark:text-emerald-400'
                    : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                }`}
              >
                {solutionsMeta.show_leaderboard ? <Trophy className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
              </div>
              <div>
                <p className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                  {solutionsMeta.show_leaderboard
                    ? 'Quiz Leaderboard Shown to Students'
                    : 'Quiz Leaderboard Hidden from Students'}
                </p>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                  {solutionsMeta.show_leaderboard
                    ? 'Students can view their rank and quiz standings inside this quiz once results are published.'
                    : 'Rank and standings are hidden for this quiz. Students only see their own score and review.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={updatingLeaderboard}
              onClick={handleToggleLeaderboard}
              className={`inline-flex items-center justify-center gap-2 w-full sm:w-auto px-4 sm:px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider whitespace-nowrap border transition-all shrink-0 cursor-pointer disabled:opacity-50 ${
                solutionsMeta.show_leaderboard
                  ? 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200'
                  : 'bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700 shadow-sm'
              }`}
            >
              {solutionsMeta.show_leaderboard ? (
                <>
                  <EyeOff className="w-4 h-4" />
                  {updatingLeaderboard ? 'Updating...' : 'Hide Leaderboard'}
                </>
              ) : (
                <>
                  <Trophy className="w-4 h-4" />
                  {updatingLeaderboard ? 'Updating...' : 'Show Leaderboard'}
                </>
              )}
            </button>
          </div>
        )}

        {/* Main Attempts Container */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-saas overflow-hidden">
          {/* Toolbar */}
          {!loading && !error && attempts.length > 0 && (
            <div className="!p-3.5 sm:!p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search student by name or email..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-xs font-semibold text-slate-700 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400"
                />
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { id: 'all', label: `All (${summary.total})` },
                  { id: 'passed', label: `Passed (${summary.passed})` },
                  { id: 'failed', label: `Failed (${summary.failed})` }
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer border ${
                      statusFilter === tab.id
                        ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {loading ? (
            <div className="flex flex-col items-center justify-center py-24 space-y-3">
              <div className="w-9 h-9 rounded-full border-4 border-indigo-500 border-t-transparent animate-spin" />
              <span className="text-slate-400 font-bold uppercase tracking-wider text-xs">
                Loading student results...
              </span>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center py-20 px-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/30 text-rose-500 border border-rose-200 dark:border-rose-900/40 flex items-center justify-center">
                <XCircle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                  Failed to Load Performance Data
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md">{error}</p>
              </div>
              <button
                type="button"
                onClick={() => loadData(false)}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition-colors cursor-pointer"
              >
                Try Again
              </button>
            </div>
          ) : attempts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 px-6 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-indigo-950/30 text-indigo-500 border border-indigo-100 dark:border-indigo-900/40 flex items-center justify-center shadow-sm">
                <ClipboardList className="w-7 h-7 stroke-[1.5]" />
              </div>
              <div>
                <h3 className="text-slate-800 dark:text-slate-200 font-extrabold text-sm">
                  No Attempts Recorded Yet
                </h3>
                <p className="text-slate-500 dark:text-slate-400 text-xs mt-1 max-w-sm font-medium">
                  No students have attempted this quiz assessment yet. Attempt statistics will appear here automatically.
                </p>
              </div>
            </div>
          ) : filteredAttempts.length === 0 ? (
            <div className="py-16 px-6 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">
              No students match your current search or filter.
            </div>
          ) : (
            <>
              {/* Desktop / Tablet Full-Width Table */}
              <div className="hidden md:block overflow-x-auto w-full">
                <table className="w-full min-w-[780px] border-collapse text-left text-xs font-sans">
                  <thead>
                    <tr className="bg-slate-50/80 dark:bg-slate-800/40 text-slate-500 uppercase tracking-widest text-[10px] font-black border-b border-slate-100 dark:border-slate-800 select-none">
                      <th className="py-3.5 px-4 text-center whitespace-nowrap">Rank</th>
                      <th className="py-3.5 px-6">Student</th>
                      {isCompetitive && hasAnySlot && (
                        <th className="py-3.5 px-3 text-center whitespace-nowrap">Slot</th>
                      )}
                      <th className="py-3.5 px-4 whitespace-nowrap">Submitted At</th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap">Score</th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap">Time Taken</th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap">Percentage</th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap">Status</th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap">{isCompetitive ? 'Results' : 'Solutions'}</th>
                      <th className="py-3.5 px-6 text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                    {filteredAttempts.map((attempt) => {
                      const studentName = attempt.users?.full_name || 'Anonymous Student';
                      const studentEmail = attempt.users?.email || 'N/A';
                      const isPassed = Boolean(attempt.is_passed);
                      const formattedDate = formatSubmissionDate(attempt.submitted_at);

                      return (
                        <tr
                          key={attempt.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                        >
                          <td className="py-4 px-4 text-center whitespace-nowrap">
                            {attempt.position ? (
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black font-mono border ${
                                  attempt.position === 1
                                    ? 'bg-amber-100 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                                    : attempt.position === 2
                                      ? 'bg-slate-200 dark:bg-slate-700 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200'
                                      : attempt.position === 3
                                        ? 'bg-orange-100 dark:bg-orange-950/50 border-orange-300 dark:border-orange-800 text-orange-700 dark:text-orange-300'
                                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                                title={
                                  attempt.is_tied
                                    ? 'Tied on marks & time taken'
                                    : attempt.tie_broken_by_time
                                      ? 'Tie broken by time taken'
                                      : undefined
                                }
                              >
                                {attempt.position === 1 && <Trophy className="w-3 h-3" />}
                                #{attempt.position}
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-4 px-6 font-bold text-slate-800 dark:text-slate-100">
                            <button
                              type="button"
                              onClick={() => handleOpenResponse(attempt)}
                              className="text-left group cursor-pointer"
                              title="View full student response"
                            >
                              <span className="block text-sm font-bold text-slate-800 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 group-hover:underline transition-colors">
                                {studentName}
                              </span>
                              <span className="block text-[11px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">
                                {studentEmail}
                              </span>
                            </button>
                          </td>
                          {isCompetitive && hasAnySlot && (
                            <td className="py-4 px-3 text-center font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {attempt.slot_number ? `Slot ${attempt.slot_number}` : '—'}
                            </td>
                          )}
                          <td className="py-4 px-4 font-semibold text-slate-600 dark:text-slate-400 font-mono text-[11px] whitespace-nowrap">
                            {formattedDate}
                          </td>
                          <td className="py-4 px-4 text-center font-bold font-mono text-sm whitespace-nowrap">
                            {attempt.marks_obtained} / {attempt.total_marks}
                          </td>
                          <td className="py-4 px-4 text-center font-mono text-xs font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3 text-slate-400" />
                              {formatTimeTaken(attempt.time_taken, attempt.time_taken_ms, hasSubSecondTieBreak)}
                            </span>
                          </td>
                          <td className="py-4 px-4 text-center font-extrabold font-mono text-sm whitespace-nowrap">
                            <span
                              className={
                                isPassed
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }
                            >
                              {Math.round(attempt.percentage)}%
                            </span>
                          </td>
                          <td className="py-4 px-4 text-center whitespace-nowrap">
                            <span
                              className={`inline-block px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                                isPassed
                                  ? 'bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900/40'
                                  : 'bg-rose-50 dark:bg-rose-950/20 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-900/40'
                              }`}
                            >
                              {isPassed ? 'Passed' : 'Failed'}
                            </span>
                          </td>
                          <td className="py-4 px-4 text-center whitespace-nowrap">
                            {unlockedGlobally ? (
                              <span
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/40"
                                title={
                                  solutionsMeta.solutions_released
                                    ? 'Unlocked via global release'
                                    : 'Unlocked because all assigned students submitted'
                                }
                              >
                                <Unlock className="w-3 h-3" />
                                Unlocked
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={updatingStudentSolutionId === attempt.student_id}
                                onClick={() => handleToggleStudentSolutions(attempt)}
                                className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-all cursor-pointer disabled:opacity-50 ${
                                  attempt.solutions_enabled
                                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-600'
                                }`}
                                title={
                                  attempt.solutions_enabled
                                    ? 'Click to lock solutions for this student'
                                    : 'Click to enable solutions for this student'
                                }
                              >
                                {attempt.solutions_enabled ? (
                                  <>
                                    <Unlock className="w-3 h-3" />
                                    {updatingStudentSolutionId === attempt.student_id ? '...' : 'Enabled'}
                                  </>
                                ) : (
                                  <>
                                    <Lock className="w-3 h-3" />
                                    {updatingStudentSolutionId === attempt.student_id ? '...' : 'Enable'}
                                  </>
                                )}
                              </button>
                            )}
                          </td>
                          <td className="py-4 px-6 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleOpenResponse(attempt)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider border border-indigo-200 dark:border-indigo-900/40 bg-indigo-50/50 dark:bg-indigo-950/20 hover:bg-indigo-100 dark:hover:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 transition-all cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Response
                              </button>
                              <button
                                type="button"
                                disabled={resettingAttemptId === attempt.id}
                                onClick={() => handleResetAttempt(attempt.id)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider border border-rose-200 dark:border-rose-900/40 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 transition-all disabled:opacity-40 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                {resettingAttemptId === attempt.id ? 'Resetting...' : 'Reset'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {filteredAttempts.map((attempt) => {
                  const studentName = attempt.users?.full_name || 'Anonymous Student';
                  const studentEmail = attempt.users?.email || 'N/A';
                  const isPassed = Boolean(attempt.is_passed);
                  const formattedDate = formatSubmissionDate(attempt.submitted_at);

                  return (
                    <div key={attempt.id} className="!p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => handleOpenResponse(attempt)}
                          className="text-left min-w-0 cursor-pointer"
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            {attempt.position && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-[10px] font-black font-mono">
                                #{attempt.position}
                              </span>
                            )}
                            <p className="text-sm font-extrabold text-slate-800 dark:text-slate-100 break-words">
                              {studentName}
                            </p>
                          </div>
                          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 break-all mt-0.5">
                            {studentEmail}
                            {isCompetitive && attempt.slot_number ? ` • Slot ${attempt.slot_number}` : ''}
                          </p>
                        </button>
                        <span
                          className={`shrink-0 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                            isPassed
                              ? 'bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900/40'
                              : 'bg-rose-50 dark:bg-rose-950/20 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-900/40'
                          }`}
                        >
                          {isPassed ? 'Passed' : 'Failed'}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 text-center">
                        <div>
                          <span className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                            Score
                          </span>
                          <span className="text-xs font-extrabold font-mono text-slate-800 dark:text-slate-100">
                            {attempt.marks_obtained}/{attempt.total_marks}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                            Percent
                          </span>
                          <span
                            className={`text-xs font-extrabold font-mono ${
                              isPassed
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {Math.round(attempt.percentage)}%
                          </span>
                        </div>
                        <div>
                          <span className="block text-[9px] font-black uppercase tracking-wider text-slate-400">
                            Solutions
                          </span>
                          {unlockedGlobally ? (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-black text-emerald-600 dark:text-emerald-400">
                              <Unlock className="w-3 h-3" />
                              Open
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={updatingStudentSolutionId === attempt.student_id}
                              onClick={() => handleToggleStudentSolutions(attempt)}
                              className={`inline-flex items-center gap-0.5 text-[10px] font-black cursor-pointer disabled:opacity-50 ${
                                attempt.solutions_enabled
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-indigo-600 dark:text-indigo-400'
                              }`}
                            >
                              {attempt.solutions_enabled ? (
                                <Unlock className="w-3 h-3" />
                              ) : (
                                <Lock className="w-3 h-3" />
                              )}
                              {updatingStudentSolutionId === attempt.student_id
                                ? '...'
                                : attempt.solutions_enabled
                                  ? 'Enabled'
                                  : 'Enable'}
                            </button>
                          )}
                        </div>
                      </div>

                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        Submitted: {formattedDate} • Time: {formatTimeTaken(attempt.time_taken, attempt.time_taken_ms, hasSubSecondTieBreak)}
                      </p>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleOpenResponse(attempt)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-[11px] font-black uppercase tracking-wider border border-indigo-200 dark:border-indigo-900/40 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Response
                        </button>
                        <button
                          type="button"
                          disabled={resettingAttemptId === attempt.id}
                          onClick={() => handleResetAttempt(attempt.id)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-[11px] font-black uppercase tracking-wider border border-rose-200 dark:border-rose-900/40 text-rose-600 dark:text-rose-400 disabled:opacity-40 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          {resettingAttemptId === attempt.id ? 'Resetting...' : 'Reset'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </AdminLayout>
  );
};

export default AdminQuizPerformance;
