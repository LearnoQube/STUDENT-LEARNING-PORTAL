import React, { useState, useRef, useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';
import Sidebar from '../components/dashboard/Sidebar';
import Navbar from '../components/dashboard/Navbar';
import { motion, AnimatePresence } from 'framer-motion';

const StudentLayout = ({ children, searchQuery, setSearchQuery }) => {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const mainRef = useRef(null);
  const location = useLocation();

  useLayoutEffect(() => {
    if (!location.hash) {
      if (mainRef.current) {
        mainRef.current.scrollTop = 0;
      }
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }
  }, [location.pathname, location.search, location.hash]);

  return (
    <div className="student-layout-root h-screen bg-slate-50 dark:bg-slate-950 flex font-sans transition-colors duration-300 text-slate-800 dark:text-slate-200 overflow-hidden">
      {/* Sidebar Component */}
      <Sidebar 
        isCollapsed={isSidebarCollapsed}
        setIsCollapsed={setIsSidebarCollapsed}
        isMobileOpen={isMobileSidebarOpen}
        setIsMobileOpen={setIsMobileSidebarOpen}
      />

      {/* Main Dynamic Layout Wrapper */}
      <div 
        className="student-content-wrapper flex-grow flex flex-col h-screen min-w-0 overflow-hidden transition-all duration-300"
        style={{
          paddingLeft: isSidebarCollapsed ? '80px' : '260px'
        }}
      >
        {/* CSS Override for Mobile Responsiveness */}
        <style>{`
          .student-layout-root,
          .student-content-wrapper {
            height: 100vh;
            height: 100dvh;
          }
          @media (max-width: 768px) {
            .student-content-wrapper {
              padding-left: 0px !important;
            }
          }
        `}</style>

        {/* Top Navbar */}
        <Navbar 
          isCollapsed={isSidebarCollapsed}
          setIsMobileOpen={setIsMobileSidebarOpen}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
        />

        {/* Dynamic Inner Page Content with Fading Transition */}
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
              transition={{ duration: 0.35, ease: 'easeOut' }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
};

export default StudentLayout;
