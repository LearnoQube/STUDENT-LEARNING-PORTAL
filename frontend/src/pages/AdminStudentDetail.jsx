import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  Crown,
  Calendar,
  BookOpen,
  Activity,
  Award,
  CheckCircle2,
  Pencil,
  Trash2,
  RefreshCw,
  X,
  Save
} from 'lucide-react';
import AdminLayout from '../layouts/AdminLayout';
import CustomSelect from '../components/dashboard/CustomSelect';
import { useDialog } from '../context/DialogContext';
import { analyticsAPI, userAPI } from '../services/api';

const VALID_SUBJECTS = ['TELUGU', 'HINDI', 'ENGLISH', 'SOCIAL', 'PHYSICS', 'CHEMISTRY', 'BIOLOGY', 'MATHS'];
const ALL_SUBJECT_NAMES = ['Telugu', 'Hindi', 'English', 'Maths', 'Physics', 'Chemistry', 'Biology', 'Social'];

const sortSubjects = (subjects = []) => {
  const subjectOrder = {
    TELUGU: 1,
    HINDI: 2,
    ENGLISH: 3,
    MATHS: 4,
    PHYSICS: 5,
    CHEMISTRY: 6,
    BIOLOGY: 7,
    SOCIAL: 8,
    'SOCIAL STUDIES': 8
  };
  return [...subjects].sort((a, b) => {
    const aOrder = subjectOrder[(a || '').toUpperCase().trim()] || 99;
    const bOrder = subjectOrder[(b || '').toUpperCase().trim()] || 99;
    return aOrder - bOrder;
  });
};

const normalizeSubjectMatch = (list = []) =>
  list.map((s) => {
    const upper = (s || '').toUpperCase().trim();
    if (upper === 'SOCIAL STUDIES' || upper === 'SOCIAL') return 'Social';
    return upper.charAt(0) + upper.slice(1).toLowerCase();
  });

const getStatusBadgeClasses = (status) => {
  if (status === 'Active') {
    return 'bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/40';
  }
  if (status === 'Free Trial') {
    return 'bg-amber-50 dark:bg-amber-950/20 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-900/40';
  }
  return 'bg-rose-50 dark:bg-rose-950/20 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/40';
};

const getInitials = (name = '') =>
  (name || '?')
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();

const AdminStudentDetail = () => {
  const { subjectName, studentId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { showAlert, showConfirm } = useDialog();

  const isSubjectView = Boolean(subjectName);
  const currentSubject = isSubjectView ? subjectName.toUpperCase() : null;
  const subjectSlug = isSubjectView ? subjectName.toLowerCase() : null;
  const isValidSubject = !isSubjectView || VALID_SUBJECTS.includes(currentSubject);

  const backTo =
    location.state?.backTo ||
    (isSubjectView ? `/admin/subject/${subjectSlug}/users` : '/admin/dashboard');
  const backLabel = isSubjectView ? `Back to ${currentSubject} Users` : 'Back to Dashboard';
  const passedStudent = location.state?.student || null;
  const isMockState = location.state?.isRealBackend === false;

  const [student, setStudent] = useState(passedStudent);
  const [loading, setLoading] = useState(!passedStudent);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  // Inline edit state
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPlan, setEditPlan] = useState('');
  const [editStatus, setEditStatus] = useState('');
  const [editSubjects, setEditSubjects] = useState([]);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadStudent = useCallback(
    async (isRefresh = false) => {
      if (!isValidSubject || !studentId || isMockState) {
        setLoading(false);
        return;
      }
      if (isRefresh) {
        setRefreshing(true);
      } else if (!passedStudent) {
        setLoading(true);
      }
      setError('');
      try {
        if (isSubjectView) {
          const [subjectRes, globalRes] = await Promise.all([
            analyticsAPI.getAdminSubjectDashboard(subjectSlug),
            analyticsAPI.getAdminDashboard().catch(() => null)
          ]);
          const subjectList = subjectRes.data?.students || [];
          const foundSubject = subjectList.find((s) => String(s.id) === String(studentId));
          const globalList = globalRes?.data?.students || [];
          const foundGlobal = globalList.find((s) => String(s.id) === String(studentId));

          if (foundSubject) {
            setStudent({
              ...foundSubject,
              subjects: foundGlobal?.subjects || foundSubject.subjects || []
            });
          } else if (foundGlobal) {
            setStudent(foundGlobal);
          } else if (!passedStudent) {
            setError('Student record not found.');
          }
        } else {
          const res = await analyticsAPI.getAdminDashboard();
          const list = res.data?.students || [];
          const found = list.find((s) => String(s.id) === String(studentId));
          if (found) {
            setStudent(found);
          } else if (!passedStudent) {
            setError('Student record not found.');
          }
        }
      } catch (err) {
        if (!passedStudent) {
          setError(err?.response?.data?.error || 'Failed to load student details.');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isValidSubject, studentId, isSubjectView, subjectSlug, passedStudent, isMockState]
  );

  useEffect(() => {
    if (!isValidSubject) {
      navigate('/admin/dashboard');
      return;
    }
    loadStudent();
  }, [isValidSubject, navigate, loadStudent]);

  const startEditing = () => {
    if (!student) return;
    setEditName(student.name || '');
    setEditEmail(student.email || '');
    setEditPlan(student.plan || 'Free Trial');
    setEditStatus(student.status || 'Free Trial');
    setEditSubjects(normalizeSubjectMatch(student.subjects || []));
    setIsEditing(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!editName.trim() || !editEmail.trim()) {
      showAlert('Please fill in name and email addresses.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const updatedSubjects = editPlan === 'Premium Plan' ? editSubjects : [];
      if (isMockState) {
        setStudent((prev) => ({
          ...prev,
          name: editName.trim(),
          email: editEmail.trim(),
          plan: editPlan,
          status: editStatus,
          subjects: updatedSubjects,
          expiryDate: editPlan === 'Premium Plan' ? '12/24/2026' : prev?.expiryDate || null
        }));
        setIsEditing(false);
        showAlert('Student details saved successfully (mock state only).', 'success');
      } else {
        await userAPI.updateUserSubscription(student.id, {
          name: editName.trim(),
          email: editEmail.trim(),
          plan: editPlan,
          status: editStatus,
          subjects: updatedSubjects
        });
        setIsEditing(false);
        showAlert('Student and subscription details updated successfully!', 'success');
        await loadStudent(true);
      }
    } catch (err) {
      console.error('Failed to update student details:', err);
      showAlert(err?.response?.data?.error || 'Failed to update student details. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!student || deleting) return;
    const confirmed = await showConfirm({
      title: isSubjectView ? 'Remove Student?' : 'Delete Student?',
      message: `Are you sure you want to remove student "${student.name}"? This action is permanent and cannot be undone.`,
      confirmText: 'Yes, Remove',
      cancelText: 'Cancel',
      variant: 'danger'
    });
    if (!confirmed) return;

    setDeleting(true);
    try {
      if (!isMockState) {
        await userAPI.deleteUser(student.id);
      }
      showAlert(`Student "${student.name}" has been successfully removed.`, 'success');
      navigate(backTo, { replace: true });
    } catch (err) {
      console.error('Failed to delete student:', err);
      showAlert(err?.response?.data?.error || 'Failed to remove student. Please try again.', 'error');
      setDeleting(false);
    }
  };

  if (!isValidSubject) return null;

  return (
    <AdminLayout
      selectedSubject={currentSubject}
      setSelectedSubject={() => {}}
      searchQuery=""
      setSearchQuery={() => {}}
    >
      <div className="flex flex-col gap-6 pb-12 max-w-4xl w-full">
        {/* Top Navigation Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(backTo)}
            className="flex items-center gap-1.5 py-2 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400 font-bold text-xs transition-colors shadow-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            {backLabel}
          </button>

          {!isMockState && (
            <button
              type="button"
              onClick={() => loadStudent(true)}
              disabled={loading || refreshing}
              className="flex items-center gap-2 py-2 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-indigo-600 font-bold text-xs transition-colors shadow-sm disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
        </div>

        {loading ? (
          <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas flex flex-col items-center justify-center py-20 gap-3">
            <RefreshCw className="w-7 h-7 animate-spin text-indigo-500" />
            <span className="text-xs font-black text-slate-400 uppercase tracking-widest">
              Loading Student Details...
            </span>
          </div>
        ) : error && !student ? (
          <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-rose-200 dark:border-rose-900/40 shadow-saas p-10 text-center space-y-4">
            <p className="text-sm font-bold text-rose-600 dark:text-rose-400">{error}</p>
            <button
              type="button"
              onClick={() => navigate(backTo)}
              className="inline-flex items-center gap-1.5 py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {backLabel}
            </button>
          </div>
        ) : (
          student && (
            <>
              {/* Student Profile Header Card */}
              <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas p-6 sm:p-8 relative overflow-hidden">
                <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-indigo-500 to-purple-500" />

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-slate-900 border border-indigo-100 dark:border-indigo-950/40 flex items-center justify-center font-black text-lg text-indigo-600 dark:text-indigo-400 shadow-sm shrink-0">
                      {getInitials(student.name)}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <span className="inline-block text-[10px] font-black text-indigo-500 uppercase tracking-widest">
                        {isSubjectView ? `${currentSubject} Cohort Student` : 'Student Profile'}
                      </span>
                      <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight break-words">
                        {student.name}
                      </h1>
                      <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 break-all sm:break-normal">
                        {student.email}
                      </p>
                    </div>
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleDelete}
                        disabled={deleting}
                        className="inline-flex items-center gap-1.5 py-2.5 px-4 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/20 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950/40 font-bold text-xs transition-colors disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {deleting ? 'Removing...' : isSubjectView ? 'Remove' : 'Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={startEditing}
                        className="inline-flex items-center gap-1.5 py-2.5 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-md shadow-indigo-600/10 transition-colors text-xs"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit Student
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Details / Edit Card */}
              {!isEditing ? (
                <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas p-6 sm:p-8 space-y-6">
                  <div className="space-y-1">
                    <span className="text-[10px] font-black text-indigo-500 uppercase tracking-widest">
                      Account Overview
                    </span>
                    <h2 className="text-base font-black text-slate-900 dark:text-white tracking-tight">
                      Subscription &amp; Activity Details
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {/* Status */}
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-2">
                      <span className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Status
                      </span>
                      <div>
                        <span
                          className={`inline-block px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${getStatusBadgeClasses(
                            student.status
                          )}`}
                        >
                          {student.status}
                        </span>
                      </div>
                    </div>

                    {/* Subscription Plan */}
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-2">
                      <span className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                        <Crown className="w-3.5 h-3.5" />
                        Subscription Plan
                      </span>
                      <p
                        className={`inline-flex items-center gap-1.5 text-sm font-black ${
                          student.plan === 'Premium Plan'
                            ? 'text-indigo-600 dark:text-indigo-400'
                            : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {student.plan === 'Premium Plan' && (
                          <Crown className="w-4 h-4 shrink-0 text-amber-500" />
                        )}
                        {student.plan}
                      </p>
                    </div>

                    {/* Expiry Date */}
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-2">
                      <span className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                        <Calendar className="w-3.5 h-3.5" />
                        Expiry Date
                      </span>
                      <p className="text-sm font-mono font-black text-slate-800 dark:text-slate-200">
                        {student.expiryDate || 'N/A'}
                      </p>
                    </div>

                    {/* Quiz Attempts (subject cohort view) */}
                    {isSubjectView && (
                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-2">
                        <span className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                          <Activity className="w-3.5 h-3.5" />
                          Quiz Attempts
                        </span>
                        <p className="text-sm font-mono font-black text-slate-800 dark:text-slate-200">
                          {student.attempts ?? 0} attempts
                        </p>
                      </div>
                    )}

                    {/* Performance (subject cohort view) */}
                    {isSubjectView && (
                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-2">
                        <span className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                          <Award className="w-3.5 h-3.5" />
                          Performance
                        </span>
                        <p className="text-sm font-mono font-black text-indigo-600 dark:text-indigo-400">
                          {student.performance || 'N/A'}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Subjects Selected */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-5 space-y-3">
                    <span className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                      <BookOpen className="w-3.5 h-3.5" />
                      Subjects Selected
                    </span>
                    {student.subjects && student.subjects.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {sortSubjects(student.subjects).map((sub) => (
                          <span
                            key={sub}
                            className="px-3 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 shadow-sm"
                          >
                            {sub}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs font-semibold text-slate-400 dark:text-slate-500">
                        No subjects selected
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={handleSave}
                  className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas p-6 sm:p-8 space-y-5"
                >
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <span className="text-[10px] font-black text-indigo-500 uppercase tracking-widest">
                        Modify Account
                      </span>
                      <h2 className="text-base font-black text-slate-900 dark:text-white tracking-tight">
                        Edit Student Details
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                      aria-label="Cancel editing"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-bold">
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 uppercase tracking-wider block">
                        Full Name
                      </label>
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 uppercase tracking-wider block">
                        Email Address
                      </label>
                      <input
                        type="email"
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 uppercase tracking-wider block">
                        Plan Type
                      </label>
                      <CustomSelect
                        value={editPlan}
                        onChange={setEditPlan}
                        options={[
                          { value: 'Premium Plan', label: 'Premium Plan' },
                          { value: 'Free Trial', label: 'Free Trial' }
                        ]}
                        className="!py-2.5 bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] text-slate-400 uppercase tracking-wider block">
                        Status
                      </label>
                      <CustomSelect
                        value={editStatus}
                        onChange={setEditStatus}
                        options={[
                          { value: 'Active', label: 'Active' },
                          { value: 'Expired', label: 'Expired' },
                          { value: 'Free Trial', label: 'Free Trial' }
                        ]}
                        className="!py-2.5 bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800"
                      />
                    </div>
                  </div>

                  {editPlan === 'Premium Plan' && (
                    <div className="space-y-2 text-xs font-bold">
                      <label className="text-[10px] text-slate-400 uppercase tracking-wider block">
                        Subscribed Subjects
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
                        {ALL_SUBJECT_NAMES.map((sub) => {
                          const isChecked = editSubjects.includes(sub);
                          return (
                            <label
                              key={sub}
                              className="flex items-center gap-2 text-xs font-semibold cursor-pointer text-slate-700 dark:text-slate-300"
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setEditSubjects([...editSubjects, sub]);
                                  } else {
                                    setEditSubjects(editSubjects.filter((s) => s !== sub));
                                  }
                                }}
                                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 w-3.5 h-3.5"
                              />
                              {sub === 'Social' ? 'Social Studies' : sub}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 font-bold text-xs transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 py-2.5 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-md shadow-indigo-600/10 transition-colors text-xs disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saving ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                </form>
              )}
            </>
          )
        )}
      </div>
    </AdminLayout>
  );
};

export default AdminStudentDetail;
