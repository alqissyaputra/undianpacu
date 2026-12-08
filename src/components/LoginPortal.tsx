import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  Building2,
  CheckCircle2,
  GitBranch,
  KeyRound,
  Lock,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { fetchPublicLandingConfig, requestUserPasswordReset } from '../lib/apiService';
import { DEFAULT_HERO_IMAGE_PATH, DEFAULT_LANDING_CONFIG, LandingConfig } from '../types/models';
import { resolveMediaSrc } from './SafeMediaImage';
import { ThemeToggleButton } from './ThemeToggleButton';

export function LoginPortal() {
  const {
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    signingIn,
    authError,
    authNotice,
    clearNotice,
  } = useAuth();

  const [landingConfig, setLandingConfig] = useState<LandingConfig>(DEFAULT_LANDING_CONFIG);
  const [emailMode, setEmailMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchPublicLandingConfig()
      .then((res) => {
        if (!cancelled && res.landingConfig) {
          setLandingConfig(res.landingConfig);
        }
      })
      .catch(() => {
        // Keep default landing config on transient error
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setImgFailed(false);
  }, [landingConfig.heroImageUrl]);

  const displayedPhotoUrl =
    resolveMediaSrc(landingConfig.heroImageUrl) || DEFAULT_HERO_IMAGE_PATH;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearNotice();
    setResetMessage(null);
    setResetError(null);

    if (emailMode === 'forgot') {
      setResetBusy(true);
      try {
        const res = await requestUserPasswordReset(email.trim());
        setResetMessage(res.message);
      } catch (err) {
        setResetError(err instanceof Error ? err.message : 'Gagal mengirim permintaan reset sandi.');
      } finally {
        setResetBusy(false);
      }
      return;
    }

    if (emailMode === 'register') {
      void registerWithEmail(fullName, email, password);
    } else {
      void signInWithEmail(email, password);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F4] text-stone-900 dark:bg-[#0B0909] dark:text-stone-100 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#100C0C]/95 backdrop-blur-sm border-b border-stone-200 dark:border-[#2A1D1D]">
        <div className="h-0.5 bg-gradient-to-r from-red-700 via-amber-400 to-red-700" />
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          <a
            href="#beranda"
            className="font-display text-lg font-bold tracking-tight text-red-700 dark:text-amber-300 whitespace-nowrap shrink-0"
          >
            {landingConfig.brandTitle}
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-stone-700 dark:text-stone-300">
            <a
              href="#beranda"
              className="hover:text-red-700 dark:hover:text-amber-300 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Ringkasan
            </a>
            {landingConfig.showFeatureCards && (
              <>
                <a
                  href="#fitur-iven"
                  className="hover:text-red-700 dark:hover:text-amber-300 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                >
                  Iven &amp; Bagan
                </a>
                <a
                  href="#fitur-jalur"
                  className="hover:text-red-700 dark:hover:text-amber-300 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                >
                  Profil Jalur
                </a>
                <a
                  href="#fitur-acc"
                  className="hover:text-red-700 dark:hover:text-amber-300 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                >
                  Verifikasi Akun
                </a>
              </>
            )}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggleButton compact />
            <a
              href="#masuk-akun"
              onClick={() => {
                setEmailMode('login');
                clearNotice();
                setResetMessage(null);
                setResetError(null);
                setMobileMenuOpen(false);
              }}
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Masuk Akun
            </a>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              className="md:hidden inline-flex items-center justify-center p-2 text-stone-700 hover:text-red-700 hover:bg-stone-100 border border-stone-200 dark:text-stone-200 dark:hover:text-amber-300 dark:hover:bg-[#1B1414] dark:border-[#2A1D1D] rounded-lg transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>
        {mobileMenuOpen && (
          <nav className="md:hidden border-t border-stone-200 dark:border-[#2A1D1D] bg-white dark:bg-[#100C0C] px-6 py-3 flex flex-col gap-1.5 text-sm font-medium text-stone-700 dark:text-stone-300">
            <a
              href="#beranda"
              onClick={() => setMobileMenuOpen(false)}
              className="py-2 hover:text-red-700 dark:hover:text-amber-300"
            >
              Ringkasan
            </a>
            {landingConfig.showFeatureCards && (
              <>
                <a
                  href="#fitur-iven"
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-2 hover:text-red-700 dark:hover:text-amber-300"
                >
                  Iven &amp; Bagan
                </a>
                <a
                  href="#fitur-jalur"
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-2 hover:text-red-700 dark:hover:text-amber-300"
                >
                  Profil Jalur
                </a>
                <a
                  href="#fitur-acc"
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-2 hover:text-red-700 dark:hover:text-amber-300"
                >
                  Verifikasi Akun
                </a>
              </>
            )}
            <a
              href="#masuk-akun"
              onClick={() => {
                setEmailMode('login');
                clearNotice();
                setResetMessage(null);
                setResetError(null);
                setMobileMenuOpen(false);
              }}
              className="sm:hidden mt-1 inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 rounded-lg transition-colors"
            >
              Masuk Akun
            </a>
          </nav>
        )}
      </header>

      <main className="flex-1">
        {/* Hero Split */}
        <section id="beranda" className="max-w-7xl mx-auto px-6 py-10 lg:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div
              id="masuk-akun"
              className="lg:col-span-6 flex flex-col justify-between bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-8 lg:p-10"
            >
              <div>
                {landingConfig.heroKicker && (
                  <p className="text-xs font-semibold text-red-700 dark:text-amber-300">
                    {landingConfig.heroKicker}
                  </p>
                )}
                <h1 className="mt-3 font-display text-3xl sm:text-4xl font-bold tracking-tight text-stone-900 dark:text-stone-100 leading-tight text-balance">
                  {landingConfig.heroTitle}
                </h1>
                {landingConfig.heroDescription && (
                  <p className="mt-3 text-sm sm:text-base text-stone-700 dark:text-stone-300 leading-relaxed max-w-xl">
                    {landingConfig.heroDescription}
                  </p>
                )}

                {landingConfig.noticeText.trim() && (
                  <div className="mt-4 p-3.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 dark:bg-amber-950/35 dark:border-amber-500/40 dark:text-amber-200 text-xs leading-relaxed">
                    {landingConfig.noticeText}
                  </div>
                )}

                {/* Google Quick Sign-In */}
                <div className="mt-6">
                  <button
                    type="button"
                    disabled={signingIn || resetBusy}
                    onClick={() => {
                      clearNotice();
                      setResetMessage(null);
                      setResetError(null);
                      void signInWithGoogle();
                    }}
                    className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-stone-800 bg-white hover:bg-stone-50 border border-stone-300 dark:text-stone-100 dark:bg-[#1B1515] dark:hover:bg-[#241B1B] dark:border-[#3A2B2B] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#EA4335"
                        d="M12 10.2v3.9h5.5c-.24 1.25-.96 2.31-2.05 3.02l3.31 2.57c1.93-1.78 3.04-4.4 3.04-7.5 0-.72-.06-1.42-.18-2.09H12z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 22c2.7 0 4.96-.9 6.61-2.43l-3.31-2.57c-.92.62-2.09.99-3.3.99-2.54 0-4.69-1.71-5.46-4.01H3.12v2.65C4.76 19.89 8.12 22 12 22z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M6.54 13.98A5.98 5.98 0 0 1 6.23 12c0-.69.12-1.36.31-1.98V7.37H3.12A9.98 9.98 0 0 0 2 12c0 1.61.39 3.13 1.12 4.63l3.42-2.65z"
                      />
                      <path
                        fill="#4285F4"
                        d="M12 6.01c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.95 3.01 14.7 2 12 2 8.12 2 4.76 4.11 3.12 7.37l3.42 2.65C7.31 7.72 9.46 6.01 12 6.01z"
                      />
                    </svg>
                    <span>{signingIn ? 'Menghubungkan...' : 'Masuk dengan Google'}</span>
                  </button>

                  <div className="relative my-4 flex items-center">
                    <div className="flex-grow border-t border-stone-200 dark:border-[#2A1D1D]" />
                    <span className="mx-3 shrink-0 text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
                      atau gunakan email
                    </span>
                    <div className="flex-grow border-t border-stone-200 dark:border-[#2A1D1D]" />
                  </div>

                  {/* Login / Register Switcher */}
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-stone-100 dark:bg-[#0B0909] rounded-lg border border-stone-200 dark:border-[#2A1D1D]">
                    <button
                      type="button"
                      onClick={() => {
                        setEmailMode('login');
                        clearNotice();
                        setResetMessage(null);
                        setResetError(null);
                      }}
                      className={`px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        emailMode === 'login' || emailMode === 'forgot'
                          ? 'bg-gradient-to-r from-red-800 to-red-700 text-white'
                          : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                      }`}
                    >
                      Masuk Pengguna
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEmailMode('register');
                        clearNotice();
                        setResetMessage(null);
                        setResetError(null);
                      }}
                      className={`px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        emailMode === 'register'
                          ? 'bg-gradient-to-r from-red-800 to-red-700 text-white'
                          : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                      }`}
                    >
                      Daftar Akun Baru
                    </button>
                  </div>

                  <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-3.5">
                    {emailMode === 'register' && (
                      <div>
                        <label htmlFor="regName" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                          Nama Lengkap
                        </label>
                        <input
                          id="regName"
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Nama lengkap Anda"
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none focus:border-red-700 dark:focus:border-amber-400 placeholder:text-stone-500"
                        />
                      </div>
                    )}

                    <div>
                      <label htmlFor="loginEmail" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                        Alamat Email
                      </label>
                      <input
                        id="loginEmail"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="nama@email.com"
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none focus:border-red-700 dark:focus:border-amber-400 placeholder:text-stone-500"
                      />
                    </div>

                    {emailMode !== 'forgot' && (
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <label htmlFor="loginPass" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                            Kata Sandi (Password)
                          </label>
                          {emailMode === 'login' && (
                            <button
                              type="button"
                              onClick={() => {
                                setEmailMode('forgot');
                                clearNotice();
                                setResetMessage(null);
                                setResetError(null);
                              }}
                              className="text-xs font-medium text-amber-700 hover:text-amber-800 dark:text-amber-300 dark:hover:text-amber-200 hover:underline cursor-pointer"
                            >
                              Lupa kata sandi?
                            </button>
                          )}
                        </div>
                        <input
                          id="loginPass"
                          type="password"
                          required
                          minLength={6}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Minimal 6 karakter"
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none focus:border-red-700 dark:focus:border-amber-400 placeholder:text-stone-500"
                        />
                      </div>
                    )}

                    {emailMode === 'forgot' && (
                      <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 dark:bg-[#0B0909] dark:border-amber-500/25 rounded-lg text-xs dark:text-stone-300 leading-relaxed">
                        Masukkan alamat email akun Anda. Tautan untuk mengatur ulang kata sandi akan dikirim langsung ke kotak masuk email Anda.
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={signingIn || resetBusy}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                    >
                      {emailMode === 'forgot' ? (
                        <KeyRound className="w-4 h-4 shrink-0 text-amber-200 dark:text-amber-300" />
                      ) : null}
                      <span>
                        {signingIn || resetBusy
                          ? 'Memproses...'
                          : emailMode === 'forgot'
                          ? 'Kirim Tautan Reset Sandi'
                          : emailMode === 'register'
                          ? 'Daftar & Ajukan Persetujuan'
                          : 'Masuk Portal Pengguna'}
                      </span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </button>

                    {emailMode === 'forgot' && (
                      <button
                        type="button"
                        onClick={() => {
                          setEmailMode('login');
                          setResetMessage(null);
                          setResetError(null);
                        }}
                        className="w-full py-2 text-xs font-medium text-stone-600 hover:text-red-700 dark:text-stone-400 dark:hover:text-amber-300 transition-colors cursor-pointer"
                      >
                        Kembali ke halaman masuk
                      </button>
                    )}
                  </form>
                </div>

                {(authError || resetError) && (
                  <div
                    role="alert"
                    className="mt-4 p-3.5 bg-red-50 border border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-800/70 rounded-lg text-xs dark:text-red-200 leading-relaxed"
                  >
                    {resetError || authError}
                  </div>
                )}

                {(authNotice || resetMessage) && (
                  <div
                    role="status"
                    className="mt-4 p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-700/60 rounded-lg text-xs dark:text-emerald-200 leading-relaxed"
                  >
                    {resetMessage || authNotice}
                  </div>
                )}
              </div>

              <div className="mt-6 pt-5 border-t border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between text-xs text-stone-600 dark:text-stone-400">
                <span>Akun baru menunggu persetujuan ACC</span>
                <span className="text-amber-700 dark:text-amber-300/90 font-medium">Pembaruan hasil real-time</span>
              </div>
            </div>

            {/* Right Showcase Media */}
            <div className="lg:col-span-6 relative rounded-xl overflow-hidden border border-stone-200 dark:border-[#2A1D1D] bg-stone-900 dark:bg-[#141010] min-h-[340px] lg:min-h-full">
              {!imgFailed ? (
                <img
                  src={displayedPhotoUrl}
                  alt={landingConfig.heroImageAlt || landingConfig.heroTitle}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#2B0C0F] via-[#141010] to-[#0B0909] flex flex-col items-center justify-center p-8 text-amber-200">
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

        {/* Capabilities Grid */}
        {landingConfig.showFeatureCards && (
          <section className="max-w-7xl mx-auto px-6 pb-16">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div id="fitur-iven" className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-7">
                <div className="w-9 h-9 rounded-lg bg-red-50 border border-red-200 text-red-700 dark:bg-red-950/70 dark:border-red-800/60 dark:text-amber-300 flex items-center justify-center">
                  <GitBranch className="w-4 h-4" />
                </div>
                <h2 className="mt-5 font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
                  {landingConfig.card1Title}
                </h2>
                <p className="mt-2 text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                  {landingConfig.card1Description}
                </p>
              </div>

              <div id="fitur-jalur" className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-7">
                <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 dark:bg-amber-950/60 dark:border-amber-700/50 dark:text-amber-300 flex items-center justify-center">
                  <Award className="w-4 h-4" />
                </div>
                <h2 className="mt-5 font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
                  {landingConfig.card2Title}
                </h2>
                <p className="mt-2 text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                  {landingConfig.card2Description}
                </p>
              </div>

              <div id="fitur-acc" className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-7">
                <div className="w-9 h-9 rounded-lg bg-red-50 border border-red-200 text-red-700 dark:bg-red-950/70 dark:border-red-800/60 dark:text-red-400 flex items-center justify-center">
                  <Lock className="w-4 h-4" />
                </div>
                <h2 className="mt-5 font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
                  {landingConfig.card3Title}
                </h2>
                <p className="mt-2 text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
                  {landingConfig.card3Description}
                </p>
                <div className="mt-4 pt-3 border-t border-stone-200 dark:border-[#271C1C] flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Tervalidasi aturan keamanan server</span>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-stone-200 dark:border-[#2A1D1D] bg-white dark:bg-[#100C0C]">
        <div className="max-w-7xl mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-stone-600 dark:text-stone-400">
          <span>{landingConfig.footerLeftText}</span>
          <span className="text-amber-700 dark:text-amber-300/80 font-medium">{landingConfig.footerRightText}</span>
        </div>
      </footer>
    </div>
  );
}
