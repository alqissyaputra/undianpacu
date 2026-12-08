import React, { useEffect, useState } from 'react';
import { LogOut, ShieldAlert } from 'lucide-react';
import { AdminLoginPortal } from './components/AdminLoginPortal';
import { AdminPortal } from './components/AdminPortal';
import { AdminTab, AppShell, UserTab } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginPortal } from './components/LoginPortal';
import { PendingApprovalScreen } from './components/PendingApprovalScreen';
import { UserPortal } from './components/UserPortal';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';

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
  onLogout,
}: {
  title: string;
  subtitle: string;
  authError: string | null;
  onLogout: () => void;
}) {
  return (
    <div className="min-h-screen bg-[#FAF7F4] dark:bg-[#0B0909] flex items-center justify-center p-6">
      <div className="w-full max-w-sm bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-8 text-center">
        {!authError ? (
          <div className="w-8 h-8 border-2 border-red-700 dark:border-amber-400 border-t-transparent rounded-full animate-spin mx-auto" />
        ) : (
          <ShieldAlert className="w-8 h-8 text-red-600 dark:text-red-400 mx-auto" />
        )}
        <p className="mt-4 text-sm font-medium text-stone-900 dark:text-stone-100">
          {authError ? 'Gagal Memuat Profil' : title}
        </p>
        <p className="mt-1 text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
          {authError || subtitle}
        </p>
        {authError && (
          <button
            type="button"
            onClick={onLogout}
            className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-600 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar Akun</span>
          </button>
        )}
      </div>
    </div>
  );
}

function PortalRouter() {
  const {
    firebaseUser,
    emailVerified,
    profile,
    authReady,
    isAdmin,
    isApproved,
    authError,
    logout,
  } = useAuth();
  const [userTab, setUserTab] = useState<UserTab>('events');
  const [adminTab, setAdminTab] = useState<AdminTab>('overview');
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(checkIsAdminRoute);

  useEffect(() => {
    const handleRouteChange = () => {
      setIsAdminRoute(checkIsAdminRoute());
    };
    window.addEventListener('popstate', handleRouteChange);
    window.addEventListener('hashchange', handleRouteChange);
    return () => {
      window.removeEventListener('popstate', handleRouteChange);
      window.removeEventListener('hashchange', handleRouteChange);
    };
  }, []);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF7F4] dark:bg-[#0B0909] flex items-center justify-center p-6">
        <div className="w-full max-w-sm bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-8 text-center">
          <div className="w-8 h-8 border-2 border-red-700 dark:border-amber-400 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="mt-4 text-sm font-medium text-stone-900 dark:text-stone-100">
            Memuat sesi autentikasi...
          </p>
          <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
            Menghubungkan ke Undian Pacu
          </p>
        </div>
      </div>
    );
  }

  // Dedicated /admin1 route (no links from public pages)
  if (isAdminRoute) {
    if (!firebaseUser) {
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
          onLogout={() => void logout()}
        />
      );
    }

    if (!isAdmin) {
      return (
        <div className="min-h-screen bg-[#FAF7F4] dark:bg-[#0B0909] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden">
            <div className="h-1 bg-gradient-to-r from-red-700 via-amber-400 to-red-700" />
            <div className="p-8 space-y-5">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 text-red-700 dark:bg-red-950/80 dark:border-red-800/70 dark:text-red-400 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h1 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100">
                    Akses Ditolak
                  </h1>
                  <p className="mt-1 text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
                    Akun{' '}
                    <span className="font-medium text-amber-700 dark:text-amber-300">
                      {profile.email}
                    </span>{' '}
                    tidak memiliki hak akses Administrator. Silakan keluar akun untuk masuk
                    menggunakan akun Admin.
                  </p>
                </div>
              </div>
              <div className="pt-4 border-t border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    window.history.pushState({}, '', getHomePathFromAdminRoute());
                    setIsAdminRoute(false);
                  }}
                  className="px-4 py-2 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-200 dark:bg-[#1F1717] dark:hover:bg-[#2A1F1F] dark:border-[#362727] rounded-lg transition-colors cursor-pointer"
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
        setUserTab={setUserTab}
        adminTab={adminTab}
        setAdminTab={setAdminTab}
      >
        <AdminPortal activeTab={adminTab} setActiveTab={setAdminTab} />
      </AppShell>
    );
  }

  // Standard User Portal (/)
  if (!firebaseUser) {
    return <LoginPortal />;
  }

  if (!emailVerified) {
    return <PendingApprovalScreen />;
  }

  if (!profile) {
    return (
      <ProfileLoadingCard
        title="Menyiapkan profil akun..."
        subtitle="Memeriksa status ACC Administrator"
        authError={authError}
        onLogout={() => void logout()}
      />
    );
  }

  // Wajib ACC Admin gate for non-admin users
  if (!isApproved) {
    return <PendingApprovalScreen />;
  }

  return (
    <AppShell
      isAdminView={false}
      userTab={userTab}
      setUserTab={setUserTab}
      adminTab={adminTab}
      setAdminTab={setAdminTab}
    >
      <UserPortal activeTab={userTab} setActiveTab={setUserTab} />
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <PortalRouter />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
