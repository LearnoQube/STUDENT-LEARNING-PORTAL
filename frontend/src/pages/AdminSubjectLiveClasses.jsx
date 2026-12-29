import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Radio } from 'lucide-react';
import AdminLayout from '../layouts/AdminLayout';
import SubjectLiveClassPanel from '../components/dashboard/SubjectLiveClassPanel';

const VALID_SUBJECTS = ['TELUGU', 'HINDI', 'ENGLISH', 'SOCIAL', 'PHYSICS', 'CHEMISTRY', 'BIOLOGY', 'MATHS'];

const AdminSubjectLiveClasses = () => {
  const { subjectName } = useParams();
  const navigate = useNavigate();

  const currentSubject = (subjectName || '').toUpperCase();
  const subjectSlug = (subjectName || '').toLowerCase();
  const isValid = VALID_SUBJECTS.includes(currentSubject);

  const [liveClassActiveCount, setLiveClassActiveCount] = useState(0);

  useEffect(() => {
    if (!isValid) {
      navigate('/admin/dashboard');
    }
  }, [isValid, navigate]);

  if (!isValid) return null;

  return (
    <AdminLayout
      selectedSubject={currentSubject}
      setSelectedSubject={() => {}}
      searchQuery=""
      setSearchQuery={() => {}}
    >
      <div className="flex flex-col gap-6 pb-12">
        {/* Back Button */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(`/admin/subject/${subjectSlug}`)}
            className="flex items-center gap-1.5 py-2 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400 font-bold text-xs transition-colors shadow-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to {currentSubject} Syllabus
          </button>
        </div>

        {/* Header Banner */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-slate-900 via-indigo-950 to-indigo-900 text-white p-6 md:p-8 border border-slate-800 shadow-premium"
        >
          <div className="absolute top-0 right-0 w-80 h-80 rounded-full bg-gradient-to-bl from-rose-500/15 to-red-500/10 blur-3xl pointer-events-none" />
          <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase bg-rose-500 text-white py-0.5 px-2.5 rounded-md shadow-sm tracking-wider">
                <Radio className="w-3.5 h-3.5" />
                {currentSubject} Live Classes
              </span>
              <h1 className="text-2xl md:text-3xl font-black tracking-tight font-sans text-transparent bg-clip-text bg-gradient-to-r from-white via-slate-100 to-rose-200">
                Manage Live Class
              </h1>
              <p className="text-xs md:text-sm text-slate-300/90 font-semibold leading-relaxed">
                View, edit, toggle visibility, copy, or remove Google Meet live class links for {currentSubject}.
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0 text-center">
              <div className="px-4 py-2 bg-indigo-950/40 rounded-2xl border border-indigo-900/40">
                <span className="block text-[8px] font-bold text-slate-400 uppercase tracking-widest">
                  Live on Portal
                </span>
                <span className="text-lg font-black text-rose-300">{liveClassActiveCount}</span>
              </div>
            </div>
          </div>
        </motion.div>

        <SubjectLiveClassPanel
          subject={currentSubject}
          onActiveCountChange={setLiveClassActiveCount}
        />
      </div>
    </AdminLayout>
  );
};

export default AdminSubjectLiveClasses;
