import React, { useState, useRef, useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';
import AdminSidebar from '../components/dashboard/AdminSidebar';
import AdminNavbar from '../components/dashboard/AdminNavbar';
import { motion, AnimatePresence } from 'framer-motion';

const AdminLayout = ({ 
  children,
  selectedSubject,
  setSelectedSubject,
  searchQuery,
  setSearchQuery
}) => {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const mainRef = useRef(null);
  const location = useLocation();

  useLayoutEffect(() => {
    if (!location.hash && !location.state?.preserveScroll) {
      if (mainRef.current) {
        mainRef.current.scrollTop = 0;
      }
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }
  }, [location.pathname, location.search, location.hash, location.state]);

  return (
    <div className="admin-layout-root h-screen bg-slate-50 dark:bg-slate-950 flex font-sans transition-colors duration-300 text-slate-800 dark:text-slate-200 overflow-hidden">
      
      {/* Admin Sidebar Panel */}
      <AdminSidebar 
        isCollapsed={isSidebarCollapsed}
        setIsCollapsed={setIsSidebarCollapsed}
        isMobileOpen={isMobileSidebarOpen}
        setIsMobileOpen={setIsMobileSidebarOpen}
        selectedSubject={selectedSubject}
        setSelectedSubject={setSelectedSubject}
      />

      {/* Main Content Wrapper */}
      <div 
        className="main-content-wrapper flex-grow flex flex-col h-screen min-w-0 overflow-hidden transition-all duration-300 ease-in-out"
        style={{
          paddingLeft: isSidebarCollapsed ? '80px' : '280px'
        }}
      >
        {/* CSS Override for Responsive Breaks */}
        <style>{`
          .admin-layout-root,
          .main-content-wrapper {
            height: 100vh;
            height: 100dvh;
          }
          @media (max-width: 768px) {
            .main-content-wrapper {
              padding-left: 0px !important;
            }
          }
        `}</style>

        {/* Top Sticky Navbar */}
        <AdminNavbar 
          setIsMobileOpen={setIsMobileSidebarOpen}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
        />

        {/* Inner Page Content */}
        <main
          ref={mainRef}
          data-scroll-container="true"
          className="flex-grow min-h-0 overflow-y-auto !px-3 !py-4 sm:!p-6 md:!p-8 max-w-7xl mx-auto w-full overflow-x-hidden"
        >
          <AnimatePresence mode="wait">
            <motion.div
              className="w-full min-w-0"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.3, ease: 'easeOut' }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>

      </div>
    </div>
  );
};

export default AdminLayout;
