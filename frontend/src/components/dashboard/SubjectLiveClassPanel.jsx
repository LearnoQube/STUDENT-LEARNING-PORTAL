import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { liveClassAPI } from '../../services/api';
import { getSafeGoogleMeetUrl } from '../../utils/googleMeetHelper';
import {
  Radio,
  ExternalLink,
  Copy,
  Check,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  RefreshCw,
  AlertCircle,
  CheckCircle,
  Plus,
  Video
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useDialog } from '../../context/DialogContext';

const formatSubjectLabel = (sub) => {
  if (!sub) return '';
  const upper = sub.toUpperCase();
  if (upper === 'SOCIAL' || upper === 'SOCIAL STUDIES') return 'Social Studies';
  return upper.charAt(0) + upper.slice(1).toLowerCase();
};

const SubjectLiveClassPanel = ({ subject, onActiveCountChange }) => {
  const { showConfirm } = useDialog();
  const navigate = useNavigate();
  const displaySubject = formatSubjectLabel(subject);
  const subjectSlug = (subject || '').toLowerCase();

  const [liveClasses, setLiveClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [toast, setToast] = useState(null);
  const [copiedId, setCopiedId] = useState(null);

  const showToast = (message) => {
    setToast(message);
    setTimeout(() => setToast(null), 4000);
  };

  const fetchSubjectLiveClasses = useCallback(async () => {
    if (!subject) return;
    setLoading(true);
    try {
      const response = await liveClassAPI.getLiveClasses(subject);
      const list = response.data?.liveClasses || [];
      setLiveClasses(list);
      if (onActiveCountChange) {
        onActiveCountChange(list.filter((item) => item.is_published).length);
      }
      setErrorMessage('');
    } catch (err) {
      console.error('Failed to fetch subject live classes:', err);
      setErrorMessage(err.response?.data?.error || 'Failed to load live class links.');
    } finally {
      setLoading(false);
    }
  }, [subject, onActiveCountChange]);

  useEffect(() => {
    fetchSubjectLiveClasses();
  }, [fetchSubjectLiveClasses]);

  const handleEdit = (item) => {
    navigate(`/admin/subject/${subjectSlug}/live/add`, {
      state: { liveClass: item, backTo: `/admin/subject/${subjectSlug}/live` }
    });
  };

  const handleTogglePublished = async (item) => {
    try {
      await liveClassAPI.updateLiveClass(item.id, {
        is_published: !item.is_published
      });
      showToast(
        !item.is_published
          ? `${displaySubject} live class is now visible to students!`
          : `${displaySubject} live class hidden from students.`
      );
      await fetchSubjectLiveClasses();
    } catch (err) {
      setErrorMessage(err.response?.data?.error || 'Failed to update status.');
    }
  };

  const handleDelete = async (item) => {
    const confirmed = await showConfirm({
      title: 'Delete Live Class?',
      message: `Delete live class "${item.title}"? Students will no longer see this link.`,
      confirmText: 'Yes, Delete',
      cancelText: 'Cancel',
      variant: 'danger'
    });
    if (!confirmed) {
      return;
    }
    try {
      await liveClassAPI.deleteLiveClass(item.id);
      showToast('Live class link deleted.');
      await fetchSubjectLiveClasses();
    } catch (err) {
      setErrorMessage(err.response?.data?.error || 'Failed to delete live class link.');
    }
  };

  const handleCopyLink = async (item) => {
    const safeUrl = getSafeGoogleMeetUrl(item.live_stream_url);
    if (!safeUrl) return;
    try {
      await navigator.clipboard.writeText(safeUrl);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      showToast('Could not copy link automatically.');
    }
  };

  return (
    <div className="space-y-6 font-sans relative">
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

      {errorMessage && (
        <div className="p-4 rounded-2xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold shadow-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Saved Subject Live Classes */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 px-1 flex-wrap">
          <h4 className="text-sm font-black text-slate-800 dark:text-white flex items-center gap-2">
            <Video className="w-4 h-4 text-rose-500" />
            {displaySubject} Live Class Links ({liveClasses.length})
          </h4>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                navigate(`/admin/subject/${subjectSlug}/live/add`, {
                  state: { backTo: `/admin/subject/${subjectSlug}/live` }
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-rose-500 to-red-600 hover:from-rose-600 hover:to-red-700 text-white text-[11px] font-black tracking-wide shadow-sm transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Live Link
            </button>
            <button
              type="button"
              onClick={fetchSubjectLiveClasses}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 text-slate-600 dark:text-slate-300 text-[11px] font-bold"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {loading ? (
          <div className="bg-white dark:bg-[#0f172a]/95 rounded-3xl border border-slate-200 dark:border-indigo-950/25 p-10 text-center shadow-saas">
            <RefreshCw className="w-6 h-6 text-indigo-500 animate-spin mx-auto mb-2" />
            <p className="text-xs font-bold text-slate-400">Loading {displaySubject} live class links...</p>
          </div>
        ) : liveClasses.length === 0 ? (
          <div className="bg-white dark:bg-[#0f172a]/95 rounded-3xl border border-slate-200 dark:border-indigo-950/25 p-8 text-center shadow-saas space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center mx-auto">
              <Radio className="w-5 h-5" />
            </div>
            <h5 className="text-sm font-black text-slate-800 dark:text-white">
              No live class link for {displaySubject} yet
            </h5>
            <p className="text-xs font-semibold text-slate-400 max-w-md mx-auto">
              Add your Google Meet link to display it inside the {displaySubject} section of the Student Portal.
            </p>
            <button
              type="button"
              onClick={() =>
                navigate(`/admin/subject/${subjectSlug}/live/add`, {
                  state: { backTo: `/admin/subject/${subjectSlug}/live` }
                })
              }
              className="inline-flex items-center gap-1.5 py-2 px-4 rounded-xl bg-gradient-to-r from-rose-500 to-red-600 hover:from-rose-600 hover:to-red-700 text-white text-xs font-black tracking-wide shadow-sm transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Live Link
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {liveClasses.map((item) => {
              const safeUrl = getSafeGoogleMeetUrl(item.live_stream_url);
              return (
                <div
                  key={item.id}
                  className={`bg-white dark:bg-[#0f172a]/95 rounded-2xl border p-4 sm:p-5 shadow-saas flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-all ${
                    item.is_published
                      ? 'border-rose-200/90 dark:border-rose-900/50'
                      : 'border-slate-200 dark:border-slate-800 opacity-80'
                  }`}
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.is_published ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-600 text-[10px] font-black uppercase tracking-wider">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                          Live on Portal
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-500 text-[10px] font-black uppercase tracking-wider">
                          Hidden
                        </span>
                      )}

                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-[10px] font-black uppercase tracking-wider">
                        {item.class || 'All Classes'}
                      </span>

                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                          item.visibility === 'Public'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-amber-50 border-amber-200 text-amber-700'
                        }`}
                      >
                        {item.visibility === 'Public' ? 'Free / All Students' : 'Premium Only'}
                      </span>
                    </div>

                    <h5 className="text-sm sm:text-base font-black text-slate-800 dark:text-white truncate">
                      {item.title}
                    </h5>

                    {item.description && (
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {item.description}
                      </p>
                    )}

                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline break-all"
                      >
                        {safeUrl}
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 py-2 px-3 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-black transition-all shadow-sm"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open Meet
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCopyLink(item)}
                      className="inline-flex items-center gap-1.5 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 text-slate-700 dark:text-slate-200 text-xs font-bold transition-all"
                    >
                      {copiedId === item.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTogglePublished(item)}
                      className="inline-flex items-center gap-1.5 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 text-slate-700 dark:text-slate-200 text-xs font-bold transition-all"
                    >
                      {item.is_published ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          Hide
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          Show
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEdit(item)}
                      className="inline-flex items-center gap-1.5 py-2 px-3 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold transition-all"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      className="inline-flex items-center gap-1.5 py-2 px-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold transition-all"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default SubjectLiveClassPanel;
