import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import AdminLayout from '../layouts/AdminLayout';
import { analyticsAPI, liveClassAPI } from '../services/api';
import {
  GraduationCap,
  FileText,
  Play,
  ClipboardList,
  Radio
} from 'lucide-react';
import { motion } from 'framer-motion';

// Strict Subjects List validation
const VALID_SUBJECTS = ['TELUGU', 'HINDI', 'ENGLISH', 'SOCIAL', 'PHYSICS', 'CHEMISTRY', 'BIOLOGY', 'MATHS'];

const defaultDummyData = {
  TELUGU: {
    overview: "Telugu language curriculum covering comprehensive grammar, regional literature, poetry comprehension, and classical compositions.",
    subscribed: 48,
    unsubscribed: 24,
    passRate: 82.5,
    failRate: 17.5
  },
  HINDI: {
    overview: "Hindi language portal focusing on standard vocabulary, grammatical rules, prose writing, and national secondary educational levels.",
    subscribed: 36,
    unsubscribed: 30,
    passRate: 75.0,
    failRate: 25.0
  },
  ENGLISH: {
    overview: "Comprehensive English studies incorporating creative essays, advanced linguistics, classical literature, and spelling reviews.",
    subscribed: 64,
    unsubscribed: 18,
    passRate: 88.0,
    failRate: 12.0
  },
  SOCIAL: {
    overview: "Social Studies workspace detailing geographic surveys, world historical milestones, local civics administration, and economic outlines.",
    subscribed: 52,
    unsubscribed: 26,
    passRate: 79.2,
    failRate: 20.8
  },
  PHYSICS: {
    overview: "Fundamental physics mechanics, electromagnetic theories, light ray optics, heat thermodynamics, and primary laboratory guidelines.",
    subscribed: 58,
    unsubscribed: 14,
    passRate: 81.6,
    failRate: 18.4
  },
  CHEMISTRY: {
    overview: "Inorganic compound structures, periodic table chemical bonds, acid-base equations, chemical reactions, and experiments guides.",
    subscribed: 50,
    unsubscribed: 20,
    passRate: 76.8,
    failRate: 23.2
  },
  BIOLOGY: {
    overview: "Cell division systems, human body anatomical structures, plant photosynthesis cycles, ecosystems, and genetic codes.",
    subscribed: 42,
    unsubscribed: 28,
    passRate: 74.5,
    failRate: 25.5
  },
  MATHS: {
    overview: "Secondary arithmetic sequences, algebraic equations, geometry theorems, trigonometric calculations, and stats matrices.",
    subscribed: 72,
    unsubscribed: 10,
    passRate: 91.2,
    failRate: 8.8
  }
};

const AdminSubjectPage = () => {
  const { subjectName } = useParams();
  const navigate = useNavigate();

  const currentSubject = (subjectName || '').toUpperCase();
  const subjectSlug = (subjectName || '').toLowerCase();
  const isValid = VALID_SUBJECTS.includes(currentSubject);

  const [searchQuery, setSearchQuery] = useState('');
  const [subjectSummary, setSubjectSummary] = useState({
    subscribed: 0,
    unsubscribed: 0,
    passRate: 0,
    failRate: 0
  });
  const [liveClassActiveCount, setLiveClassActiveCount] = useState(0);

  useEffect(() => {
    if (!isValid) {
      navigate('/admin/dashboard');
      return;
    }

    const loadSubjectSummary = async () => {
      try {
        const response = await analyticsAPI.getAdminSubjectDashboard(currentSubject.toLowerCase());
        if (response.data && response.data.summary) {
          setSubjectSummary(response.data.summary);
        } else {
          setSubjectSummary({ subscribed: 0, unsubscribed: 0, passRate: 0, failRate: 0 });
        }
      } catch (err) {
        console.error('Failed to load summary for subject page:', err);
        setSubjectSummary({ subscribed: 0, unsubscribed: 0, passRate: 0, failRate: 0 });
      }
    };

    loadSubjectSummary();
    liveClassAPI
      .getLiveClasses(currentSubject)
      .then((res) => {
        const list = res.data?.liveClasses || [];
        setLiveClassActiveCount(list.filter((item) => item.is_published).length);
      })
      .catch(() => setLiveClassActiveCount(0));
  }, [currentSubject, isValid, navigate]);

  const subjectOverview = {
    overview: defaultDummyData[currentSubject]?.overview || 'Educational syllabus materials and exams.',
    subscribed: subjectSummary.subscribed,
    unsubscribed: subjectSummary.unsubscribed,
    passRate: subjectSummary.passRate,
    failRate: subjectSummary.failRate
  };

  if (!isValid) return null;

  return (
    <AdminLayout
      selectedSubject={currentSubject}
      setSelectedSubject={() => {}}
      searchQuery={searchQuery}
      setSearchQuery={setSearchQuery}
    >
      <div className="flex flex-col gap-6 pb-12">

        {/* ----------------------------------------------------
        // 1. SUBJECT DASHBOARD HEADER
        // ---------------------------------------------------- */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-slate-900 via-indigo-950 to-indigo-900 text-white p-6 md:p-8 border border-slate-800 shadow-premium"
        >
          <div className="absolute top-0 right-0 w-80 h-80 rounded-full bg-gradient-to-bl from-indigo-500/10 to-purple-500/10 blur-3xl pointer-events-none" />
          <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <span className="text-[10px] font-black uppercase bg-indigo-500 text-white py-0.5 px-2.5 rounded-md shadow-sm tracking-wider">
                Subject Dashboard
              </span>
              <h1 className="text-2xl md:text-3xl font-black tracking-tight font-sans text-transparent bg-clip-text bg-gradient-to-r from-white via-slate-100 to-indigo-200 uppercase">
                {currentSubject} Syllabus
              </h1>
              <p className="text-xs md:text-sm text-slate-400 font-semibold leading-relaxed">
                {subjectOverview.overview}
              </p>
            </div>

            <div className="flex items-center gap-4 shrink-0 text-center">
              <div className="px-4 py-2 bg-indigo-950/30 rounded-2xl border border-indigo-900/30">
                <span className="block text-[8px] font-bold text-slate-500 uppercase tracking-widest">Active Subscribed</span>
                <span className="text-lg font-black text-indigo-400">{subjectOverview.subscribed} Premium</span>
              </div>
            </div>
          </div>
        </motion.div>


        {/* ----------------------------------------------------
        // 2. SUBJECT ANALYTICS CARDS (4-GRID)
        // ---------------------------------------------------- */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">

          <div className="p-6 rounded-2xl bg-white dark:bg-[#0f172a]/90 border border-slate-200/80 dark:border-indigo-955/20 shadow-saas relative overflow-hidden">
            <span className="block text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">Students Subscribed</span>
            <h3 className="text-2xl font-black text-slate-850 dark:text-white mt-1">{subjectOverview.subscribed}</h3>
            <span className="text-[10px] text-emerald-500 font-bold block mt-2">Active premium packages</span>
          </div>

          <div className="p-6 rounded-2xl bg-white dark:bg-[#0f172a]/90 border border-slate-200/80 dark:border-indigo-955/20 shadow-saas relative overflow-hidden">
            <span className="block text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">Students Unsubscribed</span>
            <h3 className="text-2xl font-black text-slate-850 dark:text-white mt-1">{subjectOverview.unsubscribed}</h3>
            <span className="text-[10px] text-slate-400 font-bold block mt-2">Free trial limitations</span>
          </div>

          <div className="p-6 rounded-2xl bg-white dark:bg-[#0f172a]/90 border border-slate-200/80 dark:border-indigo-955/20 shadow-saas relative overflow-hidden">
            <span className="block text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">Quiz Pass Rate</span>
            <h3 className="text-2xl font-black text-slate-850 dark:text-white mt-1">{subjectOverview.passRate}%</h3>
            <span className="text-[10px] text-indigo-500 font-bold block mt-2">Grade threshold 50%+</span>
          </div>

          <div className="p-6 rounded-2xl bg-white dark:bg-[#0f172a]/90 border border-slate-200/80 dark:border-indigo-955/20 shadow-saas relative overflow-hidden">
            <span className="block text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">Quiz Failed Rate</span>
            <h3 className="text-2xl font-black text-slate-850 dark:text-white mt-1">{subjectOverview.failRate}%</h3>
            <span className="text-[10px] text-rose-500 font-bold block mt-2">Critical review required</span>
          </div>

        </div>

        {/* ----------------------------------------------------
        // 3. QUICK ACTIONS SECTION
        // ---------------------------------------------------- */}
        <div className="space-y-3">
          <span className="block text-[10px] font-black text-indigo-500 uppercase tracking-widest pl-1">Syllabus Quick Actions</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">

            {/* Quick Action 1: Upload & Manage Videos */}
            <div className="bg-white dark:bg-[#0f172a]/90 border border-slate-200/80 dark:border-indigo-950/20 shadow-saas hover:shadow-lg transition-all duration-300 p-4 rounded-2xl flex flex-col justify-between hover:-translate-y-0.5 group">
              <div className="space-y-1">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-500 to-indigo-650 text-white flex items-center justify-center shadow-md">
                  <Play className="w-4 h-4" />
                </div>
                <h4 className="text-xs font-bold text-slate-800 dark:text-white mt-2 group-hover:text-indigo-500 transition-colors duration-205">Upload Video</h4>
                <p className="text-[9px] text-slate-400 dark:text-slate-500 leading-normal">Register live/recorded classes</p>
              </div>
              <div className="flex flex-col gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => navigate(`/admin/subject/${subjectSlug}/videos/upload`)}
                  className="w-full py-1.5 bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700 text-white text-[9px] font-black tracking-wider rounded-xl transition-all duration-200"
                >
                  Upload Video
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/admin/subject/${subjectSlug}/videos`)}
                  className="w-full py-1.5 bg-blue-50 dark:bg-indigo-950/40 hover:bg-blue-100 dark:hover:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-blue-200/80 dark:border-indigo-900/50 text-[9px] font-black tracking-wider rounded-xl transition-all duration-200"
                >
                  Manage Videos
                </button>
              </div>
            </div>

            {/* Quick Action 2: Upload & Manage Study Materials */}
            <div className="bg-white dark:bg-[#0f172a]/90 border border-slate-200/80 dark:border-indigo-950/20 shadow-saas hover:shadow-lg transition-all duration-300 p-4 rounded-2xl flex flex-col justify-between hover:-translate-y-0.5 group">
              <div className="space-y-1">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-purple-500 to-pink-650 text-white flex items-center justify-center shadow-md">
                  <FileText className="w-4 h-4" />
                </div>
                <h4 className="text-xs font-bold text-slate-800 dark:text-white mt-2 group-hover:text-purple-500 transition-colors duration-205">Upload Materials</h4>
                <p className="text-[9px] text-slate-400 dark:text-slate-500 leading-normal">Add PDFs, guides, assignments</p>
              </div>
              <div className="flex flex-col gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => navigate(`/admin/subject/${subjectSlug}/materials/upload`)}
                  className="w-full py-1.5 bg-gradient-to-r from-purple-500 to-pink-600 hover:from-purple-600 hover:to-pink-700 text-white text-[9px] font-black tracking-wider rounded-xl transition-all duration-200"
                >
                  Upload Materials
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/admin/subject/${subjectSlug}/materials`)}
                  className="w-full py-1.5 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 dark:hover:bg-purple-950/70 text-purple-700 dark:text-purple-300 border border-purple-200/80 dark:border-purple-900/50 text-[9px] font-black tracking-wider rounded-xl transition-all duration-200"
                >
                  Manage Study Material
                </button>
              </div>
            </div>

            {/* Quick Action 3: Create & Manage Quiz */}
            <div className="bg-white dark:bg-[#0f172a]/90 border border-slate-200/80 dark:border-indigo-950/20 shadow-saas hover:shadow-lg transition-all duration-300 p-4 rounded-2xl flex flex-col justify-between hover:-translate-y-0.5 group">
              <div className="space-y-1">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-emerald-500 to-green-655 text-white flex items-center justify-center shadow-md">
                  <ClipboardList className="w-4 h-4" />
                </div>
                <h4 className="text-xs font-bold text-slate-800 dark:text-white mt-2 group-hover:text-emerald-500 transition-colors duration-205">Create Quiz</h4>
                <p className="text-[9px] text-slate-400 dark:text-slate-500 leading-normal">Build custom MCQ syllabus exam</p>
              </div>
              <div className="flex flex-col gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => navigate(`/admin/subject/${subjectSlug}/quizzes/create`)}
                  className="w-full py-1.5 bg-gradient-to-r from-emerald-500 to-green-650 hover:from-emerald-650 hover:to-green-700 text-white text-[9px] font-black tracking-wider rounded-xl transition-all duration-200"
                >
                  Create Quiz
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/admin/subject/${subjectSlug}/quizzes`)}
                  className="w-full py-1.5 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-900/50 text-[9px] font-black tracking-wider rounded-xl transition-all duration-200"
                >
                  Manage Quiz
                </button>
              </div>
            </div>

            {/* Quick Action 4: Live Class (Google Meet) */}
            <div className="bg-white dark:bg-[#0f172a]/90 border border-rose-200/80 dark:border-rose-900/40 shadow-saas hover:shadow-lg transition-all duration-300 p-4 rounded-2xl flex flex-col justify-between hover:-translate-y-0.5 group relative">
              {liveClassActiveCount > 0 && (
                <span className="absolute top-3 right-3 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-600 text-[9px] font-black uppercase tracking-wider">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                  Live
                </span>
              )}
              <div className="space-y-1">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-rose-500 to-red-600 text-white flex items-center justify-center shadow-md">
                  <Radio className="w-4 h-4" />
                </div>
                <h4 className="text-xs font-bold text-slate-800 dark:text-white mt-2 group-hover:text-rose-500 transition-colors duration-205">Live Class</h4>
                <p className="text-[9px] text-slate-400 dark:text-slate-500 leading-normal">Set Google Meet live class link</p>
              </div>
              <div className="flex flex-col gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => navigate(`/admin/subject/${subjectSlug}/live/add`)}
                  className="w-full py-1.5 bg-gradient-to-r from-rose-500 to-red-600 hover:from-rose-600 hover:to-red-700 text-white text-[9px] font-black tracking-wider rounded-xl transition-all duration-200"
                >
                  Add Live Link
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/admin/subject/${subjectSlug}/live`)}
                  className="w-full py-1.5 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-900/50 text-[9px] font-black tracking-wider rounded-xl transition-all duration-200"
                >
                  Manage Live Class
                </button>
              </div>
            </div>

            {/* Quick Action 5: Manage Users */}
            <div className="bg-white dark:bg-[#0f172a]/90 border border-slate-200/80 dark:border-indigo-950/20 shadow-saas hover:shadow-lg transition-all duration-300 p-4 rounded-2xl flex flex-col justify-between hover:-translate-y-0.5 group">
              <div className="space-y-1">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-500 to-blue-650 text-white flex items-center justify-center shadow-md">
                  <GraduationCap className="w-4 h-4" />
                </div>
                <h4 className="text-xs font-bold text-slate-800 dark:text-white mt-2 group-hover:text-indigo-550 transition-colors duration-205">Manage Users</h4>
                <p className="text-[9px] text-slate-400 dark:text-slate-500 leading-normal">Verify subscription cohort logs</p>
              </div>
              <div className="flex flex-col gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => navigate(`/admin/subject/${subjectSlug}/users`)}
                  className="w-full py-1.5 bg-gradient-to-r from-indigo-500 to-blue-600 hover:from-indigo-600 hover:to-blue-700 text-white text-[9px] font-black tracking-wider rounded-xl transition-all duration-200"
                >
                  Manage Users
                </button>
              </div>
            </div>

          </div>
        </div>

      </div>
    </AdminLayout>
  );
};

export default AdminSubjectPage;
