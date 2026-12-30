import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DialogProvider } from './context/DialogContext';
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import LandingPage from './pages/LandingPage';
import ServicesPage from './pages/ServicesPage';
import AdminDashboard from './pages/AdminDashboard';
import StudentDashboard from './pages/StudentDashboard';
import StudentVideos from './pages/StudentVideos';
import StudentMaterials from './pages/StudentMaterials';
import Leaderboard from './pages/Leaderboard';
import QuizzesPage from './pages/QuizzesPage';
import PublicQuizzes from './pages/PublicQuizzes';
import QuizPage from './pages/QuizPage';
import VideoPlayer from './pages/VideoPlayer';
import Settings from './pages/Settings';
import Subscription from './pages/Subscription';
import AdminMaterials from './pages/AdminMaterials';
import AdminQuizzes from './pages/AdminQuizzes';
import AdminVideos from './pages/AdminVideos';
import AdminAnalytics from './pages/AdminAnalytics';
import AdminUsers from './pages/AdminUsers';
import AdminStudentDetail from './pages/AdminStudentDetail';
import AdminSubjectPage from './pages/AdminSubjectPage';
import AdminSubjectUsers from './pages/AdminSubjectUsers';
import AdminSubjectVideos from './pages/AdminSubjectVideos';
import AdminSubjectVideoDetail from './pages/AdminSubjectVideoDetail';
import AdminSubjectMaterials from './pages/AdminSubjectMaterials';
import AdminSubjectMaterialDetail from './pages/AdminSubjectMaterialDetail';
import AdminSubjectQuizzes from './pages/AdminSubjectQuizzes';
import AdminSubjectQuizDetail from './pages/AdminSubjectQuizDetail';
import AdminSubjectLiveClasses from './pages/AdminSubjectLiveClasses';
import UserSettings from './pages/UserSettings';
import VideoUpload from './pages/VideoUpload';
import MaterialUpload from './pages/MaterialUpload';
import QuizCreate from './pages/QuizCreate';
import LiveLinkCreate from './pages/LiveLinkCreate';
import AdminQuizPerformance from './pages/AdminQuizPerformance';
import AdminQuizQuestions from './pages/AdminQuizQuestions';
import AdminQuizSlotRegistrations from './pages/AdminQuizSlotRegistrations';
import AdminStudentResponse from './pages/AdminStudentResponse';
import Navigation from './components/Navigation';
import Footer from './components/Footer';
import AIMascot from './components/AIMascot';
import './App.css';

const scrollToTopInstant = () => {
  try {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  } catch {
    window.scrollTo(0, 0);
  }
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
  document.querySelectorAll('[data-scroll-container="true"]').forEach((el) => {
    el.scrollTop = 0;
  });
};

const ScrollToTop = () => {
  const { pathname, search, hash, state, key } = useLocation();

  useEffect(() => {
    let rafId = null;
    let timerId = null;

    const scrollToHash = (id) => {
      const el = document.getElementById(id);
      if (el) {
        const nav = document.getElementById('navigation');
        const navHeight = nav ? nav.getBoundingClientRect().height : 0;
        const targetTop = Math.max(0, el.getBoundingClientRect().top + window.scrollY - navHeight);
        window.scrollTo({ top: targetTop, left: 0, behavior: 'smooth' });
        return true;
      }
      return false;
    };

    if (hash && hash !== '#home') {
      const id = hash.replace('#', '');
      rafId = window.requestAnimationFrame(() => {
        if (!scrollToHash(id)) {
          timerId = window.setTimeout(() => {
            scrollToHash(id);
          }, 150);
        }
      });
    } else if (!state?.preserveScroll) {
      scrollToTopInstant();
      rafId = window.requestAnimationFrame(scrollToTopInstant);
    }

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [pathname, search, hash, state, key]);

  return null;
};

const ProtectedRoute = ({ component: Component, requiredRole, allowQuizLogin = false }) => {
  const { isAuthenticated, user, loading } = useAuth();
  const loginType = localStorage.getItem('loginType');

  if (loading) return <div className="loading">Loading...</div>;

  if (!isAuthenticated) {
    return <Navigate to="/" />;
  }

  if (requiredRole && user?.role !== requiredRole) {
    return <Navigate to={user?.role === 'admin' ? '/admin/dashboard' : '/student/dashboard'} />;
  }

  // If student is logged in to participate in quiz, redirect them to quizzes if they try to access other student routes
  if (user?.role === 'student' && loginType === 'quiz' && !allowQuizLogin) {
    return <Navigate to="/student/quizzes" replace />;
  }

  return Component;
};

function AppContent() {
  const { isAuthenticated, loading, user } = useAuth();
  const location = useLocation();

  // Force light theme on app load
  useEffect(() => {
    document.documentElement.classList.remove('dark');
    localStorage.setItem('theme', 'light');
  }, []);

  if (loading) return <div className="loading">Loading...</div>;

  const isDashboardRoute = location.pathname.startsWith('/student/') || location.pathname.startsWith('/admin/');

  return (
    <div className="app-layout">
      <ScrollToTop />
      {!isDashboardRoute && <Navigation />}
      <main className={isDashboardRoute ? "" : "main-content"}>
        <Routes>
          {/* Public Routes */}
          <Route path="/" element={isAuthenticated ? <Navigate to={`/${user?.role}/dashboard`} /> : <LandingPage />} />
          <Route path="/services" element={<ServicesPage />} />
          <Route path="/quizzes" element={<PublicQuizzes />} />
          <Route path="/login" element={isAuthenticated ? <Navigate to={`/${user?.role}/dashboard`} /> : <Login />} />
          <Route path="/register" element={isAuthenticated ? <Navigate to={`/${user?.role}/dashboard`} /> : <Register />} />
          <Route path="/forgot-password" element={isAuthenticated ? <Navigate to={`/${user?.role}/dashboard`} /> : <ForgotPassword />} />
          
          {/* Admin Routes */}
          <Route path="/admin/dashboard" element={<ProtectedRoute component={<AdminDashboard />} requiredRole="admin" />} />
          <Route path="/admin/materials" element={<ProtectedRoute component={<AdminMaterials />} requiredRole="admin" />} />
          <Route path="/admin/quizzes" element={<ProtectedRoute component={<AdminQuizzes />} requiredRole="admin" />} />
          <Route path="/admin/videos" element={<ProtectedRoute component={<AdminVideos />} requiredRole="admin" />} />
          <Route path="/admin/videos/:id" element={<ProtectedRoute component={<VideoPlayer />} requiredRole="admin" />} />
          <Route path="/admin/analytics" element={<ProtectedRoute component={<AdminAnalytics />} requiredRole="admin" />} />
          <Route path="/admin/users" element={<ProtectedRoute component={<AdminUsers />} requiredRole="admin" />} />
          <Route path="/admin/students/:studentId" element={<ProtectedRoute component={<AdminStudentDetail />} requiredRole="admin" />} />
          <Route path="/admin/subject/:subjectName" element={<ProtectedRoute component={<AdminSubjectPage />} requiredRole="admin" />} />
          <Route path="/admin/subject/:subjectName/users" element={<ProtectedRoute component={<AdminSubjectUsers />} requiredRole="admin" />} />
          <Route path="/admin/subject/:subjectName/users/:studentId" element={<ProtectedRoute component={<AdminStudentDetail />} requiredRole="admin" />} />
          <Route path="/admin/subject/:subjectName/videos" element={<ProtectedRoute component={<AdminSubjectVideos />} requiredRole="admin" />} />
          <Route path="/admin/subject/:subjectName/videos/upload" element={<ProtectedRoute component={<VideoUpload />} requiredRole="admin" />} />
          <Route path="/admin/subject/:subjectName/videos/:videoId" element={<ProtectedRoute component={<AdminSubjectVideoDetail />} requiredRole="admin" />} />
          <Route path="/admin/subject/:subjectName/materials" element={<ProtectedRoute component={<AdminSubjectMaterials />} requiredRole="admin" />} />
          <Route path="/admin/subject/:subjectName/materials/upload" element={<ProtectedRoute component={<MaterialUpload />} requiredRole="admin" />} />
          <Route path="/admin/subject/:subjectName/materials/:materialId" element={<ProtectedRoute component={<AdminSubjectMaterialDetail />} requiredRole="admin" />} />
          <Route path="/admin/subject/:subjectName/quizzes" element={<ProtectedRoute component={<AdminSubjectQuizzes />} requiredRole="admin" />} />
          <Route path="/admin/subject/:subjectName/quizzes/create" element={<ProtectedRoute component={<QuizCreate />} requiredRole="admin" />} />
          <Route path="/admin/subject/:subjectName/quizzes/:quizId" element={<ProtectedRoute component={<AdminSubjectQuizDetail />} requiredRole="admin" />} />
          <Route path="/admin/subject/:subjectName/quizzes/:quizId/questions" element={<ProtectedRoute component={<AdminQuizQuestions />} requiredRole="admin" />} />
          <Route path="/admin/subject/:subjectName/quizzes/:quizId/registrations" element={<ProtectedRoute component={<AdminQuizSlotRegistrations />} requiredRole="admin" />} />
          <Route path="/admin/subject/:subjectName/live" element={<ProtectedRoute component={<AdminSubjectLiveClasses />} requiredRole="admin" />} />
          <Route path="/admin/subject/:subjectName/live/add" element={<ProtectedRoute component={<LiveLinkCreate />} requiredRole="admin" />} />
          <Route path="/admin/subject/:subjectName/quizzes/:quizId/performance" element={<ProtectedRoute component={<AdminQuizPerformance />} requiredRole="admin" />} />
          <Route path="/admin/subject/:subjectName/quizzes/:quizId/responses/:attemptId" element={<ProtectedRoute component={<AdminStudentResponse />} requiredRole="admin" />} />
          <Route path="/admin/settings" element={<ProtectedRoute component={<UserSettings />} requiredRole="admin" />} />
          
          {/* Student Routes */}
          <Route path="/student/dashboard" element={<ProtectedRoute component={<StudentDashboard />} requiredRole="student" />} />
          <Route path="/student/videos" element={<ProtectedRoute component={<StudentVideos />} requiredRole="student" />} />
          <Route path="/student/videos/:id" element={<ProtectedRoute component={<VideoPlayer />} requiredRole="student" />} />
          <Route path="/student/materials" element={<ProtectedRoute component={<StudentMaterials />} requiredRole="student" />} />
          <Route path="/student/quizzes" element={<ProtectedRoute component={<QuizzesPage />} requiredRole="student" allowQuizLogin={true} />} />
          <Route path="/student/quiz/:id" element={<ProtectedRoute component={<QuizPage />} requiredRole="student" allowQuizLogin={true} />} />
          <Route path="/student/leaderboard" element={<ProtectedRoute component={<Leaderboard />} requiredRole="student" />} />
          <Route path="/student/settings" element={<ProtectedRoute component={<Settings />} requiredRole="student" />} />
          <Route path="/student/subscription" element={<ProtectedRoute component={<Subscription />} requiredRole="student" />} />

          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
      {!isDashboardRoute && <Footer />}
      {isAuthenticated && user?.role === 'student' && !location.pathname.startsWith('/student/quiz/') && (
        <AIMascot />
      )}
    </div>
  );
}

function App() {
  return (
    <Router>
      <AuthProvider>
        <DialogProvider>
          <AppContent />
        </DialogProvider>
      </AuthProvider>
    </Router>
  );
}

export default App;
