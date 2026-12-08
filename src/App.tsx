import React, { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './client/context/AuthContext.tsx';
import { ToastProvider } from './client/context/ToastContext.tsx';
import { AppShell, NavSection } from './client/components/layout/AppShell.tsx';
import { AuthPage } from './client/pages/auth/AuthPage.tsx';
import { BlindspotPage } from './client/pages/blindspot/BlindspotPage.tsx';
import { FixTracePage } from './client/pages/fixtrace/FixTracePage.tsx';
import { ScanPassportPage } from './client/pages/fixtrace/ScanPassportPage.tsx';
import { QueueLessPage } from './client/pages/queueless/QueueLessPage.tsx';
import { CampusCreditsPage } from './client/pages/rewards/CampusCreditsPage.tsx';
import { VendingSimulatorPage } from './client/pages/rewards/VendingSimulatorPage.tsx';
import { SettingsPage } from './client/pages/settings/SettingsPage.tsx';

function parseLocation(): {
  section: NavSection;
  qrToken: string;
  showAuth: boolean;
} {
  if (typeof window === 'undefined') {
    return { section: 'overview', qrToken: 'QR-WC-204', showAuth: false };
  }
  const path = window.location.pathname;
  if (path.startsWith('/scan/')) {
    let token = 'QR-WC-204';
    try {
      token = decodeURIComponent(path.slice('/scan/'.length)) || 'QR-WC-204';
    } catch {
      token = 'QR-WC-204';
    }
    return { section: 'scan', qrToken: token, showAuth: false };
  }
  if (path === '/vending') {
    return { section: 'vending', qrToken: 'QR-WC-204', showAuth: false };
  }
  if (path === '/rewards') {
    return { section: 'rewards', qrToken: 'QR-WC-204', showAuth: false };
  }
  if (path === '/issues') {
    return { section: 'issues', qrToken: 'QR-WC-204', showAuth: false };
  }
  if (path === '/assets') {
    return { section: 'assets', qrToken: 'QR-WC-204', showAuth: false };
  }
  if (path === '/queue') {
    return { section: 'queue', qrToken: 'QR-WC-204', showAuth: false };
  }
  if (path === '/settings') {
    return { section: 'settings', qrToken: 'QR-WC-204', showAuth: false };
  }
  if (path === '/login') {
    return { section: 'overview', qrToken: 'QR-WC-204', showAuth: true };
  }
  return { section: 'overview', qrToken: 'QR-WC-204', showAuth: false };
}

function CampusOneRouter() {
  const { user, loading, guestMode, setGuestMode } = useAuth();
  const initial = parseLocation();

  const [section, setSection] = useState<NavSection>(initial.section);
  const [activeQrToken, setActiveQrToken] = useState<string>(initial.qrToken);
  const [prefilledVoucher, setPrefilledVoucher] = useState<string>('');
  const [forceAuthScreen, setForceAuthScreen] = useState<boolean>(initial.showAuth);

  useEffect(() => {
    const handlePop = () => {
      const next = parseLocation();
      setSection(next.section);
      setActiveQrToken(next.qrToken);
      setForceAuthScreen(next.showAuth);
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  const navigateTo = (nextSection: NavSection, pathOverride?: string) => {
    setSection(nextSection);
    setForceAuthScreen(false);
    const urlMap: Record<NavSection, string> = {
      overview: '/',
      scan: `/scan/${encodeURIComponent(activeQrToken)}`,
      issues: '/issues',
      assets: '/assets',
      rewards: '/rewards',
      vending: '/vending',
      queue: '/queue',
      settings: '/settings',
    };
    const nextUrl = pathOverride || urlMap[nextSection];
    if (window.location.pathname !== nextUrl) {
      window.history.pushState({}, '', nextUrl);
    }
  };

  const openScan = (qrToken: string) => {
    setActiveQrToken(qrToken);
    setSection('scan');
    setForceAuthScreen(false);
    const nextUrl = `/scan/${encodeURIComponent(qrToken)}`;
    if (window.location.pathname !== nextUrl) {
      window.history.pushState({}, '', nextUrl);
    }
  };

  const openVending = (voucherCode?: string) => {
    if (voucherCode) setPrefilledVoucher(voucherCode);
    navigateTo('vending', '/vending');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="font-display text-lg font-bold text-slate-900">CampusOne</div>
          <div className="text-xs text-slate-500">Loading campus operations...</div>
        </div>
      </div>
    );
  }

  // Zero-login routes (/scan/:qrToken and /vending) always render without forcing auth wall
  const isPublicDirectRoute = section === 'scan' || section === 'vending';

  if (forceAuthScreen || (!user && !guestMode && !isPublicDirectRoute)) {
    return (
      <AuthPage
        onSuccess={() => {
          setForceAuthScreen(false);
          if (window.location.pathname === '/login') {
            window.history.pushState({}, '', '/');
          }
        }}
        onQuickQrDemo={() => openScan('QR-WC-204')}
      />
    );
  }

  const breadcrumbs: Record<NavSection, string> = {
    overview: 'Operations Overview / CampusBlindspot',
    scan: `FixTrace / Public QR Passport (${activeQrToken})`,
    issues: 'FixTrace / Issue Queue & Verification',
    assets: 'FixTrace / Asset Registry & QR Generator',
    rewards: 'CampusCredits / Wallet & Beverage Catalog',
    vending: 'CampusCredits / Vending Machine Simulator',
    queue: 'QueueLess / Service Counters',
    settings: 'Account / Profile & Settings',
  };

  return (
    <AppShell
      activeSection={section}
      breadcrumb={breadcrumbs[section]}
      onNavigate={(next) => navigateTo(next)}
      onGoToLogin={() => {
        setGuestMode(false);
        setForceAuthScreen(true);
      }}
    >
      {section === 'overview' && (
        <BlindspotPage
          onOpenScan={openScan}
          onOpenFixTrace={() => navigateTo('issues')}
        />
      )}
      {section === 'scan' && (
        <ScanPassportPage
          qrToken={activeQrToken}
          onNavigateIssues={() => navigateTo('issues')}
          onNavigateLogin={() => setForceAuthScreen(true)}
        />
      )}
      {(section === 'issues' || section === 'assets') && (
        <FixTracePage
          defaultTab={section === 'assets' ? 'assets' : 'issues'}
          onOpenScan={openScan}
        />
      )}
      {section === 'rewards' && (
        <CampusCreditsPage onOpenVending={openVending} />
      )}
      {section === 'vending' && (
        <VendingSimulatorPage prefilledCode={prefilledVoucher} />
      )}
      {section === 'queue' && <QueueLessPage />}
      {section === 'settings' && <SettingsPage />}
    </AppShell>
  );
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl border border-slate-200 bg-white p-6 text-center space-y-4">
            <h1 className="font-display text-lg font-bold text-slate-900">
              Something went wrong
            </h1>
            <p className="text-xs text-slate-600">
              CampusOne hit an unexpected display error. Reload to resume safely.
            </p>
            <button
              type="button"
              onClick={() => window.location.assign('/')}
              className="min-h-[44px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Reload CampusOne
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <CampusOneRouter />
        </AuthProvider>
      </ToastProvider>
    </AppErrorBoundary>
  );
}
