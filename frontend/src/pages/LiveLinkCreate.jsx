import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import AdminLayout from '../layouts/AdminLayout';
import MultiClassSelect, {
  toClassArray,
  formatClassSelection
} from '../components/dashboard/MultiClassSelect';
import CustomSelect from '../components/dashboard/CustomSelect';
import { liveClassAPI } from '../services/api';
import { validateGoogleMeetUrl, getSafeGoogleMeetUrl } from '../utils/googleMeetHelper';
import {
  ArrowLeft,
  Plus,
  Pencil,
  ExternalLink,
  Save,
  RefreshCw,
  AlertCircle,
  CheckCircle
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const VALID_SUBJECTS = ['TELUGU', 'HINDI', 'ENGLISH', 'SOCIAL', 'PHYSICS', 'CHEMISTRY', 'BIOLOGY', 'MATHS'];

const VISIBILITY_OPTIONS = [
  { value: 'Public', label: 'Public (All Students)' },
  { value: 'Premium Only', label: 'Premium Subscribers Only' }
];

const formatSubjectLabel = (sub) => {
  if (!sub) return '';
  const upper = sub.toUpperCase();
  if (upper === 'SOCIAL' || upper === 'SOCIAL STUDIES') return 'Social Studies';
  return upper.charAt(0) + upper.slice(1).toLowerCase();
};

const createInitialForm = () => ({
  title: '',
  live_stream_url: '',
  classes: ['All Classes'],
  visibility: 'Public',
  description: '',
  is_published: true
});

const LiveLinkCreate = () => {
  const { subjectName } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTimerRef = useRef(null);

  const currentSubject = (subjectName || '').toUpperCase();
  const subjectSlug = (subjectName || '').toLowerCase();
  const isValid = VALID_SUBJECTS.includes(currentSubject);
  const displaySubject = formatSubjectLabel(currentSubject);

  const editingItem = location.state?.liveClass || null;
  const editingId = editingItem?.id || null;
  const backTo = location.state?.backTo || `/admin/subject/${subjectSlug}`;
  const isReturningToLiveList = backTo === `/admin/subject/${subjectSlug}/live`;

  const [form, setForm] = useState(() => {
    if (editingItem) {
      return {
        title: editingItem.title || '',
        live_stream_url: editingItem.live_stream_url || '',
        classes: toClassArray(editingItem.class || 'All Classes'),
        visibility: editingItem.visibility || 'Public',
        description: editingItem.description || '',
        is_published: Boolean(editingItem.is_published)
      };
    }
    return createInitialForm();
  });

  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (!isValid) {
      navigate('/admin/dashboard');
    }
  }, [isValid, navigate]);

  useEffect(() => {
    if (editingItem) {
      setForm({
        title: editingItem.title || '',
        live_stream_url: editingItem.live_stream_url || '',
        classes: toClassArray(editingItem.class || 'All Classes'),
        visibility: editingItem.visibility || 'Public',
        description: editingItem.description || '',
        is_published: Boolean(editingItem.is_published)
      });
    } else {
      setForm(createInitialForm());
    }
    setErrorMessage('');
  }, [editingItem]);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (!form.title.trim()) {
      setErrorMessage('Please enter a title for the live class.');
      return;
    }

    const urlCheck = validateGoogleMeetUrl(form.live_stream_url);
    if (!urlCheck.valid) {
      setErrorMessage(urlCheck.error);
      return;
    }

    const payload = {
      title: form.title.trim(),
      live_stream_url: urlCheck.url,
      subject: displaySubject === 'Social Studies' ? 'Social' : displaySubject,
      class: formatClassSelection(form.classes) || 'All Classes',
      visibility: form.visibility,
      description: form.description.trim(),
      is_published: Boolean(form.is_published)
    };

    setSaving(true);
    try {
      if (editingId) {
        await liveClassAPI.updateLiveClass(editingId, payload);
        setToast(`${displaySubject} live class link updated!`);
      } else {
        await liveClassAPI.createLiveClass(payload);
        setToast(`${displaySubject} Google Meet link saved!`);
      }
      redirectTimerRef.current = setTimeout(() => {
        setToast(null);
        navigate(`/admin/subject/${subjectSlug}/live`);
      }, 1500);
    } catch (err) {
      console.error('Failed to save subject live class:', err);
      setErrorMessage(err.response?.data?.error || 'Failed to save live class link.');
    } finally {
      setSaving(false);
    }
  };

  if (!isValid) return null;

  const safeTestUrl = getSafeGoogleMeetUrl(form.live_stream_url);

  return (
    <AdminLayout
      selectedSubject={currentSubject}
      searchQuery=""
      setSearchQuery={() => {}}
    >
      <div className="flex flex-col gap-6 pb-12 font-sans relative">
        {/* Toast popup */}
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: 40, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.95 }}
              className="fixed bottom-6 right-6 z-50 flex items-center gap-3 bg-emerald-50 border border-emerald-200 text-emerald-700 px-5 py-3.5 rounded-2xl shadow-2xl"
            >
              <CheckCircle className="w-5 h-5 shrink-0" />
              <span className="text-xs font-black tracking-wide">{toast}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Back Link */}
        <div className="flex items-center">
          <button
            type="button"
            onClick={() => navigate(backTo)}
            className="flex items-center gap-1.5 py-2 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400 font-bold text-xs transition-colors shadow-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            {isReturningToLiveList ? 'Back to Live Classes' : `Back to ${currentSubject}`}
          </button>
        </div>

        {/* Welcome Header */}
        <div className="text-center">
          <h1 className="text-2xl md:text-3xl font-black tracking-tight text-slate-800 dark:text-white leading-none">
            {editingId ? 'Edit Live Link' : 'Add Live Link'}
          </h1>
        </div>

        {errorMessage && (
          <div className="max-w-3xl w-full mx-auto p-4 rounded-2xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold shadow-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Centered Form Card */}
        <div className="max-w-3xl w-full mx-auto rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas overflow-visible relative">
          <div className="h-1.5 bg-gradient-to-r from-rose-500 via-red-500 to-indigo-600 rounded-t-3xl" />

          <form onSubmit={handleSubmit} className="p-5 sm:p-8 space-y-5">
            <div>
              <h3 className="text-sm sm:text-base font-black text-slate-800 dark:text-white flex items-center gap-2">
                {editingId ? (
                  <Pencil className="w-4 h-4 text-indigo-600" />
                ) : (
                  <Plus className="w-4 h-4 text-rose-500" />
                )}
                {editingId
                  ? `Edit ${displaySubject} Live Class Link`
                  : `Add ${displaySubject} Google Meet Live Class`}
              </h3>
              <p className="text-[11px] font-semibold text-slate-400 mt-0.5">
                Students browsing the <strong>{displaySubject}</strong> section will see this link and be directed to Google Meet when they click it.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-bold">
              <div className="space-y-1.5">
                <label className="text-[10px] text-slate-500 uppercase tracking-wider block">
                  Live Class Title *
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder={`e.g., ${displaySubject} Live Doubt Clearing`}
                  required
                  className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-950 transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] text-slate-500 uppercase tracking-wider block">
                  Google Meet Link *
                </label>
                <input
                  type="text"
                  value={form.live_stream_url}
                  onChange={(e) => setForm((prev) => ({ ...prev, live_stream_url: e.target.value }))}
                  placeholder="https://meet.google.com/abc-defg-hij"
                  required
                  className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-950 transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] text-slate-500 uppercase tracking-wider block">
                  Target Classes
                </label>
                <MultiClassSelect
                  value={form.classes}
                  onChange={(classes) => setForm((prev) => ({ ...prev, classes }))}
                  placeholder="All Classes"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] text-slate-500 uppercase tracking-wider block">
                  Who Can Join
                </label>
                <CustomSelect
                  value={form.visibility}
                  onChange={(val) => setForm((prev) => ({ ...prev, visibility: val }))}
                  options={VISIBILITY_OPTIONS}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] text-slate-500 uppercase tracking-wider block">
                  Schedule / Notes (Optional)
                </label>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="e.g., Today at 5:00 PM IST — Bring your textbook"
                  className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-950 transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] text-slate-500 uppercase tracking-wider block">
                  Portal Display Status
                </label>
                <div className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 min-h-[44px]">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {form.is_published ? 'Visible in Student Portal' : 'Hidden (Draft)'}
                  </span>
                  <label className="relative inline-flex items-center cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={form.is_published}
                      onChange={() => setForm((prev) => ({ ...prev, is_published: !prev.is_published }))}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-200 dark:bg-slate-700 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-rose-500" />
                  </label>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-3 flex-wrap">
              {safeTestUrl && (
                <a
                  href={safeTestUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 text-slate-700 dark:text-slate-200 font-bold text-xs transition-all"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Test Meet Link
                </a>
              )}
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 py-2.5 px-6 rounded-xl bg-gradient-to-r from-rose-500 to-red-600 hover:from-rose-600 hover:to-red-700 disabled:opacity-50 text-white font-black text-xs uppercase tracking-wider shadow-md shadow-rose-500/20 transition-all"
              >
                {saving ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    {editingId ? 'Update Live Class' : 'Save Live Class Link'}
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </AdminLayout>
  );
};

export default LiveLinkCreate;
