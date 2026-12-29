import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  FileText,
  Eye,
  Trash2,
  Globe,
  Lock,
  RefreshCw,
  Tag
} from 'lucide-react';
import AdminLayout from '../layouts/AdminLayout';
import MaterialViewerModal from '../components/MaterialViewerModal';
import { useDialog } from '../context/DialogContext';
import { materialAPI } from '../services/api';

const VALID_SUBJECTS = ['TELUGU', 'HINDI', 'ENGLISH', 'SOCIAL', 'PHYSICS', 'CHEMISTRY', 'BIOLOGY', 'MATHS'];

const normalizeMaterial = (m) => {
  if (!m) return null;
  return {
    id: m.id,
    title: m.title || 'Untitled Material',
    description: m.description || '',
    link: m.link || m.google_drive_url || m.github_url || '',
    type: m.type || m.file_type || 'PDF',
    file_type: m.file_type || m.type || 'pdf',
    subject: m.subject || '',
    visibility: m.visibility || 'Premium Only',
    chapter: m.chapter || '1',
    class: m.class || 'All Classes'
  };
};

const AdminSubjectMaterialDetail = () => {
  const { subjectName, materialId } = useParams();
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
    if (cls) params.set('class', cls);
    const qs = params.toString();
    return `/admin/subject/${subjectSlug}/materials${qs ? `?${qs}` : ''}`;
  })();

  const backTo = location.state?.backTo || fallbackBackTo;
  const hasInitialMaterial = Boolean(location.state?.material);

  const [material, setMaterial] = useState(() => normalizeMaterial(location.state?.material));
  const [loading, setLoading] = useState(!hasInitialMaterial);
  const [error, setError] = useState('');
  const [updatingVisibility, setUpdatingVisibility] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const loadMaterial = useCallback(async () => {
    if (!isValid || !materialId) return;
    setError('');
    try {
      const response = await materialAPI.getMaterial(materialId);
      setMaterial(normalizeMaterial(response.data));
    } catch (err) {
      if (!hasInitialMaterial) {
        setError(err.response?.data?.error || 'Failed to load material details.');
      }
    } finally {
      setLoading(false);
    }
  }, [isValid, materialId, hasInitialMaterial]);

  useEffect(() => {
    if (!isValid) {
      navigate('/admin/dashboard');
      return;
    }
    loadMaterial();
  }, [isValid, navigate, loadMaterial]);

  const handleToggleVisibility = async () => {
    if (!material || updatingVisibility) return;
    const currentVisibility = material.visibility || 'Premium Only';
    const nextVisibility = currentVisibility === 'Public' ? 'Premium Only' : 'Public';
    setUpdatingVisibility(true);
    try {
      const res = await materialAPI.updateMaterial(material.id, { visibility: nextVisibility });
      const updated = res.data?.material;
      setMaterial((prev) => ({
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

  const handleDeleteMaterial = async () => {
    if (!material || deleting) return;
    const confirmed = await showConfirm({
      title: 'Delete Material?',
      message: 'Are you sure you want to delete this material? This action cannot be undone.',
      confirmText: 'Yes, Delete',
      cancelText: 'Cancel',
      variant: 'danger'
    });
    if (!confirmed) return;

    setDeleting(true);
    try {
      await materialAPI.deleteMaterial(material.id);
      showAlert('Material deleted successfully', 'success');
      navigate(backTo, { replace: true });
    } catch (err) {
      showAlert('Error deleting material: ' + (err.response?.data?.error || err.message), 'error');
      setDeleting(false);
    }
  };

  if (!isValid) return null;

  const isPublic = (material?.visibility || 'Premium Only') === 'Public';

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
            Back to {currentSubject} Materials
          </button>
        </div>

        {loading ? (
          <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas flex flex-col items-center justify-center py-20 gap-3">
            <RefreshCw className="w-7 h-7 animate-spin text-indigo-500" />
            <span className="text-xs font-black text-slate-400 uppercase tracking-widest">
              Loading Material Details...
            </span>
          </div>
        ) : error && !material ? (
          <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-rose-200 dark:border-rose-900/40 shadow-saas p-10 text-center space-y-4">
            <p className="text-sm font-bold text-rose-600 dark:text-rose-400">{error}</p>
            <button
              type="button"
              onClick={() => navigate(backTo)}
              className="inline-flex items-center gap-1.5 py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Return to Materials List
            </button>
          </div>
        ) : (
          material && (
            <>
              {/* Title & Overview Card */}
              <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas p-6 sm:p-8 space-y-4">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-slate-900 border border-rose-100 dark:border-indigo-950/40 flex items-center justify-center text-rose-500 dark:text-rose-400 shadow-sm shrink-0">
                    <FileText className="w-6 h-6" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <span className="inline-block text-[10px] font-black text-indigo-500 uppercase tracking-widest">
                      {currentSubject} • Chapter {material.chapter || '1'} • {material.class || 'All Classes'}
                    </span>
                    <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white leading-snug break-words">
                      {material.title}
                    </h1>
                    {material.description && (
                      <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 leading-relaxed whitespace-pre-line break-words">
                        {material.description}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Details & Actions Card */}
              <div className="rounded-3xl bg-white dark:bg-[#0f172a]/95 border border-slate-200 dark:border-indigo-950/25 shadow-saas p-6 sm:p-8 space-y-6">
                <div className="space-y-1">
                  <span className="text-[10px] font-black text-indigo-500 uppercase tracking-widest">
                    Material Properties
                  </span>
                  <h2 className="text-base font-black text-slate-900 dark:text-white tracking-tight">
                    Details &amp; Settings
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Type */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-2">
                    <span className="flex items-center gap-1.5 text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                      <Tag className="w-3.5 h-3.5" />
                      Type
                    </span>
                    <p className="text-sm font-black uppercase text-slate-800 dark:text-slate-200">
                      {material.type || 'PDF'}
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

                {/* Actions */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <span className="block text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                    Actions
                  </span>
                  <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setShowPreview(true)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black tracking-wide transition-colors shadow-sm"
                    >
                      <Eye className="w-4 h-4" />
                      Preview Material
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
                      onClick={handleDeleteMaterial}
                      disabled={deleting}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl border border-rose-200 dark:border-rose-900/40 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-xs font-black tracking-wide transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                      {deleting ? 'Deleting...' : 'Delete Material'}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )
        )}
      </div>

      {showPreview && material && (
        <MaterialViewerModal
          material={material}
          onClose={() => setShowPreview(false)}
        />
      )}
    </AdminLayout>
  );
};

export default AdminSubjectMaterialDetail;
