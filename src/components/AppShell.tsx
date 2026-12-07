import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  Bell,
  History,
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Swords,
  Trophy,
  UserCheck,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ThemeToggleButton } from './ThemeToggleButton';

export type UserTab = 'events' | 'jalur' | 'head2head' | 'announcements' | 'profile';
export type AdminTab =
  | 'overview'
  | 'events'
  | 'jalur'
  | 'head2head'
  | 'users'
  | 'announcements'
  | 'appearance'
  | 'audit';

interface AppShellProps {
  isAdminView: boolean;
  userTab: UserTab;
  setUserTab: (tab: UserTab) => void;
  adminTab: AdminTab;
  setAdminTab: (tab: AdminTab) => void;
  children: React.ReactNode;
}

const SIDEBAR_STORAGE_KEY = 'undian-pacu-sidebar-open';

const USER_NAV_ITEMS: { id: UserTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'events', label: 'Iven Pacu', icon: Trophy },
  { id: 'jalur', label: 'Profil Jalur & Poin', icon: Award },
  { id: 'head2head', label: 'Head to Head', icon: Swords },
  { id: 'announcements', label: 'Pengumuman', icon: Bell },
  { id: 'profile', label: 'Atur Profil', icon: UserCircle2 },
];

const ADMIN_NAV_ITEMS: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Ikhtisar', icon: LayoutDashboard },
  { id: 'events', label: 'Iven & Bagan', icon: Trophy },
  { id: 'jalur', label: 'Kelola Jalur', icon: Award },
  { id: 'head2head', label: 'Head to Head', icon: Swords },
  { id: 'users', label: 'Kelola Pengguna (ACC)', icon: Users },
  { id: 'announcements', label: 'Pengumuman', icon: Bell },
  { id: 'appearance', label: 'Tampilan Login', icon: LayoutTemplate },
  { id: 'audit', label: 'Log Aktivitas', icon: History },
];

export function AppShell({
  isAdminView,
  userTab,
  setUserTab,
  adminTab,
  setAdminTab,
  children,
}: AppShellProps) {
  const { user, profile, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopMenuOpen, setDesktopMenuOpen] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(desktopMenuOpen));
    } catch {
      // Ignore storage failures
    }
  }, [desktopMenuOpen]);

  const currentNavLabel = isAdminView
    ? ADMIN_NAV_ITEMS.find((i) => i.id === adminTab)?.label || 'Ikhtisar'
    : USER_NAV_ITEMS.find((i) => i.id === userTab)?.label || 'Iven Pacu';

  const displayName = profile?.displayName || user?.displayName || 'Pengguna';
  const email = profile?.email || user?.email || '';
  const isSuspended = profile?.status === 'suspended';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#100C0C] border-r border-stone-200 dark:border-[#2A1D1D]">
      <div className="h-0.5 bg-gradient-to-r from-red-700 via-amber-400 to-red-700" />
      <div className="px-5 h-16 flex items-center justify-between border-b border-stone-200 dark:border-[#2A1D1D]">
        <span className="font-display text-lg font-bold tracking-tight text-red-700 dark:text-amber-300 whitespace-nowrap">
          Undian Pacu
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Tutup menu navigasi"
          className="lg:hidden p-2 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded-md cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => setDesktopMenuOpen(false)}
          aria-label="Tutup menu samping"
          title="Tutup menu"
          className="hidden lg:inline-flex p-1.5 text-stone-500 hover:text-red-700 hover:bg-stone-100 dark:text-stone-400 dark:hover:text-amber-300 dark:hover:bg-[#1B1414] rounded-md transition-colors cursor-pointer"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      {/* Nav Links */}
      <nav className="flex-1 px-3 py-5 space-y-1.5 overflow-y-auto">
        {isAdminView
          ? ADMIN_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = adminTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setAdminTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-red-50 text-red-800 border border-red-200 dark:bg-gradient-to-r dark:from-red-900/60 dark:to-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
                      : 'text-stone-700 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-300 dark:hover:bg-[#1B1414] dark:hover:text-stone-100 border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active
                        ? 'text-red-700 dark:text-amber-400'
                        : 'text-stone-500 dark:text-stone-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })
          : USER_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = userTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setUserTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-red-50 text-red-800 border border-red-200 dark:bg-gradient-to-r dark:from-red-900/60 dark:to-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
                      : 'text-stone-700 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-300 dark:hover:bg-[#1B1414] dark:hover:text-stone-100 border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active
                        ? 'text-red-700 dark:text-amber-400'
                        : 'text-stone-500 dark:text-stone-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
      </nav>

      {/* Account Footer */}
      <div className="p-4 border-t border-stone-200 dark:border-[#2A1D1D] bg-[#FAF7F4] dark:bg-[#0D0A0A]">
        <div className="flex items-center gap-3 mb-3">
          {profile?.photoURL ? (
            <img
              src={profile.photoURL}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg object-cover border border-amber-500/40 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-red-700 to-red-900 dark:from-red-800 dark:to-red-950 border border-amber-400/50 flex items-center justify-center text-amber-200 dark:text-amber-300 font-semibold text-sm shrink-0">
              {displayName.charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-stone-900 dark:text-stone-100 truncate">{displayName}</p>
            <p className="text-xs text-stone-600 dark:text-stone-400 truncate">{email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-stone-700 bg-white hover:bg-red-50 hover:text-red-700 border border-stone-300 dark:text-stone-200 dark:bg-[#1B1414] dark:hover:bg-red-950/70 dark:hover:text-amber-200 dark:border-[#2D2020] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0 text-red-600 dark:text-red-400" />
          <span>Keluar Akun</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAF7F4] text-stone-900 dark:bg-[#0B0909] dark:text-stone-100 flex">
      {/* Desktop Sidebar */}
      {desktopMenuOpen && (
        <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
          {sidebarContent}
        </aside>
      )}

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 dark:bg-black/75"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-white/95 dark:bg-[#100C0C]/95 backdrop-blur-sm border-b border-stone-200 dark:border-[#2A1D1D]">
          <div
            className={`h-0.5 bg-gradient-to-r from-red-700 via-amber-400 to-red-700 ${
              desktopMenuOpen ? 'lg:hidden' : ''
            }`}
          />
          <div className="h-16 px-4 sm:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                aria-expanded={mobileMenuOpen}
                aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
                className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-2 -ml-1 text-xs font-medium text-stone-700 hover:text-red-700 hover:bg-stone-100 border border-stone-200 dark:text-stone-200 dark:hover:text-amber-300 dark:hover:bg-[#1B1414] dark:border-[#2A1D1D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {mobileMenuOpen ? <X className="w-4 h-4 shrink-0" /> : <Menu className="w-4 h-4 shrink-0" />}
                <span>Menu</span>
              </button>

              <button
                type="button"
                onClick={() => setDesktopMenuOpen((prev) => !prev)}
                aria-expanded={desktopMenuOpen}
                aria-label={desktopMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
                title={desktopMenuOpen ? 'Tutup menu' : 'Buka menu'}
                className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:text-red-700 hover:bg-stone-100 border border-stone-200 dark:text-stone-200 dark:hover:text-amber-300 dark:hover:bg-[#1B1414] dark:border-[#2A1D1D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {desktopMenuOpen ? (
                  <PanelLeftClose className="w-4 h-4 shrink-0" />
                ) : (
                  <PanelLeftOpen className="w-4 h-4 shrink-0" />
                )}
                <span>{desktopMenuOpen ? 'Tutup Menu' : 'Buka Menu'}</span>
              </button>

              <div className="flex items-center gap-2 text-sm text-stone-500 dark:text-stone-400 min-w-0 truncate">
                <span className="hidden sm:inline text-stone-600 dark:text-stone-400">Undian Pacu</span>
                <span className="hidden sm:inline text-stone-300 dark:text-stone-700">/</span>
                <span className="hidden sm:inline text-stone-600 dark:text-stone-400">
                  {isAdminView ? 'Panel Admin' : 'Portal Pengguna'}
                </span>
                <span className="hidden sm:inline text-stone-300 dark:text-stone-700">/</span>
                <span className="font-semibold text-red-700 dark:text-amber-300 truncate">{currentNavLabel}</span>
              </div>
            </div>

            <div className="flex items-center gap-3 sm:gap-4 shrink-0">
              <ThemeToggleButton />
              <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-stone-700 dark:text-stone-200 whitespace-nowrap">
                {isAdminView ? (
                  <>
                    <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>Peran: Administrator</span>
                  </>
                ) : (
                  <>
                    <UserCheck className="w-4 h-4 text-red-700 dark:text-red-400 shrink-0" />
                    <span>Peran: Pengguna</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {isSuspended && (
            <div className="bg-red-50 border border-red-200 dark:bg-red-950/60 dark:border-red-800/70 rounded-xl p-4 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-red-900 dark:text-red-200">Akun Sedang Ditangguhkan</p>
                <p className="mt-1 text-sm text-red-800 dark:text-red-200/80">
                  Administrator telah menangguhkan akun ini. Hubungi Administrator untuk mengaktifkan
                  kembali akses Anda.
                </p>
              </div>
            </div>
          )}

          {children}
        </main>
      </div>
    </div>
  );
}
