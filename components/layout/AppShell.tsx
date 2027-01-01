'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AlertTriangle, X } from 'lucide-react';
import Sidebar from '@/components/layout/Sidebar';
import Header from '@/components/layout/Header';

export interface ActiveUserInfo {
  id: string;
  name: string;
  username: string;
  email: string;
  role: string;
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLoginRoute = pathname === '/login';

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [ephemeralMode, setEphemeralMode] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [currentUser, setCurrentUser] = useState<ActiveUserInfo | null>(null);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (isLoginRoute) return;

    fetch('/api/system/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.mode === 'ephemeral-sqlite') {
          setEphemeralMode(true);
        }
      })
      .catch(() => {});

    fetch('/api/auth/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.authenticated && data.user) {
          setCurrentUser(data.user);
        }
      })
      .catch(() => {});
  }, [isLoginRoute]);

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {}
    window.location.href = '/login';
  };

  if (isLoginRoute) {
    return <main className="min-h-screen w-full">{children}</main>;
  }

  return (
    <div className="flex min-h-screen w-full bg-slate-100 text-slate-900">
      <Sidebar
        isOpen={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
        currentUser={currentUser}
        onLogout={handleLogout}
      />
      <div className="flex-1 flex flex-col min-w-0 min-h-screen overflow-x-hidden">
        <Header
          onMenuClick={() => setMobileNavOpen(true)}
          currentUser={currentUser}
          onLogout={handleLogout}
        />
        {ephemeralMode && !bannerDismissed && (
          <div className="bg-amber-50 border-b border-amber-200 px-3 sm:px-6 py-2 text-[11px] sm:text-xs text-amber-900 flex items-center justify-between gap-3 no-print">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
              <span className="leading-snug">
                <strong>Temporary Cloud Storage:</strong> Connect a Neon or Prisma Postgres database in Vercel Storage to permanently save new records across mobile &amp; desktop.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              className="p-1 text-amber-700 hover:bg-amber-100 rounded flex-shrink-0"
              aria-label="Dismiss storage notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        <main className="flex-1 p-3 sm:p-6 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
