import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  BarChart3,
  Bell,
  BellRing,
  Calendar,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Database,
  Flame,
  Gift,
  History,
  Home,
  LayoutDashboard,
  LayoutTemplate,
  LogIn,
  LogOut,
  Menu,
  MessageSquarePlus,
  Newspaper,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  Search,
  ShieldCheck,
  Star,
  Swords,
  Trophy,
  UserCheck,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useFavorites } from '../context/FavoritesContext';
import { DEFAULT_PORTAL_SETTINGS } from '../types/models';
import { JalurName } from './JalurName';
import { SponsorBanner } from './SponsorBanner';
import { ThemeToggleButton } from './ThemeToggleButton';

export type UserTab =
  | 'beranda'
  | 'events'
  | 'live'
  | 'jalur'
  | 'poin'
  | 'head2head'
  | 'halloffame'
  | 'media'
  | 'community'
  | 'saran'
  | 'profile';

export type AdminTab =
  | 'overview'
  | 'events'
  | 'jalur'
  | 'head2head'
  | 'users'
  | 'community_inbox'
  | 'announcements'
  | 'appearance'
  | 'database'
  | 'audit';

interface AppShellProps {
  isAdminView: boolean;
  userTab: UserTab;
  setUserTab: (tab: UserTab) => void;
  adminTab: AdminTab;
  setAdminTab: (tab: AdminTab) => void;
  onOpenJalurProfile?: (jalurId: string) => void;
  onOpenEvent?: (eventId: string, roundNumber?: number, matchId?: string) => void;
  onOpenLogin?: () => void;
  onSwitchToAdmin?: () => void;
  onSwitchToPublic?: () => void;
  children: React.ReactNode;
}

const SIDEBAR_STORAGE_KEY = 'undian-pacu-sidebar-open';

const ADMIN_NAV_ITEMS: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Ikhtisar', icon: LayoutDashboard },
  { id: 'events', label: 'Iven, Undian & Juara', icon: Trophy },
  { id: 'jalur', label: 'Jalur, Tukang & Galeri', icon: Award },
  { id: 'head2head', label: 'Head to Head', icon: Swords },
  { id: 'users', label: 'Kelola Pengguna (ACC)', icon: Users },
  { id: 'community_inbox', label: 'Artikel & Kotak Saran', icon: MessageSquarePlus },
  { id: 'announcements', label: 'Pengumuman', icon: Bell },
  { id: 'appearance', label: 'Tema, Sponsor & Beranda', icon: LayoutTemplate },
  { id: 'database', label: 'Database Sheet & Backup', icon: Database },
  { id: 'audit', label: 'Log Aktivitas', icon: History },
];

export function AppShell({
  isAdminView,
  userTab,
  setUserTab,
  adminTab,
  setAdminTab,
  onOpenJalurProfile,
  onOpenEvent,
  onOpenLogin,
  onSwitchToAdmin,
  onSwitchToPublic,
  children,
}: AppShellProps) {
  const { user, profile, isAdmin, isApproved, publicPortal, logout } = useAuth();
  const {
    favoriteIds,
    toggleFavorite,
    notifications: favNotifications,
    unreadCount: favUnreadCount,
    readIds: favReadIds,
    markRead: markFavRead,
    markAllRead: markAllFavRead,
    browserAlertsSupported,
    browserAlertsEnabled,
    browserPermission,
    toggleBrowserAlerts,
  } = useFavorites();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<'kompetisi' | 'datacenter' | 'media' | 'favorites' | null>(null);
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const [desktopMenuOpen, setDesktopMenuOpen] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [manualMenuCollapsed, setManualMenuCollapsed] = useState(false);
  const [scrollMenuHidden, setScrollMenuHidden] = useState(false);
  const [menuOverflowClip, setMenuOverflowClip] = useState(false);
  const lastScrollYRef = useRef(0);

  const isNavCollapsed =
    manualMenuCollapsed ||
    (!openDropdown && !searchFocused && !mobileMenuOpen && scrollMenuHidden);

  useEffect(() => {
    if (isAdminView) {
      setScrollMenuHidden(false);
      return;
    }
    lastScrollYRef.current = window.scrollY;
    const handleScroll = () => {
      const y = window.scrollY;
      const delta = y - lastScrollYRef.current;
      if (y < 70) {
        setScrollMenuHidden(false);
      } else if (delta > 18 && y > 160 && !openDropdown && !searchFocused && !mobileMenuOpen) {
        setScrollMenuHidden(true);
      } else if (delta < -14) {
        setScrollMenuHidden(false);
      }
      lastScrollYRef.current = y;
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isAdminView, openDropdown, searchFocused, mobileMenuOpen]);

  useEffect(() => {
    if (isNavCollapsed) {
      setMenuOverflowClip(true);
      return;
    }
    setMenuOverflowClip(true);
    const timer = window.setTimeout(() => setMenuOverflowClip(false), 300);
    return () => window.clearTimeout(timer);
  }, [isNavCollapsed]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(desktopMenuOpen));
    } catch {
      // Ignore storage failures
    }
  }, [desktopMenuOpen]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [isAdminView]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    const handleResize = () => {
      if (window.innerWidth >= 1024) {
        setMobileMenuOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [mobileMenuOpen]);

  const navigateUserTab = (tab: UserTab) => {
    setUserTab(tab);
    setOpenDropdown(null);
    setSearchFocused(false);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const searchResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return { jalur: [], events: [] };
    const jList = (publicPortal?.jalur || [])
      .filter(
        (j) =>
          j.namaJalur.toLowerCase().includes(q) ||
          j.desaAsal.toLowerCase().includes(q) ||
          j.kabupatenAsal.toLowerCase().includes(q)
      )
      .slice(0, 5);
    const eList = (publicPortal?.events || [])
      .filter((e) => e.namaIven.toLowerCase().includes(q) || e.lokasi.toLowerCase().includes(q))
      .slice(0, 3);
    return { jalur: jList, events: eList };
  }, [globalQuery, publicPortal]);

  const favoriteJalurList = useMemo(() => {
    if (favoriteIds.length === 0) return [];
    const map = new Map((publicPortal?.jalur || []).map((j) => [j.id, j]));
    return favoriteIds.map((id) => map.get(id)).filter((j): j is NonNullable<typeof j> => Boolean(j));
  }, [favoriteIds, publicPortal?.jalur]);

  const currentAdminNavLabel =
    ADMIN_NAV_ITEMS.find((i) => i.id === adminTab)?.label || 'Ikhtisar';

  const displayName = profile?.displayName || user?.displayName || 'Pengguna';
  const email = profile?.email || user?.email || '';
  const isSuspended = profile?.status === 'suspended';
  const brandTitle = publicPortal?.landingConfig?.brandTitle || 'Undian Pacu';
  const navCopy = publicPortal?.portalSettings || DEFAULT_PORTAL_SETTINGS;

  if (!isAdminView) {
    // --- SPORTS DATA PORTAL TOP NAVBAR + SPONSOR SLOT ---
    return (
      <div className="min-h-screen bg-[var(--theme-page-bg)] text-slate-900 dark:bg-[var(--theme-dark-page-bg)] dark:text-slate-100 flex flex-col">
        {/* Top Accent Stripe */}
        <div className="h-1 bg-theme-stripe w-full shrink-0" />

        {/* Toggleable Sponsor Slot at Top of Web (#7) */}
        <SponsorBanner sponsorConfig={publicPortal?.sponsorConfig} />

        {/* Main Sports Portal Navbar (Judul tetap, Menu bisa terlipat ke atas) */}
        <header
          ref={dropdownRef}
          className="sticky top-0 z-30 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 shadow-xs"
        >
          <div className="max-w-7xl mx-auto px-3 sm:px-6">
            {/* Top Row: Mobile Drawer Trigger + Full Brand Title + Search & Actions */}
            <div className="min-h-16 py-2 flex items-center justify-between gap-3 sm:gap-4">
              {/* Left: Mobile Drawer Trigger + Brand Logo */}
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 lg:shrink-0">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen((p) => !p)}
                  aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
                  aria-expanded={mobileMenuOpen}
                  aria-controls="mobile-portal-drawer"
                  className="lg:hidden min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200 dark:active:bg-slate-700 shrink-0 cursor-pointer"
                >
                  {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                </button>

                <button
                  type="button"
                  onClick={() => navigateUserTab('beranda')}
                  className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                >
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-theme-primary flex items-center justify-center shadow-xs shrink-0">
                    <Trophy className="w-4 h-4 text-amber-300" />
                  </div>
                  <span className="font-display text-base sm:text-lg lg:text-xl font-extrabold tracking-tight text-theme-primary leading-snug max-sm:truncate lg:whitespace-nowrap">
                    {brandTitle}
                  </span>
                </button>
              </div>

              {/* Right: Global Search, Quick CTA 'Tebak Pemenang', Theme Toggle, Login/Profile */}
              <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                {/* Global Search */}
                <div className="relative hidden md:block w-52 lg:w-64 xl:w-72">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={globalQuery}
                    onFocus={() => setSearchFocused(true)}
                    onChange={(e) => {
                      setGlobalQuery(e.target.value);
                      setSearchFocused(true);
                    }}
                    placeholder="Cari jalur atau iven..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                  />
                  {searchFocused && globalQuery.trim().length > 0 && (
                    <div className="absolute right-0 mt-1.5 w-80 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-2 z-50 space-y-2">
                      {searchResults.jalur.length === 0 && searchResults.events.length === 0 ? (
                        <p className="text-xs text-slate-500 px-2 py-1.5">Tidak ditemukan hasil.</p>
                      ) : (
                        <>
                          {searchResults.jalur.length > 0 && (
                            <div>
                              <p className="px-2 text-[10px] font-bold uppercase text-slate-400 mb-1">
                                Jalur
                              </p>
                              {searchResults.jalur.map((j) => (
                                <button
                                  key={j.id}
                                  type="button"
                                  onClick={() => {
                                    setGlobalQuery('');
                                    setSearchFocused(false);
                                    onOpenJalurProfile?.(j.id);
                                  }}
                                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                                >
                                  <span className="font-semibold leading-snug">
                                    <JalurName name={j.namaJalur} />
                                  </span>
                                  <span className="text-[11px] text-slate-500 shrink-0">{j.desaAsal}</span>
                                </button>
                              ))}
                            </div>
                          )}
                          {searchResults.events.length > 0 && (
                            <div>
                              <p className="px-2 text-[10px] font-bold uppercase text-slate-400 mb-1">
                                Iven Pacu
                              </p>
                              {searchResults.events.map((ev) => (
                                <button
                                  key={ev.id}
                                  type="button"
                                  onClick={() => {
                                    setGlobalQuery('');
                                    setSearchFocused(false);
                                    onOpenEvent?.(ev.id);
                                  }}
                                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                                >
                                  <span className="font-semibold leading-snug">{ev.namaIven}</span>
                                  <span className="text-[11px] text-theme-accent shrink-0">{ev.status}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Quick CTA 'Tebak Pemenang' */}
                <button
                  type="button"
                  onClick={() => setUserTab('community')}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Flame className="w-3.5 h-3.5 shrink-0" />
                  <span>{navCopy.navTebakCtaLabel || 'Tebak Pemenang'}</span>
                </button>

                <ThemeToggleButton compact />

                {/* Notifikasi Jalur Favorit */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenDropdown((p) => (p === 'favorites' ? null : 'favorites'))}
                    aria-label={`Notifikasi Jalur Favorit (${favUnreadCount} belum dibaca)`}
                    title="Notifikasi & Daftar Jalur Favorit"
                    className={`relative inline-flex items-center justify-center min-w-[36px] min-h-[36px] px-2 rounded-lg border transition-colors cursor-pointer ${
                      openDropdown === 'favorites'
                        ? 'border-amber-500 bg-theme-soft text-theme-primary'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Bell className={`w-4 h-4 ${favUnreadCount > 0 ? 'text-amber-500' : ''}`} />
                    {favUnreadCount > 0 && (
                      <span className="ml-1 font-mono text-[10px] font-extrabold text-red-600 dark:text-amber-300 tabular-nums">
                        {favUnreadCount > 9 ? '9+' : favUnreadCount}
                      </span>
                    )}
                  </button>

                  {openDropdown === 'favorites' && (
                    <div className="fixed sm:absolute inset-x-3 sm:inset-x-auto sm:right-0 top-[72px] sm:top-auto sm:mt-2 sm:w-96 rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 shadow-2xl z-50 overflow-hidden">
                      <div className="h-1 bg-theme-stripe" />
                      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
                            <span>Notifikasi Jalur Favorit</span>
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {favoriteJalurList.length > 0
                              ? `${favoriteJalurList.length} jalur dipantau · ${favUnreadCount} notifikasi baru`
                              : 'Tandai bintang pada jalur untuk menerima info hilir'}
                          </p>
                        </div>
                        {favUnreadCount > 0 && (
                          <button
                            type="button"
                            onClick={markAllFavRead}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
                          >
                            <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Tandai Dibaca</span>
                          </button>
                        )}
                      </div>

                      {browserAlertsSupported && (
                        <div className="px-4 py-2 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]">
                          <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                            <BellRing className="w-3.5 h-3.5 text-theme-accent shrink-0" />
                            <span>
                              {browserPermission === 'denied'
                                ? 'Notifikasi browser diblokir di pengaturan situs'
                                : 'Pengingat Otomatis Browser'}
                            </span>
                          </span>
                          {browserPermission !== 'denied' && (
                            <button
                              type="button"
                              onClick={() => void toggleBrowserAlerts()}
                              className={`px-2.5 py-1 font-semibold rounded border cursor-pointer ${
                                browserAlertsEnabled
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                              }`}
                            >
                              {browserAlertsEnabled ? 'Aktif' : 'Aktifkan'}
                            </button>
                          )}
                        </div>
                      )}

                      <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                        {favNotifications.length === 0 ? (
                          <div className="p-5 text-center space-y-2">
                            <Star className="w-6 h-6 text-slate-300 dark:text-slate-600 mx-auto" />
                            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                              {favoriteJalurList.length === 0
                                ? 'Belum ada jalur favorit. Tekan ikon bintang pada profil jalur, undian, atau direktori jalur.'
                                : 'Belum ada jadwal hilir atau hasil baru untuk jalur favorit Anda.'}
                            </p>
                            {favoriteJalurList.length === 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenDropdown(null);
                                  setUserTab('jalur');
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-theme-primary cursor-pointer"
                              >
                                <Award className="w-3.5 h-3.5" />
                                <span>Jelajahi Jalur</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          favNotifications.map((item) => {
                            const isUnread = !favReadIds.has(item.id);
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  markFavRead(item.id);
                                  setOpenDropdown(null);
                                  onOpenEvent?.(item.eventId, item.roundNumber, item.matchId);
                                }}
                                className={`w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors flex items-start gap-2.5 cursor-pointer ${
                                  isUnread ? 'bg-amber-50/45 dark:bg-amber-950/15' : ''
                                }`}
                              >
                                <span
                                  className={`mt-1 w-2 h-2 rounded-full shrink-0 ${
                                    item.kind === 'racing'
                                      ? 'bg-red-600 animate-racing-lamp'
                                      : item.kind === 'win'
                                      ? 'bg-emerald-500'
                                      : isUnread
                                      ? 'bg-amber-500'
                                      : 'bg-slate-300 dark:bg-slate-700'
                                  }`}
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span
                                      className={`text-[10px] font-bold uppercase tracking-wider ${
                                        item.kind === 'racing'
                                          ? 'text-red-600 dark:text-amber-300'
                                          : item.kind === 'win'
                                          ? 'text-emerald-700 dark:text-emerald-400'
                                          : 'text-theme-primary'
                                      }`}
                                    >
                                      {item.kind === 'racing'
                                        ? 'Sedang Berpacu'
                                        : item.kind === 'win'
                                        ? 'Menang & Lolos'
                                        : 'Jadwal Hilir'}
                                    </span>
                                    <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                                      Hilir #{item.matchOrder}
                                    </span>
                                  </div>
                                  <p className="text-xs font-bold text-slate-900 dark:text-white leading-snug mt-0.5">
                                    {item.title}
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5 truncate">
                                    {item.subtitle}
                                  </p>
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>

                      {favoriteJalurList.length > 0 && (
                        <div className="px-4 py-3 bg-slate-50 dark:bg-slate-900/70 border-t border-slate-200 dark:border-slate-800 space-y-2">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Jalur Favorit Saya ({favoriteJalurList.length})
                          </p>
                          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                            {favoriteJalurList.map((fj) => (
                              <div
                                key={fj.id}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenDropdown(null);
                                    onOpenJalurProfile?.(fj.id);
                                  }}
                                  className="font-semibold text-slate-800 dark:text-slate-100 hover:underline cursor-pointer truncate max-w-[140px]"
                                >
                                  <JalurName name={fj.namaJalur} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleFavorite(fj.id)}
                                  title="Hapus dari favorit"
                                  aria-label={`Hapus ${fj.namaJalur} dari favorit`}
                                  className="text-slate-400 hover:text-red-500 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {isAdmin && onSwitchToAdmin && (
                  <button
                    type="button"
                    onClick={onSwitchToAdmin}
                    title="Buka Panel Admin"
                    className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 whitespace-nowrap cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Admin</span>
                  </button>
                )}

                {profile ? (
                  <button
                    type="button"
                    onClick={() => setUserTab('profile')}
                    className="inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                  >
                    {profile.photoURL ? (
                      <img
                        src={profile.photoURL}
                        alt={displayName}
                        className="w-6 h-6 rounded-full object-cover border border-amber-500/50 shrink-0"
                      />
                    ) : (
                      <div className="w-6 h-6 rounded-full bg-theme-primary flex items-center justify-center text-[11px] font-bold shrink-0">
                        {displayName.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <span className="hidden lg:inline text-xs font-semibold max-w-[160px] truncate">
                      {displayName}
                    </span>
                    {!isApproved && (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-amber-500/20 text-amber-700 dark:text-amber-300">
                        ACC
                      </span>
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenLogin}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-theme-primary transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5 shrink-0" />
                    <span>Masuk</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (isNavCollapsed) {
                      setManualMenuCollapsed(false);
                      setScrollMenuHidden(false);
                    } else {
                      setOpenDropdown(null);
                      setManualMenuCollapsed(true);
                    }
                  }}
                  title={isNavCollapsed ? 'Tampilkan menu navigasi' : 'Lipat menu ke atas'}
                  aria-label={isNavCollapsed ? 'Tampilkan menu navigasi' : 'Lipat menu ke atas'}
                  aria-expanded={!isNavCollapsed}
                  className={`hidden lg:inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isNavCollapsed
                      ? 'border-amber-500/50 bg-theme-soft text-theme-primary'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-theme-primary'
                  }`}
                >
                  {isNavCollapsed ? (
                    <>
                      <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      <span>Menu</span>
                    </>
                  ) : (
                    <>
                      <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden xl:inline">Lipat Menu</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Bottom Row (Desktop Only): Collapsible Navigation Menu Bar */}
            <div
              className={`hidden lg:grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                isNavCollapsed
                  ? 'grid-rows-[0fr] opacity-0 pointer-events-none'
                  : 'grid-rows-[1fr] opacity-100'
              }`}
            >
              <div className={menuOverflowClip ? 'overflow-hidden min-h-0' : 'overflow-visible min-h-0'}>
                <nav
                  aria-label="Navigasi Utama Portal"
                  className="flex items-center gap-1.5 py-1.5 border-t border-slate-100 dark:border-slate-800/80 text-sm font-medium text-slate-700 dark:text-slate-200"
                >
              <button
                type="button"
                onClick={() => {
                  setUserTab('beranda');
                  setOpenDropdown(null);
                }}
                className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  userTab === 'beranda'
                    ? 'bg-theme-soft text-theme-primary font-bold'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {navCopy.navBerandaLabel || 'Beranda'}
              </button>

              {/* Kompetisi Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenDropdown((p) => (p === 'kompetisi' ? null : 'kompetisi'))}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    userTab === 'events' || userTab === 'live'
                      ? 'bg-theme-soft text-theme-primary font-bold'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{navCopy.navKompetisiLabel || 'Kompetisi'}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                {openDropdown === 'kompetisi' && (
                  <div className="absolute left-0 mt-1.5 w-64 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 z-50">
                    <button
                      type="button"
                      onClick={() => {
                        setUserTab('events');
                        setOpenDropdown(null);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Calendar className="w-4 h-4 text-theme-accent shrink-0" />
                      <span className="leading-snug">{navCopy.navEventsLabel || 'Jadwal, Iven & Bagan Undian'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUserTab('live');
                        setOpenDropdown(null);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Radio className="w-4 h-4 text-red-500 shrink-0" />
                      <span className="leading-snug">{navCopy.navLiveLabel || 'Live Center & Timeline'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Data Center Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenDropdown((p) => (p === 'datacenter' ? null : 'datacenter'))}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    userTab === 'jalur' ||
                    userTab === 'poin' ||
                    userTab === 'head2head' ||
                    userTab === 'halloffame'
                      ? 'bg-theme-soft text-theme-primary font-bold'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{navCopy.navDataCenterLabel || 'Data Center'}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                {openDropdown === 'datacenter' && (
                  <div className="absolute left-0 mt-1.5 w-72 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 z-50">
                    <button
                      type="button"
                      onClick={() => {
                        setUserTab('jalur');
                        setOpenDropdown(null);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Award className="w-4 h-4 text-theme-accent shrink-0" />
                      <span className="leading-snug">{navCopy.navJalurLabel || 'Profil Jalur & Daftar Tukang'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUserTab('poin');
                        setOpenDropdown(null);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                    >
                      <BarChart3 className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span className="leading-snug">{navCopy.navPoinLabel || 'Poin Jalur & Klasemen Statistik'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUserTab('head2head');
                        setOpenDropdown(null);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Swords className="w-4 h-4 text-sky-500 shrink-0" />
                      <span className="leading-snug">{navCopy.navH2hLabel || 'Head to Head (H2H)'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUserTab('halloffame');
                        setOpenDropdown(null);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Trophy className="w-4 h-4 text-amber-500 shrink-0" />
                      <span className="leading-snug">{navCopy.navHallOfFameLabel || 'Hall of Fame & Arsip Juara'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Media Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenDropdown((p) => (p === 'media' ? null : 'media'))}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    userTab === 'media'
                      ? 'bg-theme-soft text-theme-primary font-bold'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{navCopy.navMediaLabel || 'Media'}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                {openDropdown === 'media' && (
                  <div className="absolute left-0 mt-1.5 w-64 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 z-50">
                    <button
                      type="button"
                      onClick={() => {
                        setUserTab('media');
                        setOpenDropdown(null);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Newspaper className="w-4 h-4 text-theme-accent shrink-0" />
                      <span className="leading-snug">{navCopy.navMediaSubLabel || 'Artikel, Galeri & Pengumuman'}</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setUserTab('community');
                  setOpenDropdown(null);
                }}
                className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  userTab === 'community'
                    ? 'bg-theme-soft text-theme-primary font-bold'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {navCopy.navCommunityLabel || 'Community'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setUserTab('saran');
                  setOpenDropdown(null);
                }}
                className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  userTab === 'saran'
                    ? 'bg-theme-soft text-theme-primary font-bold'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {navCopy.navSaranLabel || 'Saran'}
              </button>
                </nav>
              </div>
            </div>
          </div>
        </header>

        {/* Mobile Drawer Menu (rendered outside <header> so backdrop-blur never traps fixed positioning) */}
        {mobileMenuOpen && (
          <div
            id="mobile-portal-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Menu Navigasi Portal"
            className="fixed inset-0 h-dvh z-50 lg:hidden flex"
          >
            <div
              className="fixed inset-0 bg-black/65"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="relative w-72 max-w-[85vw] h-full bg-white dark:bg-[#0B1120] border-r border-slate-200 dark:border-slate-800 z-10 flex flex-col shadow-2xl">
              <div className="h-1 bg-theme-stripe shrink-0" />
              <div className="px-4 h-14 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
                <span className="font-display font-bold text-theme-primary truncate pr-2">
                  {brandTitle}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Tutup menu navigasi"
                  className="min-w-[44px] min-h-[44px] -mr-2 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Mobile Search */}
              <div className="p-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={globalQuery}
                    onChange={(e) => setGlobalQuery(e.target.value)}
                    placeholder="Cari jalur / iven..."
                    className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                  />
                </div>
                {globalQuery.trim().length > 0 && (
                  <div className="mt-2 space-y-1 max-h-40 overflow-y-auto overscroll-contain">
                    {searchResults.jalur.length === 0 && searchResults.events.length === 0 ? (
                      <p className="text-xs text-slate-500 px-2 py-1.5">Tidak ditemukan hasil.</p>
                    ) : (
                      <>
                        {searchResults.jalur.map((j) => (
                          <button
                            key={j.id}
                            type="button"
                            onClick={() => {
                              setGlobalQuery('');
                              setSearchFocused(false);
                              setMobileMenuOpen(false);
                              onOpenJalurProfile?.(j.id);
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="w-full text-left px-2.5 py-2 rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-semibold truncate">
                              <JalurName name={j.namaJalur} />
                            </span>
                            <span className="text-theme-accent shrink-0">Jalur</span>
                          </button>
                        ))}
                        {searchResults.events.map((ev) => (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => {
                              setGlobalQuery('');
                              setSearchFocused(false);
                              setMobileMenuOpen(false);
                              onOpenEvent?.(ev.id);
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="w-full text-left px-2.5 py-2 rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="font-semibold truncate">{ev.namaIven}</span>
                            <span className="text-emerald-600 dark:text-emerald-400 shrink-0">Iven</span>
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                )}
              </div>

              <nav className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-1">
                {[
                  { id: 'beranda' as UserTab, label: navCopy.navBerandaLabel || 'Beranda Utama', icon: Home },
                  { id: 'events' as UserTab, label: navCopy.navEventsLabel || 'Iven & Undian Pacu', icon: Trophy },
                  { id: 'live' as UserTab, label: navCopy.navLiveLabel || 'Live Center & Timeline', icon: Radio },
                  { id: 'jalur' as UserTab, label: navCopy.navJalurLabel || 'Profil Jalur & Tukang', icon: Award },
                  { id: 'poin' as UserTab, label: navCopy.navPoinLabel || 'Poin Jalur & Statistik', icon: BarChart3 },
                  { id: 'head2head' as UserTab, label: navCopy.navH2hLabel || 'Head to Head (H2H)', icon: Swords },
                  { id: 'halloffame' as UserTab, label: navCopy.navHallOfFameLabel || 'Hall of Fame & Arsip', icon: History },
                  { id: 'media' as UserTab, label: navCopy.navMediaSubLabel || 'Media, Artikel & Info', icon: Newspaper },
                  { id: 'community' as UserTab, label: navCopy.navTebakCtaLabel || 'Tebak Pemenang & Reward', icon: Gift },
                  { id: 'saran' as UserTab, label: navCopy.navSaranLabel || 'Kirim Saran ke Admin', icon: MessageSquarePlus },
                  { id: 'profile' as UserTab, label: navCopy.profilePageTitle || 'Profil Saya', icon: UserCircle2 },
                ].map((item) => {
                  const Icon = item.icon;
                  const active = userTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateUserTab(item.id)}
                      className={`w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg cursor-pointer ${
                        active
                          ? 'bg-theme-soft text-theme-primary font-bold'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </nav>

              <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
                {isAdmin && onSwitchToAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onSwitchToAdmin();
                    }}
                    className="w-full min-h-[40px] py-2 px-3 rounded-lg text-xs font-semibold bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40 cursor-pointer"
                  >
                    Buka Panel Admin
                  </button>
                )}
                {profile ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void logout();
                    }}
                    className="w-full min-h-[40px] flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300 border border-red-200 dark:border-red-800 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Keluar Akun</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenLogin?.();
                    }}
                    className="w-full min-h-[40px] flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold bg-theme-primary cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Masuk / Daftar Akun</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
          {isSuspended && (
            <div className="bg-red-50 border border-red-200 dark:bg-red-950/60 dark:border-red-800/70 rounded-xl p-4 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-red-900 dark:text-red-200">Akun Sedang Ditangguhkan</p>
                <p className="mt-1 text-sm text-red-800 dark:text-red-200/80">
                  Administrator telah menangguhkan akun ini. Hubungi Administrator untuk mengaktifkan kembali akses Anda.
                </p>
              </div>
            </div>
          )}

          {children}
        </main>

        {/* Footer */}
        <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
            <span>{publicPortal?.landingConfig?.footerLeftText || 'Undian Pacu · Portal Resmi Pacu Jalur'}</span>
            <span className="font-medium text-theme-accent">
              {publicPortal?.landingConfig?.footerRightText || 'Data Terverifikasi · Real-Time Match Center'}
            </span>
          </div>
        </footer>
      </div>
    );
  }

  // --- ADMIN PORTAL SIDEBAR SHELL ---
  const adminSidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#0B1120] border-r border-slate-200 dark:border-slate-800">
      <div className="h-1 bg-theme-stripe" />
      <div className="px-5 h-16 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
        <span className="font-display text-lg font-extrabold tracking-tight text-theme-primary whitespace-nowrap">
          Admin Pacu
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Tutup menu navigasi"
          className="lg:hidden min-w-[44px] min-h-[44px] -mr-2 inline-flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-md cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => setDesktopMenuOpen(false)}
          aria-label="Tutup menu samping"
          className="hidden lg:inline-flex p-1.5 text-slate-500 hover:text-theme-primary hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1.5 overflow-y-auto overscroll-contain">
        {ADMIN_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = adminTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setAdminTab(item.id);
                setMobileMenuOpen(false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium text-left rounded-lg transition-colors cursor-pointer ${
                active
                  ? 'bg-theme-soft text-theme-primary border font-semibold'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-slate-100 border border-transparent'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-theme-accent' : 'text-slate-500'}`} />
              <span className="leading-snug">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D19] space-y-2.5">
        <div className="flex items-center gap-3">
          {profile?.photoURL ? (
            <img
              src={profile.photoURL}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg object-cover border border-amber-500/40 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-theme-primary flex items-center justify-center font-semibold text-sm shrink-0">
              {displayName.charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{displayName}</p>
            <p className="text-xs text-slate-600 dark:text-slate-400 truncate">{email}</p>
          </div>
        </div>
        {onSwitchToPublic && (
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onSwitchToPublic();
            }}
            className="w-full min-h-[40px] flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Home className="w-3.5 h-3.5 text-theme-accent" />
            <span>Lihat Portal Publik</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            void logout();
          }}
          className="w-full min-h-[40px] flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-red-700 bg-white hover:bg-red-50 border border-slate-300 dark:text-red-300 dark:bg-slate-900 dark:hover:bg-red-950/50 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          <span>Keluar Akun</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--theme-page-bg)] text-slate-900 dark:bg-[var(--theme-dark-page-bg)] dark:text-slate-100 flex">
      {desktopMenuOpen && (
        <aside className="hidden lg:block w-72 shrink-0 sticky top-0 h-screen">
          {adminSidebarContent}
        </aside>
      )}

      {mobileMenuOpen && (
        <div
          id="mobile-admin-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Menu Navigasi Admin"
          className="fixed inset-0 h-dvh z-50 lg:hidden flex"
        >
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10 shadow-2xl">{adminSidebarContent}</div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800">
          <div className={`h-1 bg-theme-stripe ${desktopMenuOpen ? 'lg:hidden' : ''}`} />
          <div className="h-16 px-3 sm:px-6 flex items-center justify-between gap-3 sm:gap-4">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((p) => !p)}
                aria-label={mobileMenuOpen ? 'Tutup menu admin' : 'Buka menu admin'}
                aria-expanded={mobileMenuOpen}
                aria-controls="mobile-admin-drawer"
                className="lg:hidden min-w-[44px] min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
                <span>Menu</span>
              </button>

              <button
                type="button"
                onClick={() => setDesktopMenuOpen((p) => !p)}
                className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 rounded-lg cursor-pointer"
              >
                {desktopMenuOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
                <span>{desktopMenuOpen ? 'Tutup Menu' : 'Buka Menu'}</span>
              </button>

              <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 min-w-0">
                <span className="hidden sm:inline shrink-0">Panel Admin</span>
                <span className="hidden sm:inline text-slate-300 dark:text-slate-700 shrink-0">/</span>
                <span className="font-semibold text-theme-primary max-sm:truncate sm:leading-snug">{currentAdminNavLabel}</span>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <ThemeToggleButton />
              <div className="hidden sm:flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
                {isAdmin ? (
                  <>
                    <ShieldCheck className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>Administrator</span>
                  </>
                ) : (
                  <>
                    <UserCheck className="w-4 h-4 text-theme-primary shrink-0" />
                    <span>Pengguna</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {children}
        </main>
      </div>
    </div>
  );
}
