import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  ClipboardList,
  Trophy,
  RefreshCw
} from 'lucide-react';
import AdminLayout from '../layouts/AdminLayout';
import RichQuizContent from '../components/RichQuizContent';
import { getApiUrl } from '../services/api';
import { formatSubmissionDate } from '../utils/dateHelper';

const VALID_SUBJECTS = ['TELUGU', 'HINDI', 'ENGLISH', 'SOCIAL', 'PHYSICS', 'CHEMISTRY', 'BIOLOGY', 'MATHS'];

const AdminQuizQuestions = () => {
  const { subjectName, quizId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const currentSubject = (subjectName || '').toUpperCase();
  const subjectSlug = (subjectName || '').toLowerCase();
  const isValid = VALID_SUBJECTS.includes(currentSubject);

  const backTo =
    location.state?.backTo || `/admin/subject/${subjectSlug}/quizzes/${quizId}${location.search}`;
  const hasInitialData = Boolean(location.state?.fullQuizData?.questions);

  const [quizData, setQuizData] = useState(() => location.state?.fullQuizData || null);
  const [loading, setLoading] = useState(!hasInitialData);
  const [error, setError] = useState('');

  const loadQuiz = useCallback(async () => {
    if (!isValid || !quizId) return;
    setError('');
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/${quizId}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to load quiz questions.');
      }
      const data = await response.json();
      setQuizData(data);
    } catch (err) {
      if (!hasInitialData) {
        setError(err.message || 'Failed to load quiz questions.');
      }
    } finally {
      setLoading(false);
    }
  }, [isValid, quizId, hasInitialData]);

  useEffect(() => {
    if (!isValid) {
      navigate('/admin/dashboard');
      return;
    }
    loadQuiz();
  }, [isValid, navigate, loadQuiz]);

  if (!isValid) return null;

  const questions = quizData?.questions || [];
  const isCompetitive = Boolean(quizData?.is_competitive);

  return (
    <AdminLayout
      selectedSubject={currentSubject}
      setSelectedSubject={() => {}}
      searchQuery=""
      setSearchQuery={() => {}}
    >
      <div className="flex flex-col gap-6 pb-12 max-w-5xl">
        {/* Back Button */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(backTo)}
            className="flex items-center gap-1.5 py-2 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400 font-bold text-xs transition-colors shadow-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Quiz Details
          </button>
        </div>

        {loading ? (
          <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas flex flex-col items-center justify-center py-20 gap-3">
            <RefreshCw className="w-7 h-7 animate-spin text-indigo-500" />
            <span className="text-xs font-black text-slate-400 uppercase tracking-widest">
              Loading Questions...
            </span>
          </div>
        ) : error && !quizData ? (
          <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-rose-200 dark:border-rose-900/40 shadow-saas p-10 text-center space-y-4">
            <p className="text-sm font-bold text-rose-600 dark:text-rose-400">{error}</p>
            <button
              type="button"
              onClick={() => navigate(backTo)}
              className="inline-flex items-center gap-1.5 py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Return to Quiz Details
            </button>
          </div>
        ) : (
          quizData && (
            <>
              {/* Header Card */}
              <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas p-5 sm:p-7 space-y-4">
                <div className="flex items-start gap-4">
                  <div
                    className={`w-11 h-11 rounded-2xl border flex items-center justify-center shadow-sm shrink-0 ${
                      isCompetitive
                        ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/40 text-amber-600 dark:text-amber-400'
                        : 'bg-emerald-50 dark:bg-slate-900 border-emerald-100 dark:border-indigo-950/40 text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {isCompetitive ? (
                      <Trophy className="w-5 h-5" />
                    ) : (
                      <ClipboardList className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-base sm:text-xl font-black text-slate-900 dark:text-white leading-snug break-words">
                        {quizData.title}
                      </h1>
                      {isCompetitive ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-amber-700 dark:text-amber-400 text-[9px] font-black uppercase tracking-wider">
                          Competitive
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/50 text-indigo-600 dark:text-indigo-400 text-[9px] font-black uppercase tracking-wider">
                          Normal
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] sm:text-xs font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                      Subject: {quizData.subject || currentSubject} • {questions.length} Questions •{' '}
                      {quizData.time_limit_minutes || 30} mins
                      {isCompetitive && quizData.scheduled_start_at
                        ? ` • Starts: ${formatSubmissionDate(quizData.scheduled_start_at)}`
                        : ''}
                    </p>
                  </div>
                </div>

                {quizData.description && (
                  <div className="p-4 bg-slate-50 dark:bg-slate-900/40 rounded-2xl border border-slate-100 dark:border-slate-800/60 text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium leading-relaxed">
                    <strong className="text-slate-800 dark:text-slate-100 block mb-1">
                      Description / Instructions:
                    </strong>
                    {quizData.description}
                  </div>
                )}
              </div>

              {/* Questions List */}
              {questions.length === 0 ? (
                <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas p-16 text-center">
                  <span className="text-sm font-semibold text-slate-400 dark:text-slate-500">
                    No questions found in this quiz.
                  </span>
                </div>
              ) : (
                <div className="space-y-4">
                  {questions.map((q, idx) => (
                    <div
                      key={q.id || idx}
                      className="p-5 sm:p-6 rounded-3xl border border-slate-200 dark:border-indigo-950/25 bg-white dark:bg-[#0f172a]/95 shadow-saas hover:border-indigo-500/30 transition-all"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="inline-block px-2.5 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/30 text-[10px] font-black uppercase tracking-wider">
                          Question {idx + 1}
                        </span>
                        <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500">
                          {q.marks || 1} Marks •{' '}
                          {q.question_type === 'multiple_choice'
                            ? 'MCQ'
                            : q.question_type === 'true_false'
                            ? 'True/False'
                            : 'Short Answer'}
                        </span>
                      </div>

                      <div className="text-slate-900 dark:text-slate-100 font-extrabold text-sm leading-relaxed mt-3.5 mb-5 select-text">
                        <RichQuizContent content={q.question_text} />
                      </div>

                      {q.question_type === 'multiple_choice' && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {(q.quiz_options || q.options || []).map((opt, oIdx) => {
                            const isCorrect = opt.is_correct;
                            return (
                              <div
                                key={opt.id || oIdx}
                                className={`flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-2xl border text-xs sm:text-sm font-semibold select-text transition-all ${
                                  isCorrect
                                    ? 'bg-emerald-50/60 dark:bg-emerald-950/15 border-emerald-300 dark:border-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                                    : 'bg-slate-50/60 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                <div className="flex items-center gap-3 min-w-0 flex-1">
                                  <span
                                    className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-[11px] shrink-0 ${
                                      isCorrect
                                        ? 'bg-emerald-500 text-white'
                                        : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500'
                                    }`}
                                  >
                                    {String.fromCharCode(65 + oIdx)}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <RichQuizContent content={opt.option_text} imageClassName="max-h-36" />
                                  </div>
                                </div>
                                {isCorrect && (
                                  <span className="text-[9px] font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-wider shrink-0 bg-emerald-100/80 dark:bg-emerald-950/40 px-2 py-0.5 rounded-md">
                                    Correct
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {q.question_type !== 'multiple_choice' && (
                        <div className="mt-3 p-3.5 bg-emerald-50/60 dark:bg-emerald-950/15 border border-emerald-200 dark:border-emerald-900/40 rounded-2xl flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-bold uppercase tracking-wider">
                            Correct Answer:
                          </span>
                          <strong className="text-emerald-700 dark:text-emerald-300 font-mono text-xs sm:text-sm">
                            {q.correct_answer}
                          </strong>
                        </div>
                      )}

                      {q.explanation && (
                        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 font-semibold leading-relaxed">
                          <strong className="block mb-1 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
                            Explanation:
                          </strong>
                          <RichQuizContent content={q.explanation} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Bottom Back Button */}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => navigate(backTo)}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black tracking-wide transition-colors shadow-sm"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back to Quiz Details
                </button>
              </div>
            </>
          )
        )}
      </div>
    </AdminLayout>
  );
};

export default AdminQuizQuestions;
