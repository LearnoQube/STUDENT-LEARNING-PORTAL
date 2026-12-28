import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  GraduationCap,
  Users,
  ShieldCheck,
  RefreshCw,
  CheckCircle,
  AlertCircle,
  Sparkles,
  Calendar,
  Search,
  Check,
  X,
  UserCog,
  AlertTriangle
} from 'lucide-react';
import AdminLayout from '../layouts/AdminLayout';
import CustomSelect from '../components/dashboard/CustomSelect';
import { authAPI, userAPI } from '../services/api';
import { useAuth } from '../context/AuthContext';

const CLASS_OPTIONS = ['Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10', 'Graduated'];
const PROMOTABLE_FROM_OPTIONS = ['Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10'];

const getCurrentAcademicYear = () => {
  const now = new Date();
  const y = now.getFullYear();
  return now.getMonth() >= 3 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
};

const getNextClass = (cls) => {
  const idx = PROMOTABLE_FROM_OPTIONS.indexOf(cls);
  if (idx === -1) return null;
  if (idx === PROMOTABLE_FROM_OPTIONS.length - 1) return 'Graduated';
  return PROMOTABLE_FROM_OPTIONS[idx + 1];
};

const getThemeColors = (accent) => {
  switch (accent) {
    case 'pink':
      return {
        gradient: 'from-pink-500 via-pink-600 to-rose-600',
        btn: 'bg-pink-600 hover:bg-pink-700 shadow-pink-600/20',
        badge: 'bg-pink-500',
        pillActive: 'bg-pink-600 text-white border-pink-600 shadow-sm shadow-pink-600/20',
        text: 'text-pink-600 dark:text-pink-400',
        softBg: 'bg-pink-50 dark:bg-pink-950/30 border-pink-200/70 dark:border-pink-900/50',
        ring: 'focus:border-pink-500'
      };
    case 'green':
      return {
        gradient: 'from-emerald-500 via-emerald-600 to-teal-600',
        btn: 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20',
        badge: 'bg-emerald-500',
        pillActive: 'bg-emerald-600 text-white border-emerald-600 shadow-sm shadow-emerald-600/20',
        text: 'text-emerald-600 dark:text-emerald-400',
        softBg: 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200/70 dark:border-emerald-900/50',
        ring: 'focus:border-emerald-500'
      };
    case 'orange':
      return {
        gradient: 'from-orange-500 via-orange-600 to-amber-600',
        btn: 'bg-orange-600 hover:bg-orange-700 shadow-orange-600/20',
        badge: 'bg-orange-500',
        pillActive: 'bg-orange-600 text-white border-orange-600 shadow-sm shadow-orange-600/20',
        text: 'text-orange-600 dark:text-orange-400',
        softBg: 'bg-orange-50 dark:bg-orange-950/30 border-orange-200/70 dark:border-orange-900/50',
        ring: 'focus:border-orange-500'
      };
    case 'purple':
    default:
      return {
        gradient: 'from-indigo-500 via-indigo-600 to-purple-600',
        btn: 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-600/20',
        badge: 'bg-indigo-500',
        pillActive: 'bg-indigo-600 text-white border-indigo-600 shadow-sm shadow-indigo-600/20',
        text: 'text-indigo-600 dark:text-indigo-400',
        softBg: 'bg-indigo-50 dark:bg-indigo-950/30 border-indigo-200/70 dark:border-indigo-900/50',
        ring: 'focus:border-indigo-500'
      };
  }
};

const getClassBadgeStyle = (cls) => {
  switch (cls) {
    case 'Class 6': return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-900/50';
    case 'Class 7': return 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-900/50';
    case 'Class 8': return 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-900/50';
    case 'Class 9': return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/50';
    case 'Class 10': return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/50';
    case 'Graduated': return 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-900/50';
    default: return 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700';
  }
};

const AdminUsers = () => {
  const [usersList, setUsersList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('All');

  // Theme accent synced with AdminSidebar / UserSettings
  const [themeAccent, setThemeAccent] = useState(
    () => localStorage.getItem('admin_theme_accent') || 'purple'
  );
  useEffect(() => {
    const handleThemeChange = () => {
      setThemeAccent(localStorage.getItem('admin_theme_accent') || 'purple');
    };
    window.addEventListener('admin-theme-changed', handleThemeChange);
    return () => window.removeEventListener('admin-theme-changed', handleThemeChange);
  }, []);
  const theme = getThemeColors(themeAccent);

  // Individual inline class drafts: { [userId]: newClass }
  const [classDrafts, setClassDrafts] = useState({});
  const [updatingUserId, setUpdatingUserId] = useState(null);

  // Bulk promotion state
  const [promoteMode, setPromoteMode] = useState('single'); // 'single' | 'all'
  const [fromClass, setFromClass] = useState('Class 9');
  const [toClass, setToClass] = useState('Class 10');
  const [academicYear, setAcademicYear] = useState(getCurrentAcademicYear());
  const [resetSubscription, setResetSubscription] = useState(true);
  const [promoting, setPromoting] = useState(false);

  // Custom confirmation modal state
  const [confirmModal, setConfirmModal] = useState(null);

  const { user } = useAuth();
  const navigate = useNavigate();

  const showToast = useCallback((text, type = 'success') => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 5000);
  }, []);

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      const response = await authAPI.getUsers();
      const rows = response.data || [];
      setUsersList(rows);
      const drafts = {};
      rows.forEach((u) => {
        if (u.role === 'student') {
          drafts[u.id] = u.class || '';
        }
      });
      setClassDrafts(drafts);
    } catch (error) {
      showToast('Failed to load users: ' + (error.response?.data?.error || error.message), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const students = useMemo(
    () => usersList.filter((u) => u.role === 'student'),
    [usersList]
  );

  const admins = useMemo(
    () => usersList.filter((u) => u.role === 'admin'),
    [usersList]
  );

  const graduatedCount = useMemo(
    () => students.filter((s) => s.class === 'Graduated').length,
    [students]
  );

  const singlePromoteCount = useMemo(
    () => students.filter((s) => s.class === fromClass).length,
    [students, fromClass]
  );

  const allPromoteCount = useMemo(
    () => students.filter((s) => Boolean(getNextClass(s.class))).length,
    [students]
  );

  const classCounts = useMemo(() => {
    const counts = { All: usersList.length, Unassigned: 0 };
    CLASS_OPTIONS.forEach((cls) => { counts[cls] = 0; });
    usersList.forEach((u) => {
      if (u.class && counts[u.class] !== undefined) {
        counts[u.class] += 1;
      } else if (u.role === 'student' && !u.class) {
        counts.Unassigned += 1;
      }
    });
    return counts;
  }, [usersList]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return usersList.filter((u) => {
      const matchesClass =
        classFilter === 'All'
          ? true
          : classFilter === 'Unassigned'
            ? u.role === 'student' && !u.class
            : u.class === classFilter;
      if (!matchesClass) return false;
      if (!q) return true;
      return (
        String(u.full_name || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q) ||
        String(u.class || '').toLowerCase().includes(q) ||
        String(u.academic_year || '').toLowerCase().includes(q)
      );
    });
  }, [usersList, classFilter, searchQuery]);

  const handleUpdateRole = async (id, newRole) => {
    try {
      await authAPI.updateUserRole(id, newRole);
      setUsersList((prev) => prev.map((u) => (u.id === id ? { ...u, role: newRole } : u)));
      showToast(`User role updated to ${newRole} successfully.`, 'success');
    } catch (error) {
      showToast('Failed to update user role: ' + (error.response?.data?.error || error.message), 'error');
    }
  };

  const requestIndividualClassUpdate = (targetUser) => {
    const newClass = classDrafts[targetUser.id];
    if (!newClass) {
      showToast('Please select a class first.', 'error');
      return;
    }
    if (newClass === targetUser.class) {
      showToast(`${targetUser.full_name} is already in ${newClass}.`, 'error');
      return;
    }
    const targetYear = academicYear.trim() || getCurrentAcademicYear();
    setConfirmModal({
      title: `Move ${targetUser.full_name}?`,
      subtitle: `${targetUser.class || 'Unassigned'} → ${newClass} (${targetYear})`,
      description: resetSubscription
        ? `Their active subscription will be closed and archived so they must subscribe for ${newClass}. All past quiz attempts and scores will be preserved.`
        : 'Their current subscription will remain active for the new class.',
      confirmLabel: `Update to ${newClass}`,
      onConfirm: async () => {
        setConfirmModal(null);
        try {
          setUpdatingUserId(targetUser.id);
          const res = await userAPI.updateUserClass(targetUser.id, {
            newClass,
            academicYear: targetYear,
            resetSubscription
          });
          setUsersList((prev) =>
            prev.map((u) =>
              u.id === targetUser.id
                ? {
                    ...u,
                    class: newClass,
                    academic_year: res.data?.academicYear || targetYear
                  }
                : u
            )
          );
          showToast(res.data?.message || `Updated ${targetUser.full_name} to ${newClass}.`, 'success');
        } catch (error) {
          showToast('Failed to update class: ' + (error.response?.data?.error || error.message), 'error');
        } finally {
          setUpdatingUserId(null);
        }
      }
    });
  };

  const handleFromClassChange = (val) => {
    setFromClass(val);
    const suggested = getNextClass(val);
    if (suggested) setToClass(suggested);
  };

  const handleBulkPromoteSubmit = (e) => {
    e.preventDefault();
    const targetYear = academicYear.trim() || getCurrentAcademicYear();

    if (promoteMode === 'single') {
      if (fromClass === toClass) {
        showToast('Source and target class cannot be the same.', 'error');
        return;
      }
      if (singlePromoteCount === 0) {
        showToast(`No students found in ${fromClass}.`, 'error');
        return;
      }
      setConfirmModal({
        title: `Promote ${singlePromoteCount} Student${singlePromoteCount === 1 ? '' : 's'}?`,
        subtitle: `${fromClass} → ${toClass} (${targetYear})`,
        description: resetSubscription
          ? 'Active subscriptions will be closed and archived for the new class. All quiz attempts and historical scores will be preserved.'
          : 'Existing subscriptions will stay active for the new class.',
        confirmLabel: `Confirm Promotion`,
        onConfirm: () => executeBulkPromote({ fromClass, toClass, academicYear: targetYear, resetSubscription })
      });
    } else {
      if (allPromoteCount === 0) {
        showToast('No eligible students found to promote.', 'error');
        return;
      }
      setConfirmModal({
        title: `Promote All ${allPromoteCount} Eligible Student${allPromoteCount === 1 ? '' : 's'}?`,
        subtitle: `Class 6→7 • 7→8 • 8→9 • 9→10 • 10→Graduated (${targetYear})`,
        description: resetSubscription
          ? 'Every promoted student’s active subscription will be archived and reset for their new class. All quiz attempt history will be preserved.'
          : 'Existing subscriptions will stay active for the new classes.',
        confirmLabel: `Promote All (${allPromoteCount})`,
        onConfirm: () => executeBulkPromote({ promoteAll: true, academicYear: targetYear, resetSubscription })
      });
    }
  };

  const executeBulkPromote = async (payload) => {
    setConfirmModal(null);
    try {
      setPromoting(true);
      const res = await userAPI.bulkPromoteStudents(payload);
      showToast(res.data?.message || 'Promotion completed successfully.', 'success');
      await fetchUsers();
    } catch (error) {
      showToast('Bulk promotion failed: ' + (error.response?.data?.error || error.message), 'error');
    } finally {
      setPromoting(false);
    }
  };

  const filterKeys = ['All', ...CLASS_OPTIONS, ...(classCounts.Unassigned > 0 ? ['Unassigned'] : [])];

  return (
    <AdminLayout
      selectedSubject={null}
      searchQuery={searchQuery}
      setSearchQuery={setSearchQuery}
    >
      <div className="flex flex-col gap-6 pb-12 font-sans relative">

        {/* Toast Notification */}
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: 40, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.95 }}
              className={`fixed bottom-6 right-6 z-50 flex items-center gap-3 px-5 py-3.5 rounded-2xl shadow-2xl border backdrop-blur-md max-w-md ${
                toast.type === 'error'
                  ? 'bg-rose-50 dark:bg-rose-950/90 border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400'
                  : 'bg-emerald-50 dark:bg-emerald-950/90 border-emerald-200 dark:border-emerald-900/60 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {toast.type === 'error' ? (
                <AlertCircle className="w-5 h-5 shrink-0" />
              ) : (
                <CheckCircle className="w-5 h-5 shrink-0" />
              )}
              <span className="text-xs font-extrabold tracking-wide leading-snug">{toast.text}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Confirmation Modal */}
        <AnimatePresence>
          {confirmModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
              onClick={() => setConfirmModal(null)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.94, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
              >
                <div className={`h-1.5 bg-gradient-to-r ${theme.gradient}`} />
                <div className="p-6 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border ${theme.softBg} ${theme.text}`}>
                        <AlertTriangle className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-black text-slate-800 dark:text-white leading-tight">
                          {confirmModal.title}
                        </h3>
                        <p className={`text-xs font-bold mt-1 ${theme.text}`}>
                          {confirmModal.subtitle}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setConfirmModal(null)}
                      className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-600 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 leading-relaxed bg-slate-50 dark:bg-slate-950 p-3.5 rounded-2xl border border-slate-100 dark:border-slate-800">
                    {confirmModal.description}
                  </p>

                  <div className="flex items-center justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setConfirmModal(null)}
                      className="py-2.5 px-4 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={confirmModal.onConfirm}
                      className={`py-2.5 px-5 rounded-xl text-xs font-black text-white shadow-lg transition-all ${theme.btn}`}
                    >
                      {confirmModal.confirmLabel}
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Back Button */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/admin/dashboard')}
            className="flex items-center gap-1.5 py-2 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400 font-bold text-xs transition-colors shadow-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Dashboard
          </button>
        </div>

        {/* Hero Banner (matches AdminDashboard.js) */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-slate-900 via-indigo-950 to-indigo-900 text-white p-5 sm:p-6 md:p-8 border border-slate-800 shadow-premium"
        >
          <div className="absolute top-0 right-0 w-80 h-80 rounded-full bg-gradient-to-bl from-indigo-500/15 to-purple-500/10 blur-3xl pointer-events-none" />
          <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="flex items-center gap-2">
                <span className={`text-[10px] font-black uppercase ${theme.badge} text-white py-0.5 px-2 rounded-md shadow-sm tracking-wider`}>
                  Cohort Management
                </span>
              </div>
              <h1 className="text-2xl md:text-3xl font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-white via-slate-100 to-indigo-200">
                Users &amp; Class Promotions
              </h1>
              <p className="text-xs md:text-sm text-slate-300/90 font-semibold leading-relaxed">
                Promote students individually or in bulk for the new academic year. Subscriptions reset cleanly for the new class while past subscriptions and quiz scores remain preserved.
              </p>
            </div>

            <button
              onClick={fetchUsers}
              disabled={loading}
              className="flex items-center gap-2 py-2.5 px-4 rounded-xl text-xs font-black bg-slate-900/90 border border-slate-700 hover:bg-slate-800 text-slate-200 hover:text-white transition-all shrink-0 self-start md:self-center"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Reload Users
            </button>
          </div>
        </motion.div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-indigo-950/20 shadow-saas flex items-center justify-between">
            <div>
              <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">Total Students</span>
              <h3 className="text-2xl font-black text-slate-800 dark:text-white mt-1">{students.length}</h3>
            </div>
            <div className={`w-11 h-11 rounded-2xl bg-gradient-to-tr ${theme.gradient} text-white flex items-center justify-center shadow-md`}>
              <GraduationCap className="w-5 h-5" />
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-indigo-950/20 shadow-saas flex items-center justify-between">
            <div>
              <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">Graduated</span>
              <h3 className="text-2xl font-black text-slate-800 dark:text-white mt-1">{graduatedCount}</h3>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-purple-500 to-fuchsia-500 text-white flex items-center justify-center shadow-md">
              <Sparkles className="w-5 h-5" />
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-indigo-950/20 shadow-saas flex items-center justify-between">
            <div>
              <span className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">Administrators</span>
              <h3 className="text-2xl font-black text-slate-800 dark:text-white mt-1">{admins.length}</h3>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-slate-700 to-slate-900 text-white flex items-center justify-center shadow-md">
              <ShieldCheck className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Bulk Academic Year Promotion Card */}
        <div className="bg-white dark:bg-slate-900/90 rounded-3xl border border-slate-200/80 dark:border-indigo-950/20 shadow-saas relative">
          <div className={`h-1.5 rounded-t-3xl bg-gradient-to-r ${theme.gradient}`} />

          <form onSubmit={handleBulkPromoteSubmit} className="p-5 sm:p-6 md:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Calendar className={`w-4 h-4 ${theme.text}`} />
                  <h2 className="text-base font-black text-slate-800 dark:text-white tracking-tight">
                    Academic Year Class Promotion
                  </h2>
                </div>
                <p className="text-xs font-semibold text-slate-400 dark:text-slate-500 max-w-2xl">
                  Move an entire class up to the next grade or advance every class in one snapshot with zero double-promotions.
                </p>
              </div>

              {/* Segmented Toggle */}
              <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70 shrink-0 self-start sm:self-center">
                <button
                  type="button"
                  onClick={() => setPromoteMode('single')}
                  className={`py-1.5 px-3.5 rounded-lg text-xs font-black transition-all ${
                    promoteMode === 'single'
                      ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  One Class
                </button>
                <button
                  type="button"
                  onClick={() => setPromoteMode('all')}
                  className={`py-1.5 px-3.5 rounded-lg text-xs font-black transition-all ${
                    promoteMode === 'all'
                      ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  All Classes
                </button>
              </div>
            </div>

            {/* Controls Row */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              {promoteMode === 'single' ? (
                <>
                  <div className="md:col-span-4 space-y-1.5">
                    <label className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest block">
                      From Class
                    </label>
                    <CustomSelect
                      value={fromClass}
                      onChange={handleFromClassChange}
                      options={PROMOTABLE_FROM_OPTIONS.map((cls) => ({
                        value: cls,
                        label: `${cls} (${classCounts[cls] || 0} student${classCounts[cls] === 1 ? '' : 's'})`
                      }))}
                      className="!py-2.5 !px-3.5 text-xs font-bold"
                    />
                  </div>

                  <div className="hidden md:flex md:col-span-1 items-center justify-center pb-2.5">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center border ${theme.softBg} ${theme.text}`}>
                      <ArrowRight className="w-4 h-4" />
                    </div>
                  </div>

                  <div className="md:col-span-4 space-y-1.5">
                    <label className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest block">
                      To Class
                    </label>
                    <CustomSelect
                      value={toClass}
                      onChange={setToClass}
                      options={CLASS_OPTIONS}
                      className="!py-2.5 !px-3.5 text-xs font-bold"
                    />
                  </div>
                </>
              ) : (
                <div className="md:col-span-9 space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest block">
                    Promotion Path
                  </label>
                  <div className={`flex flex-wrap items-center gap-2 py-2.5 px-4 rounded-xl border text-xs font-black ${theme.softBg} ${theme.text}`}>
                    <span>Class 6 → Class 7</span>
                    <span className="opacity-40">•</span>
                    <span>Class 7 → Class 8</span>
                    <span className="opacity-40">•</span>
                    <span>Class 8 → Class 9</span>
                    <span className="opacity-40">•</span>
                    <span>Class 9 → Class 10</span>
                    <span className="opacity-40">•</span>
                    <span>Class 10 → Graduated</span>
                  </div>
                </div>
              )}

              <div className="md:col-span-3 space-y-1.5">
                <label className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest block">
                  Academic Year
                </label>
                <input
                  type="text"
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  placeholder="2026-2027"
                  required
                  className={`w-full py-2.5 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-slate-800 dark:text-slate-100 font-bold text-xs focus:outline-none ${theme.ring} transition-colors`}
                />
              </div>
            </div>

            {/* Footer Toggle + Submit Button */}
            <div className="pt-5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <div className="relative inline-flex items-center shrink-0">
                  <input
                    type="checkbox"
                    checked={resetSubscription}
                    onChange={(e) => setResetSubscription(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 dark:bg-slate-800 rounded-full peer peer-focus:ring-4 peer-focus:ring-indigo-300 dark:peer-focus:ring-indigo-900/30 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:border-slate-300 dark:after:border-slate-700 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600" />
                </div>
                <div>
                  <span className="block text-xs font-extrabold text-slate-700 dark:text-slate-200">
                    Reset active subscriptions for the new class
                  </span>
                  <span className="block text-[10px] font-semibold text-slate-400 dark:text-slate-500">
                    Archives old-class subscriptions and quiz attempts under their original class &amp; year.
                  </span>
                </div>
              </label>

              <button
                type="submit"
                disabled={
                  promoting ||
                  loading ||
                  (promoteMode === 'single' ? singlePromoteCount === 0 : allPromoteCount === 0)
                }
                className={`inline-flex items-center justify-center gap-2 py-3 px-6 rounded-2xl text-white font-black text-xs uppercase tracking-wider shadow-lg transition-all shrink-0 disabled:opacity-45 disabled:cursor-not-allowed ${theme.btn}`}
              >
                {promoting ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Promoting...
                  </>
                ) : (
                  <>
                    <GraduationCap className="w-4 h-4" />
                    {promoteMode === 'single'
                      ? `Promote ${singlePromoteCount} Student${singlePromoteCount === 1 ? '' : 's'}`
                      : `Promote All (${allPromoteCount})`}
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Registered Users & Individual Promotion Table */}
        <div className="bg-white dark:bg-slate-900/90 rounded-3xl border border-slate-200/80 dark:border-indigo-950/20 shadow-saas overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center border ${theme.softBg} ${theme.text}`}>
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-black text-slate-800 dark:text-white tracking-tight">
                    Registered Users ({filteredUsers.length})
                  </h2>
                  <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                    Update an individual student’s class or manage administrator roles
                  </p>
                </div>
              </div>

              {/* Local Search Input */}
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, email, class..."
                  className={`w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none ${theme.ring} transition-colors`}
                />
              </div>
            </div>

            {/* Class Filter Pills */}
            <div className="flex flex-wrap gap-2">
              {filterKeys.map((cls) => (
                <button
                  key={cls}
                  type="button"
                  onClick={() => setClassFilter(cls)}
                  className={`inline-flex items-center gap-1.5 py-1.5 px-3 rounded-xl text-[11px] font-bold border transition-all ${
                    classFilter === cls
                      ? theme.pillActive
                      : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{cls}</span>
                  <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-md ${
                    classFilter === cls
                      ? 'bg-white/20 text-white'
                      : 'bg-white dark:bg-slate-900 text-slate-400 dark:text-slate-500'
                  }`}>
                    {classCounts[cls] || 0}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {loading && usersList.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <RefreshCw className={`w-7 h-7 animate-spin ${theme.text}`} />
              <span className="text-xs font-black text-slate-400 uppercase tracking-widest">
                Loading Users...
              </span>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/70 dark:bg-slate-950/60 border-b border-slate-100 dark:border-slate-800 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                    <th className="py-3.5 px-5">User</th>
                    <th className="py-3.5 px-4">Current Class</th>
                    <th className="py-3.5 px-4">Academic Year</th>
                    <th className="py-3.5 px-4">Change Class</th>
                    <th className="py-3.5 px-4">Role</th>
                    <th className="py-3.5 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredUsers.map((u) => {
                    const initial = (u.full_name || u.email || '?').charAt(0).toUpperCase();
                    const draft = classDrafts[u.id] ?? u.class ?? '';
                    const isDirty = u.role === 'student' && draft && draft !== u.class;

                    return (
                      <tr
                        key={u.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/20 transition-colors"
                      >
                        {/* User Name + Email */}
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-3">
                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-xs shrink-0 border ${
                              u.role === 'admin'
                                ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border-indigo-200/70 dark:border-indigo-900/50'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}>
                              {initial}
                            </div>
                            <div className="min-w-0">
                              <span className="block text-xs font-extrabold text-slate-800 dark:text-white truncate">
                                {u.full_name || 'Unnamed User'}
                              </span>
                              <span className="block text-[11px] font-semibold text-slate-400 dark:text-slate-500 truncate">
                                {u.email}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* Current Class Badge */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {u.role === 'student' ? (
                            <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-black border ${getClassBadgeStyle(u.class)}`}>
                              {u.class || 'Unassigned'}
                            </span>
                          ) : (
                            <span className="text-xs font-semibold text-slate-400">—</span>
                          )}
                        </td>

                        {/* Academic Year */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                            {u.academic_year || (u.role === 'student' ? '—' : '—')}
                          </span>
                        </td>

                        {/* Inline Class Update Controls */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {u.role === 'student' ? (
                            <div className="flex items-center gap-2">
                              <select
                                value={draft}
                                onChange={(e) =>
                                  setClassDrafts((prev) => ({ ...prev, [u.id]: e.target.value }))
                                }
                                disabled={updatingUserId === u.id}
                                className={`py-1.5 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none ${theme.ring} transition-colors`}
                              >
                                <option value="">Select Class</option>
                                {CLASS_OPTIONS.map((cls) => (
                                  <option key={cls} value={cls}>{cls}</option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={updatingUserId === u.id || !isDirty}
                                onClick={() => requestIndividualClassUpdate(u)}
                                className={`inline-flex items-center gap-1 py-1.5 px-3 rounded-xl text-[11px] font-black transition-all disabled:opacity-35 disabled:cursor-not-allowed ${
                                  isDirty
                                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm shadow-emerald-600/20'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-400 border border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {updatingUserId === u.id ? (
                                  <RefreshCw className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Check className="w-3 h-3" />
                                )}
                                Update
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] font-semibold text-slate-400">Admin account</span>
                          )}
                        </td>

                        {/* Role Badge */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border ${
                            u.role === 'admin'
                              ? 'bg-indigo-50 text-indigo-600 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-400 dark:border-indigo-900/50'
                              : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                          }`}>
                            {u.role === 'admin' && <UserCog className="w-3 h-3" />}
                            {u.role}
                          </span>
                        </td>

                        {/* Role Toggle Action */}
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          {u.id !== user?.id ? (
                            u.role === 'student' ? (
                              <button
                                onClick={() => handleUpdateRole(u.id, 'admin')}
                                className="py-1.5 px-3 rounded-xl text-[11px] font-black border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-600 hover:text-white hover:border-indigo-600 transition-all"
                              >
                                Make Admin
                              </button>
                            ) : (
                              <button
                                onClick={() => handleUpdateRole(u.id, 'student')}
                                className="py-1.5 px-3 rounded-xl text-[11px] font-black border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white hover:border-rose-600 transition-all"
                              >
                                Revoke Admin
                              </button>
                            )
                          ) : (
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">You</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}

                  {filteredUsers.length === 0 && (
                    <tr>
                      <td colSpan="6" className="py-14 text-center">
                        <div className="flex flex-col items-center gap-2 text-slate-400">
                          <Users className="w-8 h-8 opacity-40" />
                          <span className="text-xs font-bold">No users match your current filter or search.</span>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AdminLayout>
  );
};

export default AdminUsers;
