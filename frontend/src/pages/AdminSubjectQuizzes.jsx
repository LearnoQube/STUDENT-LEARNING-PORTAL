import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  GraduationCap,
  Search,
  ChevronLeft,
  ChevronRight,
  Trash2,
  X,
  FileSpreadsheet,
  FileText,
  ClipboardList,
  Activity,
  Trophy,
  TicketCheck,
  RefreshCw,
  Plus
} from 'lucide-react';
import AdminLayout from '../layouts/AdminLayout';
import CustomSelect from '../components/dashboard/CustomSelect';
import DateTimePicker from '../components/dashboard/DateTimePicker';
import {
  STANDARD_CLASS_OPTIONS,
  toClassArray
} from '../components/dashboard/MultiClassSelect';
import RichQuizContent from '../components/RichQuizContent';
import { useDialog } from '../context/DialogContext';
import { quizAPI, getApiUrl } from '../services/api';
import {
  formatSubmissionDate,
  formatTimeOnly,
  toDatetimeLocalValue,
  parseUtcTimestamp
} from '../utils/dateHelper';

const VALID_SUBJECTS = ['TELUGU', 'HINDI', 'ENGLISH', 'SOCIAL', 'PHYSICS', 'CHEMISTRY', 'BIOLOGY', 'MATHS'];

const getItemClassBuckets = (itemClass) => {
  const arr = toClassArray(itemClass, STANDARD_CLASS_OPTIONS);
  if (arr.length === 0) return ['All Classes'];
  return arr;
};

const matchesClassBucket = (itemClass, targetClass) => {
  if (targetClass === 'All Classes') return true;
  return getItemClassBuckets(itemClass).includes(targetClass);
};

const getClassTabOptions = (items) => {
  const extra = [];
  const seen = new Set([...STANDARD_CLASS_OPTIONS, 'All Classes'].map((c) => c.toLowerCase()));
  (items || []).forEach((item) => {
    getItemClassBuckets(item.class).forEach((cls) => {
      const key = cls.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        extra.push(cls);
      }
    });
  });
  extra.sort((a, b) => a.localeCompare(b));
  return ['All Classes', ...STANDARD_CLASS_OPTIONS, ...extra];
};

const countItemsByClass = (items, classOptions) => {
  const counts = {};
  classOptions.forEach((cls) => {
    counts[cls] = 0;
  });
  (items || []).forEach((item) => {
    getItemClassBuckets(item.class).forEach((cls) => {
      if (cls !== 'All Classes') {
        counts[cls] = (counts[cls] || 0) + 1;
      }
    });
  });
  counts['All Classes'] = (items || []).length;
  return counts;
};

const AdminSubjectQuizzes = () => {
  const { subjectName } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showAlert, showConfirm } = useDialog();

  const currentSubject = (subjectName || '').toUpperCase();
  const subjectSlug = (subjectName || '').toLowerCase();
  const isValid = VALID_SUBJECTS.includes(currentSubject);

  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [selectedClass, setSelectedClass] = useState(() => searchParams.get('class') || 'All Classes');
  const [quizTypeTab, setQuizTypeTab] = useState(() =>
    searchParams.get('quizType') === 'competitive' ? 'competitive' : 'normal'
  );
  const [quizSearch, setQuizSearch] = useState('');
  const [quizStatusFilter, setQuizStatusFilter] = useState('All');
  const [quizPage, setQuizPage] = useState(1);

  const [viewingQuizQuestions, setViewingQuizQuestions] = useState(null);
  const [loadingQuestions, setLoadingQuestions] = useState(false);

  const [slotModalOpen, setSlotModalOpen] = useState(false);
  const [slotModalLoading, setSlotModalLoading] = useState(false);
  const [slotModalError, setSlotModalError] = useState('');
  const [slotModalData, setSlotModalData] = useState(null);
  const [slotDeadlineInput, setSlotDeadlineInput] = useState('');
  const [savingSlotDeadline, setSavingSlotDeadline] = useState(false);
  const [examStartInput, setExamStartInput] = useState('');
  const [savingExamStart, setSavingExamStart] = useState(false);
  const [slotModalFeedback, setSlotModalFeedback] = useState('');
  const [slotSelections, setSlotSelections] = useState({});
  const [movingStudentId, setMovingStudentId] = useState(null);

  useEffect(() => {
    const classParam = searchParams.get('class');
    if (classParam) {
      setSelectedClass(classParam);
    }
    const qt = searchParams.get('quizType');
    if (qt === 'competitive' || qt === 'normal') {
      setQuizTypeTab(qt);
    }
  }, [searchParams]);

  const loadRealQuizzes = useCallback(async (isRefresh = false) => {
    if (!isValid) return;
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/admin/all-quizzes`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (response.ok) {
        const data = await response.json();
        const subjectQuizzes = data.filter(
          (q) => q.subject && q.subject.toUpperCase() === currentSubject.toUpperCase()
        );
        const mappedQuizzes = await Promise.all(
          subjectQuizzes.map(async (q) => {
            let attemptsCount = 0;
            try {
              const attRes = await fetch(`${getApiUrl()}/quizzes/${q.id}/all-attempts`, {
                headers: {
                  Authorization: `Bearer ${localStorage.getItem('token')}`
                }
              });
              if (attRes.ok) {
                const attData = await attRes.json();
                attemptsCount = attData.attempts ? attData.attempts.length : 0;
              }
            } catch (e) {
              console.error('Error fetching attempts count for quiz:', q.id, e);
            }
            return {
              id: q.id,
              title: q.title,
              questions: q.total_questions || 0,
              passRate: `${q.passing_score || 50}%`,
              limit: `${q.time_limit_minutes || 30} mins`,
              attempts: attemptsCount,
              failedRate: '0%',
              status: q.is_published ? 'Active' : 'Draft',
              chapter: q.chapter || '1',
              difficulty: q.difficulty || 'Medium',
              class: q.class || 'All Classes',
              visibility: q.visibility || 'Premium Only',
              solutions_released: Boolean(q.solutions_released),
              is_competitive: Boolean(q.is_competitive),
              scheduled_start_at: q.scheduled_start_at || null,
              registration_end_at: q.registration_end_at || null,
              default_registration_end_at: q.default_registration_end_at || null,
              has_custom_registration_deadline: Boolean(q.has_custom_registration_deadline),
              slot_capacity: q.slot_capacity || 50,
              slot_gap_minutes: q.slot_gap_minutes ?? 15,
              registered_count: q.registered_count || 0
            };
          })
        );
        setQuizzes(mappedQuizzes);
      }
    } catch (err) {
      console.error('Error fetching backend quizzes in AdminSubjectQuizzes:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [currentSubject, isValid]);

  useEffect(() => {
    if (!isValid) {
      navigate('/admin/dashboard');
      return;
    }
    setQuizzes([]);
    setQuizPage(1);
    loadRealQuizzes();
  }, [currentSubject, isValid, navigate, loadRealQuizzes]); // eslint-disable-line react-hooks/exhaustive-deps

  const normalQuizzes = useMemo(() => quizzes.filter((q) => !q.is_competitive), [quizzes]);
  const competitiveQuizzes = useMemo(
    () => quizzes.filter((q) => Boolean(q.is_competitive)),
    [quizzes]
  );

  const quizClassOptions = useMemo(() => getClassTabOptions(normalQuizzes), [normalQuizzes]);
  const quizClassCounts = useMemo(
    () => countItemsByClass(normalQuizzes, quizClassOptions),
    [normalQuizzes, quizClassOptions]
  );

  const handleSelectClass = (cls) => {
    setSelectedClass(cls);
    setQuizPage(1);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('class', cls);
    setSearchParams(nextParams, { replace: true, state: { preserveScroll: true } });
  };

  const handleSelectQuizTypeTab = (type) => {
    setQuizTypeTab(type);
    setQuizPage(1);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('quizType', type);
    if (type === 'normal') {
      nextParams.set('class', selectedClass);
    }
    setSearchParams(nextParams, { replace: true, state: { preserveScroll: true } });
  };

  const handleToggleQuizVisibility = async (quiz) => {
    const currentVisibility = quiz.visibility || 'Premium Only';
    const nextVisibility = currentVisibility === 'Public' ? 'Premium Only' : 'Public';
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
      loadRealQuizzes(true);
    } catch (error) {
      showAlert('Error updating visibility: ' + error.message, 'error');
    }
  };

  const handleDeleteQuiz = async (quizId) => {
    const confirmed = await showConfirm({
      title: 'Delete Quiz?',
      message: 'Are you sure you want to delete this quiz? This action cannot be undone.',
      confirmText: 'Yes, Delete',
      cancelText: 'Cancel',
      variant: 'danger'
    });
    if (!confirmed) return;

    try {
      const response = await fetch(`${getApiUrl()}/quizzes/${quizId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (!response.ok) {
        throw new Error('Failed to delete quiz');
      }
      showAlert('Quiz deleted successfully', 'success');
      loadRealQuizzes(true);
    } catch (error) {
      showAlert('Error deleting quiz: ' + error.message, 'error');
    }
  };

  const handleViewQuizQuestions = async (quizId) => {
    setLoadingQuestions(true);
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/${quizId}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (!response.ok) {
        throw new Error('Failed to fetch quiz details');
      }
      const data = await response.json();
      setViewingQuizQuestions(data);
    } catch (error) {
      showAlert('Error loading quiz details: ' + error.message, 'error');
    } finally {
      setLoadingQuestions(false);
    }
  };

  const handleOpenQuizPerformance = (quiz) => {
    if (!quiz?.id) return;
    const backToParams = new URLSearchParams();
    backToParams.set('quizType', quiz.is_competitive ? 'competitive' : quizTypeTab);
    if (!quiz.is_competitive && selectedClass) {
      backToParams.set('class', selectedClass);
    }
    const backTo = `/admin/subject/${subjectSlug}/quizzes?${backToParams.toString()}`;
    navigate(`/admin/subject/${subjectSlug}/quizzes/${quiz.id}/performance`, {
      state: { backTo, quiz }
    });
  };

  const refreshSlotModalData = async (quizId) => {
    const res = await quizAPI.getQuizRegistrations(quizId);
    setSlotModalData(res.data);
    setExamStartInput(toDatetimeLocalValue(res.data?.quiz?.scheduled_start_at));
    setSlotDeadlineInput(toDatetimeLocalValue(res.data?.quiz?.registration_end_at));
    const initialSelections = {};
    (res.data?.slots || []).forEach((sl) => {
      (sl.students || []).forEach((st) => {
        initialSelections[st.student_id] = String(sl.slot_number);
      });
    });
    setSlotSelections(initialSelections);
    return res.data;
  };

  const handleOpenSlotRegistrations = async (qz) => {
    setSlotModalOpen(true);
    setSlotModalLoading(true);
    setSlotModalError('');
    setSlotModalFeedback('');
    setSlotModalData({ quiz: qz, slots: [], total_registered: 0 });
    setExamStartInput(toDatetimeLocalValue(qz?.scheduled_start_at));
    setSlotDeadlineInput(toDatetimeLocalValue(qz?.registration_end_at));
    try {
      await refreshSlotModalData(qz.id);
    } catch (err) {
      setSlotModalError(err?.response?.data?.error || 'Failed to load slot registrations');
    } finally {
      setSlotModalLoading(false);
    }
  };

  const handleSaveExamStartDate = async () => {
    const quizId = slotModalData?.quiz?.id;
    if (!quizId || savingExamStart) return;
    if (!examStartInput) {
      setSlotModalError('Please choose a valid exam start date and time.');
      return;
    }
    setSavingExamStart(true);
    setSlotModalError('');
    setSlotModalFeedback('');
    try {
      const res = await quizAPI.updateQuizSchedule(quizId, new Date(examStartInput).toISOString());
      setSlotModalFeedback(res.data?.message || 'Exam start date & time updated.');
      await refreshSlotModalData(quizId);
      const updated = res.data?.quiz;
      if (updated) {
        setQuizzes((prev) =>
          prev.map((q) =>
            q.id === quizId
              ? {
                  ...q,
                  scheduled_start_at: updated.scheduled_start_at,
                  registration_end_at: updated.registration_end_at,
                  default_registration_end_at: updated.default_registration_end_at,
                  has_custom_registration_deadline: Boolean(updated.has_custom_registration_deadline)
                }
              : q
          )
        );
      }
    } catch (err) {
      setSlotModalError(err?.response?.data?.error || 'Failed to update exam start date & time');
    } finally {
      setSavingExamStart(false);
    }
  };

  const handleSaveSlotDeadline = async (resetToDefault = false) => {
    const quizId = slotModalData?.quiz?.id;
    if (!quizId || savingSlotDeadline) return;
    if (!resetToDefault && !slotDeadlineInput) {
      setSlotModalError('Please choose a valid registration deadline date and time.');
      return;
    }
    setSavingSlotDeadline(true);
    setSlotModalError('');
    setSlotModalFeedback('');
    try {
      const payload = resetToDefault ? null : new Date(slotDeadlineInput).toISOString();
      const res = await quizAPI.updateRegistrationDeadline(quizId, payload);
      setSlotModalFeedback(res.data?.message || 'Registration deadline updated.');
      await refreshSlotModalData(quizId);
      const updated = res.data?.quiz;
      if (updated) {
        setQuizzes((prev) =>
          prev.map((q) =>
            q.id === quizId
              ? {
                  ...q,
                  registration_end_at: updated.registration_end_at,
                  default_registration_end_at: updated.default_registration_end_at,
                  has_custom_registration_deadline: Boolean(updated.has_custom_registration_deadline)
                }
              : q
          )
        );
      }
    } catch (err) {
      setSlotModalError(err?.response?.data?.error || 'Failed to update registration deadline');
    } finally {
      setSavingSlotDeadline(false);
    }
  };

  const handleMoveStudentSlot = async (studentId, currentSlotNumber) => {
    const quizId = slotModalData?.quiz?.id;
    const targetSlot = parseInt(slotSelections[studentId], 10);
    if (!quizId || movingStudentId || isNaN(targetSlot) || targetSlot < 1 || targetSlot === currentSlotNumber) {
      return;
    }
    setMovingStudentId(studentId);
    setSlotModalError('');
    setSlotModalFeedback('');
    try {
      const res = await quizAPI.updateStudentQuizSlot(quizId, studentId, targetSlot);
      setSlotModalFeedback(res.data?.message || `Student moved to Slot ${targetSlot}.`);
      await refreshSlotModalData(quizId);
    } catch (err) {
      setSlotModalError(err?.response?.data?.error || 'Failed to change student slot');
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

  const classFilteredQuizzes = useMemo(
    () =>
      quizTypeTab === 'competitive'
        ? competitiveQuizzes
        : normalQuizzes.filter((q) => matchesClassBucket(q.class, selectedClass)),
    [quizTypeTab, competitiveQuizzes, normalQuizzes, selectedClass]
  );

  const filteredQuizzes = classFilteredQuizzes.filter((qz) => {
    const matchesSearch = qz.title.toLowerCase().includes(quizSearch.toLowerCase());
    const matchesStatus = quizStatusFilter === 'All' || qz.status === quizStatusFilter;
    return matchesSearch && matchesStatus;
  });
  const totalQuizPages = Math.max(1, Math.ceil(filteredQuizzes.length / 5));
  const paginatedQuizzes = filteredQuizzes.slice((quizPage - 1) * 5, quizPage * 5);

  const downloadQuizzesExcel = () => {
    const isCompView = quizTypeTab === 'competitive';
    const headers = [
      'Quiz Title',
      'Type',
      'Chapter',
      'Total Questions',
      'Passing Score',
      'Duration Limit',
      'Total Attempts',
      'Pass Rate',
      'Status'
    ];
    const rows = filteredQuizzes.map((qz) => [
      `"${qz.title}"`,
      `"${qz.is_competitive ? 'Competitive' : 'Normal'}"`,
      `"${qz.chapter || 'N/A'}"`,
      `"${qz.questions}"`,
      `"${qz.passRate}"`,
      `"${qz.limit}"`,
      `"${qz.attempts || 0}"`,
      `"${qz.passRate}"`,
      `"${qz.status || 'Active'}"`
    ]);

    const csvContent = [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute(
      'download',
      isCompView
        ? `LearnoQube_${currentSubject}_Competitive_QuizzesList.csv`
        : `LearnoQube_${currentSubject}_${selectedClass.replace(/\s+/g, '_')}_Normal_QuizzesList.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const downloadQuizzesPDF = () => {
    const isCompView = quizTypeTab === 'competitive';
    const typeLabel = isCompView ? 'Competitive Quizzes' : `Normal Quizzes (${selectedClass})`;
    const printWindow = window.open('', '_blank');
    const printContent = `
      <html>
        <head>
          <title>${currentSubject} - ${typeLabel} Report</title>
          <style>
            body { font-family: 'Segoe UI', Roboto, sans-serif; padding: 40px; color: #0f172a; }
            h1 { margin-bottom: 5px; font-size: 26px; color: #10b981; }
            p { margin-top: 0; margin-bottom: 30px; font-size: 14px; color: #64748b; }
            table { width: 100%; border-collapse: collapse; margin-top: 15px; }
            th, td { padding: 12px 15px; text-align: left; font-size: 12px; border-bottom: 1px solid #e2e8f0; }
            th { background-color: #f8fafc; font-weight: bold; color: #475569; text-transform: uppercase; letter-spacing: 0.05em; }
            .badge { display: inline-block; padding: 4px 10px; border-radius: 9999px; font-size: 10px; font-weight: bold; text-transform: uppercase; }
            .active { background-color: #dcfce7; color: #15803d; }
            .draft { background-color: #e2e8f0; color: #475569; }
          </style>
        </head>
        <body>
          <h1>LearnoQube - ${currentSubject} ${typeLabel}</h1>
          <p>Quiz Assessment Inventory — Generated on ${new Date().toLocaleDateString()}</p>
          <table>
            <thead>
              <tr>
                <th>Quiz Assessment Title</th>
                <th>Type</th>
                <th>Chapter</th>
                <th>Questions</th>
                <th>Passing Mark</th>
                <th>Duration Limit</th>
                <th>Total Attempts</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${filteredQuizzes
                .map(
                  (qz) => `
                <tr>
                  <td><strong>${qz.title}</strong></td>
                  <td>${qz.is_competitive ? 'Competitive' : 'Normal'}</td>
                  <td>Unit ${qz.chapter || 'N/A'}</td>
                  <td>${qz.questions} Qs</td>
                  <td>${qz.passRate}</td>
                  <td>${qz.limit}</td>
                  <td>${qz.attempts || 0} attempts</td>
                  <td>
                    <span class="badge ${
                      (qz.status || 'Active').toLowerCase() === 'active' ? 'active' : 'draft'
                    }">${qz.status || 'Active'}</span>
                  </td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
          <script>
            window.onload = function() {
              window.print();
              window.onafterprint = function() { window.close(); };
            };
          </script>
        </body>
      </html>
    `;
    printWindow.document.write(printContent);
    printWindow.document.close();
  };

  if (!isValid) return null;

  const activeCount = quizClassCounts[selectedClass] || 0;
  const totalAssignments = normalQuizzes.length;

  return (
    <AdminLayout
      selectedSubject={currentSubject}
      setSelectedSubject={() => {}}
      searchQuery={quizSearch}
      setSearchQuery={(val) => {
        setQuizSearch(val);
        setQuizPage(1);
      }}
    >
      <div className="flex flex-col gap-6 pb-12">
        {/* Back & Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(`/admin/subject/${subjectSlug}`)}
            className="flex items-center gap-1.5 py-2 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400 font-bold text-xs transition-colors shadow-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to {currentSubject} Syllabus
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate(`/admin/subject/${subjectSlug}/quizzes/create`)}
              className="flex items-center gap-1.5 py-2 px-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-600 hover:to-green-700 text-white font-black text-xs transition-all shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Quiz
            </button>
            <button
              type="button"
              onClick={() => loadRealQuizzes(true)}
              disabled={loading || refreshing}
              className="flex items-center gap-2 py-2 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-indigo-600 font-bold text-xs transition-colors shadow-sm disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Separate Normal vs Competitive Quizzes Switcher */}
        <div className="rounded-2xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="grid grid-cols-2 sm:inline-flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 w-full sm:w-auto min-w-0">
            <button
              type="button"
              onClick={() => handleSelectQuizTypeTab('normal')}
              className={`min-w-0 inline-flex items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 rounded-lg text-xs font-black tracking-wide transition-all duration-150 whitespace-nowrap ${
                quizTypeTab === 'normal'
                  ? 'bg-white dark:bg-slate-950 text-indigo-600 dark:text-indigo-400 shadow-sm border border-indigo-100 dark:border-indigo-900/40'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 border border-transparent'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                Normal<span className="hidden sm:inline"> Quizzes</span>
              </span>
              <span
                className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-black shrink-0 ${
                  quizTypeTab === 'normal'
                    ? 'bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300'
                    : 'bg-slate-200/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                }`}
              >
                {normalQuizzes.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectQuizTypeTab('competitive')}
              className={`min-w-0 inline-flex items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 rounded-lg text-xs font-black tracking-wide transition-all duration-150 whitespace-nowrap ${
                quizTypeTab === 'competitive'
                  ? 'bg-white dark:bg-slate-950 text-amber-600 dark:text-amber-400 shadow-sm border border-amber-200/80 dark:border-amber-900/40'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 border border-transparent'
              }`}
            >
              <Trophy className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                Competitive<span className="hidden sm:inline"> Quizzes</span>
              </span>
              <span
                className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-black shrink-0 ${
                  quizTypeTab === 'competitive'
                    ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300'
                    : 'bg-slate-200/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                }`}
              >
                {competitiveQuizzes.length}
              </span>
            </button>
          </div>

          <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
            {quizTypeTab === 'competitive'
              ? 'Shown in the Competitive Quiz Portal across all classes.'
              : 'Course quizzes organized by class for subscribed students.'}
          </span>
        </div>

        {/* Class-by-Class Tabs Bar (Normal quizzes only) */}
        {quizTypeTab === 'normal' && (
          <div className="rounded-2xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/40">
                  <GraduationCap className="w-3.5 h-3.5" />
                </span>
                <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest">
                  Class-by-Class View
                </span>
              </div>
              <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500">
                Showing <strong className="text-slate-700 dark:text-slate-200">{activeCount}</strong> normal quiz(zes) in{' '}
                <strong className="text-indigo-600 dark:text-indigo-400">{selectedClass}</strong>
                {selectedClass !== 'All Classes' && totalAssignments > 0 ? ` (${totalAssignments} total)` : ''}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
              {quizClassOptions.map((cls) => {
                const count = quizClassCounts[cls] || 0;
                const isSelected = selectedClass === cls;
                return (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => handleSelectClass(cls)}
                    className={`inline-flex items-center justify-center gap-1 sm:gap-2 px-1.5 sm:px-3.5 py-2 rounded-xl text-[10px] sm:text-[11px] font-black tracking-tight sm:tracking-wide whitespace-nowrap transition-all duration-150 border min-w-0 ${
                      isSelected
                        ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm shadow-indigo-600/20'
                        : count > 0
                        ? 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-indigo-300 hover:text-indigo-600 dark:hover:text-indigo-400'
                        : 'bg-white dark:bg-slate-950/60 border-slate-200/70 dark:border-slate-800/70 text-slate-400 dark:text-slate-500 hover:border-slate-300 hover:text-slate-600'
                    }`}
                  >
                    <span>{cls}</span>
                    <span
                      className={`inline-flex items-center justify-center min-w-[18px] sm:min-w-[20px] h-[18px] sm:h-5 px-1 sm:px-1.5 rounded-full text-[9px] sm:text-[10px] font-black shrink-0 ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : count > 0
                          ? 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Quizzes Database Table */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas overflow-hidden"
        >
          <div className="p-6 border-b border-slate-100 dark:border-indigo-950/25 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <span
                  className={`text-[10px] font-black uppercase tracking-widest ${
                    quizTypeTab === 'competitive' ? 'text-amber-500' : 'text-indigo-500'
                  }`}
                >
                  {quizTypeTab === 'competitive'
                    ? `${currentSubject} • Competitive Portal`
                    : `${currentSubject} • ${selectedClass} Database`}
                </span>
                <h3 className="text-base font-black text-slate-850 dark:text-white tracking-tight font-sans flex items-center gap-2">
                  {quizTypeTab === 'competitive' ? 'Competitive Quizzes Database' : 'Normal Quizzes Database'}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={downloadQuizzesExcel}
                  className="flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-[10px] font-black bg-indigo-55/40 dark:bg-indigo-950/30 text-indigo-650 dark:text-indigo-400 hover:bg-indigo-100/50 transition-all border border-indigo-100 dark:border-indigo-900/30 shrink-0"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Excel
                </button>
                <button
                  type="button"
                  onClick={downloadQuizzesPDF}
                  className="flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-[10px] font-black bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-200 transition-all border border-slate-200 dark:border-slate-800 shrink-0"
                >
                  <FileText className="w-3.5 h-3.5" />
                  PDF
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="space-y-1.5">
                <span className="block text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest pl-1">
                  Status Filter
                </span>
                <CustomSelect
                  value={quizStatusFilter}
                  onChange={(val) => {
                    setQuizStatusFilter(val);
                    setQuizPage(1);
                  }}
                  options={[
                    { value: 'All', label: 'All Statuses' },
                    { value: 'Active', label: 'Active Published' },
                    { value: 'Draft', label: 'Drafting' }
                  ]}
                  className="!py-2.5 !px-4 text-xs font-bold bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-slate-205 dark:border-slate-850"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest pl-1">
                  Search assessments
                </span>
                <div className="relative">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-450 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Search quiz..."
                    value={quizSearch}
                    onChange={(e) => {
                      setQuizSearch(e.target.value);
                      setQuizPage(1);
                    }}
                    className="w-full pl-9 pr-4 py-2.5 text-xs font-bold rounded-xl border border-slate-205 dark:border-slate-855 bg-slate-50/50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <RefreshCw className="w-7 h-7 animate-spin text-indigo-500" />
              <span className="text-xs font-black text-slate-400 uppercase tracking-widest">
                Loading {currentSubject} Quizzes...
              </span>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto w-full">
                <table className="w-full border-collapse text-left text-xs font-medium font-sans">
                  <thead className="sticky top-0 z-10 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-md">
                    <tr className="border-b border-slate-100 dark:border-indigo-950/20 text-slate-500 uppercase tracking-widest select-none">
                      <th className="py-4 px-6 font-extrabold">Assessment Title</th>
                      <th className="py-4 px-6 font-extrabold">Questions Count</th>
                      <th className="py-4 px-6 font-extrabold">Duration Limit</th>
                      <th className="py-4 px-6 font-extrabold">Student Attempts</th>
                      <th className="py-4 px-6 font-extrabold">Average Pass Rate</th>
                      <th className="py-4 px-6 font-extrabold">Visibility</th>
                      <th className="py-4 px-6 font-extrabold">Status</th>
                      <th className="py-4 px-6 font-extrabold text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-900 text-slate-655 dark:text-slate-355 bg-white dark:bg-[#0f172a]/95">
                    {paginatedQuizzes.length > 0 ? (
                      paginatedQuizzes.map((qz) => (
                        <tr
                          key={qz.id}
                          className="hover:bg-slate-50/50 dark:hover:bg-slate-900/35 transition-all duration-150"
                        >
                          <td className="py-3.5 px-6 font-bold text-slate-850 dark:text-slate-200">
                            <div className="flex items-center gap-3">
                              <div
                                className={`w-8 h-8 rounded-lg border flex items-center justify-center font-bold text-xs shadow-sm shrink-0 ${
                                  qz.is_competitive
                                    ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/40 text-amber-600 dark:text-amber-400'
                                    : 'bg-emerald-50 dark:bg-slate-900 border-emerald-100 dark:border-indigo-950/40 text-emerald-650 dark:text-emerald-400'
                                }`}
                              >
                                {qz.is_competitive ? (
                                  <Trophy className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                ) : (
                                  <ClipboardList className="w-3.5 h-3.5 text-emerald-600" />
                                )}
                              </div>
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className="cursor-pointer hover:text-indigo-600 hover:underline transition-colors duration-150"
                                    onClick={() => handleViewQuizQuestions(qz.id)}
                                    title="Click to view quiz questions"
                                  >
                                    {qz.title}
                                  </span>
                                  {qz.is_competitive ? (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-amber-700 dark:text-amber-400 text-[9px] font-black uppercase tracking-wider">
                                      Competitive
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/50 text-indigo-600 dark:text-indigo-400 text-[9px] font-black uppercase tracking-wider">
                                      Normal
                                    </span>
                                  )}
                                </div>
                                <span className="block text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase mt-0.5">
                                  Unit {qz.chapter || '1'} • {qz.difficulty || 'Medium'} • {qz.class || 'All Classes'}
                                </span>
                                {qz.is_competitive && qz.scheduled_start_at && (
                                  <span className="block text-[9.5px] font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                                    Starts: {formatSubmissionDate(qz.scheduled_start_at)}
                                    {qz.registration_end_at
                                      ? ` • Reg. Ends: ${formatSubmissionDate(qz.registration_end_at)}${
                                          qz.has_custom_registration_deadline ? ' (Extended)' : ''
                                        }`
                                      : ''}
                                    {` • ${qz.registered_count || 0} reg (${qz.slot_capacity || 50}/slot, ${
                                      qz.slot_gap_minutes ?? 15
                                    }m gap)`}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-6 text-slate-550 dark:text-slate-405 font-bold font-mono">
                            {qz.questions} Qs
                          </td>
                          <td className="py-3.5 px-6 font-mono font-semibold">{qz.limit}</td>
                          <td className="py-3.5 px-6 font-mono font-semibold">{qz.attempts || 0} attempts</td>
                          <td className="py-3.5 px-6 text-emerald-555 font-mono font-bold">
                            {qz.passRate || '80%'}
                          </td>
                          <td className="py-3.5 px-6 font-semibold">
                            <button
                              type="button"
                              onClick={() => handleToggleQuizVisibility(qz)}
                              title="Click to toggle Free / Premium"
                              className={`inline-block px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider text-center whitespace-nowrap transition-opacity hover:opacity-80 cursor-pointer ${
                                (qz.visibility || 'Premium Only') === 'Public'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-450 border border-emerald-100 dark:border-emerald-900/30'
                                  : 'bg-indigo-50 dark:bg-indigo-950/20 text-indigo-655 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/30'
                              }`}
                            >
                              {(qz.visibility || 'Premium Only') === 'Public' ? 'Free (Public)' : 'Premium Only'}
                            </button>
                          </td>
                          <td className="py-3.5 px-6">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider text-center w-20 ${
                                (qz.status || 'Active').toLowerCase() === 'active'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-450 border border-emerald-100 dark:border-emerald-900/30'
                                  : 'bg-slate-50 dark:bg-slate-900/20 text-slate-600 dark:text-slate-400 border border-slate-100 dark:border-slate-800'
                              }`}
                            >
                              {qz.status || 'Active'}
                            </span>
                          </td>
                          <td className="py-3.5 px-6 text-center">
                            <div className="flex items-center justify-center gap-2">
                              {qz.is_competitive && qz.scheduled_start_at && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenSlotRegistrations(qz)}
                                  className="p-1.5 rounded-md hover:bg-amber-50 dark:hover:bg-amber-950/30 text-slate-500 hover:text-amber-600 transition-colors duration-150"
                                  title={`View Slot Registrations (${qz.registered_count || 0})`}
                                >
                                  <TicketCheck className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleOpenQuizPerformance(qz)}
                                className="p-1.5 rounded-md hover:bg-[#e0e7ff] dark:hover:bg-indigo-950/30 text-slate-500 hover:text-indigo-650 transition-colors duration-150"
                                title="View Student Performance"
                              >
                                <Activity className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteQuiz(qz.id)}
                                className="p-1.5 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/20 text-slate-500 hover:text-rose-650 transition-colors duration-150"
                                title="Delete Quiz"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td
                          colSpan="8"
                          className="py-12 text-center text-slate-400 dark:text-slate-500 font-semibold bg-slate-50/10"
                        >
                          <span>
                            {quizTypeTab === 'competitive'
                              ? `No competitive quizzes found for ${currentSubject} matching current filters.`
                              : `No normal quizzes found for ${selectedClass} matching current filters.`}
                          </span>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="p-4 bg-slate-50/60 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-900 flex items-center justify-between text-xs font-bold text-slate-550 select-none">
                <span>
                  Showing {filteredQuizzes.length > 0 ? (quizPage - 1) * 5 + 1 : 0} to{' '}
                  {Math.min(quizPage * 5, filteredQuizzes.length)} of {filteredQuizzes.length} entries
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={quizPage === 1}
                    onClick={() => setQuizPage((prev) => Math.max(1, prev - 1))}
                    className="p-1.5 rounded-lg border border-[#e2e8f0] dark:border-slate-850 bg-white dark:bg-slate-900 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="flex items-center gap-1 font-sans">
                    {Array.from({ length: totalQuizPages }, (_, i) => i + 1).map((page) => (
                      <button
                        type="button"
                        key={page}
                        onClick={() => setQuizPage(page)}
                        className={`w-7 h-7 rounded-lg text-xs font-black ${
                          quizPage === page
                            ? 'bg-indigo-650 text-white shadow-sm'
                            : 'border border-slate-200 dark:border-slate-850 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-350'
                        }`}
                      >
                        {page}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={quizPage === totalQuizPages}
                    onClick={() => setQuizPage((prev) => Math.min(totalQuizPages, prev + 1))}
                    className="p-1.5 rounded-lg border border-[#e2e8f0] dark:border-slate-855 bg-white dark:bg-slate-900 disabled:opacity-40"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </>
          )}
        </motion.div>
      </div>

      {/* View Quiz Questions Modal */}
      <AnimatePresence>
        {(viewingQuizQuestions || loadingQuestions) && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-white dark:bg-slate-950 rounded-3xl border border-slate-200 dark:border-slate-900 shadow-2xl max-w-4xl w-full p-6 relative overflow-hidden text-slate-800 dark:text-slate-200 my-8 flex flex-col max-h-[85vh]"
            >
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-indigo-500 to-purple-500 animate-pulse" />

              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-900 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-slate-900 border border-emerald-100 dark:border-indigo-950/40 flex items-center justify-center font-bold text-xs text-emerald-650 dark:text-emerald-400 shadow-sm shrink-0">
                    <ClipboardList className="w-5 h-5 text-emerald-650 dark:text-emerald-400" />
                  </div>
                  <div>
                    <h3 className="font-black text-slate-850 dark:text-slate-100 text-sm tracking-wide font-sans flex flex-wrap items-center gap-2">
                      <span>{loadingQuestions ? 'Loading Quiz Details...' : viewingQuizQuestions?.title}</span>
                      {!loadingQuestions &&
                        viewingQuizQuestions &&
                        (viewingQuizQuestions.is_competitive ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-amber-700 dark:text-amber-400 text-[9px] font-black uppercase tracking-wider">
                            Competitive
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/50 text-indigo-600 dark:text-indigo-400 text-[9px] font-black uppercase tracking-wider">
                            Normal
                          </span>
                        ))}
                    </h3>
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mt-0.5">
                      {loadingQuestions
                        ? 'Please wait...'
                        : `Subject: ${viewingQuizQuestions?.subject || 'N/A'} • ${
                            viewingQuizQuestions?.time_limit_minutes || 30
                          } mins${
                            viewingQuizQuestions?.is_competitive && viewingQuizQuestions?.scheduled_start_at
                              ? ` • Starts: ${formatSubmissionDate(viewingQuizQuestions.scheduled_start_at)}`
                              : ''
                          }`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingQuizQuestions(null)}
                  className="p-1 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-350 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto py-4 text-xs font-semibold">
                {loadingQuestions ? (
                  <div className="flex flex-col items-center justify-center py-16 space-y-3">
                    <div className="w-8 h-8 rounded-full border-4 border-indigo-500 border-t-transparent animate-spin" />
                    <span className="text-slate-400 dark:text-slate-550 font-bold uppercase tracking-wider text-[10px]">
                      Loading questions...
                    </span>
                  </div>
                ) : !viewingQuizQuestions ||
                  !viewingQuizQuestions.questions ||
                  viewingQuizQuestions.questions.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 text-center">
                    <span className="text-slate-400 dark:text-slate-500">No questions found in this quiz.</span>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {viewingQuizQuestions.description && (
                      <div className="p-4 bg-slate-50 dark:bg-slate-900/40 rounded-2xl border border-slate-100 dark:border-slate-800/60 text-slate-600 dark:text-slate-350 font-medium">
                        <strong className="text-slate-800 dark:text-slate-100 block mb-1">
                          Description / Instructions:
                        </strong>
                        {viewingQuizQuestions.description}
                      </div>
                    )}

                    <div className="space-y-4">
                      {viewingQuizQuestions.questions.map((q, idx) => (
                        <div
                          key={q.id || idx}
                          className="p-5 rounded-2xl border border-slate-150 dark:border-slate-850/60 bg-slate-50/50 dark:bg-slate-900/20 hover:border-indigo-500/30 transition-all"
                        >
                          <div className="flex items-start justify-between gap-4">
                            <span className="inline-block px-2.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/40 text-indigo-650 dark:text-indigo-400 border border-indigo-150 dark:border-indigo-900/30 text-[9px] font-black uppercase tracking-wider">
                              Question {idx + 1}
                            </span>
                            <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500">
                              {q.marks || 1} Marks •{' '}
                              {q.question_type === 'multiple_choice'
                                ? 'MCQ'
                                : q.question_type === 'true_false'
                                ? 'True/False'
                                : 'Short Answer'}
                            </span>
                          </div>

                          <div className="text-slate-850 dark:text-slate-100 font-extrabold text-xs leading-snug mt-3 mb-4 select-text">
                            <RichQuizContent content={q.question_text} />
                          </div>

                          {q.question_type === 'multiple_choice' && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pl-1">
                              {(q.quiz_options || q.options || []).map((opt, oIdx) => {
                                const isCorrect = opt.is_correct;
                                return (
                                  <div
                                    key={opt.id || oIdx}
                                    className={`flex items-center justify-between p-3 rounded-xl border text-xs font-semibold select-text transition-all ${
                                      isCorrect
                                        ? 'bg-emerald-50/40 dark:bg-emerald-950/10 border-emerald-350 dark:border-emerald-900/40 text-emerald-700 dark:text-emerald-400'
                                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-850 text-slate-700 dark:text-slate-300'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2">
                                      <span
                                        className={`w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10px] shrink-0 ${
                                          isCorrect
                                            ? 'bg-emerald-500 text-white'
                                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                                        }`}
                                      >
                                        {String.fromCharCode(65 + oIdx)}
                                      </span>
                                      <RichQuizContent content={opt.option_text} imageClassName="max-h-24" />
                                    </div>
                                    {isCorrect && (
                                      <span className="text-[9px] font-black text-emerald-600 dark:text-emerald-450 uppercase tracking-wider shrink-0 bg-emerald-100/50 dark:bg-emerald-950/30 px-1.5 py-0.5 rounded-md">
                                        Correct
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {q.question_type !== 'multiple_choice' && (
                            <div className="mt-3 p-3 bg-emerald-50/40 dark:bg-emerald-950/10 border border-emerald-250 dark:border-emerald-900/40 rounded-xl flex items-center justify-between">
                              <span className="text-[10px] text-emerald-755 dark:text-emerald-455 font-bold uppercase tracking-wider">
                                Correct Answer:
                              </span>
                              <strong className="text-emerald-700 dark:text-emerald-400 font-mono text-xs">
                                {q.correct_answer}
                              </strong>
                            </div>
                          )}

                          {q.explanation && (
                            <div className="mt-3 text-[11px] text-slate-600 dark:text-slate-300 font-semibold pl-1 leading-relaxed">
                              <strong className="block mb-1 text-slate-500 dark:text-slate-400">
                                Explanation:
                              </strong>
                              <RichQuizContent content={q.explanation} />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-900 flex justify-end shrink-0 select-none">
                <button
                  type="button"
                  onClick={() => setViewingQuizQuestions(null)}
                  className="py-2 px-4 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-555 hover:bg-slate-50 dark:hover:bg-slate-900 hover:text-slate-700 dark:hover:text-slate-100 text-[11px] font-bold transition-all cursor-pointer"
                >
                  Close Preview
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Slot Registrations Modal */}
      <AnimatePresence>
        {slotModalOpen && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-white dark:bg-slate-950 rounded-3xl border border-slate-200 dark:border-slate-900 shadow-2xl max-w-3xl w-full p-6 relative overflow-hidden text-slate-800 dark:text-slate-200 my-8 flex flex-col max-h-[85vh]"
            >
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-amber-500 to-indigo-500" />
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-900 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/40 flex items-center justify-center text-amber-600 dark:text-amber-400">
                    <TicketCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-black text-slate-850 dark:text-slate-100 text-sm">
                      Slot-Wise Registrations — {slotModalData?.quiz?.title || 'Competitive Quiz'}
                    </h3>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-0.5">
                      {slotModalData?.total_registered || 0} Registered •{' '}
                      {slotModalData?.quiz?.slot_capacity || 50}/Slot •{' '}
                      {slotModalData?.quiz?.slot_gap_minutes ?? 15}m Gap
                      {slotModalData?.quiz?.registration_end_at
                        ? ` • Reg. Ends: ${formatSubmissionDate(slotModalData.quiz.registration_end_at)}`
                        : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSlotModalOpen(false)}
                  className="p-1 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto py-4 text-xs space-y-4">
                {!slotModalLoading && slotModalData?.quiz?.scheduled_start_at && (
                  <div className="p-4 rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-black text-amber-800 dark:text-amber-200 text-xs">
                        Edit Exam Start Date &amp; Time (Slot 1)
                      </span>
                      <span className="text-[10.5px] font-bold text-amber-700 dark:text-amber-300">
                        Current: {formatSubmissionDate(slotModalData.quiz.scheduled_start_at)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex-1 min-w-[230px]">
                        <DateTimePicker
                          value={examStartInput}
                          onChange={setExamStartInput}
                          placeholder="Select exam start date & time"
                          accent="amber"
                          className="border-amber-200 dark:border-amber-800 py-2"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={savingExamStart || !examStartInput}
                        onClick={handleSaveExamStartDate}
                        className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold transition-colors disabled:opacity-60"
                      >
                        {savingExamStart ? 'Saving...' : 'Save Start Time'}
                      </button>
                    </div>
                    <p className="text-[10.5px] text-amber-800/90 dark:text-amber-300/90 font-semibold">
                      Updating the exam start time automatically recalculates all registered students&apos; slot timings
                      {!slotModalData.quiz.has_custom_registration_deadline
                        ? ' and shifts the default 24h registration deadline.'
                        : '.'}
                    </p>
                  </div>
                )}

                {!slotModalLoading && slotModalData?.quiz?.scheduled_start_at && (
                  <div className="p-4 rounded-2xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/70 dark:bg-indigo-950/25 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-black text-indigo-800 dark:text-indigo-200 text-xs">
                        Extend / Edit Registration Deadline
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase tracking-wider ${
                          slotModalData.quiz.has_custom_registration_deadline
                            ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                            : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {slotModalData.quiz.has_custom_registration_deadline
                          ? 'Custom / Extended'
                          : 'Default (24h prior)'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex-1 min-w-[230px]">
                        <DateTimePicker
                          value={slotDeadlineInput}
                          onChange={setSlotDeadlineInput}
                          placeholder="Select registration deadline"
                          accent="indigo"
                          className="border-indigo-200 dark:border-indigo-800 py-2"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={savingSlotDeadline || !slotDeadlineInput}
                        onClick={() => handleSaveSlotDeadline(false)}
                        className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold transition-colors disabled:opacity-60"
                      >
                        {savingSlotDeadline ? 'Saving...' : 'Save Deadline'}
                      </button>
                      {slotModalData.quiz.has_custom_registration_deadline && (
                        <button
                          type="button"
                          disabled={savingSlotDeadline}
                          onClick={() => handleSaveSlotDeadline(true)}
                          className="px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-950/40 font-bold transition-colors disabled:opacity-60"
                        >
                          Reset to 24h Default
                        </button>
                      )}
                    </div>
                    {slotModalData.quiz.default_registration_end_at && (
                      <p className="text-[10.5px] text-slate-500 dark:text-slate-400 font-semibold">
                        Default deadline (24h prior):{' '}
                        {formatSubmissionDate(slotModalData.quiz.default_registration_end_at)}
                        {(() => {
                          const quizStart = parseUtcTimestamp(slotModalData.quiz.scheduled_start_at);
                          const chosen = slotDeadlineInput ? new Date(slotDeadlineInput) : null;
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
                )}

                {slotModalFeedback && (
                  <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-300 font-semibold">
                    {slotModalFeedback}
                  </div>
                )}

                {slotModalError && (
                  <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-300 font-semibold">
                    {slotModalError}
                  </div>
                )}

                {slotModalLoading ? (
                  <div className="text-center py-12 text-slate-400 font-bold">
                    Loading slot registrations...
                  </div>
                ) : !slotModalData?.slots?.length ? (
                  <div className="text-center py-12 text-slate-400 font-semibold">
                    No students have registered for this quiz yet.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {(() => {
                      const maxSlotNum = Math.max(...slotModalData.slots.map((s) => s.slot_number), 1);
                      const slotOptionNumbers = Array.from({ length: maxSlotNum + 1 }, (_, i) => i + 1);
                      return slotModalData.slots.map((slot) => (
                        <div
                          key={slot.slot_number}
                          className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                            <div>
                              <span className="font-black text-slate-850 dark:text-white text-sm">
                                Slot {slot.slot_number}
                              </span>
                              <span className="ml-2 font-bold text-amber-600 dark:text-amber-400">
                                {formatSubmissionDate(slot.slot_start_at)} – {formatTimeOnly(slot.slot_end_at)}
                              </span>
                            </div>
                            <span
                              className={`px-2.5 py-0.5 rounded-full border text-[10px] font-black ${
                                slot.count > slot.capacity
                                  ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                                  : 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-900/50 text-indigo-700 dark:text-indigo-300'
                              }`}
                            >
                              {slot.count} / {slot.capacity} Seats
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            {slot.students.map((st, idx) => {
                              const selectedSlot = slotSelections[st.student_id] ?? String(slot.slot_number);
                              const isChanged = Number(selectedSlot) !== slot.slot_number;
                              const isMoving = movingStudentId === st.student_id;
                              return (
                                <div
                                  key={st.id || st.student_id}
                                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-100 dark:border-slate-800"
                                >
                                  <div>
                                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                                      <span className="text-slate-400 font-mono mr-2">#{idx + 1}</span>
                                      {st.full_name}{' '}
                                      <span className="text-slate-400 font-normal">({st.email})</span>
                                    </span>
                                    <div className="text-[10px] text-slate-400 font-semibold mt-0.5">
                                      Reg: {formatSubmissionDate(st.registered_at)}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <select
                                      value={selectedSlot}
                                      onChange={(e) =>
                                        setSlotSelections((prev) => ({
                                          ...prev,
                                          [st.student_id]: e.target.value
                                        }))
                                      }
                                      disabled={isMoving}
                                      className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-[11px] font-semibold focus:outline-none focus:border-indigo-500"
                                    >
                                      {slotOptionNumbers.map((sNum) => (
                                        <option key={sNum} value={String(sNum)}>
                                          {getSlotWindowLabel(slotModalData.quiz, sNum)}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      disabled={!isChanged || isMoving}
                                      onClick={() => handleMoveStudentSlot(st.student_id, slot.slot_number)}
                                      className={`px-2.5 py-1.5 rounded-lg text-[10.5px] font-black transition-colors ${
                                        isChanged && !isMoving
                                          ? 'bg-amber-500 hover:bg-amber-600 text-white cursor-pointer'
                                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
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
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-900 flex justify-end shrink-0">
                <button
                  type="button"
                  onClick={() => setSlotModalOpen(false)}
                  className="py-2 px-4 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 text-[11px] font-bold transition-all cursor-pointer"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </AdminLayout>
  );
};

export default AdminSubjectQuizzes;
