import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  GraduationCap,
  Search,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  ClipboardList,
  Trophy,
  RefreshCw,
  Plus
} from 'lucide-react';
import AdminLayout from '../layouts/AdminLayout';
import CustomSelect from '../components/dashboard/CustomSelect';
import {
  STANDARD_CLASS_OPTIONS,
  toClassArray
} from '../components/dashboard/MultiClassSelect';
import { getApiUrl } from '../services/api';
import { formatSubmissionDate } from '../utils/dateHelper';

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

  const handleOpenQuizDetail = (quiz) => {
    if (!quiz?.id) return;
    const params = new URLSearchParams();
    params.set('quizType', quiz.is_competitive ? 'competitive' : quizTypeTab);
    if (!quiz.is_competitive && selectedClass) {
      params.set('class', selectedClass);
    }
    const qs = params.toString();
    const backTo = `/admin/subject/${subjectSlug}/quizzes?${qs}`;
    navigate(`/admin/subject/${subjectSlug}/quizzes/${quiz.id}?${qs}`, {
      state: { backTo, quiz }
    });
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
              <div className="w-full">
                <table className="full-width-list-table w-full border-collapse text-left text-xs font-medium font-sans">
                  <thead className="sticky top-0 z-10 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-md">
                    <tr className="border-b border-slate-100 dark:border-indigo-950/20 text-slate-500 uppercase tracking-widest select-none">
                      <th className="py-4 px-6 font-extrabold">Assessment Title</th>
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
                            <button
                              type="button"
                              onClick={() => handleOpenQuizDetail(qz)}
                              className="w-full flex items-center justify-between gap-3 text-left group cursor-pointer"
                            >
                              <div className="flex items-center gap-3 min-w-0">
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
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="break-words group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors duration-150">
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
                              <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition-all shrink-0" />
                            </button>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td
                          colSpan="1"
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
    </AdminLayout>
  );
};

export default AdminSubjectQuizzes;
