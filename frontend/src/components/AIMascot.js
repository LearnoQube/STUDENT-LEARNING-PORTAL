import React, { useState, useEffect } from 'react';
import AIChatPanel from './AIChatPanel';
import '../styles/AIMascot.css';

export default function AIMascot() {
  const [isOpen, setIsOpen] = useState(false);

  // Listen to custom events dispatched by the navbar button and page integrations
  useEffect(() => {
    const handleOpenChat = () => setIsOpen(true);
    const handleToggleChat = () => setIsOpen(prev => !prev);

    window.addEventListener('open-ai-chat', handleOpenChat);
    window.addEventListener('toggle-ai-chat', handleToggleChat);
    return () => {
      window.removeEventListener('open-ai-chat', handleOpenChat);
      window.removeEventListener('toggle-ai-chat', handleToggleChat);
    };
  }, []);

  return <AIChatPanel isOpen={isOpen} onClose={() => setIsOpen(false)} />;
}
