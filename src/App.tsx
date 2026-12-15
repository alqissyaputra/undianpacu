import React, { useEffect, useState } from 'react';
import { LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { AdminLoginPortal } from './components/AdminLoginPortal';
import { AdminPortal } from './components/AdminPortal';
import { AdminTab, AppShell, UserTab } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginPortal } from './components/LoginPortal';
import { PendingApprovalScreen } from './components/PendingApprovalScreen';
import { UserPortal } from './components/UserPortal';
import { AuthProvider, useAuth } from './context/AuthContext';
import { FavoritesProvider } from './context/FavoritesContext';
import { ThemeProvider } from './context/ThemeContext';

interface DeepLinkTarget {
  userTab: UserTab;
  selectedJalurId: string | null;
  selectedEventId: string | null;
  jumpRoundNum: number | null;
  jumpMatchId: string | null;
}

function parseDeepLinkFromLocation(): DeepLinkTarget {
  if (typeof window === 'undefined' || checkIsAdminRoute()) {
    return {
      userTab: 'beranda',
      selectedJalurId: null,
      selectedEventId: null,
      jumpRoundNum: null,
      jumpMatchId: null,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const jalurId = params.get('jalur')?.trim() || '';
  if (jalurId) {
    return {
      userTab: 'jalur',
      selectedJalurId: jalurId,
      selectedEventId: null,
      jumpRoundNum: null,
      jumpMatchId: null,
    };
  }
  const eventId = params.get('event')?.trim() || '';
  if (eventId) {
    const rawRound = Number(params.get('round'));
    const jumpRoundNum = Number.isFinite(rawRound) && rawRound >= 1 ? Math.floor(rawRound) : null;
    const jumpMatchId = params.get('match')?.trim() || null;
    return {
      userTab: 'events',
      selectedJalurId: null,
      selectedEventId: eventId,
      jumpRoundNum,
      jumpMatchId,
    };
  }
  return {
    userTab: 'beranda',
    selectedJalurId: null,
    selectedEventId: null,
    jumpRoundNum: null,
    jumpMatchId: null,
  };
}

function checkIsAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash.replace(/\/+$/, '');
  if (hash === '#/admin1') return true;
  const normalized = window.location.pathname.replace(/\/+$/, '') || '/';
  return normalized === '/admin1' || normalized.endsWith('/admin1');
}

function getHomePathFromAdminRoute(): string {
  if (typeof window === 'undefined') return '/';
  if (window.location.hash.replace(/\/+$/, '') === '#/admin1') {
    return window.location.pathname || '/';
  }
  const normalized = window.location.pathname.replace(/\/+$/, '');
  if (normalized === '/admin1') return '/';
  if (normalized.endsWith('/admin1')) {
    return normalized.slice(0, -'/admin1'.length) + '/';
  }
  return '/';
}

function ProfileLoadingCard({
  title,
  subtitle,
  authError,
  onRetry,
  onBackToPortal,
  onLogout,
}: {
  title: string;
  subtitle: string;
  authError: string | null;
  onRetry?: () => void;
  onBackToPortal?: () => void;
  onLogout: () => void;
}) {
  return (
    <div className="min-h-screen bg-[var(--theme-page-bg)] dark:bg-[var(--theme-dark-page-bg)] flex items-center justify-center p-6">
      <div className="w-full max-w-sm bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center">
        {!authError ? (
          <div className="w-8 h-8 border-2 border-[var(--theme-primary)] border-t-transparent rounded-full animate-spin mx-auto" />
        ) : (
          <ShieldAlert className="w-8 h-8 text-red-600 dark:text-red-400 mx-auto" />
        )}
        <p className="mt-4 text-sm font-medium text-slate-900 dark:text-slate-100">
          {authError ? 'Gagal Memuat Profil' : title}
        </p>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          {authError || subtitle}
        </p>
        {authError && (
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-theme-primary transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Coba Lagi</span>
              </button>
            )}
            {onBackToPortal && (
              <button
                type="button"
                onClick={onBackToPortal}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 dark:text-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 dark:border-slate-700 rounded-lg transition-colors cursor-pointer"
              >
                Kembali ke Portal
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 dark:text-red-300 dark:bg-red-950/50 dark:border-red-800/60 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Keluar Akun</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function PortalRouter() {
  const {
    firebaseUser,
    authMethod,
    emailVerified,
    profile,
    authReady,
    isAdmin,
    isApproved,
    publicPortal,
    publicLoading,
    authError,
    retryAuthSync,
    logout,
  } = useAuth();

  const hasSession = Boolean(firebaseUser || profile || authMethod === 'password');

  const initialDeepLink = parseDeepLinkFromLocation();
  const [userTab, setUserTab] = useState<UserTab>(initialDeepLink.userTab);
  const [adminTab, setAdminTab] = useState<AdminTab>('overview');
  const [selectedJalurId, setSelectedJalurId] = useState<string | null>(
    initialDeepLink.selectedJalurId
  );
  const [selectedEventId, setSelectedEventId] = useState<string | null>(
    initialDeepLink.selectedEventId
  );
  const [jumpRoundNum, setJumpRoundNum] = useState<number | null>(initialDeepLink.jumpRoundNum);
  const [jumpMatchId, setJumpMatchId] = useState<string | null>(initialDeepLink.jumpMatchId);
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(checkIsAdminRoute);
  const [adminModeInPortal, setAdminModeInPortal] = useState<boolean>(false);
  const [showLoginPage, setShowLoginPage] = useState<boolean>(false);

  useEffect(() => {
    const handleRouteChange = () => {
      const nextIsAdmin = checkIsAdminRoute();
      setIsAdminRoute(nextIsAdmin);
      if (!nextIsAdmin) {
        setAdminModeInPortal(false);
        const parsed = parseDeepLinkFromLocation();
        if (parsed.selectedJalurId || parsed.selectedEventId) {
          setUserTab(parsed.userTab);
          setSelectedJalurId(parsed.selectedJalurId);
          setSelectedEventId(parsed.selectedEventId);
          setJumpRoundNum(parsed.jumpRoundNum);
          setJumpMatchId(parsed.jumpMatchId);
        }
      }
    };
    window.addEventListener('popstate', handleRouteChange);
    window.addEventListener('hashchange', handleRouteChange);
    return () => {
      window.removeEventListener('popstate', handleRouteChange);
      window.removeEventListener('hashchange', handleRouteChange);
    };
  }, []);

  // Keep browser URL synced cleanly with opened Jalur or Event for direct link sharing
  useEffect(() => {
    if (isAdminRoute || adminModeInPortal) return;
    try {
      const url = new URL(window.location.href);
      const nextParams = new URLSearchParams();
      if (selectedJalurId) {
        nextParams.set('jalur', selectedJalurId);
      } else if (userTab === 'events' && selectedEventId) {
        nextParams.set('event', selectedEventId);
        if (jumpRoundNum && jumpRoundNum >= 1) {
          nextParams.set('round', String(jumpRoundNum));
        }
        if (jumpMatchId) {
          nextParams.set('match', jumpMatchId);
        }
      }
      const nextSearch = nextParams.toString();
      const targetUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ''}${url.hash}`;
      const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (targetUrl !== currentUrl) {
        window.history.replaceState({}, '', targetUrl);
      }
    } catch {
      // Ignore history errors
    }
  }, [isAdminRoute, adminModeInPortal, userTab, selectedJalurId, selectedEventId, jumpRoundNum, jumpMatchId]);

  // Automatically close the guest login screen once signed in & approved
  useEffect(() => {
    if (hasSession && isApproved && showLoginPage) {
      setShowLoginPage(false);
    }
  }, [hasSession, isApproved, showLoginPage]);

  const handleSelectUserTab = (tab: UserTab) => {
    setUserTab(tab);
    setSelectedJalurId(null);
    if (tab !== 'events') {
      setSelectedEventId(null);
      setJumpRoundNum(null);
      setJumpMatchId(null);
    }
  };

  const handleOpenJalurProfile = (jalurId: string) => {
    setSelectedJalurId(jalurId);
    setUserTab('jalur');
  };

  const handleOpenEvent = (eventId: string, roundNumber?: number, matchId?: string) => {
    setSelectedJalurId(null);
    setSelectedEventId(eventId);
    setJumpRoundNum(roundNumber ?? null);
    setJumpMatchId(matchId ?? null);
    setUserTab('events');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[var(--theme-page-bg)] dark:bg-[var(--theme-dark-page-bg)] flex items-center justify-center p-6">
        <div className="w-full max-w-sm bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center">
          <div className="w-8 h-8 border-2 border-[var(--theme-primary)] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="mt-4 text-sm font-medium text-slate-900 dark:text-slate-100">
            Memuat sesi portal...
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Menghubungkan ke Undian Pacu
          </p>
        </div>
      </div>
    );
  }

  // Dedicated /admin1 route OR Admin switched into Admin Panel
  if (isAdminRoute || (adminModeInPortal && isAdmin)) {
    if (!hasSession) {
      return <AdminLoginPortal />;
    }

    if (!emailVerified) {
      return <PendingApprovalScreen />;
    }

    if (!profile) {
      return (
        <ProfileLoadingCard
          title="Memverifikasi akses admin..."
          subtitle="Menghubungkan ke Undian Pacu"
          authError={authError}
          onRetry={() => void retryAuthSync()}
          onBackToPortal={() => {
            window.history.pushState({}, '', getHomePathFromAdminRoute());
            setIsAdminRoute(false);
            setAdminModeInPortal(false);
          }}
          onLogout={() => void logout()}
        />
      );
    }

    if (!isAdmin) {
      const identityLabel = profile.email.endsWith('@akun.pacu')
        ? profile.displayName
        : profile.email;
      return (
        <div className="min-h-screen bg-[var(--theme-page-bg)] dark:bg-[var(--theme-dark-page-bg)] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="h-1 bg-theme-stripe" />
            <div className="p-8 space-y-5">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 text-red-700 dark:bg-red-950/80 dark:border-red-800/70 dark:text-red-400 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                    Akses Ditolak
                  </h1>
                  <p className="mt-1 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    Akun{' '}
                    <span className="font-medium text-amber-700 dark:text-amber-300">
                      {identityLabel}
                    </span>{' '}
                    tidak memiliki hak akses Administrator. Silakan keluar akun untuk masuk
                    menggunakan akun Admin.
                  </p>
                </div>
              </div>
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    window.history.pushState({}, '', getHomePathFromAdminRoute());
                    setIsAdminRoute(false);
                    setAdminModeInPortal(false);
                  }}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 dark:text-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 dark:border-slate-700 rounded-lg transition-colors cursor-pointer"
                >
                  Kembali ke Beranda
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-600 rounded-lg transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Keluar Akun</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <AppShell
        isAdminView={true}
        userTab={userTab}
        setUserTab={handleSelectUserTab}
        adminTab={adminTab}
        setAdminTab={setAdminTab}
        onOpenJalurProfile={handleOpenJalurProfile}
        onOpenEvent={handleOpenEvent}
        onSwitchToPublic={() => {
          setAdminModeInPortal(false);
          if (isAdminRoute) {
            window.history.pushState({}, '', getHomePathFromAdminRoute());
            setIsAdminRoute(false);
          }
        }}
      >
        <AdminPortal activeTab={adminTab} setActiveTab={setAdminTab} />
      </AppShell>
    );
  }

  // Public / User Portal (/)
  const canBrowsePublic = publicPortal?.portalSettings?.publicEventsEnabled ?? true;

  if (showLoginPage && !isApproved) {
    if (hasSession && !emailVerified) {
      return (
        <PendingApprovalScreen
          onBackToPortal={canBrowsePublic ? () => setShowLoginPage(false) : undefined}
        />
      );
    }
    if (hasSession && emailVerified && !profile) {
      return (
        <ProfileLoadingCard
          title="Menyiapkan profil akun..."
          subtitle="Menyinkronkan sesi login ke portal"
          authError={authError}
          onRetry={() => void retryAuthSync()}
          onBackToPortal={canBrowsePublic ? () => setShowLoginPage(false) : undefined}
          onLogout={() => void logout()}
        />
      );
    }
    if (hasSession && profile && !isApproved) {
      return (
        <PendingApprovalScreen
          onBackToPortal={canBrowsePublic ? () => setShowLoginPage(false) : undefined}
        />
      );
    }
    return (
      <LoginPortal
        onBackToPortal={canBrowsePublic ? () => setShowLoginPage(false) : undefined}
      />
    );
  }

  // When Admin disables public guest access (#9), require approved login
  if (!hasSession && !canBrowsePublic && !publicLoading) {
    return <LoginPortal />;
  }

  if (hasSession && !emailVerified && !canBrowsePublic) {
    return <PendingApprovalScreen />;
  }

  if (hasSession && !profile && !canBrowsePublic) {
    return (
      <ProfileLoadingCard
        title="Menyiapkan profil akun..."
        subtitle="Memeriksa status ACC Administrator"
        authError={authError}
        onRetry={() => void retryAuthSync()}
        onLogout={() => void logout()}
      />
    );
  }

  if (hasSession && profile && !isApproved && !canBrowsePublic) {
    return <PendingApprovalScreen />;
  }

  return (
    <AppShell
      isAdminView={false}
      userTab={userTab}
      setUserTab={handleSelectUserTab}
      adminTab={adminTab}
      setAdminTab={setAdminTab}
      onOpenJalurProfile={handleOpenJalurProfile}
      onOpenEvent={handleOpenEvent}
      onOpenLogin={() => setShowLoginPage(true)}
      onSwitchToAdmin={
        isAdmin
          ? () => {
              setAdminModeInPortal(true);
            }
          : undefined
      }
    >
      <UserPortal
        activeTab={userTab}
        setActiveTab={handleSelectUserTab}
        selectedJalurId={selectedJalurId}
        setSelectedJalurId={setSelectedJalurId}
        selectedEventId={selectedEventId}
        setSelectedEventId={setSelectedEventId}
        jumpRoundNum={jumpRoundNum}
        setJumpRoundNum={setJumpRoundNum}
        jumpMatchId={jumpMatchId}
        setJumpMatchId={setJumpMatchId}
        onRequestLogin={() => setShowLoginPage(true)}
      />
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <FavoritesProvider>
            <PortalRouter />
          </FavoritesProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
