import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronRight,
  ClipboardList,
  CheckCircle2,
  XCircle,
  MinusCircle
} from 'lucide-react';
import AdminLayout from '../layouts/AdminLayout';
import RichQuizContent from '../components/RichQuizContent';
import { getApiUrl } from '../services/api';
import { formatSubmissionDate } from '../utils/dateHelper';

const AdminStudentResponse = () => {
  const { subjectName, quizId, attemptId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const currentSubject = (subjectName || '').toUpperCase();
  const subjectSlug = (subjectName || '').toLowerCase();
  const performancePath =
    location.state?.backTo || `/admin/subject/${subjectSlug}/quizzes/${quizId}/performance`;
  const quizzesPath =
    location.state?.parentBackTo || `/admin/subject/${subjectSlug}?tab=quizzes`;

  const [quiz, setQuiz] = useState(null);
  const [attempt, setAttempt] = useState(location.state?.attempt || null);
  const [responses, setResponses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [questionFilter, setQuestionFilter] = useState('all'); // 'all' | 'correct' | 'incorrect' | 'unanswered'

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');

    const headers = {
      Authorization: `Bearer ${localStorage.getItem('token')}`
    };

    try {
      const [quizRes, attemptsRes] = await Promise.all([
        fetch(`${getApiUrl()}/quizzes/${quizId}`, { headers }),
        fetch(`${getApiUrl()}/quizzes/${quizId}/all-attempts`, { headers })
      ]);

      if (!quizRes.ok) {
        const errData = await quizRes.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to fetch quiz details');
      }
      if (!attemptsRes.ok) {
        const errData = await attemptsRes.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to fetch student attempt');
      }

      const fullQuiz = await quizRes.json();
      const attemptsData = await attemptsRes.json();

      const matchedAttempt = (attemptsData.attempts || []).find(
        (a) => String(a.id) === String(attemptId)
      );
      if (!matchedAttempt) {
        throw new Error('This student attempt could not be found. It may have been reset.');
      }

      setQuiz(fullQuiz);
      setAttempt(matchedAttempt);
      setResponses(
        (attemptsData.responses || []).filter(
          (r) => String(r.quiz_attempt_id) === String(matchedAttempt.id)
        )
      );
    } catch (err) {
      console.error('Error loading student response:', err);
      setError(err.message || 'Unable to load student response details.');
    } finally {
      setLoading(false);
    }
  }, [quizId, attemptId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const enrichedQuestions = useMemo(() => {
    const questions = quiz?.questions || [];
    return questions.map((q, idx) => {
      const response = responses.find((r) => String(r.question_id) === String(q.id));
      const isGradedCorrect = Boolean(response?.is_correct);
      const marksAwarded = response ? response.marks_obtained : 0;
      const status = !response ? 'unanswered' : isGradedCorrect ? 'correct' : 'incorrect';

      let selectedOptionIds = [];
      if (q.question_type === 'multiple_choice' && response) {
        if (response.selected_option_id) {
          selectedOptionIds.push(response.selected_option_id);
        } else if (response.text_response) {
          try {
            const parsed = JSON.parse(response.text_response);
            if (Array.isArray(parsed)) {
              selectedOptionIds = parsed;
            }
          } catch (e) {
            // Non-array text response
          }
        }
      }

      return { q, idx, response, isGradedCorrect, marksAwarded, status, selectedOptionIds };
    });
  }, [quiz, responses]);

  const counts = useMemo(() => {
    return enrichedQuestions.reduce(
      (acc, item) => {
        acc.all += 1;
        acc[item.status] += 1;
        return acc;
      },
      { all: 0, correct: 0, incorrect: 0, unanswered: 0 }
    );
  }, [enrichedQuestions]);

  const filteredQuestions = useMemo(() => {
    if (questionFilter === 'all') return enrichedQuestions;
    return enrichedQuestions.filter((item) => item.status === questionFilter);
  }, [enrichedQuestions, questionFilter]);

  const goBackToPerformance = () => {
    navigate(performancePath, { state: { backTo: quizzesPath } });
  };

  const studentName = attempt?.users?.full_name || 'Anonymous Student';
  const studentEmail = attempt?.users?.email || 'N/A';
  const isPassed = Boolean(attempt?.is_passed);

  return (
    <AdminLayout>
      <div className="w-full space-y-4 sm:space-y-6 pb-8">
        {/* Top Back Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={goBackToPerformance}
            className="inline-flex items-center gap-2 py-2 px-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 font-bold text-xs tracking-wide shadow-sm transition-all cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Performance Overview
          </button>
        </div>

        {/* Full-Width Header Card */}
        <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 !p-4 sm:!p-6 shadow-saas">
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-emerald-500 via-indigo-500 to-purple-500" />

          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between !gap-3 lg:!gap-4">
            <div className="space-y-2 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/40 flex items-center justify-center shrink-0">
                    <ClipboardList className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-600 dark:text-indigo-400" />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-widest min-w-0">
                    <span>Admin Hub</span>
                    <ChevronRight className="w-3 h-3 text-slate-300 shrink-0" />
                    <button
                      type="button"
                      onClick={() => navigate(quizzesPath)}
                      className="hover:text-indigo-500 transition-colors cursor-pointer"
                    >
                      {currentSubject || 'Subject'}
                    </button>
                    <ChevronRight className="w-3 h-3 text-slate-300 shrink-0" />
                    <button
                      type="button"
                      onClick={goBackToPerformance}
                      className="hover:text-indigo-500 transition-colors cursor-pointer"
                    >
                      Performance
                    </button>
                    <ChevronRight className="w-3 h-3 text-slate-300 shrink-0" />
                    <span className="text-slate-600 dark:text-slate-300">Response</span>
                  </div>
                </div>

                {attempt && (
                  <span
                    className={`lg:hidden shrink-0 inline-block px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                      isPassed
                        ? 'bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900/40'
                        : 'bg-rose-50 dark:bg-rose-950/20 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-900/40'
                    }`}
                  >
                    {isPassed ? 'Passed' : 'Failed'}
                  </span>
                )}
              </div>

              <div className="space-y-1 min-w-0 lg:pl-[58px]">
                <h1 className="text-lg sm:text-2xl md:text-3xl font-extrabold text-slate-800 dark:text-slate-100 tracking-tight leading-snug break-words">
                  Student Response: {attempt ? studentName : 'Loading...'}
                </h1>

                <p className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide break-words">
                  Quiz: {quiz?.title || location.state?.quizTitle || 'Loading quiz...'}
                  {attempt
                    ? ` • Score: ${attempt.marks_obtained} / ${attempt.total_marks} (${Math.round(
                        attempt.percentage
                      )}%)`
                    : ''}
                </p>
              </div>
            </div>

            {attempt && (
              <span
                className={`hidden lg:inline-block shrink-0 px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-wider border ${
                  isPassed
                    ? 'bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900/40'
                    : 'bg-rose-50 dark:bg-rose-950/20 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-900/40'
                }`}
              >
                {isPassed ? 'Passed' : 'Failed'}
              </span>
            )}
          </div>
        </div>

        {loading ? (
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-20 flex flex-col items-center justify-center space-y-3 shadow-saas">
            <div className="w-9 h-9 rounded-full border-4 border-indigo-500 border-t-transparent animate-spin" />
            <span className="text-slate-400 font-bold uppercase tracking-wider text-xs">
              Loading student response...
            </span>
          </div>
        ) : error ? (
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-16 flex flex-col items-center justify-center text-center space-y-4 shadow-saas">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/30 text-rose-500 border border-rose-200 dark:border-rose-900/40 flex items-center justify-center">
              <XCircle className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                Unable to Load Response
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md">{error}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={loadData}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition-colors cursor-pointer"
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={goBackToPerformance}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Back
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Attempt Summary Stats Card (with integrated interactive Breakdown filters) */}
            <div className="!p-4 sm:!p-6 bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3 sm:space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 !gap-3 sm:!gap-5">
                <div className="min-w-0">
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">
                    Student Email
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 block mt-1 break-all">
                    {studentEmail}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:contents !gap-3 pt-2.5 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-slate-800">
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">
                      Submitted At
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 block mt-1 leading-snug">
                      {formatSubmissionDate(attempt.submitted_at)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">
                      Marks Obtained
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 block mt-1 font-mono">
                      {attempt.marks_obtained} / {attempt.total_marks} ({Math.round(attempt.percentage)}%)
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest shrink-0">
                  Breakdown
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    {
                      id: 'all',
                      label: 'All',
                      count: counts.all,
                      icon: null,
                      activeClass: 'bg-indigo-600 border-indigo-600 text-white shadow-sm',
                      inactiveClass:
                        'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    },
                    {
                      id: 'correct',
                      label: 'Correct',
                      count: counts.correct,
                      icon: CheckCircle2,
                      activeClass: 'bg-emerald-600 border-emerald-600 text-white shadow-sm',
                      inactiveClass:
                        'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/40'
                    },
                    {
                      id: 'incorrect',
                      label: 'Incorrect',
                      count: counts.incorrect,
                      icon: XCircle,
                      activeClass: 'bg-rose-600 border-rose-600 text-white shadow-sm',
                      inactiveClass:
                        'bg-rose-50/70 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/40 text-rose-700 dark:text-rose-400 hover:bg-rose-100/70 dark:hover:bg-rose-950/40'
                    },
                    {
                      id: 'unanswered',
                      label: 'Unanswered',
                      count: counts.unanswered,
                      icon: MinusCircle,
                      activeClass: 'bg-slate-700 border-slate-700 text-white shadow-sm',
                      inactiveClass:
                        'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }
                  ].map((pill) => {
                    const Icon = pill.icon;
                    const isActive = questionFilter === pill.id;
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setQuestionFilter(pill.id)}
                        title={`${pill.label} (${pill.count})`}
                        aria-label={`${pill.label} (${pill.count})`}
                        aria-pressed={isActive}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                          isActive ? pill.activeClass : pill.inactiveClass
                        }`}
                      >
                        {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
                        <span className={Icon ? 'hidden sm:inline' : ''}>{pill.label}</span>
                        <span className="font-mono">{pill.count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Question-by-Question Review */}
            {filteredQuestions.length === 0 ? (
              <div className="p-12 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm font-semibold text-slate-500 dark:text-slate-400">
                No questions match the selected filter.
              </div>
            ) : (
              <div className="space-y-4">
                {filteredQuestions.map(
                  ({ q, idx, response, isGradedCorrect, marksAwarded, selectedOptionIds }) => (
                    <div
                      key={q.id || idx}
                      className={`!p-4 sm:!p-6 rounded-2xl sm:rounded-3xl border bg-white dark:bg-slate-900 shadow-sm transition-all ${
                        response
                          ? isGradedCorrect
                            ? 'border-emerald-200 dark:border-emerald-900/50'
                            : 'border-rose-200 dark:border-rose-900/50'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-block px-3 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-900/40 text-[10px] font-black uppercase tracking-wider">
                          Question {idx + 1}
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500">
                            {q.question_type === 'multiple_choice'
                              ? 'MCQ'
                              : q.question_type === 'true_false'
                                ? 'True/False'
                                : 'Short Answer'}
                          </span>
                          <span
                            className={`inline-block px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border ${
                              response
                                ? isGradedCorrect
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900/40'
                                  : 'bg-rose-50 text-rose-700 dark:bg-rose-950/30 dark:text-rose-400 border-rose-200 dark:border-rose-900/40'
                                : 'bg-slate-50 text-slate-500 dark:bg-slate-800 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {response
                              ? `${marksAwarded} / ${q.marks || 1} Marks`
                              : `Unanswered (0 / ${q.marks || 1})`}
                          </span>
                        </div>
                      </div>

                      <div className="text-slate-800 dark:text-slate-100 font-bold text-sm leading-relaxed mt-3 !mb-3.5 sm:mt-4 sm:!mb-5 select-text">
                        <RichQuizContent content={q.question_text} />
                      </div>

                      {/* Multiple Choice Options */}
                      {q.question_type === 'multiple_choice' && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {(q.quiz_options || q.options || []).map((opt, oIdx) => {
                            const isCorrectOption = Boolean(opt.is_correct);
                            const isSelectedOption = selectedOptionIds.includes(opt.id);

                            return (
                              <div
                                key={opt.id || oIdx}
                                className={`flex items-start justify-between gap-3 p-3.5 rounded-2xl border text-xs sm:text-sm font-semibold select-text transition-all ${
                                  isCorrectOption
                                    ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                                    : isSelectedOption
                                      ? 'bg-rose-50/60 dark:bg-rose-950/20 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-300'
                                      : 'bg-slate-50/50 dark:bg-slate-800/30 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                <div className="flex items-start gap-2.5 min-w-0">
                                  <span
                                    className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-[11px] shrink-0 mt-0.5 ${
                                      isCorrectOption
                                        ? 'bg-emerald-500 text-white'
                                        : isSelectedOption
                                          ? 'bg-rose-500 text-white'
                                          : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {String.fromCharCode(65 + oIdx)}
                                  </span>
                                  <div className="min-w-0">
                                    <RichQuizContent
                                      content={opt.option_text}
                                      imageClassName="max-h-32"
                                    />
                                  </div>
                                </div>

                                {(isCorrectOption || isSelectedOption) && (
                                  <span
                                    className={`shrink-0 px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider ${
                                      isCorrectOption && isSelectedOption
                                        ? 'bg-emerald-600 text-white'
                                        : isCorrectOption
                                          ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                          : 'bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                                    }`}
                                  >
                                    {isCorrectOption && isSelectedOption
                                      ? 'Selected ✓'
                                      : isCorrectOption
                                        ? 'Correct'
                                        : 'Selected ✗'}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* True/False & Short Answer */}
                      {q.question_type !== 'multiple_choice' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                          <div className="p-3.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl flex items-center justify-between gap-3 text-xs sm:text-sm">
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-black uppercase tracking-wider shrink-0">
                              Student Answer
                            </span>
                            <strong
                              className={`font-mono text-right break-words ${
                                isGradedCorrect
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {response && response.text_response
                                ? response.text_response
                                : 'No Answer'}
                            </strong>
                          </div>
                          <div className="p-3.5 bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40 rounded-2xl flex items-center justify-between gap-3 text-xs sm:text-sm">
                            <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-black uppercase tracking-wider shrink-0">
                              Correct Answer
                            </span>
                            <strong className="text-emerald-700 dark:text-emerald-300 font-mono text-right break-words">
                              {q.correct_answer}
                            </strong>
                          </div>
                        </div>
                      )}

                      {q.explanation && (
                        <div className="mt-3 sm:mt-4 !p-3.5 sm:!p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/60 text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium leading-relaxed select-text">
                          <strong className="block mb-1 text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Explanation
                          </strong>
                          <RichQuizContent content={q.explanation} />
                        </div>
                      )}
                    </div>
                  )
                )}
              </div>
            )}

            {/* Bottom Back Action */}
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={goBackToPerformance}
                className="inline-flex items-center gap-2 py-2.5 px-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold shadow-sm transition-all cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Performance Overview
              </button>
            </div>
          </>
        )}
      </div>
    </AdminLayout>
  );
};

export default AdminStudentResponse;
