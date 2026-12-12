import React, { useState } from 'react';
import Sidebar from './Sidebar';
import Header from './Header';
import AIAssistantDrawer from './AIAssistantDrawer';

const DashboardLayout = ({ children }) => {
  // Closed by default on mobile; desktop always shows fixed sidebar via lg:translate-x-0
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#f6f7f9]">
      {/* Sidebar */}
      <Sidebar
        isOpen={mobileSidebarOpen}
        onClose={() => setMobileSidebarOpen(false)}
        onOpenAI={() => setAiOpen(true)}
      />

      {/* Main Content */}
      <div className="lg:ml-[252px] min-h-screen flex flex-col transition-all duration-300">
        {/* Header */}
        <Header
          sidebarOpen={mobileSidebarOpen}
          toggleSidebar={() => setMobileSidebarOpen((v) => !v)}
        />

        {/* Page Content */}
        <main className="flex-1">
          {children}
        </main>
      </div>

      {/* Mobile Sidebar Backdrop */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 bg-zinc-950/50 backdrop-blur-[1px] z-20 lg:hidden no-print"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* NOREN AI Assistant Drawer */}
      <AIAssistantDrawer isOpen={aiOpen} onClose={() => setAiOpen(false)} />
    </div>
  );
};

export default DashboardLayout;
