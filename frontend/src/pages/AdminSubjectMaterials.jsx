import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  GraduationCap,
  Search,
  ChevronLeft,
  ChevronRight,
  Trash2,
  FileText,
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
import { materialAPI, getApiUrl } from '../services/api';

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

const AdminSubjectMaterials = () => {
  const { subjectName } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showAlert, showConfirm } = useDialog();

  const currentSubject = (subjectName || '').toUpperCase();
  const subjectSlug = (subjectName || '').toLowerCase();
  const isValid = VALID_SUBJECTS.includes(currentSubject);

  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [selectedClass, setSelectedClass] = useState(() => searchParams.get('class') || 'All Classes');
  const [materialSearch, setMaterialSearch] = useState('');
  const [materialTypeFilter, setMaterialTypeFilter] = useState('All');
  const [materialVisFilter, setMaterialVisFilter] = useState('All');
  const [materialPage, setMaterialPage] = useState(1);
  const [selectedMaterialIds, setSelectedMaterialIds] = useState([]);
  const [deletingBulkMaterials, setDeletingBulkMaterials] = useState(false);

  useEffect(() => {
    const classParam = searchParams.get('class');
    if (classParam) {
      setSelectedClass(classParam);
    }
  }, [searchParams]);

  const loadRealMaterials = useCallback(async (isRefresh = false) => {
    if (!isValid) return;
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const response = await fetch(`${getApiUrl()}/materials/admin`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (response.ok) {
        const data = await response.json();
        const subjectMaterials = data.filter(
          (m) => m.subject && m.subject.toUpperCase() === currentSubject.toUpperCase()
        );
        const mappedMaterials = subjectMaterials.map((m) => ({
          id: m.id,
          title: m.title,
          size: '2.5 MB',
          link: m.google_drive_url || m.github_url,
          type: m.file_type || 'PDF',
          file_type: m.file_type || 'pdf',
          subject: m.subject,
          visibility: m.visibility || 'Premium Only',
          chapter: '1',
          class: m.class || 'All Classes',
          downloads: 0
        }));
        setMaterials(mappedMaterials);
        const validIds = new Set(mappedMaterials.map((m) => m.id));
        setSelectedMaterialIds((prev) => prev.filter((id) => validIds.has(id)));
      }
    } catch (err) {
      console.error('Error fetching backend materials:', err);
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
    setMaterials([]);
    setSelectedMaterialIds([]);
    setMaterialPage(1);
    loadRealMaterials();
  }, [currentSubject, isValid, navigate, loadRealMaterials]); // eslint-disable-line react-hooks/exhaustive-deps

  const materialClassOptions = useMemo(() => getClassTabOptions(materials), [materials]);
  const materialClassCounts = useMemo(
    () => countItemsByClass(materials, materialClassOptions),
    [materials, materialClassOptions]
  );

  const handleSelectClass = (cls) => {
    setSelectedClass(cls);
    setMaterialPage(1);
    setSelectedMaterialIds([]);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('class', cls);
    setSearchParams(nextParams, { replace: true, state: { preserveScroll: true } });
  };

  const handleOpenMaterialDetail = (material) => {
    if (!material?.id) return;
    const params = new URLSearchParams();
    params.set('class', selectedClass);
    const qs = params.toString();
    const backTo = `/admin/subject/${subjectSlug}/materials?${qs}`;
    navigate(`/admin/subject/${subjectSlug}/materials/${material.id}?${qs}`, {
      state: { backTo, material }
    });
  };

  const toggleMaterialSelection = (materialId) => {
    setSelectedMaterialIds((prev) =>
      prev.includes(materialId) ? prev.filter((id) => id !== materialId) : [...prev, materialId]
    );
  };

  const areAllTargetMaterialsSelected = (targetList) =>
    targetList.length > 0 && targetList.every((m) => selectedMaterialIds.includes(m.id));

  const toggleSelectAllTargetMaterials = (targetList) => {
    if (targetList.length === 0) return;
    const targetIds = targetList.map((m) => m.id);
    const allSelected = targetIds.every((id) => selectedMaterialIds.includes(id));
    if (allSelected) {
      const targetSet = new Set(targetIds);
      setSelectedMaterialIds((prev) => prev.filter((id) => !targetSet.has(id)));
    } else {
      setSelectedMaterialIds((prev) => [...new Set([...prev, ...targetIds])]);
    }
  };

  const handleBulkDeleteMaterials = async () => {
    if (selectedMaterialIds.length === 0 || deletingBulkMaterials) return;
    const count = selectedMaterialIds.length;
    const confirmed = await showConfirm({
      title: 'Delete Selected Materials?',
      message: `Are you sure you want to delete ${count} selected material(s)? This action cannot be undone.`,
      confirmText: `Delete ${count} Material${count > 1 ? 's' : ''}`,
      cancelText: 'Cancel',
      variant: 'danger'
    });
    if (!confirmed) return;

    setDeletingBulkMaterials(true);
    try {
      const res = await materialAPI.bulkDeleteMaterials(selectedMaterialIds);
      setSelectedMaterialIds([]);
      setMaterialPage(1);
      showAlert(res.data?.message || `${count} material(s) deleted successfully`, 'success');
      await loadRealMaterials(true);
    } catch (error) {
      showAlert('Error deleting selected materials: ' + (error.response?.data?.error || error.message), 'error');
    } finally {
      setDeletingBulkMaterials(false);
    }
  };

  const classFilteredMaterials = useMemo(
    () => materials.filter((m) => matchesClassBucket(m.class, selectedClass)),
    [materials, selectedClass]
  );

  const filteredMaterials = classFilteredMaterials.filter((mat) => {
    const matchesSearch = mat.title.toLowerCase().includes(materialSearch.toLowerCase());
    const matchesType =
      materialTypeFilter === 'All' ||
      mat.title.toLowerCase().includes(materialTypeFilter.toLowerCase());
    const matchesVis =
      materialVisFilter === 'All' || (mat.visibility || 'Premium Only') === materialVisFilter;
    return matchesSearch && matchesType && matchesVis;
  });
  const totalMaterialPages = Math.max(1, Math.ceil(filteredMaterials.length / 5));
  const paginatedMaterials = filteredMaterials.slice((materialPage - 1) * 5, materialPage * 5);

  if (!isValid) return null;

  const activeCount = materialClassCounts[selectedClass] || 0;
  const totalAssignments = materials.length;

  return (
    <AdminLayout
      selectedSubject={currentSubject}
      setSelectedSubject={() => {}}
      searchQuery={materialSearch}
      setSearchQuery={(val) => {
        setMaterialSearch(val);
        setMaterialPage(1);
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
              onClick={() => navigate(`/admin/subject/${subjectSlug}/materials/upload`)}
              className="flex items-center gap-1.5 py-2 px-3.5 rounded-xl bg-gradient-to-r from-purple-500 to-pink-600 hover:from-purple-600 hover:to-pink-700 text-white font-black text-xs transition-all shadow-sm"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Materials
            </button>
            <button
              type="button"
              onClick={() => loadRealMaterials(true)}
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
              Showing <strong className="text-slate-700 dark:text-slate-200">{activeCount}</strong> material(s) in{' '}
              <strong className="text-indigo-600 dark:text-indigo-400">{selectedClass}</strong>
              {selectedClass !== 'All Classes' && totalAssignments > 0 ? ` (${totalAssignments} total)` : ''}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
            {materialClassOptions.map((cls) => {
              const count = materialClassCounts[cls] || 0;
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

        {/* Study Materials Database Table */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas overflow-hidden"
        >
          <div className="p-6 border-b border-slate-100 dark:border-indigo-950/25 space-y-4">
            <div className="space-y-1">
              <span className="text-[10px] font-black text-indigo-500 uppercase tracking-widest">
                {currentSubject} • {selectedClass} Database
              </span>
              <h3 className="text-base font-black text-slate-850 dark:text-white tracking-tight font-sans">
                Study Materials Database
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="space-y-1.5">
                <span className="block text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest pl-1">
                  Type
                </span>
                <CustomSelect
                  value={materialTypeFilter}
                  onChange={(val) => {
                    setMaterialTypeFilter(val);
                    setMaterialPage(1);
                  }}
                  options={[
                    { value: 'All', label: 'All Types' },
                    { value: 'PDF', label: 'PDF Documents' },
                    { value: 'Notes', label: 'Notes Study Pack' },
                    { value: 'Assignment', label: 'Assignments' },
                    { value: 'Worksheet', label: 'Worksheets' }
                  ]}
                  className="!py-2.5 !px-4 text-xs font-bold bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-slate-205 dark:border-slate-855"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest pl-1">
                  Visibility
                </span>
                <CustomSelect
                  value={materialVisFilter}
                  onChange={(val) => {
                    setMaterialVisFilter(val);
                    setMaterialPage(1);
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
                  Search materials
                </span>
                <div className="relative">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-450 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Search material..."
                    value={materialSearch}
                    onChange={(e) => {
                      setMaterialSearch(e.target.value);
                      setMaterialPage(1);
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
                Loading {currentSubject} Materials...
              </span>
            </div>
          ) : (
            <>
              {(filteredMaterials.length > 0 || selectedMaterialIds.length > 0) && (
                <div className="px-6 py-3 border-b border-slate-100 dark:border-indigo-950/20 bg-slate-50/40 dark:bg-slate-950/30 flex flex-wrap items-center gap-2">
                  {filteredMaterials.length > 0 && (
                    <button
                      type="button"
                      onClick={() => toggleSelectAllTargetMaterials(filteredMaterials)}
                      className="py-1.5 px-3 rounded-lg text-[10px] font-black bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 transition-all border border-slate-200 dark:border-slate-800 shrink-0"
                    >
                      {areAllTargetMaterialsSelected(filteredMaterials)
                        ? 'Deselect All'
                        : `Select All (${filteredMaterials.length})`}
                    </button>
                  )}
                  {selectedMaterialIds.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setSelectedMaterialIds([])}
                        className="py-1.5 px-3 rounded-lg text-[10px] font-black bg-white dark:bg-slate-950 text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 transition-all border border-slate-200 dark:border-slate-800 shrink-0"
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        disabled={deletingBulkMaterials}
                        onClick={handleBulkDeleteMaterials}
                        className="flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-[10px] font-black bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white transition-all shadow-sm shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {deletingBulkMaterials ? 'Deleting...' : `Delete Selected (${selectedMaterialIds.length})`}
                      </button>
                    </>
                  )}
                </div>
              )}

              <div className="w-full">
                <table className="full-width-list-table w-full border-collapse text-left text-xs font-medium font-sans">
                  <thead className="sticky top-0 z-10 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-md">
                    <tr className="border-b border-slate-100 dark:border-indigo-950/20 text-slate-500 uppercase tracking-widest select-none">
                      <th className="py-4 pl-6 pr-2 w-10">
                        <input
                          type="checkbox"
                          aria-label="Select all materials on page"
                          checked={areAllTargetMaterialsSelected(paginatedMaterials)}
                          onChange={() => toggleSelectAllTargetMaterials(paginatedMaterials)}
                          disabled={paginatedMaterials.length === 0}
                          className="w-3.5 h-3.5 rounded accent-indigo-600 cursor-pointer"
                        />
                      </th>
                      <th className="py-4 px-4 sm:px-6 font-extrabold">Material Title &amp; Chapter</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-900 text-slate-655 dark:text-slate-355 bg-white dark:bg-[#0f172a]/95">
                    {paginatedMaterials.length > 0 ? (
                      paginatedMaterials.map((mat) => {
                        const isSelected = selectedMaterialIds.includes(mat.id);
                        return (
                          <tr
                            key={mat.id}
                            className={`transition-all duration-150 ${
                              isSelected
                                ? 'bg-indigo-50/50 dark:bg-indigo-950/25'
                                : 'hover:bg-slate-50/50 dark:hover:bg-slate-900/35'
                            }`}
                          >
                            <td className="py-3.5 pl-6 pr-2 align-middle">
                              <input
                                type="checkbox"
                                aria-label={`Select ${mat.title}`}
                                checked={isSelected}
                                onChange={() => toggleMaterialSelection(mat.id)}
                                className="w-3.5 h-3.5 rounded accent-indigo-600 cursor-pointer"
                              />
                            </td>
                            <td className="py-3.5 px-4 sm:px-6 font-bold text-slate-850 dark:text-slate-200">
                              <button
                                type="button"
                                onClick={() => handleOpenMaterialDetail(mat)}
                                className="w-full flex items-center justify-between gap-3 text-left group cursor-pointer"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-slate-900 border border-rose-100 dark:border-indigo-950/40 flex items-center justify-center font-bold text-xs text-rose-550 dark:text-rose-455 shadow-sm shrink-0 group-hover:bg-indigo-50 group-hover:border-indigo-200 transition-colors">
                                    <FileText className="w-3.5 h-3.5 text-rose-550 group-hover:text-indigo-600 transition-colors" />
                                  </div>
                                  <div className="min-w-0">
                                    <span className="block break-words group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                                      {mat.title}
                                    </span>
                                    <span className="block text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase mt-0.5">
                                      Chapter {mat.chapter || '1'} • {mat.class || 'All Classes'}
                                    </span>
                                  </div>
                                </div>
                                <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition-all shrink-0" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td
                          colSpan="2"
                          className="py-12 text-center text-slate-400 dark:text-slate-500 font-semibold bg-slate-50/10"
                        >
                          <span>No study materials found for {selectedClass} matching current filters.</span>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="p-4 bg-slate-50/60 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-900 flex items-center justify-between text-xs font-bold text-slate-550 select-none">
                <span>
                  Showing {filteredMaterials.length > 0 ? (materialPage - 1) * 5 + 1 : 0} to{' '}
                  {Math.min(materialPage * 5, filteredMaterials.length)} of {filteredMaterials.length} entries
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={materialPage === 1}
                    onClick={() => setMaterialPage((prev) => Math.max(1, prev - 1))}
                    className="p-1.5 rounded-lg border border-[#e2e8f0] dark:border-slate-850 bg-white dark:bg-slate-900 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="flex items-center gap-1 font-sans">
                    {Array.from({ length: totalMaterialPages }, (_, i) => i + 1).map((page) => (
                      <button
                        type="button"
                        key={page}
                        onClick={() => setMaterialPage(page)}
                        className={`w-7 h-7 rounded-lg text-xs font-black ${
                          materialPage === page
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
                    disabled={materialPage === totalMaterialPages}
                    onClick={() => setMaterialPage((prev) => Math.min(totalMaterialPages, prev + 1))}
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

export default AdminSubjectMaterials;
