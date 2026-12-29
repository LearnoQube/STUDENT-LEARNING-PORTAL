import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  GraduationCap,
  Search,
  ChevronLeft,
  ChevronRight,
  Trash2,
  FileSpreadsheet,
  FileText,
  Play,
  Video,
  ListVideo,
  Layers,
  RefreshCw,
  Upload
} from 'lucide-react';
import AdminLayout from '../layouts/AdminLayout';
import CustomSelect from '../components/dashboard/CustomSelect';
import {
  STANDARD_CLASS_OPTIONS,
  toClassArray
} from '../components/dashboard/MultiClassSelect';
import { useDialog } from '../context/DialogContext';
import { videoAPI, getApiUrl } from '../services/api';
import { getYoutubeId, getPlaylistMetaFromVideo } from '../utils/youtubeHelper';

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

const AdminSubjectVideos = () => {
  const { subjectName } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showAlert, showConfirm } = useDialog();

  const currentSubject = (subjectName || '').toUpperCase();
  const subjectSlug = (subjectName || '').toLowerCase();
  const isValid = VALID_SUBJECTS.includes(currentSubject);

  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [selectedClass, setSelectedClass] = useState(() => searchParams.get('class') || 'All Classes');
  const [selectedPlaylist, setSelectedPlaylist] = useState(() => searchParams.get('playlist') || 'All');
  const [videoSearch, setVideoSearch] = useState('');
  const [videoTypeFilter, setVideoTypeFilter] = useState('All');
  const [videoVisFilter, setVideoVisFilter] = useState('All');
  const [videoPage, setVideoPage] = useState(1);
  const [selectedVideoIds, setSelectedVideoIds] = useState([]);
  const [deletingBulkVideos, setDeletingBulkVideos] = useState(false);

  useEffect(() => {
    const classParam = searchParams.get('class');
    if (classParam) {
      setSelectedClass(classParam);
    }
    const plParam = searchParams.get('playlist') || 'All';
    setSelectedPlaylist(plParam);
  }, [searchParams]);

  const loadRealVideos = useCallback(async (isRefresh = false) => {
    if (!isValid) return;
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const response = await fetch(`${getApiUrl()}/videos/admin`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (response.ok) {
        const data = await response.json();
        const subjectVideos = data.filter(
          (v) => v.subject && v.subject.toUpperCase() === currentSubject.toUpperCase()
        );
        const mappedVideos = subjectVideos.map((v) => {
          const meta = getPlaylistMetaFromVideo(v);
          return {
            id: v.id,
            title: v.title,
            duration: v.duration_minutes ? `${v.duration_minutes} mins` : '45 mins',
            type: v.video_type === 'live' ? 'Live' : 'Recorded',
            url: v.video_type === 'live' ? v.live_stream_url : v.youtube_url,
            thumbnail_url: v.thumbnail_url,
            visibility: v.visibility || 'Premium Only',
            chapter: '1',
            class: v.class || 'All Classes',
            description: meta.cleanDescription || v.description || 'No description provided.',
            playlistId: meta.playlistId,
            playlistIndex: meta.playlistIndex,
            playlistTitle: meta.playlistTitle
          };
        });
        setVideos(mappedVideos);
        const validIds = new Set(mappedVideos.map((v) => v.id));
        setSelectedVideoIds((prev) => prev.filter((id) => validIds.has(id)));
      }
    } catch (err) {
      console.error('Error fetching backend videos:', err);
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
    setVideos([]);
    setSelectedVideoIds([]);
    setVideoPage(1);
    loadRealVideos();
  }, [currentSubject, isValid, navigate, loadRealVideos]); // eslint-disable-line react-hooks/exhaustive-deps

  const videoClassOptions = useMemo(() => getClassTabOptions(videos), [videos]);
  const videoClassCounts = useMemo(
    () => countItemsByClass(videos, videoClassOptions),
    [videos, videoClassOptions]
  );

  const handleSelectClass = (cls) => {
    setSelectedClass(cls);
    setVideoPage(1);
    setSelectedVideoIds([]);
    setSelectedPlaylist('All');
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('class', cls);
    nextParams.delete('playlist');
    setSearchParams(nextParams, { replace: true, state: { preserveScroll: true } });
  };

  const updateSelectedPlaylist = (playlistId) => {
    setSelectedPlaylist(playlistId);
    setVideoPage(1);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('class', selectedClass);
    if (playlistId && playlistId !== 'All') {
      nextParams.set('playlist', playlistId);
    } else {
      nextParams.delete('playlist');
    }
    setSearchParams(nextParams, { replace: true });
  };

  const handlePlayVideo = (video) => {
    if (!video?.id) return;
    const backToParams = new URLSearchParams();
    backToParams.set('class', selectedClass);
    if (selectedPlaylist && selectedPlaylist !== 'All') {
      backToParams.set('playlist', selectedPlaylist);
    }
    const backTo = `/admin/subject/${subjectSlug}/videos?${backToParams.toString()}`;
    navigate(`/admin/videos/${video.id}`, {
      state: { backTo }
    });
  };

  const toggleVideoSelection = (videoId) => {
    setSelectedVideoIds((prev) =>
      prev.includes(videoId) ? prev.filter((id) => id !== videoId) : [...prev, videoId]
    );
  };

  const areAllTargetVideosSelected = (targetList) =>
    targetList.length > 0 && targetList.every((v) => selectedVideoIds.includes(v.id));

  const toggleSelectAllTargetVideos = (targetList) => {
    if (targetList.length === 0) return;
    const targetIds = targetList.map((v) => v.id);
    const allSelected = targetIds.every((id) => selectedVideoIds.includes(id));
    if (allSelected) {
      const targetSet = new Set(targetIds);
      setSelectedVideoIds((prev) => prev.filter((id) => !targetSet.has(id)));
    } else {
      setSelectedVideoIds((prev) => [...new Set([...prev, ...targetIds])]);
    }
  };

  const handleBulkDeleteVideos = async () => {
    if (selectedVideoIds.length === 0 || deletingBulkVideos) return;
    const count = selectedVideoIds.length;
    const confirmed = await showConfirm({
      title: 'Delete Selected Videos?',
      message: `Are you sure you want to delete ${count} selected video(s)? This action cannot be undone.`,
      confirmText: `Delete ${count} Video${count > 1 ? 's' : ''}`,
      cancelText: 'Cancel',
      variant: 'danger'
    });
    if (!confirmed) return;

    setDeletingBulkVideos(true);
    try {
      const res = await videoAPI.bulkDeleteVideos(selectedVideoIds);
      setSelectedVideoIds([]);
      setVideoPage(1);
      showAlert(res.data?.message || `${count} video(s) deleted successfully`, 'success');
      await loadRealVideos(true);
    } catch (error) {
      showAlert('Error deleting selected videos: ' + (error.response?.data?.error || error.message), 'error');
    } finally {
      setDeletingBulkVideos(false);
    }
  };

  const handleToggleVideoVisibility = async (video) => {
    const currentVisibility = video.visibility || 'Premium Only';
    const nextVisibility = currentVisibility === 'Public' ? 'Premium Only' : 'Public';
    try {
      const response = await fetch(`${getApiUrl()}/videos/${video.id}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ visibility: nextVisibility })
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to update video visibility');
      }
      loadRealVideos(true);
    } catch (error) {
      showAlert('Error updating visibility: ' + error.message, 'error');
    }
  };

  const handleDeleteVideo = async (videoId) => {
    const confirmed = await showConfirm({
      title: 'Delete Video?',
      message: 'Are you sure you want to delete this video? This action cannot be undone.',
      confirmText: 'Yes, Delete',
      cancelText: 'Cancel',
      variant: 'danger'
    });
    if (!confirmed) return;

    try {
      const response = await fetch(`${getApiUrl()}/videos/${videoId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (!response.ok) {
        throw new Error('Failed to delete video');
      }
      setSelectedVideoIds((prev) => prev.filter((id) => id !== videoId));
      showAlert('Video deleted successfully', 'success');
      loadRealVideos(true);
    } catch (error) {
      showAlert('Error deleting video: ' + error.message, 'error');
    }
  };

  const classFilteredVideos = useMemo(
    () => videos.filter((v) => matchesClassBucket(v.class, selectedClass)),
    [videos, selectedClass]
  );

  const { adminPlaylists, standaloneAdminVideos, activeAdminPlaylist } = useMemo(() => {
    const map = new Map();
    const standalone = [];

    classFilteredVideos.forEach((v) => {
      if (!v.playlistId) {
        standalone.push(v);
        return;
      }
      if (!map.has(v.playlistId)) {
        map.set(v.playlistId, {
          id: v.playlistId,
          title: v.playlistTitle || 'Course Playlist',
          videos: [v]
        });
      } else {
        map.get(v.playlistId).videos.push(v);
      }
    });

    const playlists = Array.from(map.values()).map((pl) => {
      const sorted = [...pl.videos].sort(
        (a, b) => (a.playlistIndex || 999999) - (b.playlistIndex || 999999)
      );
      const first = sorted[0];
      const ytId = getYoutubeId(first?.url);
      const coverUrl = first?.thumbnail_url
        ? first.thumbnail_url
        : ytId
        ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`
        : 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?q=80&w=640';

      return {
        ...pl,
        count: sorted.length,
        videos: sorted,
        coverUrl,
        description: first?.description || `${sorted.length} lecture videos in this playlist.`
      };
    });

    const active =
      selectedPlaylist && selectedPlaylist !== 'All'
        ? playlists.find((pl) => pl.id === selectedPlaylist) || null
        : null;

    return {
      adminPlaylists: playlists,
      standaloneAdminVideos: standalone,
      activeAdminPlaylist: active
    };
  }, [classFilteredVideos, selectedPlaylist]);

  const tableSourceVideos = activeAdminPlaylist ? activeAdminPlaylist.videos : classFilteredVideos;
  const filteredVideos = tableSourceVideos.filter((vid) => {
    const matchesSearch = vid.title.toLowerCase().includes(videoSearch.toLowerCase());
    const matchesType = videoTypeFilter === 'All' || vid.type === videoTypeFilter;
    const matchesVis = videoVisFilter === 'All' || (vid.visibility || 'Premium Only') === videoVisFilter;
    return matchesSearch && matchesType && matchesVis;
  });
  const totalVideoPages = Math.max(1, Math.ceil(filteredVideos.length / 5));
  const paginatedVideos = filteredVideos.slice((videoPage - 1) * 5, videoPage * 5);
  const visibleVideoPageNumbers = (() => {
    const maxButtons = 5;
    if (totalVideoPages <= maxButtons) {
      return Array.from({ length: totalVideoPages }, (_, i) => i + 1);
    }
    const start = Math.max(1, Math.min(videoPage - 2, totalVideoPages - maxButtons + 1));
    return Array.from({ length: maxButtons }, (_, i) => start + i);
  })();

  const downloadVideosExcel = () => {
    const headers = ['Video Title', 'Chapter/Unit', 'Duration', 'Type', 'Visibility', 'URL/Link'];
    const rows = filteredVideos.map((vid) => [
      `"${vid.title}"`,
      `"${vid.chapter || 'N/A'}"`,
      `"${vid.duration}"`,
      `"${vid.type}"`,
      `"${vid.visibility || 'Premium Only'}"`,
      `"${vid.url}"`
    ]);

    const csvContent = [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute(
      'download',
      `LearnoQube_${currentSubject}_${selectedClass.replace(/\s+/g, '_')}_VideoLectures.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const downloadVideosPDF = () => {
    const printWindow = window.open('', '_blank');
    const printContent = `
      <html>
        <head>
          <title>${currentSubject} - ${selectedClass} Video Lectures Report</title>
          <style>
            body { font-family: 'Segoe UI', Roboto, sans-serif; padding: 40px; color: #0f172a; }
            h1 { margin-bottom: 5px; font-size: 26px; color: #6366f1; }
            p { margin-top: 0; margin-bottom: 30px; font-size: 14px; color: #64748b; }
            table { width: 100%; border-collapse: collapse; margin-top: 15px; }
            th, td { padding: 12px 15px; text-align: left; font-size: 12px; border-bottom: 1px solid #e2e8f0; }
            th { background-color: #f8fafc; font-weight: bold; color: #475569; text-transform: uppercase; letter-spacing: 0.05em; }
            .badge { display: inline-block; padding: 4px 10px; border-radius: 9999px; font-size: 10px; font-weight: bold; text-transform: uppercase; }
            .premium { background-color: #e0e7ff; color: #4338ca; }
            .public { background-color: #dcfce7; color: #15803d; }
          </style>
        </head>
        <body>
          <h1>LearnoQube - ${currentSubject} (${selectedClass}) Video Lectures</h1>
          <p>Video Inventory list — Generated on ${new Date().toLocaleDateString()}</p>
          <table>
            <thead>
              <tr>
                <th>Lecture Title</th>
                <th>Chapter</th>
                <th>Duration</th>
                <th>Type</th>
                <th>Visibility</th>
                <th>URL</th>
              </tr>
            </thead>
            <tbody>
              ${filteredVideos
                .map(
                  (vid) => `
                <tr>
                  <td><strong>${vid.title}</strong></td>
                  <td>Unit ${vid.chapter || 'N/A'}</td>
                  <td>${vid.duration}</td>
                  <td>${vid.type}</td>
                  <td>
                    <span class="badge ${
                      (vid.visibility || 'Premium Only') === 'Public' ? 'public' : 'premium'
                    }">${vid.visibility || 'Premium Only'}</span>
                  </td>
                  <td>${vid.url}</td>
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

  const activeCount = videoClassCounts[selectedClass] || 0;
  const totalAssignments = videos.length;

  return (
    <AdminLayout
      selectedSubject={currentSubject}
      setSelectedSubject={() => {}}
      searchQuery={videoSearch}
      setSearchQuery={(val) => {
        setVideoSearch(val);
        setVideoPage(1);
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
              onClick={() => navigate(`/admin/subject/${subjectSlug}/videos/upload`)}
              className="flex items-center gap-1.5 py-2 px-3.5 rounded-xl bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700 text-white font-black text-xs transition-all shadow-sm"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Video
            </button>
            <button
              type="button"
              onClick={() => loadRealVideos(true)}
              disabled={loading || refreshing}
              className="flex items-center gap-2 py-2 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-indigo-600 font-bold text-xs transition-colors shadow-sm disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Class-by-Class Tabs Bar */}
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
              Showing <strong className="text-slate-700 dark:text-slate-200">{activeCount}</strong> video(s) in{' '}
              <strong className="text-indigo-600 dark:text-indigo-400">{selectedClass}</strong>
              {selectedClass !== 'All Classes' && totalAssignments > 0 ? ` (${totalAssignments} total)` : ''}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
            {videoClassOptions.map((cls) => {
              const count = videoClassCounts[cls] || 0;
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

        {loading ? (
          <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas flex flex-col items-center justify-center py-20 gap-3">
            <RefreshCw className="w-7 h-7 animate-spin text-indigo-500" />
            <span className="text-xs font-black text-slate-400 uppercase tracking-widest">
              Loading {currentSubject} Videos...
            </span>
          </div>
        ) : (
          <>
            {/* Playlists & Video Cards Grid */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pl-1">
                <div className="flex items-center gap-3">
                  <span className="block text-[10px] font-black text-indigo-500 uppercase tracking-widest">
                    {activeAdminPlaylist
                      ? `${selectedClass} • Playlist Lectures Grid`
                      : `${selectedClass} • Video Lectures & Playlists`}
                  </span>
                  <span className="block text-[10px] font-bold text-slate-400">
                    {activeAdminPlaylist
                      ? `${activeAdminPlaylist.count} Videos in Playlist`
                      : `${adminPlaylists.length} Playlist(s) • ${standaloneAdminVideos.length} Single Video(s)`}
                  </span>
                </div>
                {(activeAdminPlaylist ? activeAdminPlaylist.videos.length > 0 : classFilteredVideos.length > 0) && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        toggleSelectAllTargetVideos(
                          activeAdminPlaylist ? activeAdminPlaylist.videos : classFilteredVideos
                        )
                      }
                      className="py-1.5 px-3 rounded-lg text-[10px] font-black bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 transition-all border border-slate-200 dark:border-slate-800"
                    >
                      {areAllTargetVideosSelected(
                        activeAdminPlaylist ? activeAdminPlaylist.videos : classFilteredVideos
                      )
                        ? 'Deselect All'
                        : `Select All (${
                            (activeAdminPlaylist ? activeAdminPlaylist.videos : classFilteredVideos).length
                          })`}
                    </button>
                    {selectedVideoIds.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => setSelectedVideoIds([])}
                          className="py-1.5 px-3 rounded-lg text-[10px] font-black bg-white dark:bg-slate-950 text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 transition-all border border-slate-200 dark:border-slate-800"
                        >
                          Clear
                        </button>
                        <button
                          type="button"
                          disabled={deletingBulkVideos}
                          onClick={handleBulkDeleteVideos}
                          className="flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-[10px] font-black bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white transition-all shadow-sm"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {deletingBulkVideos ? 'Deleting...' : `Delete Selected (${selectedVideoIds.length})`}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {activeAdminPlaylist ? (
                <div className="space-y-4">
                  <div className="bg-white dark:bg-[#0f172a]/95 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/40 p-4 sm:p-5 shadow-saas flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => updateSelectedPlaylist('All')}
                        className="inline-flex items-center gap-1.5 text-[11px] font-black text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        Back to All Playlists &amp; Videos
                      </button>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 px-2.5 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-900/40">
                          <ListVideo className="w-3 h-3" />
                          {activeAdminPlaylist.count} {activeAdminPlaylist.count === 1 ? 'Video' : 'Videos'}
                        </span>
                        <h3 className="font-black text-sm sm:text-base text-slate-850 dark:text-white truncate">
                          {activeAdminPlaylist.title}
                        </h3>
                      </div>
                    </div>
                    {activeAdminPlaylist.videos.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handlePlayVideo(activeAdminPlaylist.videos[0])}
                        className="inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black tracking-wider transition-all shrink-0"
                      >
                        <Play className="w-3.5 h-3.5 fill-white" />
                        Play First Video
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    {activeAdminPlaylist.videos.map((vid, idx) => {
                      const ytId = getYoutubeId(vid.url);
                      const coverUrl = vid.thumbnail_url
                        ? vid.thumbnail_url
                        : ytId
                        ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`
                        : 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?q=80&w=640';
                      const isSelected = selectedVideoIds.includes(vid.id);
                      const episodeNumber = vid.playlistIndex || idx + 1;
                      return (
                        <div
                          key={vid.id}
                          className={`bg-white dark:bg-[#0f172a]/95 rounded-2xl border shadow-saas overflow-hidden flex flex-col justify-between group hover:shadow-lg transition-all duration-300 ${
                            isSelected
                              ? 'border-indigo-500 ring-2 ring-indigo-500/30'
                              : 'border-slate-200 dark:border-indigo-950/20'
                          }`}
                        >
                          <div
                            onClick={() => handlePlayVideo(vid)}
                            className="relative aspect-video bg-slate-900 flex items-center justify-center overflow-hidden cursor-pointer"
                          >
                            <label
                              onClick={(e) => e.stopPropagation()}
                              className="absolute top-3 left-3 z-30 flex items-center gap-1.5 bg-slate-950/80 hover:bg-slate-950 text-white px-2 py-1 rounded-lg border border-white/15 cursor-pointer shadow-sm"
                              title="Select video"
                            >
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleVideoSelection(vid.id)}
                                className="w-3.5 h-3.5 rounded accent-indigo-600 cursor-pointer"
                              />
                              <span className="text-[9px] font-black uppercase tracking-wider">Select</span>
                            </label>
                            <span className="absolute top-3 right-3 z-20 text-[9px] font-black bg-indigo-600/95 text-white px-2 py-0.5 rounded-md shadow">
                              #{episodeNumber}
                            </span>
                            <img
                              src={coverUrl}
                              alt={vid.title}
                              loading="lazy"
                              className="absolute inset-0 w-full h-full object-cover opacity-60 group-hover:scale-105 transition-transform duration-500"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent z-10" />
                            <div className="w-10 h-10 rounded-full bg-indigo-650/90 text-white flex items-center justify-center shadow-lg shadow-indigo-600/40 border border-indigo-500/20 scale-90 group-hover:scale-100 transition-all duration-300 z-20">
                              <Play className="w-4 h-4 fill-white ml-0.5 stroke-[1.5]" />
                            </div>
                            <span className="absolute bottom-3 right-3 text-[9px] font-black bg-slate-950/90 text-white px-2 py-0.5 rounded-md z-20">
                              {vid.duration}
                            </span>
                          </div>
                          <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                            <div className="space-y-2">
                              <div className="flex items-center flex-wrap gap-1.5">
                                <span className="text-[8px] font-black uppercase text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 px-2 py-0.5 rounded border border-indigo-100 dark:border-indigo-900/30">
                                  {vid.type}
                                </span>
                                <span className="text-[8px] font-black uppercase text-purple-650 bg-purple-50 dark:bg-purple-950/40 px-2 py-0.5 rounded border border-purple-100 dark:border-purple-900/30">
                                  Lecture #{episodeNumber}
                                </span>
                              </div>
                              <h4 className="font-extrabold text-xs text-slate-800 dark:text-slate-200 leading-snug group-hover:text-indigo-550 dark:group-hover:text-indigo-400 transition-colors duration-150">
                                {vid.title}
                              </h4>
                              <p className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold leading-relaxed line-clamp-2">
                                {vid.description || 'No lecture syllabus details populated.'}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 mt-3">
                              <button
                                type="button"
                                onClick={() => handlePlayVideo(vid)}
                                className="flex-1 py-2 bg-slate-900 dark:bg-slate-950 hover:bg-slate-800 text-white text-[9px] font-black tracking-wider rounded-xl transition-all duration-205 border border-transparent dark:border-indigo-950/20"
                              >
                                Watch Lecture
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteVideo(vid.id)}
                                className="p-2 rounded-xl border border-rose-200 dark:border-rose-900/40 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                                title="Delete video"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : classFilteredVideos.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a]/70 p-10 text-center space-y-2">
                  <div className="w-11 h-11 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-500 flex items-center justify-center mx-auto">
                    <Video className="w-5 h-5" />
                  </div>
                  <h4 className="text-sm font-black text-slate-700 dark:text-slate-200">
                    No video lectures for {selectedClass}
                  </h4>
                  <p className="text-xs font-semibold text-slate-400 dark:text-slate-500 max-w-md mx-auto">
                    {videos.length > 0
                      ? 'Select another class tab above to view videos assigned to other classes.'
                      : `Upload a video lecture for ${currentSubject} (${selectedClass}) to get started.`}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {adminPlaylists.map((playlist) => {
                    const allPlaylistSelected = areAllTargetVideosSelected(playlist.videos);
                    return (
                      <div
                        key={playlist.id}
                        className={`bg-white dark:bg-[#0f172a]/95 rounded-2xl border shadow-saas overflow-hidden flex flex-col justify-between group hover:shadow-lg transition-all duration-300 ${
                          allPlaylistSelected
                            ? 'border-indigo-500 ring-2 ring-indigo-500/30'
                            : 'border-slate-200 dark:border-emerald-950/30 hover:border-emerald-300'
                        }`}
                      >
                        <div
                          onClick={() => updateSelectedPlaylist(playlist.id)}
                          className="relative aspect-video bg-slate-900 flex items-center justify-center overflow-hidden cursor-pointer"
                        >
                          <label
                            onClick={(e) => e.stopPropagation()}
                            className="absolute top-3 left-3 z-30 flex items-center gap-1.5 bg-slate-950/80 hover:bg-slate-950 text-white px-2 py-1 rounded-lg border border-white/15 cursor-pointer shadow-sm"
                            title="Select all videos in playlist"
                          >
                            <input
                              type="checkbox"
                              checked={allPlaylistSelected}
                              onChange={() => toggleSelectAllTargetVideos(playlist.videos)}
                              className="w-3.5 h-3.5 rounded accent-indigo-600 cursor-pointer"
                            />
                            <span className="text-[9px] font-black uppercase tracking-wider">Select All</span>
                          </label>
                          <span className="absolute top-3 right-3 z-20 inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider bg-emerald-600/95 text-white px-2.5 py-1 rounded-lg shadow">
                            <ListVideo className="w-3 h-3" />
                            {playlist.count} {playlist.count === 1 ? 'Video' : 'Videos'}
                          </span>
                          <img
                            src={playlist.coverUrl}
                            alt={playlist.title}
                            loading="lazy"
                            className="absolute inset-0 w-full h-full object-cover opacity-60 group-hover:scale-105 transition-transform duration-500"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-transparent z-10" />
                          <div className="w-11 h-11 rounded-full bg-emerald-600/90 text-white flex items-center justify-center shadow-lg shadow-emerald-600/40 border border-emerald-400/30 scale-90 group-hover:scale-100 transition-all duration-300 z-20">
                            <ListVideo className="w-5 h-5" />
                          </div>
                          <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider bg-slate-950/90 text-emerald-400 px-2 py-0.5 rounded-md z-20">
                            <Layers className="w-3 h-3" />
                            Playlist Series
                          </span>
                        </div>
                        <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                          <div className="space-y-2">
                            <div className="flex items-center flex-wrap gap-1.5">
                              <span className="inline-flex items-center gap-1 text-[8px] font-black uppercase text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-100 dark:border-emerald-900/30">
                                <ListVideo className="w-2.5 h-2.5" />
                                Playlist ({playlist.count})
                              </span>
                            </div>
                            <h4
                              onClick={() => updateSelectedPlaylist(playlist.id)}
                              className="font-extrabold text-xs text-slate-800 dark:text-slate-200 leading-snug group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors duration-150 cursor-pointer"
                            >
                              {playlist.title}
                            </h4>
                            <p className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold leading-relaxed line-clamp-2">
                              {playlist.description}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => updateSelectedPlaylist(playlist.id)}
                            className="w-full mt-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-[9px] font-black tracking-wider rounded-xl transition-all duration-205 inline-flex items-center justify-center gap-1.5"
                          >
                            View All {playlist.count} Videos
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {standaloneAdminVideos.map((vid) => {
                    const ytId = getYoutubeId(vid.url);
                    const coverUrl = vid.thumbnail_url
                      ? vid.thumbnail_url
                      : ytId
                      ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`
                      : 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?q=80&w=640';
                    const isSelected = selectedVideoIds.includes(vid.id);
                    return (
                      <div
                        key={vid.id}
                        className={`bg-white dark:bg-[#0f172a]/95 rounded-2xl border shadow-saas overflow-hidden flex flex-col justify-between group hover:shadow-lg transition-all duration-300 ${
                          isSelected
                            ? 'border-indigo-500 ring-2 ring-indigo-500/30'
                            : 'border-slate-200 dark:border-indigo-950/20'
                        }`}
                      >
                        <div
                          onClick={() => handlePlayVideo(vid)}
                          className="relative aspect-video bg-slate-900 flex items-center justify-center overflow-hidden cursor-pointer"
                        >
                          <label
                            onClick={(e) => e.stopPropagation()}
                            className="absolute top-3 left-3 z-30 flex items-center gap-1.5 bg-slate-950/80 hover:bg-slate-950 text-white px-2 py-1 rounded-lg border border-white/15 cursor-pointer shadow-sm"
                            title="Select video"
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleVideoSelection(vid.id)}
                              className="w-3.5 h-3.5 rounded accent-indigo-600 cursor-pointer"
                            />
                            <span className="text-[9px] font-black uppercase tracking-wider">Select</span>
                          </label>
                          <img
                            src={coverUrl}
                            alt={vid.title}
                            loading="lazy"
                            className="absolute inset-0 w-full h-full object-cover opacity-60 group-hover:scale-105 transition-transform duration-500"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent z-10" />
                          <div className="w-10 h-10 rounded-full bg-indigo-650/90 text-white flex items-center justify-center shadow-lg shadow-indigo-600/40 border border-indigo-500/20 scale-90 group-hover:scale-100 transition-all duration-300 z-20">
                            <Play className="w-4 h-4 fill-white ml-0.5 stroke-[1.5]" />
                          </div>
                          <span className="absolute bottom-3 right-3 text-[9px] font-black bg-slate-950/90 text-white px-2 py-0.5 rounded-md z-20">
                            {vid.duration}
                          </span>
                        </div>
                        <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                          <div className="space-y-2">
                            <div className="flex items-center flex-wrap gap-1.5">
                              <span className="text-[8px] font-black uppercase text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 px-2 py-0.5 rounded border border-indigo-100 dark:border-indigo-900/30">
                                {vid.type}
                              </span>
                              <span className="text-[8px] font-black uppercase text-purple-650 bg-purple-50 dark:bg-purple-950/40 px-2 py-0.5 rounded border border-purple-100 dark:border-purple-900/30">
                                Unit {vid.chapter || '1'}
                              </span>
                            </div>
                            <h4 className="font-extrabold text-xs text-slate-800 dark:text-slate-200 leading-snug group-hover:text-indigo-550 dark:group-hover:text-indigo-400 transition-colors duration-150">
                              {vid.title}
                            </h4>
                            <p className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold leading-relaxed line-clamp-2">
                              {vid.description || 'No lecture syllabus details populated.'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handlePlayVideo(vid)}
                            className="w-full mt-3 py-2 bg-slate-900 dark:bg-slate-950 hover:bg-slate-800 text-white text-[9px] font-black tracking-wider rounded-xl transition-all duration-205 border border-transparent dark:border-indigo-950/20"
                          >
                            Watch Lecture
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Lectures Inventory Database Table */}
            <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas overflow-hidden">
              <div className="p-6 border-b border-slate-100 dark:border-indigo-950/25 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <span className="text-[10px] font-black text-indigo-500 uppercase tracking-widest">
                      {currentSubject} • {selectedClass} Database
                    </span>
                    <h3 className="text-base font-black text-slate-850 dark:text-white tracking-tight font-sans">
                      Lectures Inventory Database
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {filteredVideos.length > 0 && (
                      <button
                        type="button"
                        onClick={() => toggleSelectAllTargetVideos(filteredVideos)}
                        className="py-1.5 px-3 rounded-lg text-[10px] font-black bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-200 transition-all border border-slate-200 dark:border-slate-800 shrink-0"
                      >
                        {areAllTargetVideosSelected(filteredVideos)
                          ? 'Deselect All'
                          : `Select All (${filteredVideos.length})`}
                      </button>
                    )}
                    {selectedVideoIds.length > 0 && (
                      <button
                        type="button"
                        disabled={deletingBulkVideos}
                        onClick={handleBulkDeleteVideos}
                        className="flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-[10px] font-black bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white transition-all shadow-sm shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {deletingBulkVideos ? 'Deleting...' : `Delete Selected (${selectedVideoIds.length})`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={downloadVideosExcel}
                      className="flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-[10px] font-black bg-indigo-55/40 dark:bg-indigo-950/30 text-indigo-650 dark:text-indigo-400 hover:bg-indigo-100/50 transition-all border border-indigo-100 dark:border-indigo-900/30 shrink-0"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      Excel
                    </button>
                    <button
                      type="button"
                      onClick={downloadVideosPDF}
                      className="flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-[10px] font-black bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-200 transition-all border border-slate-200 dark:border-slate-880 shrink-0"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      PDF
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                  <div className="space-y-1.5">
                    <span className="block text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest pl-1">
                      Type
                    </span>
                    <CustomSelect
                      value={videoTypeFilter}
                      onChange={(val) => {
                        setVideoTypeFilter(val);
                        setVideoPage(1);
                      }}
                      options={[
                        { value: 'All', label: 'All Types' },
                        { value: 'Recorded', label: 'Recorded' },
                        { value: 'Live', label: 'Live Stream' }
                      ]}
                      className="!py-2.5 !px-4 text-xs font-bold bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-slate-205 dark:border-slate-850"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest pl-1">
                      Visibility
                    </span>
                    <CustomSelect
                      value={videoVisFilter}
                      onChange={(val) => {
                        setVideoVisFilter(val);
                        setVideoPage(1);
                      }}
                      options={[
                        { value: 'All', label: 'All Visibilities' },
                        { value: 'Premium Only', label: 'Premium Only' },
                        { value: 'Public', label: 'Public (Free)' }
                      ]}
                      className="!py-2.5 !px-4 text-xs font-bold bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-slate-205 dark:border-slate-850"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest pl-1">
                      Search lectures
                    </span>
                    <div className="relative">
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-450 pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Search lecture..."
                        value={videoSearch}
                        onChange={(e) => {
                          setVideoSearch(e.target.value);
                          setVideoPage(1);
                        }}
                        className="w-full pl-9 pr-4 py-2.5 text-xs font-bold rounded-xl border border-slate-205 dark:border-slate-855 bg-slate-50/50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto w-full">
                <table className="w-full border-collapse text-left text-xs font-medium font-sans">
                  <thead className="sticky top-0 z-10 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-md">
                    <tr className="border-b border-slate-100 dark:border-indigo-950/20 text-slate-500 uppercase tracking-widest select-none">
                      <th className="py-4 pl-6 pr-2 w-10">
                        <input
                          type="checkbox"
                          aria-label="Select all videos on page"
                          checked={areAllTargetVideosSelected(paginatedVideos)}
                          onChange={() => toggleSelectAllTargetVideos(paginatedVideos)}
                          disabled={paginatedVideos.length === 0}
                          className="w-3.5 h-3.5 rounded accent-indigo-600 cursor-pointer"
                        />
                      </th>
                      <th className="py-4 px-6 font-extrabold">Lecture Title &amp; Unit</th>
                      <th className="py-4 px-6 font-extrabold">Type</th>
                      <th className="py-4 px-6 font-extrabold">Duration</th>
                      <th className="py-4 px-6 font-extrabold">Visibility</th>
                      <th className="py-4 px-6 font-extrabold">URL Address</th>
                      <th className="py-4 px-6 font-extrabold text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-900 text-slate-655 dark:text-slate-355 bg-white dark:bg-[#0f172a]/95">
                    {paginatedVideos.length > 0 ? (
                      paginatedVideos.map((vid) => {
                        const isSelected = selectedVideoIds.includes(vid.id);
                        return (
                          <tr
                            key={vid.id}
                            className={`transition-all duration-150 ${
                              isSelected
                                ? 'bg-indigo-50/50 dark:bg-indigo-950/25'
                                : 'hover:bg-slate-50/50 dark:hover:bg-slate-900/35'
                            }`}
                          >
                            <td className="py-3.5 pl-6 pr-2">
                              <input
                                type="checkbox"
                                aria-label={`Select ${vid.title}`}
                                checked={isSelected}
                                onChange={() => toggleVideoSelection(vid.id)}
                                className="w-3.5 h-3.5 rounded accent-indigo-600 cursor-pointer"
                              />
                            </td>
                            <td className="py-3.5 px-6 font-bold text-slate-850 dark:text-slate-200">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-slate-900 border border-blue-100 dark:border-indigo-950/40 flex items-center justify-center font-bold text-xs text-blue-650 dark:text-blue-400 shadow-sm shrink-0">
                                  <Play className="w-3.5 h-3.5 text-blue-650 dark:text-blue-400" />
                                </div>
                                <div>
                                  <span>{vid.title}</span>
                                  <span className="block text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase mt-0.5">
                                    Chapter {vid.chapter || '1'} • {vid.class || 'All Classes'}
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-6 text-slate-550 dark:text-slate-400 font-semibold">
                              <span
                                className={`inline-block px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider text-center w-20 ${
                                  vid.type === 'Live'
                                    ? 'bg-amber-50 dark:bg-amber-955/20 text-amber-600 dark:text-amber-450 border border-amber-100 dark:border-amber-900/30'
                                    : 'bg-indigo-50 dark:bg-indigo-950/20 text-indigo-600 dark:text-indigo-455 border border-indigo-100 dark:border-indigo-900/30'
                                }`}
                              >
                                {vid.type}
                              </span>
                            </td>
                            <td className="py-3.5 px-6 font-mono font-bold text-slate-600 dark:text-slate-400">
                              {vid.duration}
                            </td>
                            <td className="py-3.5 px-6 font-semibold">
                              <button
                                type="button"
                                onClick={() => handleToggleVideoVisibility(vid)}
                                title="Click to toggle Free / Premium"
                                className={`inline-block px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider text-center whitespace-nowrap transition-opacity hover:opacity-80 cursor-pointer ${
                                  (vid.visibility || 'Premium Only') === 'Public'
                                    ? 'bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-450 border border-emerald-100 dark:border-emerald-900/30'
                                    : 'bg-indigo-50 dark:bg-indigo-950/20 text-indigo-655 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/30'
                                }`}
                              >
                                {(vid.visibility || 'Premium Only') === 'Public' ? 'Free (Public)' : 'Premium Only'}
                              </button>
                            </td>
                            <td className="py-3.5 px-6 text-slate-550 dark:text-slate-455 font-mono truncate max-w-[150px]">
                              {vid.url}
                            </td>
                            <td className="py-3.5 px-6 text-center">
                              <div className="flex items-center justify-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handlePlayVideo(vid)}
                                  className="p-1.5 rounded-md hover:bg-indigo-50 dark:hover:bg-indigo-950/30 text-slate-500 hover:text-indigo-650 transition-colors duration-150"
                                >
                                  <Play className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteVideo(vid.id)}
                                  className="p-1.5 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/20 text-slate-500 hover:text-rose-650 transition-colors duration-150"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td
                          colSpan="7"
                          className="py-12 text-center text-slate-400 dark:text-slate-500 font-semibold bg-slate-50/10"
                        >
                          <span>No lectures found for {selectedClass} matching current filters.</span>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="p-4 bg-slate-50/60 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-900 flex items-center justify-between text-xs font-bold text-slate-550 select-none">
                <span>
                  Showing {filteredVideos.length > 0 ? (videoPage - 1) * 5 + 1 : 0} to{' '}
                  {Math.min(videoPage * 5, filteredVideos.length)} of {filteredVideos.length} entries
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={videoPage === 1}
                    onClick={() => setVideoPage((prev) => Math.max(1, prev - 1))}
                    className="p-1.5 rounded-lg border border-[#e2e8f0] dark:border-slate-850 bg-white dark:bg-slate-900 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="flex items-center gap-1 font-sans">
                    {visibleVideoPageNumbers.map((page) => (
                      <button
                        type="button"
                        key={page}
                        onClick={() => setVideoPage(page)}
                        className={`w-7 h-7 rounded-lg text-xs font-black ${
                          videoPage === page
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
                    disabled={videoPage === totalVideoPages}
                    onClick={() => setVideoPage((prev) => Math.min(totalVideoPages, prev + 1))}
                    className="p-1.5 rounded-lg border border-[#e2e8f0] dark:border-slate-855 bg-white dark:bg-slate-900 disabled:opacity-40"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </AdminLayout>
  );
};

export default AdminSubjectVideos;
