import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Building2,
  CheckCircle2,
  GitBranch,
  Lock,
  Menu,
  ShieldCheck,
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

  const displayedPhotoUrl =
    resolveMediaSrc(landingConfig.heroImageUrl) || DEFAULT_HERO_IMAGE_PATH;

  const handleGoogleSignIn = () => {
    clearNotice();
    void signInWithGoogle();
  };

  return (
    <div className="min-h-screen bg-[var(--theme-page-bg)] text-slate-900 dark:bg-[var(--theme-dark-page-bg)] dark:text-slate-100 flex flex-col">
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800">
        <div className="h-1 bg-theme-stripe" />
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          <a
            href="#beranda"
            className="font-display text-lg font-extrabold tracking-tight text-theme-primary whitespace-nowrap shrink-0"
          >
            {landingConfig.brandTitle}
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-700 dark:text-slate-300">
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

          <div className="flex items-center gap-2.5 shrink-0">
            {onBackToPortal && (
              <button
                type="button"
                onClick={onBackToPortal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Kembali ke Portal</span>
              </button>
            )}
            <ThemeToggleButton compact />
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={signingIn}
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-theme-primary disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Masuk Google
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Menu"
              className="md:hidden inline-flex items-center justify-center p-2 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 rounded-lg cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>
        {mobileMenuOpen && (
          <nav className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120] px-6 py-3 flex flex-col gap-1.5 text-sm font-medium">
            <a href="#beranda" onClick={() => setMobileMenuOpen(false)} className="py-2">
              Ringkasan
            </a>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                handleGoogleSignIn();
              }}
              disabled={signingIn}
              className="mt-1 inline-flex items-center justify-center px-4 py-2 text-sm font-semibold bg-theme-primary rounded-lg cursor-pointer"
            >
              Masuk Google
            </button>
          </nav>
        )}
      </header>

      <main className="flex-1">
        <section id="beranda" className="max-w-7xl mx-auto px-6 py-10 lg:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div
              id="masuk-akun"
              className="lg:col-span-6 flex flex-col justify-between bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-xl p-8 lg:p-10"
            >
              <div>
                {landingConfig.heroKicker && (
                  <p className="text-xs font-semibold text-theme-accent">
                    {landingConfig.heroKicker}
                  </p>
                )}
                <h1 className="mt-3 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight text-balance">
                  {landingConfig.heroTitle}
                </h1>
                {landingConfig.heroDescription && (
                  <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                    {landingConfig.heroDescription}
                  </p>
                )}

                <div className="mt-7 space-y-4">
                  <div className="p-4 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <ShieldCheck className="w-4 h-4 text-theme-accent shrink-0" />
                      <span>Autentikasi Akun Google Terverifikasi</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      Masuk menggunakan akun Google Anda. Pengguna baru akan otomatis terdaftar dan
                      memerlukan persetujuan (ACC) Administrator untuk ikut menebak pemenang, mengunggah foto galeri,
                      dan mengirim saran.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={signingIn}
                    className="w-full inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold rounded-lg bg-theme-primary disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M21.35 11.1h-9.17v2.98h5.33c-.23 1.47-1.69 4.31-5.33 4.31-3.21 0-5.83-2.66-5.83-5.94s2.62-5.94 5.83-5.94c1.83 0 3.05.78 3.75 1.45l2.55-2.46C16.84 3.97 14.71 3 12.18 3 7.2 3 3.18 7.03 3.18 12s4.02 9 9 9c5.19 0 8.64-3.65 8.64-8.79 0-.59-.06-1.05-.15-1.11z"
                      />
                    </svg>
                    <span>{signingIn ? 'Menghubungkan ke Google...' : 'Masuk dengan Google'}</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="mt-4 p-3.5 bg-red-50 border border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-800/70 rounded-lg text-xs dark:text-red-200 leading-relaxed"
                  >
                    {authError}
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

              <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span>Akun baru menunggu persetujuan ACC</span>
                <span className="text-theme-accent font-medium">Pembaruan hasil real-time</span>
              </div>
            </div>

            <div className="lg:col-span-6 relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 min-h-[340px] lg:min-h-full">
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
          <section className="max-w-7xl mx-auto px-6 pb-16">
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
                  <span>Tervalidasi keamanan Google &amp; Firebase</span>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1120]">
        <div className="max-w-7xl mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-600 dark:text-slate-400">
          <span>{landingConfig.footerLeftText}</span>
          <span className="text-theme-accent font-medium">{landingConfig.footerRightText}</span>
        </div>
      </footer>
    </div>
  );
}
