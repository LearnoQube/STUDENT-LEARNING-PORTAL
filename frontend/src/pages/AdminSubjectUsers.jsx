import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  GraduationCap,
  Crown,
  AlertTriangle,
  Search,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Trash2,
  X,
  FileSpreadsheet,
  FileText,
  RefreshCw
} from 'lucide-react';
import AdminLayout from '../layouts/AdminLayout';
import CustomSelect from '../components/dashboard/CustomSelect';
import { useDialog } from '../context/DialogContext';
import { analyticsAPI, userAPI } from '../services/api';

const VALID_SUBJECTS = ['TELUGU', 'HINDI', 'ENGLISH', 'SOCIAL', 'PHYSICS', 'CHEMISTRY', 'BIOLOGY', 'MATHS'];

const AdminSubjectUsers = () => {
  const { subjectName } = useParams();
  const navigate = useNavigate();
  const { showAlert } = useDialog();

  const currentSubject = (subjectName || '').toUpperCase();
  const subjectSlug = (subjectName || '').toLowerCase();
  const isValid = VALID_SUBJECTS.includes(currentSubject);

  const [students, setStudents] = useState([]);
  const [subjectSummary, setSubjectSummary] = useState({
    subscribed: 0,
    unsubscribed: 0,
    passRate: 0,
    failRate: 0
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filters, sorting, pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [planFilter, setPlanFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortField, setSortField] = useState('name');
  const [sortOrder, setSortOrder] = useState('asc');
  const [currentPage, setCurrentPage] = useState(1);
  const rowsPerPage = 5;

  // Edit modal state
  const [editingStudent, setEditingStudent] = useState(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPlan, setEditPlan] = useState('');
  const [editStatus, setEditStatus] = useState('');

  // Delete modal state
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [studentToDelete, setStudentToDelete] = useState(null);

  const loadStudents = useCallback(async (isRefresh = false) => {
    if (!isValid) return;
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const response = await analyticsAPI.getAdminSubjectDashboard(currentSubject.toLowerCase());
      if (response.data && Array.isArray(response.data.students)) {
        setStudents(response.data.students);
        setSubjectSummary(
          response.data.summary || {
            subscribed: 0,
            unsubscribed: 0,
            passRate: 0,
            failRate: 0
          }
        );
      } else {
        setStudents([]);
        setSubjectSummary({ subscribed: 0, unsubscribed: 0, passRate: 0, failRate: 0 });
      }
    } catch (err) {
      console.error('Failed to load students for subject page:', err);
      setStudents([]);
      setSubjectSummary({ subscribed: 0, unsubscribed: 0, passRate: 0, failRate: 0 });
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
    loadStudents();
  }, [isValid, navigate, loadStudents]);

  // Sorting logic
  const handleSort = (field) => {
    if (sortField === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
    setCurrentPage(1);
  };

  const sortedStudents = [...students].sort((a, b) => {
    let aVal = a[sortField] || '';
    let bVal = b[sortField] || '';

    if (sortField === 'expiryDate') {
      aVal = new Date(a.expiryDate || '01/01/1970');
      bVal = new Date(b.expiryDate || '01/01/1970');
    }

    if (aVal < bVal) return sortOrder === 'asc' ? -1 : 1;
    if (aVal > bVal) return sortOrder === 'asc' ? 1 : -1;
    return 0;
  });

  // Table filtering chain
  const filteredStudents = sortedStudents.filter((student) => {
    const matchesSearch =
      student.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      student.email.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesPlan =
      planFilter === 'All' ||
      (planFilter === 'Premium' && student.plan === 'Premium Plan') ||
      (planFilter === 'Free Trial' && student.plan === 'Free Trial');

    const matchesStatus =
      statusFilter === 'All' ||
      (statusFilter === 'Active' && student.status === 'Active') ||
      (statusFilter === 'Expired' && student.status === 'Expired') ||
      (statusFilter === 'Free Trial' && student.status === 'Free Trial');

    return matchesSearch && matchesPlan && matchesStatus;
  });

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / rowsPerPage));
  const indexOfLastRow = currentPage * rowsPerPage;
  const indexOfFirstRow = indexOfLastRow - rowsPerPage;
  const paginatedStudents = filteredStudents.slice(indexOfFirstRow, indexOfLastRow);

  // Edit handlers
  const handleEditClick = (student) => {
    setEditingStudent(student);
    setEditName(student.name);
    setEditEmail(student.email);
    setEditPlan(student.plan);
    setEditStatus(student.status);
  };

  const handleSaveStudent = (e) => {
    e.preventDefault();
    setStudents((prev) =>
      prev.map((s) => {
        if (s.id === editingStudent.id) {
          return {
            ...s,
            name: editName,
            email: editEmail,
            plan: editPlan,
            status: editStatus,
            attempts: editStatus === 'Expired' ? 0 : s.attempts,
            performance: editStatus === 'Expired' ? 'N/A' : s.performance
          };
        }
        return s;
      })
    );
    setEditingStudent(null);
  };

  // Delete handlers
  const triggerDeleteConfirm = (id, name) => {
    setStudentToDelete({ id, name });
    setIsDeleteOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!studentToDelete) return;
    try {
      await userAPI.deleteUser(studentToDelete.id);
      setStudents((prev) => prev.filter((s) => s.id !== studentToDelete.id));
      showAlert(`Student "${studentToDelete.name}" has been successfully removed.`, 'success');
    } catch (error) {
      console.error('Failed to delete student:', error);
      showAlert(error.response?.data?.error || 'Failed to remove student. Please try again.', 'error');
    } finally {
      setIsDeleteOpen(false);
      setStudentToDelete(null);
    }
  };

  // Excel download CSV construct
  const downloadExcel = () => {
    const headers = [
      'Student Name',
      'Email Address',
      'Status',
      'Plan Type',
      'Quiz Attempts',
      'Average Performance',
      'Expiry Date'
    ];
    const rows = filteredStudents.map((student) => [
      `"${student.name}"`,
      `"${student.email}"`,
      `"${student.status}"`,
      `"${student.plan}"`,
      `"${student.attempts}"`,
      `"${student.performance}"`,
      `"${student.expiryDate || 'N/A'}"`
    ]);

    const csvContent = [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.setAttribute('href', url);
    link.setAttribute('download', `LearnoQube_${currentSubject}_StudentList.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Print PDF exporter
  const downloadPDF = () => {
    const printWindow = window.open('', '_blank');
    const printContent = `
      <html>
        <head>
          <title>${currentSubject} Subscriptions Report</title>
          <style>
            body { font-family: 'Segoe UI', Roboto, sans-serif; padding: 40px; color: #0f172a; }
            h1 { margin-bottom: 5px; font-size: 26px; color: #6366f1; }
            p { margin-top: 0; margin-bottom: 30px; font-size: 14px; color: #64748b; }
            table { width: 100%; border-collapse: collapse; margin-top: 15px; }
            th, td { padding: 12px 15px; text-align: left; font-size: 12px; border-bottom: 1px solid #e2e8f0; }
            th { background-color: #f8fafc; font-weight: bold; color: #475569; text-transform: uppercase; letter-spacing: 0.05em; }
            .badge { display: inline-block; padding: 4px 10px; border-radius: 9999px; font-size: 10px; font-weight: bold; text-transform: uppercase; }
            .active { background-color: #dcfce7; color: #15803d; }
            .trial { background-color: #e0e7ff; color: #4338ca; }
            .expired { background-color: #fee2e2; color: #b91c1c; }
          </style>
        </head>
        <body>
          <h1>LearnoQube - ${currentSubject} Workspace</h1>
          <p>Subject Subscription Cohort List — Generated on ${new Date().toLocaleDateString()}</p>
          <table>
            <thead>
              <tr>
                <th>Student Name</th>
                <th>Email Address</th>
                <th>Status</th>
                <th>Plan Type</th>
                <th>Quiz Attempts</th>
                <th>Avg Performance</th>
                <th>Expiry Date</th>
              </tr>
            </thead>
            <tbody>
              ${filteredStudents
                .map(
                  (student) => `
                <tr>
                  <td><strong>${student.name}</strong></td>
                  <td>${student.email}</td>
                  <td>
                    <span class="badge ${
                      student.status === 'Active'
                        ? 'active'
                        : student.status === 'Free Trial'
                        ? 'trial'
                        : 'expired'
                    }">${student.status}</span>
                  </td>
                  <td>${student.plan}</td>
                  <td>${student.attempts}</td>
                  <td>${student.performance}</td>
                  <td>${student.expiryDate || 'N/A'}</td>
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

  return (
    <AdminLayout
      selectedSubject={currentSubject}
      setSelectedSubject={() => {}}
      searchQuery={searchQuery}
      setSearchQuery={(val) => {
        setSearchQuery(val);
        setCurrentPage(1);
      }}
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

          <button
            type="button"
            onClick={() => loadStudents(true)}
            disabled={loading || refreshing}
            className="flex items-center gap-2 py-2 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-indigo-600 font-bold text-xs transition-colors shadow-sm disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Header Banner */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-slate-900 via-indigo-950 to-indigo-900 text-white p-6 md:p-8 border border-slate-800 shadow-premium"
        >
          <div className="absolute top-0 right-0 w-80 h-80 rounded-full bg-gradient-to-bl from-indigo-500/15 to-purple-500/10 blur-3xl pointer-events-none" />
          <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase bg-indigo-500 text-white py-0.5 px-2.5 rounded-md shadow-sm tracking-wider">
                <GraduationCap className="w-3.5 h-3.5" />
                {currentSubject} Cohort Management
              </span>
              <h1 className="text-2xl md:text-3xl font-black tracking-tight font-sans text-transparent bg-clip-text bg-gradient-to-r from-white via-slate-100 to-indigo-200">
                Manage Users
              </h1>
              <p className="text-xs md:text-sm text-slate-300/90 font-semibold leading-relaxed">
                Verify subscription cohort logs, quiz attempts, and performance for all {currentSubject} students.
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0 text-center">
              <div className="px-4 py-2 bg-indigo-950/40 rounded-2xl border border-indigo-900/40">
                <span className="block text-[8px] font-bold text-slate-400 uppercase tracking-widest">
                  Total Students
                </span>
                <span className="text-lg font-black text-white">{students.length}</span>
              </div>
              <div className="px-4 py-2 bg-indigo-950/40 rounded-2xl border border-indigo-900/40">
                <span className="block text-[8px] font-bold text-slate-400 uppercase tracking-widest">
                  Subscribed
                </span>
                <span className="text-lg font-black text-indigo-300">{subjectSummary.subscribed}</span>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Cohort Subscription Inventory Table */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas overflow-hidden"
        >
          <div className="p-6 border-b border-slate-100 dark:border-indigo-950/25 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="text-[10px] font-black text-indigo-500 uppercase tracking-widest">
                  {currentSubject} Students
                </span>
                <h3 className="text-base font-black text-slate-850 dark:text-white tracking-tight font-sans">
                  Manage Users Inventory
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={downloadExcel}
                  className="flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-[10px] font-black bg-indigo-50 dark:bg-indigo-950/30 text-indigo-650 dark:text-indigo-400 hover:bg-indigo-100 transition-all border border-indigo-100 dark:border-indigo-900/30 shrink-0"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Excel
                </button>
                <button
                  type="button"
                  onClick={downloadPDF}
                  className="flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-[10px] font-black bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-200 transition-all border border-slate-200 dark:border-slate-800 shrink-0"
                >
                  <FileText className="w-3.5 h-3.5" />
                  PDF
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="space-y-1.5">
                <span className="block text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest pl-1">
                  Plan Type
                </span>
                <CustomSelect
                  value={planFilter}
                  onChange={(val) => {
                    setPlanFilter(val);
                    setCurrentPage(1);
                  }}
                  options={[
                    { value: 'All', label: 'All Plans' },
                    { value: 'Premium', label: 'Premium Plan' },
                    { value: 'Free Trial', label: 'Free Trial' }
                  ]}
                  className="!py-2.5 !px-4 text-xs font-bold bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-slate-205 dark:border-slate-850"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest pl-1">
                  Status
                </span>
                <CustomSelect
                  value={statusFilter}
                  onChange={(val) => {
                    setStatusFilter(val);
                    setCurrentPage(1);
                  }}
                  options={[
                    { value: 'All', label: 'All Statuses' },
                    { value: 'Active', label: 'Active' },
                    { value: 'Expired', label: 'Expired' },
                    { value: 'Free Trial', label: 'Free Trial' }
                  ]}
                  className="!py-2.5 !px-4 text-xs font-bold bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-slate-205 dark:border-slate-850"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest pl-1">
                  Cohort Search
                </span>
                <div className="relative">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-450 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Search student..."
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="w-full pl-9 pr-4 py-2.5 text-xs font-bold rounded-xl border border-slate-205 dark:border-slate-850 bg-slate-50/50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <RefreshCw className="w-7 h-7 animate-spin text-indigo-500" />
              <span className="text-xs font-black text-slate-400 uppercase tracking-widest">
                Loading {currentSubject} Users...
              </span>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto w-full">
                <table className="w-full border-collapse text-left text-xs font-medium font-sans">
                  <thead className="sticky top-0 z-10 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-md">
                    <tr className="border-b border-slate-100 dark:border-indigo-950/20 text-slate-500 uppercase tracking-widest select-none">
                      <th
                        onClick={() => handleSort('name')}
                        className="py-4 px-6 font-extrabold cursor-pointer hover:text-slate-850 dark:hover:text-white transition-colors duration-150 group"
                      >
                        <div className="flex items-center gap-1.5">
                          Student Name
                          <ArrowUpDown className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 transition-opacity duration-150" />
                        </div>
                      </th>
                      <th className="py-4 px-6 font-extrabold">Email Address</th>
                      <th className="py-4 px-6 font-extrabold">Subscription Status</th>
                      <th className="py-4 px-6 font-extrabold">Plan Type</th>
                      <th className="py-4 px-6 font-extrabold text-center">Quiz Attempts</th>
                      <th className="py-4 px-6 font-extrabold text-center">Performance</th>
                      <th
                        onClick={() => handleSort('expiryDate')}
                        className="py-4 px-6 font-extrabold cursor-pointer hover:text-slate-850 dark:hover:text-white transition-colors duration-150 group"
                      >
                        <div className="flex items-center gap-1.5">
                          Expiry Date
                          <ArrowUpDown className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 transition-opacity duration-150" />
                        </div>
                      </th>
                      <th className="py-4 px-6 font-extrabold text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-900 text-slate-650 dark:text-slate-350 bg-white dark:bg-[#0f172a]/95">
                    {paginatedStudents.length > 0 ? (
                      paginatedStudents.map((student) => (
                        <tr
                          key={student.id}
                          className="hover:bg-slate-50/50 dark:hover:bg-slate-900/35 transition-all duration-150"
                        >
                          <td className="py-3.5 px-6 font-bold text-slate-850 dark:text-slate-200">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-slate-900 border border-indigo-100 dark:border-indigo-950/40 flex items-center justify-center font-bold text-xs text-indigo-650 dark:text-indigo-400 shadow-sm shrink-0">
                                {student.name
                                  .split(' ')
                                  .map((n) => n[0])
                                  .join('')
                                  .substring(0, 2)
                                  .toUpperCase()}
                              </div>
                              <span>{student.name}</span>
                            </div>
                          </td>
                          <td className="py-3.5 px-6 text-slate-550 dark:text-slate-400 font-medium">
                            {student.email}
                          </td>
                          <td className="py-3.5 px-6">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider text-center w-20 ${
                                student.status === 'Active'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-450 border border-emerald-100 dark:border-emerald-900/30'
                                  : student.status === 'Free Trial'
                                  ? 'bg-amber-50 dark:bg-amber-955/20 text-amber-600 dark:text-amber-450 border border-amber-100 dark:border-amber-900/30'
                                  : 'bg-rose-50 dark:bg-rose-950/20 text-rose-600 dark:text-rose-450 border border-rose-100 dark:border-rose-900/30'
                              }`}
                            >
                              {student.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-6 font-semibold">
                            <span
                              className={`inline-flex items-center gap-1 ${
                                student.plan === 'Premium Plan'
                                  ? 'text-indigo-600 dark:text-indigo-400'
                                  : 'text-slate-500'
                              }`}
                            >
                              {student.plan === 'Premium Plan' && (
                                <Crown className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                              )}
                              {student.plan}
                            </span>
                          </td>
                          <td className="py-3.5 px-6 text-center font-bold font-mono">
                            {student.attempts} attempts
                          </td>
                          <td className="py-3.5 px-6 text-center font-bold font-mono text-indigo-500">
                            {student.performance}
                          </td>
                          <td className="py-3.5 px-6 text-slate-550 dark:text-slate-455 font-mono">
                            {student.expiryDate || 'N/A'}
                          </td>
                          <td className="py-3.5 px-6 text-center">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleEditClick(student)}
                                className="p-1.5 rounded-md hover:bg-indigo-50 dark:hover:bg-indigo-950/30 text-slate-500 hover:text-indigo-600 transition-colors duration-150"
                                title="Edit student"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => triggerDeleteConfirm(student.id, student.name)}
                                className="p-1.5 rounded-md hover:bg-rose-50 dark:hover:bg-rose-950/20 text-slate-500 hover:text-rose-650 transition-colors duration-150"
                                title="Remove student"
                              >
                                <Trash2 className="w-4 h-4" />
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
                          <span>No cohort records match current filters.</span>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="p-4 bg-slate-50/60 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-900 flex items-center justify-between text-xs font-bold text-slate-550 select-none">
                <span>
                  Showing {filteredStudents.length > 0 ? indexOfFirstRow + 1 : 0} to{' '}
                  {Math.min(indexOfLastRow, filteredStudents.length)} of {filteredStudents.length} entries
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                    className="p-1.5 rounded-lg border border-[#e2e8f0] dark:border-slate-850 bg-white dark:bg-slate-900 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="flex items-center gap-1 font-sans">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                      <button
                        type="button"
                        key={page}
                        onClick={() => setCurrentPage(page)}
                        className={`w-7 h-7 rounded-lg text-xs font-black ${
                          currentPage === page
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
                    disabled={currentPage === totalPages}
                    onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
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

      {/* Edit Student Popup Modal */}
      <AnimatePresence>
        {editingStudent && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-white dark:bg-slate-950 rounded-3xl border border-slate-200 dark:border-slate-900 shadow-2xl max-w-md w-full p-6 relative overflow-hidden text-slate-800 dark:text-slate-200"
            >
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-indigo-500 to-purple-500 animate-pulse" />

              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-900">
                <div>
                  <h3 className="font-black text-slate-850 dark:text-slate-100 text-sm tracking-wide font-sans">
                    Modify Student Account
                  </h3>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mt-0.5">
                    Edit credentials for: {editingStudent.name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="p-1 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-350"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveStudent} className="space-y-4 py-4 text-xs font-bold">
                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-450 uppercase tracking-wider block">Full Name</label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-850 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] text-slate-455 uppercase tracking-wider block">Email Address</label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-850 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-slate-455 uppercase tracking-wider block">Plan Type</label>
                    <CustomSelect
                      value={editPlan}
                      onChange={setEditPlan}
                      options={[
                        { value: 'Premium Plan', label: 'Premium Plan' },
                        { value: 'Free Trial', label: 'Free Trial' }
                      ]}
                      className="!py-2.5 bg-slate-50 dark:bg-slate-900 border-slate-205 dark:border-slate-850"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] text-slate-455 uppercase tracking-wider block">Status</label>
                    <CustomSelect
                      value={editStatus}
                      onChange={setEditStatus}
                      options={[
                        { value: 'Active', label: 'Active' },
                        { value: 'Expired', label: 'Expired' },
                        { value: 'Free Trial', label: 'Free Trial' }
                      ]}
                      className="!py-2.5 bg-slate-50 dark:bg-slate-900 border-slate-205 dark:border-slate-850"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100 dark:border-slate-900 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setEditingStudent(null)}
                    className="py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-555 hover:bg-slate-50 dark:hover:bg-slate-900 text-[11px]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="py-2.5 px-5 rounded-xl bg-indigo-650 hover:bg-indigo-700 text-white shadow-md shadow-indigo-600/10 transition-colors duration-150 text-[11px]"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {isDeleteOpen && studentToDelete && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-white dark:bg-slate-950 rounded-3xl border border-slate-200 dark:border-slate-900 shadow-2xl max-w-sm w-full p-6 relative overflow-hidden text-slate-800 dark:text-slate-200"
            >
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-rose-500 to-red-600" />

              <div className="flex flex-col items-center text-center space-y-4 py-4">
                <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/20 text-rose-600 dark:text-rose-400 border border-rose-100 dark:border-rose-900/30 flex items-center justify-center shadow-sm">
                  <AlertTriangle className="w-6 h-6 stroke-[1.75]" />
                </div>
                <div>
                  <h3 className="font-black text-slate-850 dark:text-slate-100 text-sm tracking-wide font-sans">
                    Delete Student Confirmation
                  </h3>
                  <p className="text-xs text-slate-500 mt-2 font-semibold leading-relaxed">
                    Are you sure you want to remove student{' '}
                    <strong className="text-slate-800 dark:text-white">"{studentToDelete.name}"</strong> from the{' '}
                    {currentSubject} subscription cohort? This action is permanent and cannot be undone.
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-slate-900 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-center gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsDeleteOpen(false);
                    setStudentToDelete(null);
                  }}
                  className="w-full sm:w-auto py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 text-xs font-bold transition-colors duration-150"
                >
                  Cancel, Keep
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  className="w-full sm:w-auto py-2.5 px-5 rounded-xl bg-rose-600 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white shadow-md shadow-rose-600/20 transition-all duration-150 text-xs font-bold"
                >
                  Yes, Remove
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </AdminLayout>
  );
};

export default AdminSubjectUsers;
