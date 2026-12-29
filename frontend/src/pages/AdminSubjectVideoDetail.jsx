import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Play,
  Trash2,
  ExternalLink,
  Copy,
  Check,
  Clock,
  Globe,
  Lock,
  Radio,
  Film,
  RefreshCw,
  Link2
} from 'lucide-react';
import AdminLayout from '../layouts/AdminLayout';
import { useDialog } from '../context/DialogContext';
import { videoAPI } from '../services/api';
import { getYoutubeId, getPlaylistMetaFromVideo } from '../utils/youtubeHelper';

const VALID_SUBJECTS = ['TELUGU', 'HINDI', 'ENGLISH', 'SOCIAL', 'PHYSICS', 'CHEMISTRY', 'BIOLOGY', 'MATHS'];

const normalizeVideo = (v) => {
  if (!v) return null;
  const meta = getPlaylistMetaFromVideo(v);
  return {
    id: v.id,
    title: v.title || 'Untitled Lecture',
    duration: v.duration || (v.duration_minutes ? `${v.duration_minutes} mins` : '45 mins'),
    type: v.type || (v.video_type === 'live' ? 'Live' : 'Recorded'),
    url: v.url || (v.video_type === 'live' ? v.live_stream_url : v.youtube_url) || '',
    thumbnail_url: v.thumbnail_url || null,
    visibility: v.visibility || 'Premium Only',
    chapter: v.chapter || '1',
    class: v.class || 'All Classes',
    description: meta.cleanDescription || v.description || 'No description provided.',
    playlistId: v.playlistId || meta.playlistId,
    playlistIndex: v.playlistIndex || meta.playlistIndex,
    playlistTitle: v.playlistTitle || meta.playlistTitle
  };
};

const getSafeExternalUrl = (rawUrl) => {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '';
};

const AdminSubjectVideoDetail = () => {
  const { subjectName, videoId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { showAlert, showConfirm } = useDialog();

  const currentSubject = (subjectName || '').toUpperCase();
  const subjectSlug = (subjectName || '').toLowerCase();
  const isValid = VALID_SUBJECTS.includes(currentSubject);

  const fallbackBackTo = (() => {
    const params = new URLSearchParams();
    const cls = searchParams.get('class');
    const pl = searchParams.get('playlist');
    if (cls) params.set('class', cls);
    if (pl && pl !== 'All') params.set('playlist', pl);
    const qs = params.toString();
    return `/admin/subject/${subjectSlug}/videos${qs ? `?${qs}` : ''}`;
  })();

  const backTo = location.state?.backTo || fallbackBackTo;

  const [video, setVideo] = useState(() => normalizeVideo(location.state?.video));
  const [loading, setLoading] = useState(!location.state?.video);
  const [error, setError] = useState('');
  const [updatingVisibility, setUpdatingVisibility] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const loadVideo = useCallback(async () => {
    if (!isValid || !videoId) return;
    setError('');
    try {
      const response = await videoAPI.getVideo(videoId);
      setVideo(normalizeVideo(response.data));
    } catch (err) {
      if (!location.state?.video) {
        setError(err.response?.data?.error || 'Failed to load lecture details.');
      }
    } finally {
      setLoading(false);
    }
  }, [isValid, videoId, location.state?.video]);

  useEffect(() => {
    if (!isValid) {
      navigate('/admin/dashboard');
      return;
    }
    loadVideo();
  }, [isValid, navigate, loadVideo]);

  const handleCopyUrl = async () => {
    if (!video?.url) return;
    try {
      await navigator.clipboard.writeText(video.url);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      showAlert('Could not copy URL to clipboard.', 'error');
    }
  };

  const handleToggleVisibility = async () => {
    if (!video || updatingVisibility) return;
    const currentVisibility = video.visibility || 'Premium Only';
    const nextVisibility = currentVisibility === 'Public' ? 'Premium Only' : 'Public';
    setUpdatingVisibility(true);
    try {
      const res = await videoAPI.updateVideo(video.id, { visibility: nextVisibility });
      const updated = res.data?.video;
      setVideo((prev) => ({
        ...prev,
        visibility: updated?.visibility || nextVisibility
      }));
      showAlert(
        `Visibility updated to ${nextVisibility === 'Public' ? 'Free (Public)' : 'Premium Only'}.`,
        'success'
      );
    } catch (err) {
      showAlert('Error updating visibility: ' + (err.response?.data?.error || err.message), 'error');
    } finally {
      setUpdatingVisibility(false);
    }
  };

  const handlePlayVideo = () => {
    if (!video?.id) return;
    navigate(`/admin/videos/${video.id}`, {
      state: { backTo: `${location.pathname}${location.search}` }
    });
  };

  const handleDeleteVideo = async () => {
    if (!video || deleting) return;
    const confirmed = await showConfirm({
      title: 'Delete Video?',
      message: 'Are you sure you want to delete this video? This action cannot be undone.',
      confirmText: 'Yes, Delete',
      cancelText: 'Cancel',
      variant: 'danger'
    });
    if (!confirmed) return;

    setDeleting(true);
    try {
      await videoAPI.deleteVideo(video.id);
      showAlert('Video deleted successfully', 'success');
      navigate(backTo, { replace: true });
    } catch (err) {
      showAlert('Error deleting video: ' + (err.response?.data?.error || err.message), 'error');
      setDeleting(false);
    }
  };

  if (!isValid) return null;

  const isPublic = (video?.visibility || 'Premium Only') === 'Public';
  const isLive = video?.type === 'Live';
  const safeUrl = getSafeExternalUrl(video?.url);
  const ytId = getYoutubeId(video?.url);
  const thumbnailUrl = video?.thumbnail_url
    ? video.thumbnail_url
    : ytId
    ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`
    : '';

  return (
    <AdminLayout
      selectedSubject={currentSubject}
      setSelectedSubject={() => {}}
      searchQuery=""
      setSearchQuery={() => {}}
    >
      <div className="flex flex-col gap-6 pb-12 max-w-4xl">
        {/* Back Button */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(backTo)}
            className="flex items-center gap-1.5 py-2 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400 font-bold text-xs transition-colors shadow-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to {currentSubject} Lectures
          </button>
        </div>

        {loading ? (
          <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas flex flex-col items-center justify-center py-20 gap-3">
            <RefreshCw className="w-7 h-7 animate-spin text-indigo-500" />
            <span className="text-xs font-black text-slate-400 uppercase tracking-widest">
              Loading Lecture Details...
            </span>
          </div>
        ) : error && !video ? (
          <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-rose-200 dark:border-rose-900/40 shadow-saas p-10 text-center space-y-4">
            <p className="text-sm font-bold text-rose-600 dark:text-rose-400">{error}</p>
            <button
              type="button"
              onClick={() => navigate(backTo)}
              className="inline-flex items-center gap-1.5 py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Return to Lectures List
            </button>
          </div>
        ) : (
          video && (
            <>
              {/* Title & Overview Card */}
              <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas p-6 sm:p-8 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start gap-5">
                  {thumbnailUrl ? (
                    <button
                      type="button"
                      onClick={handlePlayVideo}
                      className="relative w-full sm:w-44 aspect-video rounded-2xl overflow-hidden bg-slate-900 shrink-0 group cursor-pointer border border-slate-200 dark:border-slate-800"
                      title="Watch lecture"
                    >
                      <img
                        src={thumbnailUrl}
                        alt={video.title}
                        className="w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-slate-950/30 flex items-center justify-center">
                        <span className="w-10 h-10 rounded-full bg-indigo-600/95 text-white flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                          <Play className="w-4 h-4 fill-white ml-0.5" />
                        </span>
                      </div>
                    </button>
                  ) : (
                    <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-slate-900 border border-blue-100 dark:border-indigo-950/40 flex items-center justify-center text-blue-600 dark:text-blue-400 shadow-sm shrink-0">
                      <Play className="w-6 h-6" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-2">
                    <span className="inline-block text-[10px] font-black text-indigo-500 uppercase tracking-widest">
                      {currentSubject} • Chapter {video.chapter || '1'} • {video.class || 'All Classes'}
                    </span>
                    <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white leading-snug break-words">
                      {video.title}
                    </h1>
                    {video.description && video.description !== 'No description provided.' && (
                      <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 leading-relaxed whitespace-pre-line break-words">
                        {video.description}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Metadata Grid: Type, Duration, Visibility, URL */}
              <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas p-6 sm:p-8 space-y-6">
                <div className="space-y-1">
                  <span className="text-[10px] font-black text-indigo-500 uppercase tracking-widest">
                    Lecture Properties
                  </span>
                  <h2 className="text-base font-black text-slate-900 dark:text-white tracking-tight">
                    Details &amp; Settings
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {/* Type */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-2">
                    <span className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                      {isLive ? <Radio className="w-3.5 h-3.5" /> : <Film className="w-3.5 h-3.5" />}
                      Type
                    </span>
                    <div>
                      <span
                        className={`inline-block px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider ${
                          isLive
                            ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-900/40'
                            : 'bg-indigo-50 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-900/40'
                        }`}
                      >
                        {video.type}
                      </span>
                    </div>
                  </div>

                  {/* Duration */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-2">
                    <span className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                      <Clock className="w-3.5 h-3.5" />
                      Duration
                    </span>
                    <p className="text-sm font-mono font-black text-slate-800 dark:text-slate-200">
                      {video.duration}
                    </p>
                  </div>

                  {/* Visibility */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-2">
                    <span className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                      {isPublic ? <Globe className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                      Visibility
                    </span>
                    <div>
                      <button
                        type="button"
                        onClick={handleToggleVisibility}
                        disabled={updatingVisibility}
                        title="Click to toggle Free / Premium"
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider transition-opacity hover:opacity-80 disabled:opacity-50 cursor-pointer ${
                          isPublic
                            ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/40'
                            : 'bg-indigo-50 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-900/40'
                        }`}
                      >
                        {updatingVisibility
                          ? 'Updating...'
                          : isPublic
                          ? 'Free (Public)'
                          : 'Premium Only'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* URL Address */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-2.5">
                  <span className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                    <Link2 className="w-3.5 h-3.5" />
                    URL Address
                  </span>
                  {video.url ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      {safeUrl ? (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-mono font-semibold text-indigo-600 dark:text-indigo-400 hover:underline break-all"
                        >
                          {video.url}
                        </a>
                      ) : (
                        <span className="text-xs font-mono font-semibold text-slate-700 dark:text-slate-300 break-all">
                          {video.url}
                        </span>
                      )}
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={handleCopyUrl}
                          className="inline-flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-[11px] font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-indigo-300 hover:text-indigo-600 transition-colors"
                        >
                          {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedUrl ? 'Copied' : 'Copy'}
                        </button>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-[11px] font-bold border border-indigo-200 dark:border-indigo-900/40 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-950/50 transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Open
                          </a>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs font-semibold text-slate-400 dark:text-slate-500">
                      No URL provided.
                    </p>
                  )}
                </div>

                {/* Actions */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <span className="block text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                    Actions
                  </span>
                  <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
                    <button
                      type="button"
                      onClick={handlePlayVideo}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black tracking-wide transition-colors shadow-sm"
                    >
                      <Play className="w-4 h-4 fill-white" />
                      Watch Lecture
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleVisibility}
                      disabled={updatingVisibility}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black tracking-wide transition-colors disabled:opacity-50"
                    >
                      {isPublic ? <Lock className="w-4 h-4" /> : <Globe className="w-4 h-4" />}
                      {isPublic ? 'Make Premium Only' : 'Make Free (Public)'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteVideo}
                      disabled={deleting}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl border border-rose-200 dark:border-rose-900/40 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-xs font-black tracking-wide transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                      {deleting ? 'Deleting...' : 'Delete Video'}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )
        )}
      </div>
    </AdminLayout>
  );
};

export default AdminSubjectVideoDetail;
