import React, { useState } from 'react';
import {
  Activity,
  Award,
  Coffee,
  LogIn,
  LogOut,
  Menu,
  QrCode,
  Settings,
  Ticket,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { OfflineIndicator, PWAInstallButton } from '../pwa/PWAInstallButton.tsx';

export type NavSection =
  | 'overview'
  | 'scan'
  | 'issues'
  | 'assets'
  | 'rewards'
  | 'vending'
  | 'queue'
  | 'settings';

interface AppShellProps {
  activeSection: NavSection;
  breadcrumb: string;
  onNavigate: (section: NavSection) => void;
  onGoToLogin: () => void;
  children: React.ReactNode;
}

export function AppShell({
  activeSection,
  breadcrumb,
  onNavigate,
  onGoToLogin,
  children,
}: AppShellProps) {
  const { user, logout, setGuestMode } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: Array<{
    id: NavSection;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'overview', label: 'Blindspot & Impact', shortLabel: 'Overview', icon: Activity },
    { id: 'scan', label: 'QR Hero Scan', shortLabel: 'QR Scan', icon: QrCode },
    { id: 'issues', label: 'FixTrace Issues', shortLabel: 'Issues', icon: Wrench },
    { id: 'assets', label: 'QR Asset Registry', shortLabel: 'Assets', icon: QrCode },
    { id: 'rewards', label: 'CampusCredits', shortLabel: 'Credits', icon: Award },
    { id: 'vending', label: 'Vending Simulator', shortLabel: 'Vending', icon: Coffee },
    { id: 'queue', label: 'QueueLess', shortLabel: 'Queue', icon: Ticket },
    { id: 'settings', label: 'Profile & Settings', shortLabel: 'Settings', icon: Settings },
  ];

  const mobileTabs = [
    navItems[0],
    navItems[1],
    navItems[2],
    navItems[4],
    navItems[7],
  ];

  const handleMobileNav = (section: NavSection) => {
    setMobileMenuOpen(false);
    onNavigate(section);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Navy Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-slate-900 text-slate-200 border-r border-slate-800">
        <div className="h-14 px-5 flex items-center justify-between border-b border-slate-800">
          <span className="font-display text-lg font-bold tracking-tight text-white">
            CampusOne
          </span>
          <span className="text-[11px] font-mono text-teal-300">Ops OS</span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full min-h-[42px] flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-800 text-white border-r-2 border-teal-400'
                    : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-teal-400' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          {user ? (
            <>
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-teal-700 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                  {user.avatarInitials}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">
                    {user.fullName}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {user.role.replace('_', ' ')} ·{' '}
                    <span className="font-mono text-teal-300">
                      {user.pointsBalance} pts
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  setGuestMode(false);
                }}
                className="w-full min-h-[40px] flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Log Out</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onGoToLogin}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-lg bg-teal-600 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-500"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In / Demo Login</span>
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Full Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-slate-900 text-slate-200 flex flex-col h-full shadow-xl">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800">
              <span className="font-display text-base font-bold text-white">
                CampusOne
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Mobile Full Navigation">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleMobileNav(item.id)}
                    className={`w-full min-h-[44px] flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-slate-800 text-white border-r-2 border-teal-400'
                        : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-teal-400' : 'text-slate-400'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-4 border-t border-slate-800 space-y-3">
              {user ? (
                <>
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-teal-700 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                      {user.avatarInitials}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {user.fullName}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {user.role.replace('_', ' ')} · {user.pointsBalance} pts · {user.remainingQuota}/{user.dailyLimit} quota
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      setMobileMenuOpen(false);
                      await logout();
                      setGuestMode(false);
                    }}
                    className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Log Out</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onGoToLogin();
                  }}
                  className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-lg bg-teal-600 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-500"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Sign In / Demo Login</span>
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 md:pl-64 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-20 h-14 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="md:hidden font-display text-sm font-bold text-slate-900 shrink-0">
              CampusOne
            </span>
            <span className="hidden sm:inline md:hidden text-slate-300">/</span>
            <span className="hidden sm:inline text-xs sm:text-sm font-medium text-slate-600 truncate">
              {breadcrumb}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <PWAInstallButton compact />
            {user ? (
              <div className="flex items-center gap-2 sm:gap-3 text-xs text-slate-600 font-mono tabular-nums">
                <span className="hidden sm:inline">
                  Quota: {user.remainingQuota}/{user.dailyLimit}
                </span>
                <span className="hidden sm:inline text-slate-300">|</span>
                <span className="font-semibold text-teal-700">
                  {user.pointsBalance} pts
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={onGoToLogin}
                className="min-h-[40px] rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
              >
                Sign In / Demo
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-3.5 sm:p-6 pb-24 md:pb-8 max-w-7xl w-full mx-auto min-w-0">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (Thumb Zone) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 min-h-[64px] pb-[env(safe-area-inset-bottom)] bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 items-center"
      >
        {mobileTabs.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                active ? 'text-teal-700' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      <OfflineIndicator />
    </div>
  );
}
