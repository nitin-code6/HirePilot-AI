import React, { Suspense, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Menu, Compass } from 'lucide-react';
import { Sidebar } from '../components/Sidebar';
import { LoadingSpinner } from '../components/LoadingSpinner';

export const AppLayout: React.FC = () => {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  // Close the mobile drawer on navigation and on Escape
  useEffect(() => setMenuOpen(false), [location.pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />

      {/* Backdrop for the mobile drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-40 bg-stone-900/40 backdrop-blur-[1px] lg:hidden" onClick={() => setMenuOpen(false)} aria-hidden="true" />
      )}

      <div className="lg:ml-64 flex min-h-screen flex-col">
        {/* Top bar on small screens */}
        <header className="lg:hidden sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-stone-200 bg-white/95 px-4 backdrop-blur">
          <button
            onClick={() => setMenuOpen(true)}
            className="p-1.5 -ml-1.5 rounded-lg text-stone-700 hover:bg-stone-100"
            aria-label="Open menu"
            aria-controls="app-sidebar"
            aria-expanded={menuOpen}
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="w-7 h-7 rounded-lg bg-accent-400 flex items-center justify-center"><Compass className="w-4 h-4 text-white" /></span>
          <span className="text-sm font-extrabold text-stone-900">HirePilot</span>
        </header>

        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-10">
          <Suspense fallback={<LoadingSpinner />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
};
