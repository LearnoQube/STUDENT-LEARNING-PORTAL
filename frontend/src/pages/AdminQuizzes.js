import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDialog } from '../context/DialogContext';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ClipboardList } from 'lucide-react';
import { getApiUrl } from '../services/api';
import MultiClassSelect, { formatClassSelection } from '../components/dashboard/MultiClassSelect';
import DateTimePicker from '../components/dashboard/DateTimePicker';
import RichQuizContent from '../components/RichQuizContent';
import { renderFileToPageImages, hydrateExtractedVisualQuestions } from '../utils/pdfImageHelper';
import { formatSubmissionDate, formatTimeOnly, toDatetimeLocalValue, parseUtcTimestamp } from '../utils/dateHelper';
import '../styles/AdminQuizzes.css';

const AdminQuizzes = () => {
  const { showAlert, showConfirm } = useDialog();
  const [activeTab, setActiveTab] = useState('create'); // 'create' or 'manage'
  const [uploadMode, setUploadMode] = useState('document'); // 'document' or 'manual'
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [extractedQuestions, setExtractedQuestions] = useState([]);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [useAI, setUseAI] = useState(false);

  // Quiz management state
  const [quizzes, setQuizzes] = useState([]);
  const [loadingQuizzes, setLoadingQuizzes] = useState(false);
  const [selectedQuiz, setSelectedQuiz] = useState(null);
  const [showStudentSelector, setShowStudentSelector] = useState(false);
  const [allStudents, setAllStudents] = useState([]);
  const [selectedStudents, setSelectedStudents] = useState([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [deletingQuizId, setDeletingQuizId] = useState(null);
  const [subjectFilter, setSubjectFilter] = useState('');
  const [manageQuizType, setManageQuizType] = useState('normal'); // 'normal' or 'competitive'
  const [viewingQuizQuestions, setViewingQuizQuestions] = useState(null);
  const [loadingQuestions, setLoadingQuestions] = useState(false);

  // Slot registrations modal state
  const [showRegistrationsModal, setShowRegistrationsModal] = useState(false);
  const [registrationsData, setRegistrationsData] = useState(null);
  const [loadingRegistrations, setLoadingRegistrations] = useState(false);
  const [registrationsError, setRegistrationsError] = useState('');
  const [deadlineInput, setDeadlineInput] = useState('');
  const [savingDeadline, setSavingDeadline] = useState(false);
  const [examStartInput, setExamStartInput] = useState('');
  const [savingExamStart, setSavingExamStart] = useState(false);
  const [deadlineFeedback, setDeadlineFeedback] = useState('');
  const [slotSelections, setSlotSelections] = useState({});
  const [movingStudentId, setMovingStudentId] = useState(null);

  // Solutions access management state
  const [showSolutionsModal, setShowSolutionsModal] = useState(false);
  const [solutionsQuiz, setSolutionsQuiz] = useState(null);
  const [solutionsStudents, setSolutionsStudents] = useState([]);
  const [solutionsMeta, setSolutionsMeta] = useState({
    solutions_released: false,
    all_submitted: false,
    submitted_count: 0,
    total_assigned: 0
  });
  const [loadingSolutionsModal, setLoadingSolutionsModal] = useState(false);
  const [updatingSolutionsQuiz, setUpdatingSolutionsQuiz] = useState(false);
  const [updatingSolutionsStudentId, setUpdatingSolutionsStudentId] = useState(null);

  const [quizInfo, setQuizInfo] = useState({
    title: '',
    description: '',
    passing_score: 50,
    time_limit_minutes: 30,
    subject: '',
    class: [],
    question_numbers: '',
    visibility: 'Premium Only',
    show_leaderboard: true
  });

  const navigate = useNavigate();

  // Load quizzes when manage tab is active
  useEffect(() => {
    if (activeTab === 'manage') {
      loadAllQuizzes();
    }
  }, [activeTab]);

  const loadAllQuizzes = async () => {
    setLoadingQuizzes(true);
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/admin/all-quizzes`, {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });

      if (!response.ok) {
        throw new Error('Failed to load quizzes');
      }

      const data = await response.json();
      setQuizzes(data || []);
    } catch (error) {
      setMessage('Error loading quizzes: ' + error.message);
    } finally {
      setLoadingQuizzes(false);
    }
  };

  const handleViewQuizQuestions = async (quizId) => {
    setLoadingQuestions(true);
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/${quizId}`, {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (!response.ok) {
        throw new Error('Failed to fetch quiz details');
      }
      const data = await response.json();
      setViewingQuizQuestions(data);
    } catch (error) {
      showAlert('Error loading quiz details: ' + error.message, 'error');
    } finally {
      setLoadingQuestions(false);
    }
  };

  const fetchRegistrationsForQuiz = async (quizId) => {
    const response = await fetch(`${getApiUrl()}/quizzes/${quizId}/registrations`, {
      headers: {
        'Authorization': `Bearer ${localStorage.getItem('token')}`
      }
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Failed to load slot registrations');
    }
    setRegistrationsData(data);
    setExamStartInput(toDatetimeLocalValue(data?.quiz?.scheduled_start_at));
    setDeadlineInput(toDatetimeLocalValue(data?.quiz?.registration_end_at));
    const initialSelections = {};
    (data?.slots || []).forEach((sl) => {
      (sl.students || []).forEach((st) => {
        initialSelections[st.student_id] = String(sl.slot_number);
      });
    });
    setSlotSelections(initialSelections);
    return data;
  };

  const handleOpenRegistrationsModal = async (quiz) => {
    setShowRegistrationsModal(true);
    setLoadingRegistrations(true);
    setRegistrationsError('');
    setDeadlineFeedback('');
    setRegistrationsData({ quiz, slots: [], total_registered: 0 });
    setExamStartInput(toDatetimeLocalValue(quiz?.scheduled_start_at));
    setDeadlineInput(toDatetimeLocalValue(quiz?.registration_end_at));
    try {
      await fetchRegistrationsForQuiz(quiz.id);
    } catch (error) {
      setRegistrationsError(error.message || 'Failed to load slot registrations');
    } finally {
      setLoadingRegistrations(false);
    }
  };

  const handleSaveExamStartDate = async () => {
    const quizId = registrationsData?.quiz?.id;
    if (!quizId || savingExamStart) return;
    if (!examStartInput) {
      setRegistrationsError('Please pick a valid exam start date and time.');
      return;
    }
    setSavingExamStart(true);
    setRegistrationsError('');
    setDeadlineFeedback('');
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/${quizId}/schedule`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ scheduled_start_at: new Date(examStartInput).toISOString() })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update exam start date & time');
      }
      setDeadlineFeedback(data.message || 'Exam start date & time updated.');
      await fetchRegistrationsForQuiz(quizId);
      setQuizzes((prev) =>
        prev.map((q) => (q.id === quizId && data.quiz ? { ...q, ...data.quiz } : q))
      );
    } catch (error) {
      setRegistrationsError(error.message || 'Failed to update exam start date & time');
    } finally {
      setSavingExamStart(false);
    }
  };

  const handleSaveRegistrationDeadline = async (resetToDefault = false) => {
    const quizId = registrationsData?.quiz?.id;
    if (!quizId || savingDeadline) return;
    if (!resetToDefault && !deadlineInput) {
      setRegistrationsError('Please pick a valid registration deadline date and time.');
      return;
    }
    setSavingDeadline(true);
    setRegistrationsError('');
    setDeadlineFeedback('');
    try {
      const payloadDeadline = resetToDefault ? null : new Date(deadlineInput).toISOString();
      const response = await fetch(`${getApiUrl()}/quizzes/${quizId}/registration-deadline`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ registration_end_at: payloadDeadline })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update registration deadline');
      }
      setDeadlineFeedback(data.message || 'Registration deadline updated.');
      await fetchRegistrationsForQuiz(quizId);
      setQuizzes((prev) =>
        prev.map((q) => (q.id === quizId && data.quiz ? { ...q, ...data.quiz } : q))
      );
    } catch (error) {
      setRegistrationsError(error.message || 'Failed to update registration deadline');
    } finally {
      setSavingDeadline(false);
    }
  };

  const handleMoveStudentSlot = async (studentId, currentSlotNumber) => {
    const quizId = registrationsData?.quiz?.id;
    const targetSlot = parseInt(slotSelections[studentId], 10);
    if (!quizId || movingStudentId || isNaN(targetSlot) || targetSlot < 1 || targetSlot === currentSlotNumber) {
      return;
    }
    setMovingStudentId(studentId);
    setRegistrationsError('');
    setDeadlineFeedback('');
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/${quizId}/registrations/${studentId}/slot`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ slot_number: targetSlot })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to change student slot');
      }
      setDeadlineFeedback(data.message || `Student moved to Slot ${targetSlot}.`);
      await fetchRegistrationsForQuiz(quizId);
    } catch (error) {
      setRegistrationsError(error.message || 'Failed to change student slot');
    } finally {
      setMovingStudentId(null);
    }
  };

  const getSlotWindowLabel = (quizMeta, slotNum) => {
    const startDate = parseUtcTimestamp(quizMeta?.scheduled_start_at);
    if (!startDate) return `Slot ${slotNum}`;
    const durMins = Number(quizMeta?.duration_minutes || quizMeta?.time_limit_minutes) > 0
      ? Number(quizMeta?.duration_minutes || quizMeta?.time_limit_minutes)
      : 30;
    const gapMins = quizMeta?.slot_gap_minutes !== undefined && quizMeta?.slot_gap_minutes !== null
      ? Number(quizMeta.slot_gap_minutes)
      : 15;
    const stepMs = (durMins + gapMins) * 60 * 1000;
    const slotStart = new Date(startDate.getTime() + (slotNum - 1) * stepMs);
    const slotEnd = new Date(slotStart.getTime() + durMins * 60 * 1000);
    return `Slot ${slotNum} (${formatTimeOnly(slotStart)} – ${formatTimeOnly(slotEnd)})`;
  };

  const loadAllStudents = async () => {
    setLoadingStudents(true);
    try {
      const response = await fetch(`${getApiUrl()}/users/all-students`, {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });

      if (!response.ok) {
        throw new Error('Failed to load students');
      }

      const data = await response.json();
      setAllStudents(data || []);
    } catch (error) {
      console.error('Error loading students:', error);
    } finally {
      setLoadingStudents(false);
    }
  };

  const handleDeleteQuiz = async (quizId) => {
    const confirmed = await showConfirm({
      title: 'Delete Quiz?',
      message: 'Are you sure you want to delete this quiz? This action cannot be undone.',
      confirmText: 'Yes, Delete',
      cancelText: 'Cancel',
      variant: 'danger'
    });
    if (!confirmed) {
      return;
    }

    setDeletingQuizId(quizId);
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/${quizId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });

      if (!response.ok) {
        throw new Error('Failed to delete quiz');
      }

      setMessage('Quiz deleted successfully');
      loadAllQuizzes(); // Refresh list
    } catch (error) {
      setMessage('Error deleting quiz: ' + error.message);
    } finally {
      setDeletingQuizId(null);
    }
  };

  const handleEnableForStudents = async (quizId) => {
    if (selectedStudents.length === 0) {
      setMessage('Please select at least one student');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/${quizId}/enable-for-students`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          student_ids: selectedStudents
        })
      });

      if (!response.ok) {
        throw new Error('Failed to enable quiz for students');
      }

      setMessage('Quiz enabled for selected students successfully');
      setSelectedStudents([]);
      setShowStudentSelector(false);
      loadAllQuizzes(); // Refresh list
    } catch (error) {
      setMessage('Error: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleUnpublishQuiz = async (quizId) => {
    const confirmed = await showConfirm({
      title: 'Unpublish Quiz?',
      message: 'Are you sure you want to unpublish this quiz?',
      confirmText: 'Unpublish',
      cancelText: 'Cancel',
      variant: 'warning'
    });
    if (!confirmed) {
      return;
    }

    setDeletingQuizId(quizId);
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/${quizId}/unpublish`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });

      if (!response.ok) {
        throw new Error('Failed to unpublish quiz');
      }

      setMessage('Quiz unpublished successfully');
      loadAllQuizzes(); // Refresh list
    } catch (error) {
      setMessage('Error unpublishing quiz: ' + error.message);
    } finally {
      setDeletingQuizId(null);
    }
  };

  const handlePublishQuiz = async (quizId) => {
    const confirmed = await showConfirm({
      title: 'Publish Quiz?',
      message: 'Are you sure you want to publish this quiz?',
      confirmText: 'Publish',
      cancelText: 'Cancel',
      variant: 'success'
    });
    if (!confirmed) {
      return;
    }

    setDeletingQuizId(quizId);
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/${quizId}/publish`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });

      if (!response.ok) {
        throw new Error('Failed to publish quiz');
      }

      setMessage('Quiz published successfully');
      loadAllQuizzes(); // Refresh list
    } catch (error) {
      setMessage('Error publishing quiz: ' + error.message);
    } finally {
      setDeletingQuizId(null);
    }
  };

  const handleOpenSolutionsModal = async (quiz) => {
    setSolutionsQuiz(quiz);
    setShowSolutionsModal(true);
    setLoadingSolutionsModal(true);
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/${quiz.id}/permissions`, {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (!response.ok) {
        throw new Error('Failed to load quiz solution settings');
      }
      const data = await response.json();
      setSolutionsStudents(data.students || []);
      setSolutionsMeta({
        solutions_released: Boolean(data.solutions_released),
        all_submitted: Boolean(data.all_submitted),
        submitted_count: data.submitted_count ?? 0,
        total_assigned: data.total_assigned ?? 0
      });
    } catch (error) {
      setMessage('Error: ' + error.message);
      setSolutionsStudents([]);
    } finally {
      setLoadingSolutionsModal(false);
    }
  };

  const handleToggleGlobalSolutions = async (quizId, currentlyReleased) => {
    setUpdatingSolutionsQuiz(true);
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/${quizId}/solutions-release`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ released: !currentlyReleased })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update solutions release');
      }
      setMessage(data.message || 'Solutions release setting updated');
      setSolutionsMeta(prev => ({
        ...prev,
        solutions_released: Boolean(data.solutions_released),
        all_submitted: Boolean(data.all_submitted),
        submitted_count: data.submitted_count ?? prev.submitted_count,
        total_assigned: data.total_assigned ?? prev.total_assigned
      }));
      loadAllQuizzes();
    } catch (error) {
      setMessage('Error: ' + error.message);
    } finally {
      setUpdatingSolutionsQuiz(false);
    }
  };

  const handleToggleIndividualStudentSolution = async (quizId, studentId, currentlyEnabled) => {
    setUpdatingSolutionsStudentId(studentId);
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/${quizId}/students/${studentId}/solutions`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ enabled: !currentlyEnabled })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update student solution access');
      }
      setSolutionsStudents(prev =>
        prev.map(s =>
          s.student_id === studentId
            ? { ...s, solutions_enabled: Boolean(data.solutions_enabled) }
            : s
        )
      );
    } catch (error) {
      setMessage('Error: ' + error.message);
    } finally {
      setUpdatingSolutionsStudentId(null);
    }
  };

  const handleToggleQuizLeaderboard = async (quizId, currentlyShown) => {
    const nextValue = !currentlyShown;
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/${quizId}/leaderboard`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ show_leaderboard: nextValue })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update leaderboard setting');
      }
      setMessage(nextValue ? 'Leaderboard enabled for this quiz' : 'Leaderboard hidden for this quiz');
      setQuizzes((prev) =>
        prev.map((q) => (q.id === quizId ? { ...q, show_leaderboard: nextValue } : q))
      );
    } catch (error) {
      setMessage('Error updating leaderboard setting: ' + error.message);
    }
  };

  const handleToggleQuizVisibility = async (quizId, currentVisibility) => {
    const nextVisibility = currentVisibility === 'Public' ? 'Premium Only' : 'Public';
    setDeletingQuizId(quizId);
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/${quizId}/visibility`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ visibility: nextVisibility })
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to update visibility');
      }
      setMessage(`Quiz set to ${nextVisibility === 'Public' ? 'Free (Public)' : 'Premium Only'}`);
      loadAllQuizzes();
    } catch (error) {
      setMessage('Error updating visibility: ' + error.message);
    } finally {
      setDeletingQuizId(null);
    }
  };


  const handleEnableForAllStudents = async (quizId) => {
    const confirmed = await showConfirm({
      title: 'Enable for All Students?',
      message: 'Are you sure you want to enable this quiz for all students?',
      confirmText: 'Enable Quiz',
      cancelText: 'Cancel',
      variant: 'info'
    });
    if (!confirmed) {
      return;
    }

    setDeletingQuizId(quizId);
    try {
      const response = await fetch(`${getApiUrl()}/quizzes/${quizId}/enable-for-all-students`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });

      if (!response.ok) {
        throw new Error('Failed to enable quiz for all students');
      }

      const data = await response.json();
      setMessage(data.message || 'Quiz enabled for all students successfully');
      loadAllQuizzes(); // Refresh list
    } catch (error) {
      setMessage('Error: ' + error.message);
    } finally {
      setDeletingQuizId(null);
    }
  };

  const handleFileChange = (e) => {
    setFile(e.target.files[0]);
    setMessage('');
  };

  const handleQuizInfoChange = (e) => {
    const { name, value } = e.target;
    setQuizInfo({
      ...quizInfo,
      [name]: name === 'passing_score' || name === 'time_limit_minutes' ? parseInt(value) : value
    });
  };

  const handleUploadDocument = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage('');

    if (!file) {
      setMessage('Please select a file');
      setLoading(false);
      return;
    }

    if (!quizInfo.title) {
      setMessage('Please enter a quiz title');
      setLoading(false);
      return;
    }

    if (!quizInfo.class || quizInfo.class.length === 0) {
      setMessage('Please select at least one class');
      setLoading(false);
      return;
    }

    try {
      const isImageFile = file.type?.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name || '');
      const isPdfFile = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');

      let renderedPages = [];
      if (isImageFile || isPdfFile) {
        try {
          renderedPages = await renderFileToPageImages(file, 5);
        } catch (renderErr) {
          console.warn('Could not render document pages:', renderErr);
        }
      }

      const runVisualExtraction = async (pages) => {
        const res = await fetch(`${getApiUrl()}/quizzes/extract-visual`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('token')}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            pages,
            subject: quizInfo.subject,
            question_numbers: !useAI ? quizInfo.question_numbers : ''
          })
        });
        const vData = await res.json();
        if (!res.ok) throw new Error(vData.error || 'Visual extraction failed');
        if (vData.questions && vData.questions.length > 0) {
          return await hydrateExtractedVisualQuestions(vData.questions, pages);
        }
        return [];
      };

      let finalQuestions = [];

      if (isImageFile && renderedPages.length > 0 && !useAI) {
        finalQuestions = await runVisualExtraction(renderedPages);
      } else {
        const formData = new FormData();
        formData.append('file', file);
        if (quizInfo.question_numbers) {
          formData.append('question_numbers', quizInfo.question_numbers);
        }
        formData.append('use_ai', useAI);
        formData.append('subject', quizInfo.subject);

        const response = await fetch(`${getApiUrl()}/quizzes/extract-questions`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('token')}`
          },
          body: formData
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || 'Failed to extract questions');
        }

        if (data.requires_visual_extraction && renderedPages.length > 0) {
          const visualQs = await runVisualExtraction(renderedPages);
          finalQuestions = visualQs.length > 0 ? visualQs : (data.questions || []);
        } else if (data.source_pages && data.needs_crop && data.questions?.length > 0) {
          finalQuestions = await hydrateExtractedVisualQuestions(data.questions, data.source_pages);
        } else {
          finalQuestions = data.questions || [];
        }
      }

      if (finalQuestions.length === 0) {
        throw new Error('No questions could be extracted from this file.');
      }

      setExtractedQuestions(finalQuestions);
      setShowConfirmation(true);
      setMessage('');
    } catch (error) {
      setMessage('Error: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleEditQuestion = (idx, field, value) => {
    const updated = [...extractedQuestions];
    updated[idx][field] = value;
    setExtractedQuestions(updated);
  };

  const handleEditOption = (qIdx, oIdx, field, value) => {
    const updated = [...extractedQuestions];
    updated[qIdx].options[oIdx][field] = field === 'is_correct' ? value : value;
    setExtractedQuestions(updated);
  };

  const handleCreateQuizFromDocument = async () => {
    setLoading(true);
    setMessage('');

    try {
      const payload = {
        title: quizInfo.title,
        description: quizInfo.description,
        passing_score: quizInfo.passing_score,
        time_limit_minutes: quizInfo.time_limit_minutes,
        subject: quizInfo.subject,
        class: formatClassSelection(quizInfo.class),
        visibility: quizInfo.visibility,
        show_leaderboard: quizInfo.show_leaderboard !== false,
        questions: extractedQuestions
      };

      const response = await fetch(`${getApiUrl()}/quizzes/from-document`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Failed to create quiz');
      }

      setMessage(data.warning ? `Quiz created (Warning: ${data.warning})` : 'Quiz created successfully!');
      setTimeout(() => {
        setShowConfirmation(false);
        setFile(null);
        setExtractedQuestions([]);
        setQuizInfo({
          title: '',
          description: '',
          passing_score: 50,
          time_limit_minutes: 30,
          subject: '',
          class: [],
          question_numbers: '',
          visibility: 'Premium Only',
          show_leaderboard: true
        });
      }, 2000);
    } catch (error) {
      setMessage('Failed to create quiz: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  const subjectFilteredQuizzes = subjectFilter
    ? quizzes.filter(quiz => quiz.subject === subjectFilter)
    : quizzes;

  const normalQuizzes = subjectFilteredQuizzes.filter(quiz => !quiz.is_competitive);
  const competitiveQuizzes = subjectFilteredQuizzes.filter(quiz => Boolean(quiz.is_competitive));
  const filteredQuizzes = manageQuizType === 'competitive' ? competitiveQuizzes : normalQuizzes;

  return (
    <div className="admin-quizzes">
      <header className="page-header">
        <button onClick={() => navigate('/admin/dashboard')} className="btn-back">← Back</button>
        <h1>Quiz Management</h1>
        <p>Create quizzes and manage student access</p>
      </header>

      <div className="container">
        <div className="tab-navigation">
          <button
            className={`tab-btn ${activeTab === 'create' ? 'active' : ''}`}
            onClick={() => setActiveTab('create')}
          >
            📝 Create Quiz
          </button>
          <button
            className={`tab-btn ${activeTab === 'manage' ? 'active' : ''}`}
            onClick={() => setActiveTab('manage')}
          >
            ⚙️ Manage Quizzes
          </button>
        </div>

        {activeTab === 'create' ? (
          // CREATE QUIZ TAB
          <>
            {!showConfirmation ? (
              <div className="quiz-form">
                <div className="mode-selector">
                  <button
                    className={`mode-btn ${uploadMode === 'document' ? 'active' : ''}`}
                    onClick={() => setUploadMode('document')}
                    disabled={loading}
                  >
                    📄 Upload Document
                  </button>
                  <button
                    className={`mode-btn ${uploadMode === 'manual' ? 'active' : ''}`}
                    onClick={() => setUploadMode('manual')}
                    disabled={loading}
                  >
                    ✏️ Manual Entry
                  </button>
                </div>

                {uploadMode === 'document' ? (
                  <form onSubmit={handleUploadDocument} className="form-section">
                    <h2>Upload Document to Extract Questions</h2>

                    <div className="form-group">
                      <label>Quiz Title *</label>
                      <input
                        type="text"
                        name="title"
                        value={quizInfo.title}
                        onChange={handleQuizInfoChange}
                        required
                        disabled={loading}
                        placeholder="e.g., Chapter 5 Assessment"
                      />
                    </div>

                    <div className="form-group">
                      <label>Description</label>
                      <textarea
                        name="description"
                        value={quizInfo.description}
                        onChange={handleQuizInfoChange}
                        disabled={loading}
                        placeholder="Quiz instructions"
                        rows="3"
                      />
                    </div>

                    <div className="form-row">
                      <div className="form-group">
                        <label>Passing Score (%) *</label>
                        <input
                          type="number"
                          name="passing_score"
                          value={quizInfo.passing_score}
                          onChange={handleQuizInfoChange}
                          min="0"
                          max="100"
                          required
                          disabled={loading}
                        />
                      </div>

                      <div className="form-group">
                        <label>Time Limit (minutes)</label>
                        <input
                          type="number"
                          name="time_limit_minutes"
                          value={quizInfo.time_limit_minutes}
                          onChange={handleQuizInfoChange}
                          min="1"
                          disabled={loading}
                        />
                      </div>
                    </div>

                    <div className="form-group">
                      <label>Subject *</label>
                      <select
                        name="subject"
                        value={quizInfo.subject}
                        onChange={handleQuizInfoChange}
                        required
                        disabled={loading}
                      >
                        <option value="">Select Subject</option>
                        <option value="Telugu">Telugu</option>
                        <option value="Hindi">Hindi</option>
                        <option value="English">English</option>
                        <option value="Maths">Maths</option>
                        <option value="Physics">Physics</option>
                        <option value="Chemistry">Chemistry</option>
                        <option value="Biology">Biology</option>
                        <option value="Social">Social Studies</option>
                      </select>
                    </div>

                    <div className="form-group">
                      <label>Classes *</label>
                      <MultiClassSelect
                        value={quizInfo.class}
                        onChange={(classes) => setQuizInfo((prev) => ({ ...prev, class: classes }))}
                        variant="dark"
                        disabled={loading}
                      />
                    </div>

                    <div className="form-group">
                      <label>Visibility</label>
                      <select
                        name="visibility"
                        value={quizInfo.visibility}
                        onChange={handleQuizInfoChange}
                        disabled={loading}
                      >
                        <option value="Premium Only">Premium Only</option>
                        <option value="Public">Public (Free)</option>
                      </select>
                    </div>

                    <div className="form-group">
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          name="show_leaderboard"
                          checked={quizInfo.show_leaderboard !== false}
                          onChange={(e) => setQuizInfo((prev) => ({ ...prev, show_leaderboard: e.target.checked }))}
                          disabled={loading}
                          style={{ width: 'auto', margin: 0 }}
                        />
                        Show leaderboard &amp; ranks inside this quiz
                      </label>
                    </div>

                    <div className="form-group">
                      <label>Upload Document or Image (PDF, TXT, DOCX, PNG, JPG) *</label>
                      <div className="file-upload">
                        <input
                          type="file"
                          onChange={handleFileChange}
                          accept=".pdf,.txt,.docx,.png,.jpg,.jpeg,.webp"
                          disabled={loading}
                          id="file-input"
                        />
                        <label htmlFor="file-input" className="file-label">
                          {file ? file.name : 'Choose file or drag and drop'}
                        </label>
                      </div>
                      <small>
                        Supports numbered questions (1., 2.) with options A)/B) or (a)/(b), Answer/Sol. lines, and diagram-based PDF/Image sheets.
                      </small>
                    </div>

                    <div className="form-group">
                      <label>{useAI ? 'Number of Questions to Generate *' : 'Extract Specific Questions (Optional)'}</label>
                      <input
                        type="text"
                        name="question_numbers"
                        value={quizInfo.question_numbers}
                        onChange={handleQuizInfoChange}
                        disabled={loading}
                        placeholder={useAI ? 'e.g., 5 or 10 (defaults to 5)' : 'e.g., 1,3,5 or 1-5'}
                      />
                      <small>
                        {useAI 
                          ? 'Specify the total number of quiz questions you want the AI tutor to generate.'
                          : 'Enter question numbers separated by commas or ranges. Leave empty to extract all.'
                        }
                      </small>
                    </div>

                    <div className="form-group" style={{ background: 'rgba(147, 51, 234, 0.05)', padding: '16px', borderRadius: '12px', border: '1px solid rgba(147, 51, 234, 0.2)', margin: '20px 0' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', margin: 0, fontWeight: '700', color: '#d8b4fe' }}>
                        <input
                          type="checkbox"
                          checked={useAI}
                          onChange={(e) => setUseAI(e.target.checked)}
                          disabled={loading}
                          style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                        />
                        ⚡ Generate Quiz questions with AI (Powered by OpenAI)
                      </label>
                      <p style={{ fontSize: '12px', color: '#a0aec0', margin: '8px 0 0 26px', lineHeight: '1.4' }}>
                        AI will analyze the uploaded document and generate high-quality MCQs, True/False, and Fill-in-the-blanks questions automatically.
                      </p>
                    </div>

                    {message && (
                      <div className={`message ${message.includes('Error') ? 'error' : 'success'}`}>
                        {message}
                      </div>
                    )}

                    <div className="form-buttons">
                      <button type="submit" disabled={loading || !file} className="btn-submit">
                        {loading ? 'Processing...' : (useAI ? '⚡ Generate AI Quiz' : 'Extract Questions from Document')}
                      </button>
                    </div>
                  </form>
                ) : (
                  // Manual Entry Mode
                  <div className="form-section">
                    <p style={{ textAlign: 'center', color: '#666' }}>
                      Manual entry mode coming soon. Please use document upload for now.
                    </p>
                  </div>
                )}
              </div>
            ) : (
              // Confirmation View
              <div className="confirmation-view">
                <h2>Review Extracted Questions</h2>
                <p style={{ color: '#e0e0e0', marginBottom: '20px' }}>
                  {extractedQuestions.length} questions found. Review and edit if needed before creating quiz.
                </p>

                <div className="quiz-summary">
                  <div className="summary-item">
                    <strong>Title:</strong> {quizInfo.title}
                  </div>
                  <div className="summary-item">
                    <strong>Questions:</strong> {extractedQuestions.length}
                  </div>
                  <div className="summary-item">
                    <strong>Passing Score:</strong> {quizInfo.passing_score}%
                  </div>
                </div>

                {extractedQuestions.map((question, qIdx) => (
                  <div key={qIdx} className="question-block">
                    <div className="question-header">
                      <h3>Question {qIdx + 1}</h3>
                    </div>

                    <div style={{ display: 'flex', gap: '20px' }}>
                      <div className="form-group" style={{ flex: 3 }}>
                        <label>Question Text</label>
                        <input
                          type="text"
                          value={question.question_text}
                          onChange={(e) => handleEditQuestion(qIdx, 'question_text', e.target.value)}
                          disabled={loading}
                        />
                        {(question.questionImage || question.question_text?.includes('![')) && (
                          <div style={{ marginTop: '8px' }}>
                            <RichQuizContent
                              content={question.questionImage ? `${question.question_text}\n![diagram](${question.questionImage})` : question.question_text}
                            />
                          </div>
                        )}
                      </div>
                      <div className="form-group" style={{ flex: 1 }}>
                        <label>Marks</label>
                        <input
                          type="number"
                          min="1"
                          value={question.marks || 1}
                          onChange={(e) => handleEditQuestion(qIdx, 'marks', parseInt(e.target.value) || 1)}
                          disabled={loading}
                        />
                      </div>
                    </div>

                    {question.options && question.options.length > 0 && (
                      <div className="options-section">
                        <label>Options</label>
                        {question.options.map((option, oIdx) => (
                          <div key={oIdx} className="option-row">
                            <div style={{ flex: 1 }}>
                              <input
                                type="text"
                                value={option.text}
                                onChange={(e) => handleEditOption(qIdx, oIdx, 'text', e.target.value)}
                                disabled={loading}
                              />
                              {(option.image || option.text?.includes('![')) && (
                                <div style={{ marginTop: '6px' }}>
                                  <RichQuizContent
                                    content={option.image ? `${option.text}\n![diagram](${option.image})` : option.text}
                                  />
                                </div>
                              )}
                            </div>
                            <label className="checkbox">
                              <input
                                type="checkbox"
                                checked={option.is_correct}
                                onChange={(e) => handleEditOption(qIdx, oIdx, 'is_correct', e.target.checked)}
                                disabled={loading}
                              />
                              Correct
                            </label>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="form-group" style={{ marginTop: '12px' }}>
                      <label>Solution / Explanation (Shown to students once unlocked)</label>
                      <textarea
                        rows="2"
                        value={question.explanation || ''}
                        onChange={(e) => handleEditQuestion(qIdx, 'explanation', e.target.value)}
                        placeholder="Optional step-by-step solution explanation..."
                        disabled={loading}
                      />
                      {(question.explanationImage || question.explanation?.includes('![')) && (
                        <div style={{ marginTop: '8px' }}>
                          <RichQuizContent
                            content={question.explanationImage ? `${question.explanation || ''}\n![diagram](${question.explanationImage})` : question.explanation}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {message && (
                  <div className={`message ${message.includes('Error') ? 'error' : 'success'}`}>
                    {message}
                  </div>
                )}

                <div className="form-buttons">
                  <button
                    onClick={handleCreateQuizFromDocument}
                    disabled={loading}
                    className="btn-submit"
                  >
                    {loading ? 'Creating...' : 'Create Quiz'}
                  </button>
                  <button
                    onClick={() => {
                      setShowConfirmation(false);
                      setExtractedQuestions([]);
                      setFile(null);
                    }}
                    disabled={loading}
                    className="btn-cancel"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          // MANAGE QUIZZES TAB
          <div className="quiz-management">
            <h2>{manageQuizType === 'competitive' ? 'Competitive Quizzes' : 'Normal Quizzes'}</h2>
            {message && (
              <div className={`message ${message.includes('Error') ? 'error' : 'success'}`}>
                {message}
              </div>
            )}

            <div className="quiz-type-tabs">
              <button
                type="button"
                className={`quiz-type-tab ${manageQuizType === 'normal' ? 'active normal' : ''}`}
                onClick={() => setManageQuizType('normal')}
              >
                📘 Normal Quizzes
                <span className="quiz-type-count">{normalQuizzes.length}</span>
              </button>
              <button
                type="button"
                className={`quiz-type-tab ${manageQuizType === 'competitive' ? 'active competitive' : ''}`}
                onClick={() => setManageQuizType('competitive')}
              >
                🏆 Competitive Quizzes
                <span className="quiz-type-count">{competitiveQuizzes.length}</span>
              </button>
            </div>

            <div className="filter-section">
              <label htmlFor="subject-filter">Filter by Subject:</label>
              <select
                id="subject-filter"
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="filter-select"
                style={{ width: '280px', maxWidth: '100%', boxSizing: 'border-box' }}
              >
                <option value="">All Subjects</option>
                <option value="Telugu">Telugu</option>
                <option value="Hindi">Hindi</option>
                <option value="English">English</option>
                <option value="Maths">Maths</option>
                <option value="Physics">Physics</option>
                <option value="Chemistry">Chemistry</option>
                <option value="Biology">Biology</option>
                <option value="Social">Social Studies</option>
              </select>
            </div>

            {loadingQuizzes ? (
              <p>Loading quizzes...</p>
            ) : quizzes.length === 0 ? (
              <p className="no-data">No quizzes found. Create one in the Create Quiz tab.</p>
            ) : filteredQuizzes.length === 0 ? (
              <p className="no-data">
                No {manageQuizType === 'competitive' ? 'competitive' : 'normal'} quizzes found
                {subjectFilter ? ' for the selected subject' : ''}.
              </p>
            ) : (
              <div className="quizzes-list">
                {filteredQuizzes.map((quiz) => (
                  <div key={quiz.id} className="quiz-card">
                    <div className="quiz-card-header">
                      <h3 
                        className="cursor-pointer hover:text-purple-400 hover:underline transition-all duration-150"
                        style={{ cursor: 'pointer' }}
                        onClick={() => handleViewQuizQuestions(quiz.id)}
                        title="Click to view quiz questions"
                      >
                        {quiz.title}
                      </h3>
                      <span className={`status-badge ${quiz.is_published ? 'published' : 'draft'}`}>
                        {quiz.is_published ? '✓ Published' : 'Draft'}
                      </span>
                    </div>
                    <div className="quiz-card-content">
                      <p>
                        <strong>Type:</strong>{' '}
                        <span className={`quiz-type-badge ${quiz.is_competitive ? 'competitive' : 'normal'}`}>
                          {quiz.is_competitive ? '🏆 Competitive' : '📘 Normal'}
                        </span>
                      </p>
                      <p><strong>Subject:</strong> {quiz.subject || 'N/A'}</p>
                      <p><strong>Class:</strong> {quiz.class || 'All Classes'}</p>
                      <p>
                        <strong>Visibility:</strong>{' '}
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '2px 8px',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: 'bold',
                            background: (quiz.visibility || 'Premium Only') === 'Public' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(99, 102, 241, 0.15)',
                            color: (quiz.visibility || 'Premium Only') === 'Public' ? '#10b981' : '#818cf8'
                          }}
                        >
                          {(quiz.visibility || 'Premium Only') === 'Public' ? 'Free (Public)' : 'Premium Only'}
                        </span>
                      </p>
                      <p><strong>Questions:</strong> {quiz.total_questions || 0}</p>
                      <p><strong>Passing Score:</strong> {quiz.passing_score}%</p>
                      <p><strong>Time Limit:</strong> {quiz.time_limit_minutes} minutes</p>
                      {quiz.is_competitive && quiz.scheduled_start_at && (
                        <>
                          <p>
                            <strong>Starts At:</strong>{' '}
                            <span style={{ color: '#f59e0b', fontWeight: 700 }}>
                              {formatSubmissionDate(quiz.scheduled_start_at)}
                            </span>
                          </p>
                          {quiz.registration_end_at && (
                            <p>
                              <strong>Reg. Ends:</strong>{' '}
                              <span style={{ color: '#818cf8', fontWeight: 700 }}>
                                {formatSubmissionDate(quiz.registration_end_at)}
                              </span>
                              {quiz.has_custom_registration_deadline && (
                                <span style={{ marginLeft: '6px', padding: '1px 6px', borderRadius: '999px', fontSize: '10px', fontWeight: 700, background: 'rgba(245, 158, 11, 0.2)', color: '#fbbf24' }}>
                                  Extended
                                </span>
                              )}
                            </p>
                          )}
                          <p>
                            <strong>Slots:</strong>{' '}
                            {quiz.registered_count || 0} registered • {quiz.slot_capacity || 50}/slot • {quiz.slot_gap_minutes ?? 15}m gap
                          </p>
                        </>
                      )}
                      <p>
                        <strong>Solutions:</strong>{' '}
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '2px 8px',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: 'bold',
                            background: quiz.solutions_released ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                            color: quiz.solutions_released ? '#10b981' : '#f59e0b'
                          }}
                        >
                          {quiz.solutions_released ? 'Released to Everyone' : 'After All Submit'}
                        </span>
                      </p>
                      <p>
                        <strong>Leaderboard:</strong>{' '}
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '2px 8px',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: 'bold',
                            background: quiz.show_leaderboard !== false ? 'rgba(16, 185, 129, 0.15)' : 'rgba(148, 163, 184, 0.2)',
                            color: quiz.show_leaderboard !== false ? '#10b981' : '#94a3b8'
                          }}
                        >
                          {quiz.show_leaderboard !== false ? 'Shown' : 'Hidden'}
                        </span>
                      </p>
                      {quiz.description && (
                        <p><strong>Description:</strong> {quiz.description}</p>
                      )}
                    </div>
                    <div className="quiz-card-actions">
                      <button
                        className="btn-enable"
                        onClick={() => {
                          setSelectedQuiz(quiz);
                          setSelectedStudents([]);
                          setShowStudentSelector(true);
                          if (allStudents.length === 0) {
                            loadAllStudents();
                          }
                        }}
                        disabled={loading}
                      >
                        👥 Enable for Students
                      </button>
                      <button
                        className="btn-enable-all"
                        onClick={() => handleEnableForAllStudents(quiz.id)}
                        disabled={deletingQuizId === quiz.id || loading}
                      >
                        {deletingQuizId === quiz.id ? '⏳...' : '👨‍👩‍👧‍👦 Enable All'}
                      </button>
                      <button
                        className="btn-publish"
                        onClick={() => handleToggleQuizVisibility(quiz.id, quiz.visibility || 'Premium Only')}
                        disabled={deletingQuizId === quiz.id || loading}
                      >
                        {(quiz.visibility || 'Premium Only') === 'Public' ? 'Set Premium' : 'Set Free'}
                      </button>
                      <button
                        className="btn-enable"
                        onClick={() => handleOpenSolutionsModal(quiz)}
                        disabled={deletingQuizId === quiz.id || loading}
                      >
                        🔓 Solutions
                      </button>
                      <button
                        className="btn-enable"
                        onClick={() => handleToggleQuizLeaderboard(quiz.id, quiz.show_leaderboard !== false)}
                        disabled={deletingQuizId === quiz.id || loading}
                      >
                        {quiz.show_leaderboard !== false ? '🙈 Hide Leaderboard' : '🏆 Show Leaderboard'}
                      </button>
                      {quiz.is_competitive && quiz.scheduled_start_at && (
                        <button
                          className="btn-enable"
                          onClick={() => handleOpenRegistrationsModal(quiz)}
                          disabled={deletingQuizId === quiz.id || loading}
                        >
                          🎟 Slots ({quiz.registered_count || 0})
                        </button>
                      )}
                      {quiz.is_published ? (
                        <button
                          className="btn-unpublish"
                          onClick={() => handleUnpublishQuiz(quiz.id)}
                          disabled={deletingQuizId === quiz.id || loading}
                        >
                          {deletingQuizId === quiz.id ? '⏳...' : '📴 Unpublish'}
                        </button>
                      ) : (
                        <button
                          className="btn-publish"
                          onClick={() => handlePublishQuiz(quiz.id)}
                          disabled={deletingQuizId === quiz.id || loading}
                        >
                          {deletingQuizId === quiz.id ? '⏳...' : '🚀 Publish'}
                        </button>
                      )}
                      <button
                        className="btn-delete"
                        onClick={() => handleDeleteQuiz(quiz.id)}
                        disabled={deletingQuizId === quiz.id}
                      >
                        {deletingQuizId === quiz.id ? '⏳...' : '🗑️ Delete'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Student Selector Modal */}
            {showStudentSelector && selectedQuiz && (
              <div className="modal-overlay">
                <div className="modal-content">
                  <h3>Enable "{selectedQuiz.title}" for Students</h3>
                  <p>Select students who should have access to this quiz:</p>

                  <div className="student-list">
                    {loadingStudents ? (
                      <p>Loading students...</p>
                    ) : allStudents.length === 0 ? (
                      <p>No students found</p>
                    ) : (
                      allStudents.map((student) => (
                        <label key={student.id} className="student-checkbox">
                          <input
                            type="checkbox"
                            checked={selectedStudents.includes(student.id)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedStudents([...selectedStudents, student.id]);
                              } else {
                                setSelectedStudents(selectedStudents.filter(id => id !== student.id));
                              }
                            }}
                          />
                          <span>{student.full_name} ({student.email})</span>
                        </label>
                      ))
                    )}
                  </div>

                  <div className="modal-actions">
                    <button
                      className="btn-submit"
                      onClick={() => handleEnableForStudents(selectedQuiz.id)}
                      disabled={loading || selectedStudents.length === 0}
                    >
                      {loading ? 'Enabling...' : 'Enable for Selected Students'}
                    </button>
                    <button
                      className="btn-cancel"
                      onClick={() => {
                        setShowStudentSelector(false);
                        setSelectedQuiz(null);
                        setSelectedStudents([]);
                      }}
                      disabled={loading}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Solutions Access Modal */}
            {showSolutionsModal && solutionsQuiz && (
              <div className="modal-overlay">
                <div className="modal-content" style={{ maxWidth: '640px', width: '92%' }}>
                  <h3>Manage Solutions: "{solutionsQuiz.title}"</h3>
                  <p style={{ color: '#cbd5e0', marginBottom: '14px', fontSize: '0.88rem' }}>
                    {solutionsMeta.solutions_released
                      ? 'Solutions are currently released to EVERY student who submits this quiz.'
                      : solutionsMeta.all_submitted
                        ? 'All assigned students have submitted — solutions are automatically unlocked!'
                        : `Solutions stay locked until all assigned students submit (${solutionsMeta.submitted_count} / ${solutionsMeta.total_assigned} submitted), or until you enable them below.`}
                  </p>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', padding: '12px 14px', borderRadius: '10px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', marginBottom: '16px', flexWrap: 'wrap' }}>
                    <div>
                      <strong style={{ display: 'block', fontSize: '0.9rem', color: '#fff' }}>
                        Global Release (All Students Who Submit)
                      </strong>
                      <span style={{ fontSize: '0.78rem', color: '#a0aec0' }}>
                        Status: {solutionsMeta.solutions_released ? 'Unlocked for everyone' : 'Auto-unlock after all submit'}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={updatingSolutionsQuiz}
                      onClick={() => handleToggleGlobalSolutions(solutionsQuiz.id, solutionsMeta.solutions_released)}
                      className={solutionsMeta.solutions_released ? 'btn-cancel' : 'btn-submit'}
                      style={{ margin: 0 }}
                    >
                      {updatingSolutionsQuiz
                        ? 'Updating...'
                        : solutionsMeta.solutions_released
                          ? '🔒 Lock Solutions'
                          : '🔓 Enable for Everyone'}
                    </button>
                  </div>

                  <div className="student-list" style={{ maxHeight: '300px', overflowY: 'auto' }}>
                    {loadingSolutionsModal ? (
                      <p>Loading students...</p>
                    ) : solutionsStudents.length === 0 ? (
                      <p>No assigned students found for this quiz.</p>
                    ) : (
                      solutionsStudents.map((student) => {
                        const studentName = student.users?.full_name || 'Student';
                        const studentEmail = student.users?.email || '';
                        const unlockedGlobally = solutionsMeta.solutions_released || solutionsMeta.all_submitted;
                        return (
                          <div
                            key={student.student_id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '10px',
                              padding: '10px 12px',
                              borderRadius: '8px',
                              background: 'rgba(255,255,255,0.03)',
                              border: '1px solid rgba(255,255,255,0.07)',
                              marginBottom: '8px'
                            }}
                          >
                            <div>
                              <div style={{ fontWeight: 'bold', color: '#fff', fontSize: '0.88rem' }}>
                                {studentName}
                                <span
                                  style={{
                                    marginLeft: '8px',
                                    fontSize: '0.7rem',
                                    padding: '2px 6px',
                                    borderRadius: '4px',
                                    background: student.has_submitted ? 'rgba(16,185,129,0.18)' : 'rgba(148,163,184,0.18)',
                                    color: student.has_submitted ? '#34d399' : '#cbd5e0'
                                  }}
                                >
                                  {student.has_submitted ? 'Submitted' : 'Pending'}
                                </span>
                              </div>
                              <div style={{ fontSize: '0.75rem', color: '#a0aec0' }}>{studentEmail}</div>
                            </div>

                            {unlockedGlobally ? (
                              <span style={{ fontSize: '0.75rem', fontWeight: 'bold', color: '#34d399' }}>
                                Unlocked
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={updatingSolutionsStudentId === student.student_id}
                                onClick={() =>
                                  handleToggleIndividualStudentSolution(
                                    solutionsQuiz.id,
                                    student.student_id,
                                    student.solutions_enabled
                                  )
                                }
                                style={{
                                  padding: '6px 12px',
                                  borderRadius: '6px',
                                  border: student.solutions_enabled ? '1px solid #10b981' : '1px solid rgba(255,255,255,0.2)',
                                  background: student.solutions_enabled ? 'rgba(16,185,129,0.15)' : 'transparent',
                                  color: student.solutions_enabled ? '#34d399' : '#e2e8f0',
                                  fontSize: '0.75rem',
                                  fontWeight: 'bold',
                                  cursor: 'pointer'
                                }}
                              >
                                {updatingSolutionsStudentId === student.student_id
                                  ? '...'
                                  : student.solutions_enabled
                                    ? '✓ Enabled'
                                    : 'Enable'}
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className="modal-actions">
                    <button
                      type="button"
                      className="btn-cancel"
                      onClick={() => {
                        setShowSolutionsModal(false);
                        setSolutionsQuiz(null);
                        setSolutionsStudents([]);
                      }}
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* View Quiz Questions Modal */}
            <AnimatePresence>
              {(viewingQuizQuestions || loadingQuestions) && (
                <div className="modal-overlay" style={{ zIndex: 9999 }}>
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.95, y: 15 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: 15 }}
                    className="modal-content"
                    style={{ maxWidth: '800px', width: '90%', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid rgba(255, 255, 255, 0.1)', paddingBottom: '15px', marginBottom: '15px', flexShrink: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(76, 175, 80, 0.1)', border: '1px solid rgba(76, 175, 80, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <ClipboardList className="w-5 h-5 text-emerald-500" style={{ width: '20px', height: '20px' }} />
                        </div>
                        <div>
                          <h3 style={{ margin: 0, fontSize: '1.25rem', color: '#fff', fontWeight: 800, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                            <span>{loadingQuestions ? 'Loading Quiz Details...' : viewingQuizQuestions?.title}</span>
                            {!loadingQuestions && viewingQuizQuestions && (
                              <span className={`quiz-type-badge ${viewingQuizQuestions.is_competitive ? 'competitive' : 'normal'}`}>
                                {viewingQuizQuestions.is_competitive ? '🏆 Competitive' : '📘 Normal'}
                              </span>
                            )}
                          </h3>
                          <p style={{ margin: '4px 0 0 0', fontSize: '0.8rem', color: '#a0aec0' }}>
                            {loadingQuestions
                              ? 'Please wait...'
                              : `Subject: ${viewingQuizQuestions?.subject || 'N/A'} • ${viewingQuizQuestions?.time_limit_minutes || 30} mins${viewingQuizQuestions?.is_competitive && viewingQuizQuestions?.scheduled_start_at ? ` • Starts: ${formatSubmissionDate(viewingQuizQuestions.scheduled_start_at)}` : ''}`}
                          </p>
                        </div>
                      </div>
                      <button 
                        onClick={() => { setViewingQuizQuestions(null); }}
                        style={{ background: 'transparent', border: 'none', color: '#a0aec0', cursor: 'pointer', padding: '5px' }}
                        className="hover:text-white"
                      >
                        <X style={{ width: '20px', height: '20px' }} />
                      </button>
                    </div>

                    <div style={{ flex: 1, overflowY: 'auto', paddingRight: '5px', fontSize: '0.9rem' }}>
                      {loadingQuestions ? (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 0' }}>
                          <div style={{ width: '32px', height: '32px', borderRadius: '50%', border: '4px solid #667eea', borderTopColor: 'transparent', animation: 'spin 1s linear infinite' }} />
                          <span style={{ marginTop: '12px', color: '#a0aec0', fontSize: '0.85rem', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '1px' }}>Loading questions...</span>
                        </div>
                      ) : !viewingQuizQuestions || !viewingQuizQuestions.questions || viewingQuizQuestions.questions.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '40px 0', color: '#a0aec0' }}>
                          No questions found in this quiz.
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                          {viewingQuizQuestions.description && (
                            <div style={{ padding: '15px', background: 'rgba(255,255,255,0.03)', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.05)', color: '#cbd5e0', lineHeight: '1.5' }}>
                              <strong style={{ color: '#fff', display: 'block', marginBottom: '5px' }}>Description / Instructions:</strong>
                              {viewingQuizQuestions.description}
                            </div>
                          )}
                          
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                            {viewingQuizQuestions.questions.map((q, idx) => (
                              <div key={q.id || idx} style={{ padding: '20px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.06)', background: 'rgba(0,0,0,0.2)' }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '10px' }}>
                                  <span style={{ padding: '2px 8px', borderRadius: '4px', background: 'rgba(102, 126, 234, 0.15)', color: '#8c9eff', fontSize: '0.75rem', fontWeight: 'bold', border: '1px solid rgba(102, 126, 234, 0.2)' }}>
                                    Question {idx + 1}
                                  </span>
                                  <span style={{ fontSize: '0.8rem', color: '#718096', fontWeight: 'bold' }}>
                                    {q.marks || 1} Marks • {q.question_type === 'multiple_choice' ? 'MCQ' : q.question_type === 'true_false' ? 'True/False' : 'Short Answer'}
                                  </span>
                                </div>

                                <div style={{ margin: '10px 0 15px 0', fontSize: '0.95rem', color: '#fff', fontWeight: 'bold', lineHeight: '1.4' }}>
                                  <RichQuizContent content={q.question_text} />
                                </div>

                                {/* MCQ options */}
                                {q.question_type === 'multiple_choice' && (
                                  <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '10px' }}>
                                    {(q.quiz_options || q.options || []).map((opt, oIdx) => {
                                      const isCorrect = opt.is_correct;
                                      return (
                                        <div 
                                          key={opt.id || oIdx} 
                                          style={{ 
                                            display: 'flex', 
                                            alignItems: 'center', 
                                            justifyContent: 'space-between', 
                                            padding: '12px 15px', 
                                            borderRadius: '8px', 
                                            border: isCorrect ? '1px solid rgba(76, 175, 80, 0.4)' : '1px solid rgba(255,255,255,0.08)', 
                                            background: isCorrect ? 'rgba(76, 175, 80, 0.08)' : 'rgba(0,0,0,0.1)', 
                                            color: isCorrect ? '#4caf50' : '#e2e8f0', 
                                            fontSize: '0.85rem' 
                                          }}
                                        >
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                            <span style={{ 
                                              width: '20px', 
                                              height: '20px', 
                                              borderRadius: '50%', 
                                              display: 'flex', 
                                              alignItems: 'center', 
                                              justifyContent: 'center', 
                                              fontWeight: 'bold', 
                                              fontSize: '0.75rem', 
                                              background: isCorrect ? '#4caf50' : 'rgba(255,255,255,0.1)', 
                                              color: isCorrect ? '#fff' : '#a0aec0' 
                                            }}>
                                              {String.fromCharCode(65 + oIdx)}
                                            </span>
                                            <RichQuizContent content={opt.option_text} />
                                          </div>
                                          {isCorrect && (
                                            <span style={{ fontSize: '0.7rem', fontWeight: 900, background: 'rgba(76, 175, 80, 0.2)', padding: '2px 6px', borderRadius: '4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                              Correct
                                            </span>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}

                                {/* True/False and Short Answer */}
                                {q.question_type !== 'multiple_choice' && (
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 15px', borderRadius: '8px', border: '1px solid rgba(76, 175, 80, 0.4)', background: 'rgba(76, 175, 80, 0.08)', color: '#4caf50', fontSize: '0.85rem', marginTop: '10px' }}>
                                    <span style={{ fontSize: '0.75rem', fontWeight: 'bold', textTransform: 'uppercase', color: '#a0aec0' }}>Correct Answer:</span>
                                    <strong style={{ fontFamily: 'monospace', fontSize: '0.9rem' }}>{q.correct_answer}</strong>
                                  </div>
                                )}

                                {q.explanation && (
                                  <div style={{ marginTop: '12px', fontSize: '0.8rem', color: '#cbd5e0' }}>
                                    <strong style={{ display: 'block', marginBottom: '4px', color: '#a0aec0' }}>Explanation:</strong>
                                    <RichQuizContent content={q.explanation} />
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div style={{ borderTop: '1px solid rgba(255, 255, 255, 0.1)', paddingTop: '15px', marginTop: '15px', display: 'flex', justifyContent: 'flex-end', flexShrink: 0 }}>
                      <button
                        type="button"
                        onClick={() => { setViewingQuizQuestions(null); }}
                        style={{ padding: '8px 20px', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.2)', background: 'transparent', color: '#fff', fontSize: '0.85rem', fontWeight: 'bold', cursor: 'pointer' }}
                        className="hover:bg-white/10 transition-colors"
                      >
                        Close Preview
                      </button>
                    </div>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>
            {/* Slot Registrations Modal */}
            <AnimatePresence>
              {showRegistrationsModal && (
                <div className="modal-overlay" style={{ zIndex: 9999 }}>
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: 15 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: 15 }}
                    className="modal-content"
                    style={{ maxWidth: '780px', width: '92%', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid rgba(255, 255, 255, 0.1)', paddingBottom: '12px', marginBottom: '15px', flexShrink: 0 }}>
                      <div>
                        <h3 style={{ margin: 0, color: '#fff', fontSize: '1.15rem', fontWeight: 800 }}>
                          Slot-Wise Registrations — {registrationsData?.quiz?.title || 'Competitive Quiz'}
                        </h3>
                        <p style={{ margin: '4px 0 0 0', fontSize: '0.8rem', color: '#a0aec0' }}>
                          {registrationsData?.total_registered || 0} registered • {registrationsData?.quiz?.slot_capacity || 50} students/slot • {registrationsData?.quiz?.slot_gap_minutes ?? 15} min gap
                          {registrationsData?.quiz?.registration_end_at && ` • Reg. Ends: ${formatSubmissionDate(registrationsData.quiz.registration_end_at)}`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowRegistrationsModal(false)}
                        style={{ background: 'transparent', border: 'none', color: '#a0aec0', cursor: 'pointer', padding: '5px' }}
                      >
                        <X style={{ width: '20px', height: '20px' }} />
                      </button>
                    </div>

                    <div style={{ flex: 1, overflowY: 'auto', paddingRight: '4px' }}>
                      {/* Edit Exam Start Date & Time */}
                      {!loadingRegistrations && registrationsData?.quiz?.scheduled_start_at && (
                        <div style={{ padding: '14px', marginBottom: '12px', borderRadius: '12px', border: '1px solid rgba(245, 158, 11, 0.35)', background: 'rgba(245, 158, 11, 0.08)' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
                            <strong style={{ color: '#fde68a', fontSize: '0.85rem' }}>
                              Exam Start Date &amp; Time (Slot 1)
                            </strong>
                            <span style={{ fontSize: '0.7rem', color: '#fcd34d', fontWeight: 600 }}>
                              Current: {formatSubmissionDate(registrationsData.quiz.scheduled_start_at)}
                            </span>
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                            <div style={{ flex: '1 1 240px', minWidth: '220px' }}>
                              <DateTimePicker
                                value={examStartInput}
                                onChange={setExamStartInput}
                                placeholder="Select exam start date & time"
                                accent="amber"
                                theme="dark"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={savingExamStart || !examStartInput}
                              onClick={handleSaveExamStartDate}
                              style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#f59e0b', color: '#0f172a', fontSize: '0.78rem', fontWeight: 800, cursor: 'pointer', opacity: savingExamStart ? 0.6 : 1 }}
                            >
                              {savingExamStart ? 'Saving...' : 'Save Start Time'}
                            </button>
                          </div>
                          <p style={{ margin: '8px 0 0 0', fontSize: '0.73rem', color: '#cbd5e1' }}>
                            Changing the exam start time automatically recalculates all registered students&apos; slot timings
                            {!registrationsData.quiz.has_custom_registration_deadline ? ' and shifts the default 24h registration deadline.' : '.'}
                          </p>
                        </div>
                      )}

                      {/* Manual Registration Deadline Override */}
                      {!loadingRegistrations && registrationsData?.quiz?.scheduled_start_at && (
                        <div style={{ padding: '14px', marginBottom: '16px', borderRadius: '12px', border: '1px solid rgba(129, 140, 248, 0.3)', background: 'rgba(79, 70, 229, 0.1)' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
                            <strong style={{ color: '#e0e7ff', fontSize: '0.85rem' }}>
                              Registration Deadline
                            </strong>
                            <span style={{ padding: '2px 8px', borderRadius: '999px', fontSize: '0.7rem', fontWeight: 700, background: registrationsData.quiz.has_custom_registration_deadline ? 'rgba(245, 158, 11, 0.2)' : 'rgba(148, 163, 184, 0.2)', color: registrationsData.quiz.has_custom_registration_deadline ? '#fbbf24' : '#cbd5e1' }}>
                              {registrationsData.quiz.has_custom_registration_deadline ? 'Custom / Extended' : 'Default (24h prior)'}
                            </span>
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                            <div style={{ flex: '1 1 240px', minWidth: '220px' }}>
                              <DateTimePicker
                                value={deadlineInput}
                                onChange={setDeadlineInput}
                                placeholder="Select registration deadline"
                                accent="indigo"
                                theme="dark"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={savingDeadline || !deadlineInput}
                              onClick={() => handleSaveRegistrationDeadline(false)}
                              style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#6366f1', color: '#fff', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', opacity: savingDeadline ? 0.6 : 1 }}
                            >
                              {savingDeadline ? 'Saving...' : 'Save Deadline'}
                            </button>
                            {registrationsData.quiz.has_custom_registration_deadline && (
                              <button
                                type="button"
                                disabled={savingDeadline}
                                onClick={() => handleSaveRegistrationDeadline(true)}
                                style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.25)', background: 'transparent', color: '#e2e8f0', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                              >
                                Reset to 24h Default
                              </button>
                            )}
                          </div>
                          {registrationsData.quiz.default_registration_end_at && (
                            <p style={{ margin: '8px 0 0 0', fontSize: '0.73rem', color: '#94a3b8' }}>
                              Default deadline (24h prior): {formatSubmissionDate(registrationsData.quiz.default_registration_end_at)}
                              {(() => {
                                const quizStart = parseUtcTimestamp(registrationsData.quiz.scheduled_start_at);
                                const chosen = deadlineInput ? new Date(deadlineInput) : null;
                                if (quizStart && chosen && !isNaN(chosen.getTime()) && chosen.getTime() > quizStart.getTime()) {
                                  return (
                                    <span style={{ color: '#fbbf24', marginLeft: '8px', fontWeight: 700 }}>
                                      (Note: after Slot 1 start time)
                                    </span>
                                  );
                                }
                                return null;
                              })()}
                            </p>
                          )}
                        </div>
                      )}

                      {deadlineFeedback && (
                        <div style={{ padding: '10px 14px', marginBottom: '12px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.14)', border: '1px solid rgba(16, 185, 129, 0.4)', color: '#6ee7b7', fontSize: '0.8rem', fontWeight: 600 }}>
                          {deadlineFeedback}
                        </div>
                      )}

                      {registrationsError && (
                        <div style={{ padding: '12px 14px', marginBottom: '12px', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.12)', border: '1px solid rgba(239, 68, 68, 0.35)', color: '#fca5a5', fontSize: '0.82rem' }}>
                          {registrationsError}
                        </div>
                      )}

                      {loadingRegistrations ? (
                        <div style={{ textAlign: 'center', padding: '40px 0', color: '#a0aec0' }}>
                          Loading slot registrations...
                        </div>
                      ) : !registrationsData?.slots?.length ? (
                        <div style={{ textAlign: 'center', padding: '40px 0', color: '#a0aec0', fontSize: '0.9rem' }}>
                          No students have registered yet.
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                          {(() => {
                            const maxSlotNum = Math.max(...registrationsData.slots.map((s) => s.slot_number), 1);
                            const slotOptionNumbers = Array.from({ length: maxSlotNum + 1 }, (_, i) => i + 1);
                            return registrationsData.slots.map((slot) => (
                              <div
                                key={slot.slot_number}
                                style={{ padding: '16px', borderRadius: '12px', border: '1px solid rgba(129, 140, 248, 0.25)', background: 'rgba(15, 23, 42, 0.6)' }}
                              >
                                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                                  <div>
                                    <strong style={{ color: '#fff', fontSize: '0.95rem' }}>Slot {slot.slot_number}</strong>
                                    <span style={{ marginLeft: '10px', color: '#fbbf24', fontSize: '0.8rem', fontWeight: 700 }}>
                                      {formatSubmissionDate(slot.slot_start_at)} – {formatTimeOnly(slot.slot_end_at)}
                                    </span>
                                  </div>
                                  <span style={{ padding: '3px 10px', borderRadius: '999px', background: slot.count > slot.capacity ? 'rgba(245, 158, 11, 0.25)' : 'rgba(99, 102, 241, 0.2)', color: slot.count > slot.capacity ? '#fbbf24' : '#a5b4fc', fontSize: '0.75rem', fontWeight: 700 }}>
                                    {slot.count} / {slot.capacity} Seats
                                  </span>
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                  {slot.students.map((st, idx) => {
                                    const selectedSlot = slotSelections[st.student_id] ?? String(slot.slot_number);
                                    const isChanged = Number(selectedSlot) !== slot.slot_number;
                                    const isMoving = movingStudentId === st.student_id;
                                    return (
                                      <div
                                        key={st.id || st.student_id}
                                        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', borderRadius: '8px', background: 'rgba(255,255,255,0.03)', fontSize: '0.8rem', color: '#e2e8f0', gap: '8px', flexWrap: 'wrap' }}
                                      >
                                        <div>
                                          <span>
                                            <strong style={{ color: '#94a3b8', marginRight: '8px' }}>#{idx + 1}</strong>
                                            {st.full_name} <span style={{ color: '#94a3b8' }}>({st.email})</span>
                                          </span>
                                          <div style={{ color: '#94a3b8', fontSize: '0.72rem', marginTop: '2px' }}>
                                            Registered: {formatSubmissionDate(st.registered_at)}
                                          </div>
                                        </div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                          <select
                                            value={selectedSlot}
                                            onChange={(e) => setSlotSelections((prev) => ({ ...prev, [st.student_id]: e.target.value }))}
                                            disabled={isMoving}
                                            style={{ padding: '5px 8px', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(15, 23, 42, 0.95)', color: '#e2e8f0', fontSize: '0.75rem' }}
                                          >
                                            {slotOptionNumbers.map((sNum) => (
                                              <option key={sNum} value={String(sNum)}>
                                                {getSlotWindowLabel(registrationsData.quiz, sNum)}
                                              </option>
                                            ))}
                                          </select>
                                          <button
                                            type="button"
                                            disabled={!isChanged || isMoving}
                                            onClick={() => handleMoveStudentSlot(st.student_id, slot.slot_number)}
                                            style={{ padding: '5px 10px', borderRadius: '6px', border: 'none', background: isChanged ? '#f59e0b' : 'rgba(255,255,255,0.1)', color: isChanged ? '#0f172a' : '#64748b', fontSize: '0.74rem', fontWeight: 800, cursor: isChanged && !isMoving ? 'pointer' : 'not-allowed' }}
                                          >
                                            {isMoving ? 'Moving...' : 'Move'}
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ));
                          })()}
                        </div>
                      )}
                    </div>

                    <div style={{ borderTop: '1px solid rgba(255, 255, 255, 0.1)', paddingTop: '12px', marginTop: '12px', display: 'flex', justifyContent: 'flex-end', flexShrink: 0 }}>
                      <button
                        type="button"
                        onClick={() => setShowRegistrationsModal(false)}
                        style={{ padding: '8px 20px', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.2)', background: 'transparent', color: '#fff', fontSize: '0.85rem', fontWeight: 'bold', cursor: 'pointer' }}
                      >
                        Close
                      </button>
                    </div>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminQuizzes;
