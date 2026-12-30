import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  TicketCheck,
  RefreshCw,
  CalendarClock,
  Clock
} from 'lucide-react';
import AdminLayout from '../layouts/AdminLayout';
import DateTimePicker from '../components/dashboard/DateTimePicker';
import { quizAPI } from '../services/api';
import {
  formatSubmissionDate,
  formatTimeOnly,
  toDatetimeLocalValue,
  parseUtcTimestamp
} from '../utils/dateHelper';

const VALID_SUBJECTS = ['TELUGU', 'HINDI', 'ENGLISH', 'SOCIAL', 'PHYSICS', 'CHEMISTRY', 'BIOLOGY', 'MATHS'];

const AdminQuizSlotRegistrations = () => {
  const { subjectName, quizId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const currentSubject = (subjectName || '').toUpperCase();
  const subjectSlug = (subjectName || '').toLowerCase();
  const isValid = VALID_SUBJECTS.includes(currentSubject);

  const backTo =
    location.state?.backTo || `/admin/subject/${subjectSlug}/quizzes/${quizId}${location.search}`;
  const initialQuiz = location.state?.quiz || null;

  const [slotData, setSlotData] = useState(() =>
    initialQuiz ? { quiz: initialQuiz, slots: [], total_registered: initialQuiz.registered_count || 0 } : null
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [examStartInput, setExamStartInput] = useState(() =>
    toDatetimeLocalValue(initialQuiz?.scheduled_start_at)
  );
  const [savingExamStart, setSavingExamStart] = useState(false);

  const [deadlineInput, setDeadlineInput] = useState(() =>
    toDatetimeLocalValue(initialQuiz?.registration_end_at)
  );
  const [savingDeadline, setSavingDeadline] = useState(false);

  const [slotSelections, setSlotSelections] = useState({});
  const [movingStudentId, setMovingStudentId] = useState(null);

  const loadRegistrations = useCallback(async (isRefresh = false) => {
    if (!isValid || !quizId) return;
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError('');
    try {
      const res = await quizAPI.getQuizRegistrations(quizId);
      setSlotData(res.data);
      setExamStartInput(toDatetimeLocalValue(res.data?.quiz?.scheduled_start_at));
      setDeadlineInput(toDatetimeLocalValue(res.data?.quiz?.registration_end_at));
      const initialSelections = {};
      (res.data?.slots || []).forEach((sl) => {
        (sl.students || []).forEach((st) => {
          initialSelections[st.student_id] = String(sl.slot_number);
        });
      });
      setSlotSelections(initialSelections);
      return res.data;
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to load slot registrations.');
      return null;
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isValid, quizId]);

  useEffect(() => {
    if (!isValid) {
      navigate('/admin/dashboard');
      return;
    }
    loadRegistrations();
  }, [isValid, navigate, loadRegistrations]);

  const handleSaveExamStartDate = async () => {
    const targetQuizId = slotData?.quiz?.id || quizId;
    if (!targetQuizId || savingExamStart) return;
    if (!examStartInput) {
      setError('Please choose a valid exam start date and time.');
      return;
    }
    setSavingExamStart(true);
    setError('');
    setFeedback('');
    try {
      const res = await quizAPI.updateQuizSchedule(targetQuizId, new Date(examStartInput).toISOString());
      setFeedback(res.data?.message || 'Exam start date & time updated.');
      await loadRegistrations(true);
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to update exam start date & time.');
    } finally {
      setSavingExamStart(false);
    }
  };

  const handleSaveDeadline = async (resetToDefault = false) => {
    const targetQuizId = slotData?.quiz?.id || quizId;
    if (!targetQuizId || savingDeadline) return;
    if (!resetToDefault && !deadlineInput) {
      setError('Please choose a valid registration deadline date and time.');
      return;
    }
    setSavingDeadline(true);
    setError('');
    setFeedback('');
    try {
      const payload = resetToDefault ? null : new Date(deadlineInput).toISOString();
      const res = await quizAPI.updateRegistrationDeadline(targetQuizId, payload);
      setFeedback(res.data?.message || 'Registration deadline updated.');
      await loadRegistrations(true);
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to update registration deadline.');
    } finally {
      setSavingDeadline(false);
    }
  };

  const handleMoveStudentSlot = async (studentId, currentSlotNumber) => {
    const targetQuizId = slotData?.quiz?.id || quizId;
    const targetSlot = parseInt(slotSelections[studentId], 10);
    if (
      !targetQuizId ||
      movingStudentId ||
      isNaN(targetSlot) ||
      targetSlot < 1 ||
      targetSlot === currentSlotNumber
    ) {
      return;
    }
    setMovingStudentId(studentId);
    setError('');
    setFeedback('');
    try {
      const res = await quizAPI.updateStudentQuizSlot(targetQuizId, studentId, targetSlot);
      setFeedback(res.data?.message || `Student moved to Slot ${targetSlot}.`);
      await loadRegistrations(true);
    } catch (err) {
      setError(err?.response?.data?.error || 'Failed to change student slot.');
    } finally {
      setMovingStudentId(null);
    }
  };

  const getSlotWindowLabel = (quizMeta, slotNum) => {
    const startDate = parseUtcTimestamp(quizMeta?.scheduled_start_at);
    if (!startDate) return `Slot ${slotNum}`;
    const durMins =
      Number(quizMeta?.duration_minutes || quizMeta?.time_limit_minutes) > 0
        ? Number(quizMeta?.duration_minutes || quizMeta?.time_limit_minutes)
        : 30;
    const gapMins =
      quizMeta?.slot_gap_minutes !== undefined && quizMeta?.slot_gap_minutes !== null
        ? Number(quizMeta.slot_gap_minutes)
        : 15;
    const stepMs = (durMins + gapMins) * 60 * 1000;
    const slotStart = new Date(startDate.getTime() + (slotNum - 1) * stepMs);
    const slotEnd = new Date(slotStart.getTime() + durMins * 60 * 1000);
    return `Slot ${slotNum} (${formatTimeOnly(slotStart)} – ${formatTimeOnly(slotEnd)})`;
  };

  if (!isValid) return null;

  const quizMeta = slotData?.quiz;
  const slots = slotData?.slots || [];

  return (
    <AdminLayout
      selectedSubject={currentSubject}
      setSelectedSubject={() => {}}
      searchQuery=""
      setSearchQuery={() => {}}
    >
      <div className="flex flex-col gap-6 pb-12 max-w-5xl w-full">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(backTo)}
            className="flex items-center gap-1.5 py-2 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400 font-bold text-xs transition-colors shadow-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Quiz Details
          </button>

          <button
            type="button"
            onClick={() => loadRegistrations(true)}
            disabled={loading || refreshing}
            className="flex items-center gap-2 py-2 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-indigo-600 font-bold text-xs transition-colors shadow-sm disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Header Card */}
        <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas p-5 sm:p-7 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-amber-500 to-indigo-500" />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-4 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/40 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0 shadow-sm">
                <TicketCheck className="w-6 h-6" />
              </div>
              <div className="min-w-0 space-y-1">
                <span className="inline-block text-[10px] font-black text-amber-600 dark:text-amber-400 uppercase tracking-widest">
                  {currentSubject} • Competitive Quiz
                </span>
                <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white leading-snug break-words">
                  Slot-Wise Registrations — {quizMeta?.title || 'Competitive Quiz'}
                </h1>
                <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  {slotData?.total_registered || 0} Registered •{' '}
                  {quizMeta?.slot_capacity || 50}/Slot •{' '}
                  {quizMeta?.slot_gap_minutes ?? 15}m Gap
                  {quizMeta?.registration_end_at
                    ? ` • Reg. Ends: ${formatSubmissionDate(quizMeta.registration_end_at)}`
                    : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="px-4 py-2 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/40 text-center">
                <span className="block text-[9px] font-black text-amber-700/80 dark:text-amber-400 uppercase tracking-widest">
                  Registered
                </span>
                <span className="text-lg font-black text-amber-700 dark:text-amber-300">
                  {slotData?.total_registered || 0}
                </span>
              </div>
              <div className="px-4 py-2 rounded-2xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900/40 text-center">
                <span className="block text-[9px] font-black text-indigo-700/80 dark:text-indigo-400 uppercase tracking-widest">
                  Slots
                </span>
                <span className="text-lg font-black text-indigo-700 dark:text-indigo-300">
                  {slots.length}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Feedback / Error Alerts */}
        {feedback && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
            {feedback}
          </div>
        )}

        {error && (
          <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-300 text-xs font-semibold">
            {error}
          </div>
        )}

        {loading ? (
          <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas flex flex-col items-center justify-center py-20 gap-3">
            <RefreshCw className="w-7 h-7 animate-spin text-indigo-500" />
            <span className="text-xs font-black text-slate-400 uppercase tracking-widest">
              Loading Slot Registrations...
            </span>
          </div>
        ) : (
          <>
            {/* Schedule & Deadline Settings */}
            {quizMeta?.scheduled_start_at && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Edit Exam Start Date & Time */}
                <div className="p-5 sm:p-6 rounded-3xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 shadow-saas space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-black text-amber-800 dark:text-amber-200 text-sm">
                      <CalendarClock className="w-4 h-4 shrink-0" />
                      Edit Exam Start Date &amp; Time (Slot 1)
                    </span>
                    <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                      Current: {formatSubmissionDate(quizMeta.scheduled_start_at)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex-1 min-w-[230px]">
                      <DateTimePicker
                        value={examStartInput}
                        onChange={setExamStartInput}
                        placeholder="Select exam start date & time"
                        accent="amber"
                        className="border-amber-200 dark:border-amber-800 py-2.5"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={savingExamStart || !examStartInput}
                      onClick={handleSaveExamStartDate}
                      className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black transition-colors disabled:opacity-60"
                    >
                      {savingExamStart ? 'Saving...' : 'Save Start Time'}
                    </button>
                  </div>
                  <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90 font-semibold leading-relaxed">
                    Updating the exam start time automatically recalculates all registered students&apos; slot timings
                    {!quizMeta.has_custom_registration_deadline
                      ? ' and shifts the default 24h registration deadline.'
                      : '.'}
                  </p>
                </div>

                {/* Extend / Edit Registration Deadline */}
                <div className="p-5 sm:p-6 rounded-3xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/70 dark:bg-indigo-950/25 shadow-saas space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-black text-indigo-800 dark:text-indigo-200 text-sm">
                      <Clock className="w-4 h-4 shrink-0" />
                      Extend / Edit Registration Deadline
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[9.5px] font-black uppercase tracking-wider ${
                        quizMeta.has_custom_registration_deadline
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                          : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {quizMeta.has_custom_registration_deadline
                        ? 'Custom / Extended'
                        : 'Default (24h prior)'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex-1 min-w-[230px]">
                      <DateTimePicker
                        value={deadlineInput}
                        onChange={setDeadlineInput}
                        placeholder="Select registration deadline"
                        accent="indigo"
                        className="border-indigo-200 dark:border-indigo-800 py-2.5"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={savingDeadline || !deadlineInput}
                      onClick={() => handleSaveDeadline(false)}
                      className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black transition-colors disabled:opacity-60"
                    >
                      {savingDeadline ? 'Saving...' : 'Save Deadline'}
                    </button>
                    {quizMeta.has_custom_registration_deadline && (
                      <button
                        type="button"
                        disabled={savingDeadline}
                        onClick={() => handleSaveDeadline(true)}
                        className="px-3.5 py-2.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-950/40 text-xs font-bold transition-colors disabled:opacity-60"
                      >
                        Reset to 24h Default
                      </button>
                    )}
                  </div>
                  {quizMeta.default_registration_end_at && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold leading-relaxed">
                      Default deadline (24h prior):{' '}
                      {formatSubmissionDate(quizMeta.default_registration_end_at)}
                      {(() => {
                        const quizStart = parseUtcTimestamp(quizMeta.scheduled_start_at);
                        const chosen = deadlineInput ? new Date(deadlineInput) : null;
                        if (quizStart && chosen && !isNaN(chosen.getTime()) && chosen.getTime() > quizStart.getTime()) {
                          return (
                            <span className="ml-2 text-amber-600 dark:text-amber-400 font-black">
                              (Note: after Slot 1 start time)
                            </span>
                          );
                        }
                        return null;
                      })()}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Slot-Wise Student Lists */}
            {!slots.length ? (
              <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas p-12 text-center">
                <p className="text-sm font-semibold text-slate-400 dark:text-slate-500">
                  No students have registered for this quiz yet.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {(() => {
                  const maxSlotNum = Math.max(...slots.map((s) => s.slot_number), 1);
                  const slotOptionNumbers = Array.from({ length: maxSlotNum + 1 }, (_, i) => i + 1);
                  return slots.map((slot) => (
                    <div
                      key={slot.slot_number}
                      className="p-5 sm:p-6 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a]/95 shadow-saas"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex flex-wrap items-baseline gap-2.5">
                          <h2 className="font-black text-slate-900 dark:text-white text-base">
                            Slot {slot.slot_number}
                          </h2>
                          <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
                            {formatSubmissionDate(slot.slot_start_at)} – {formatTimeOnly(slot.slot_end_at)}
                          </span>
                        </div>
                        <span
                          className={`px-3 py-1 rounded-full border text-[11px] font-black ${
                            slot.count > slot.capacity
                              ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                              : 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-900/50 text-indigo-700 dark:text-indigo-300'
                          }`}
                        >
                          {slot.count} / {slot.capacity} Seats
                        </span>
                      </div>

                      <div className="space-y-2">
                        {slot.students.map((st, idx) => {
                          const selectedSlot = slotSelections[st.student_id] ?? String(slot.slot_number);
                          const isChanged = Number(selectedSlot) !== slot.slot_number;
                          const isMoving = movingStudentId === st.student_id;
                          return (
                            <div
                              key={st.id || st.student_id}
                              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-800 text-xs"
                            >
                              <div className="min-w-0">
                                <span className="font-bold text-slate-800 dark:text-slate-100 break-words">
                                  <span className="text-slate-400 font-mono mr-2">#{idx + 1}</span>
                                  {st.full_name}{' '}
                                  <span className="text-slate-400 font-medium">({st.email})</span>
                                </span>
                                <div className="text-[11px] text-slate-400 font-semibold mt-0.5">
                                  Reg: {formatSubmissionDate(st.registered_at)}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <select
                                  value={selectedSlot}
                                  onChange={(e) =>
                                    setSlotSelections((prev) => ({
                                      ...prev,
                                      [st.student_id]: e.target.value
                                    }))
                                  }
                                  disabled={isMoving}
                                  className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold focus:outline-none focus:border-indigo-500"
                                >
                                  {slotOptionNumbers.map((sNum) => (
                                    <option key={sNum} value={String(sNum)}>
                                      {getSlotWindowLabel(quizMeta, sNum)}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={!isChanged || isMoving}
                                  onClick={() => handleMoveStudentSlot(st.student_id, slot.slot_number)}
                                  className={`px-3.5 py-2 rounded-xl text-xs font-black transition-colors ${
                                    isChanged && !isMoving
                                      ? 'bg-amber-500 hover:bg-amber-600 text-white cursor-pointer'
                                      : 'bg-slate-200/70 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                                  }`}
                                >
                                  {isMoving ? 'Moving...' : 'Move'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ));
                })()}
              </div>
            )}
          </>
        )}
      </div>
    </AdminLayout>
  );
};

export default AdminQuizSlotRegistrations;
