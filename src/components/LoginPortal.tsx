import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  GitBranch,
  KeyRound,
  Lock,
  Menu,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { fetchPublicLandingConfig } from '../lib/apiService';
import DEFAULT_HERO_IMAGE_PATH from '../assets/images/pacu_hero_crimson_gold_1796619009897.jpg';
import { DEFAULT_LANDING_CONFIG, LandingConfig } from '../types/models';
import { resolveMediaSrc } from './SafeMediaImage';
import { ThemeToggleButton } from './ThemeToggleButton';

interface LoginPortalProps {
  onBackToPortal?: () => void;
}

export function LoginPortal({ onBackToPortal }: LoginPortalProps) {
  const {
    signInWithGoogle,
    signInWithPassword,
    registerWithPassword,
    googleSignInEnabled,
    signingIn,
    authError,
    authNotice,
    clearNotice,
    publicPortal,
  } = useAuth();

  const [landingConfig, setLandingConfig] = useState<LandingConfig>(
    publicPortal?.landingConfig || DEFAULT_LANDING_CONFIG
  );
  const [imgFailed, setImgFailed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const headerRef = useRef<HTMLElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetchPublicLandingConfig()
      .then((res) => {
        if (!cancelled && res.landingConfig) {
          setLandingConfig(res.landingConfig);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setImgFailed(false);
  }, [landingConfig.heroImageUrl]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    const handleResize = () => {
      if (window.innerWidth >= 768) {
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [mobileMenuOpen]);

  const displayedPhotoUrl =
    resolveMediaSrc(landingConfig.heroImageUrl) || DEFAULT_HERO_IMAGE_PATH;

  const handleGoogleSignIn = () => {
    setLocalError(null);
    clearNotice();
    void signInWithGoogle();
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearNotice();

    const cleanName = displayNameInput.trim().replace(/\s+/g, ' ');
    if (cleanName.length < 2) {
      setLocalError('Nama pengguna minimal 2 karakter.');
      return;
    }
    if (passwordInput.length < 4) {
      setLocalError('Kata sandi minimal 4 karakter.');
      return;
    }

    if (authTab === 'register') {
      const cleanPhone = phoneInput.trim().replace(/\s+/g, ' ');
      const digitsOnly = cleanPhone.replace(/\D/g, '');
      if (digitsOnly.length < 8 || !/^[0-9+\-\s()]{8,24}$/.test(cleanPhone)) {
        setLocalError('Nomor HP wajib diisi dengan benar (minimal 8 angka).');
        return;
      }
      void registerWithPassword(cleanName, passwordInput, cleanPhone);
    } else {
      void signInWithPassword(cleanName, passwordInput);
    }
  };

  const scrollToSection = (sectionId: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const focusLoginForm = () => {
    setMobileMenuOpen(false);
    const el = document.getElementById('masuk-akun');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    setTimeout(() => nameInputRef.current?.focus(), 200);
  };

  const displayedError = localError || authError;

  return (
    <div className="min-h-screen bg-[var(--theme-page-bg)] text-slate-900 dark:bg-[var(--theme-dark-page-bg)] dark:text-slate-100 flex flex-col">
      <header
        ref={headerRef}
        className="sticky top-0 z-30 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800"
      >
        <div className="h-1 bg-theme-stripe" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-6">
          <a
            href="#beranda"
            className="font-display text-base sm:text-lg font-extrabold tracking-tight text-theme-primary min-w-0 truncate"
          >
            {landingConfig.brandTitle}
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-700 dark:text-slate-300 shrink-0">
            <a href="#beranda" className="hover:text-theme-primary transition-colors">
              Ringkasan
            </a>
            {landingConfig.showFeatureCards && (
              <>
                <a href="#fitur-iven" className="hover:text-theme-primary transition-colors">
                  Iven &amp; Bagan
                </a>
                <a href="#fitur-jalur" className="hover:text-theme-primary transition-colors">
                  Profil Jalur
                </a>
                <a href="#fitur-acc" className="hover:text-theme-primary transition-colors">
                  Komunitas
                </a>
              </>
            )}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {onBackToPortal && (
              <button
                type="button"
                onClick={onBackToPortal}
                aria-label="Kembali ke Portal"
                className="inline-flex items-center justify-center gap-1.5 min-w-[40px] min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                <span className="hidden sm:inline">Kembali ke Portal</span>
              </button>
            )}
            <ThemeToggleButton compact />
            <button
              type="button"
              onClick={focusLoginForm}
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-theme-primary transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Masuk Akun
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              aria-expanded={mobileMenuOpen}
              aria-controls="login-mobile-menu"
              className="md:hidden min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
        {mobileMenuOpen && (
          <nav
            id="login-mobile-menu"
            aria-label="Navigasi Mobile"
            className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] px-4 py-3 flex flex-col gap-1 text-sm font-medium shadow-xl max-h-[calc(100dvh-4.25rem)] overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => scrollToSection('beranda')}
              className="w-full min-h-[44px] px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Ringkasan
            </button>
            {landingConfig.showFeatureCards && (
              <>
                <button
                  type="button"
                  onClick={() => scrollToSection('fitur-iven')}
                  className="w-full min-h-[44px] px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Iven &amp; Bagan
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('fitur-jalur')}
                  className="w-full min-h-[44px] px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Profil Jalur
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('fitur-acc')}
                  className="w-full min-h-[44px] px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Komunitas
                </button>
              </>
            )}
            {onBackToPortal && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onBackToPortal();
                }}
                className="w-full min-h-[44px] px-3 py-2 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Kembali ke Portal</span>
              </button>
            )}
            <button
              type="button"
              onClick={focusLoginForm}
              className="mt-1 min-h-[44px] inline-flex items-center justify-center px-4 py-2.5 text-sm font-semibold bg-theme-primary rounded-lg cursor-pointer"
            >
              Masuk / Daftar Akun
            </button>
          </nav>
        )}
      </header>

      <main className="flex-1">
        <section id="beranda" className="max-w-7xl mx-auto px-4 sm:px-6 py-8 lg:py-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div
              id="masuk-akun"
              className="lg:col-span-6 flex flex-col justify-between bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 lg:p-10"
            >
              <div>
                {landingConfig.heroKicker && (
                  <p className="text-xs font-semibold text-theme-accent">
                    {landingConfig.heroKicker}
                  </p>
                )}
                <h1 className="mt-2 font-display text-2xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight text-balance">
                  {landingConfig.heroTitle}
                </h1>
                {landingConfig.heroDescription && (
                  <p className="mt-2.5 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                    {landingConfig.heroDescription}
                  </p>
                )}

                <div className="mt-6 space-y-4">
                  {/* Segmented Tab: Masuk vs Daftar Akun */}
                  <div
                    role="tablist"
                    aria-label="Pilih mode autentikasi"
                    className="grid grid-cols-2 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={authTab === 'login'}
                      onClick={() => {
                        setAuthTab('login');
                        setLocalError(null);
                        clearNotice();
                      }}
                      className={`min-h-[40px] flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                        authTab === 'login'
                          ? 'bg-white dark:bg-slate-800 text-theme-primary shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <KeyRound className="w-3.5 h-3.5 shrink-0" />
                      <span>Masuk</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={authTab === 'register'}
                      onClick={() => {
                        setAuthTab('register');
                        setLocalError(null);
                        clearNotice();
                      }}
                      className={`min-h-[40px] flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                        authTab === 'register'
                          ? 'bg-white dark:bg-slate-800 text-theme-primary shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <UserPlus className="w-3.5 h-3.5 shrink-0" />
                      <span>Daftar Baru</span>
                    </button>
                  </div>

                  {/* Primary Login/Register Form: Name & Password Only */}
                  <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
                    <div>
                      <label
                        htmlFor="login-display-name"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Nama Pengguna
                      </label>
                      <input
                        ref={nameInputRef}
                        id="login-display-name"
                        type="text"
                        required
                        minLength={2}
                        maxLength={80}
                        autoComplete="username"
                        value={displayNameInput}
                        onChange={(e) => setDisplayNameInput(e.target.value)}
                        placeholder={
                          authTab === 'register'
                            ? 'Contoh: Budi Kuantan'
                            : 'Masukkan nama akun Anda'
                        }
                        className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                      />
                    </div>

                    {authTab === 'register' && (
                      <div>
                        <label
                          htmlFor="login-phone"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                        >
                          Nomor HP / WhatsApp
                        </label>
                        <input
                          id="login-phone"
                          type="tel"
                          required
                          minLength={8}
                          maxLength={24}
                          autoComplete="tel"
                          value={phoneInput}
                          onChange={(e) => setPhoneInput(e.target.value)}
                          placeholder="Contoh: 081234567890"
                          className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                        />
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="login-password"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Kata Sandi
                      </label>
                      <div className="relative">
                        <input
                          id="login-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={4}
                          maxLength={128}
                          autoComplete={authTab === 'register' ? 'new-password' : 'current-password'}
                          value={passwordInput}
                          onChange={(e) => setPasswordInput(e.target.value)}
                          placeholder="Minimal 4 karakter"
                          className="w-full min-h-[44px] pl-3.5 pr-11 py-2.5 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                          className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={signingIn}
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold rounded-lg bg-theme-primary disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      <span>
                        {signingIn
                          ? 'Memproses...'
                          : authTab === 'register'
                          ? 'Daftar Akun Baru'
                          : 'Masuk dengan Nama & Sandi'}
                      </span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </button>

                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      {authTab === 'register'
                        ? 'Cukup isi Nama, Nomor HP, dan Kata Sandi tanpa perlu email atau akun Google. Akun baru langsung aktif dan menunggu ACC Admin untuk fitur penuh.'
                        : 'Masuk langsung memakai Nama dan Kata Sandi yang telah dibuat tanpa perlu akun Google.'}
                    </p>
                  </form>

                  {/* Optional Google Sign-In Alternative (shown only when Firebase Auth is active) */}
                  {googleSignInEnabled && (
                    <>
                      <div className="relative py-1 flex items-center">
                        <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
                        <span className="px-3 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          atau opsi lain
                        </span>
                        <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
                      </div>

                      <button
                        type="button"
                        onClick={handleGoogleSignIn}
                        disabled={signingIn}
                        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="currentColor"
                            d="M21.35 11.1h-9.17v2.98h5.33c-.23 1.47-1.69 4.31-5.33 4.31-3.21 0-5.83-2.66-5.83-5.94s2.62-5.94 5.83-5.94c1.83 0 3.05.78 3.75 1.45l2.55-2.46C16.84 3.97 14.71 3 12.18 3 7.2 3 3.18 7.03 3.18 12s4.02 9 9 9c5.19 0 8.64-3.65 8.64-8.79 0-.59-.06-1.05-.15-1.11z"
                          />
                        </svg>
                        <span>Masuk dengan Akun Google</span>
                      </button>
                    </>
                  )}
                </div>

                {displayedError && (
                  <div
                    role="alert"
                    className="mt-4 p-3.5 bg-red-50 border border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-800/70 rounded-lg text-xs dark:text-red-200 leading-relaxed"
                  >
                    {displayedError}
                  </div>
                )}

                {authNotice && (
                  <div
                    role="status"
                    className="mt-4 p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-700/60 rounded-lg text-xs dark:text-emerald-200 leading-relaxed"
                  >
                    {authNotice}
                  </div>
                )}
              </div>

              <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                <span>Tanpa Google · Nama, Sandi &amp; No. HP</span>
                <span className="text-theme-accent font-medium">Pembaruan hasil real-time</span>
              </div>
            </div>

            <div className="lg:col-span-6 relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 min-h-[300px] lg:min-h-full">
              {!imgFailed ? (
                <img
                  src={displayedPhotoUrl}
                  alt={landingConfig.heroImageAlt || landingConfig.heroTitle}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-theme-hero flex flex-col items-center justify-center p-8 text-amber-200">
                  <Building2 className="w-12 h-12 text-amber-400 mb-3" />
                  <p className="font-display text-lg font-semibold">{landingConfig.brandTitle}</p>
                </div>
              )}
              {landingConfig.showPhotoOverlay && (
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/15 flex flex-col justify-end p-8">
                  {landingConfig.heroOverlayKicker && (
                    <p className="text-xs font-semibold text-amber-300">
                      {landingConfig.heroOverlayKicker}
                    </p>
                  )}
                  {landingConfig.heroOverlayText && (
                    <p className="mt-2 font-display text-xl font-semibold text-white max-w-md">
                      {landingConfig.heroOverlayText}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        {landingConfig.showFeatureCards && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-16">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div id="fitur-iven" className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-7">
                <div className="w-9 h-9 rounded-lg bg-theme-soft border text-theme-primary flex items-center justify-center">
                  <GitBranch className="w-4 h-4" />
                </div>
                <h2 className="mt-5 font-display text-lg font-semibold text-slate-900 dark:text-white">
                  {landingConfig.card1Title}
                </h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {landingConfig.card1Description}
                </p>
              </div>

              <div id="fitur-jalur" className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-7">
                <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 dark:bg-amber-950/60 dark:border-amber-700/50 dark:text-amber-300 flex items-center justify-center">
                  <Award className="w-4 h-4" />
                </div>
                <h2 className="mt-5 font-display text-lg font-semibold text-slate-900 dark:text-white">
                  {landingConfig.card2Title}
                </h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {landingConfig.card2Description}
                </p>
              </div>

              <div id="fitur-acc" className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-7">
                <div className="w-9 h-9 rounded-lg bg-theme-soft border text-theme-primary flex items-center justify-center">
                  <Lock className="w-4 h-4" />
                </div>
                <h2 className="mt-5 font-display text-lg font-semibold text-slate-900 dark:text-white">
                  {landingConfig.card3Title}
                </h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {landingConfig.card3Description}
                </p>
                <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>{googleSignInEnabled ? 'Login Nama & Sandi atau Google' : 'Login Nama, No. HP & Sandi'}</span>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-600 dark:text-slate-400">
          <span>{landingConfig.footerLeftText}</span>
          <span className="text-theme-accent font-medium">{landingConfig.footerRightText}</span>
        </div>
      </footer>
    </div>
  );
}
