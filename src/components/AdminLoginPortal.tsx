import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../types/models';
import { ThemeToggleButton } from './ThemeToggleButton';

export function AdminLoginPortal() {
  const {
    signInWithGoogle,
    bootstrapAdminWithPassword,
    signInAdminWithPassword,
    googleSignInEnabled,
    adminStatus,
    signingIn,
    authError,
    authNotice,
    clearNotice,
  } = useAuth();

  const needsBootstrap = Boolean(adminStatus?.needsBootstrap);
  const adminEmail = adminStatus?.adminEmail || BOOTSTRAPPED_ADMIN_EMAIL;

  const [adminName, setAdminName] = useState(adminStatus?.adminName || 'Administrator Utama');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleGoogleAdminSignIn = () => {
    setLocalError(null);
    clearNotice();
    void signInWithGoogle();
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearNotice();

    const cleanName = adminName.trim().replace(/\s+/g, ' ');
    if (cleanName.length < 2) {
      setLocalError('Nama administrator minimal 2 karakter.');
      return;
    }
    if (needsBootstrap && password.length < 6) {
      setLocalError('Kata sandi administrator minimal 6 karakter saat aktivasi pertama.');
      return;
    }
    if (!password) {
      setLocalError('Kata sandi wajib diisi.');
      return;
    }

    if (needsBootstrap) {
      void bootstrapAdminWithPassword(cleanName, password);
    } else {
      void signInAdminWithPassword(cleanName, password);
    }
  };

  const displayedError = localError || authError;

  return (
    <div className="min-h-screen bg-[#FAF7F4] dark:bg-[#0B0909] flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden shadow-lg">
        <div className="h-1 bg-gradient-to-r from-red-700 via-amber-400 to-red-700" />
        <div className="p-6 sm:p-8">
          <div className="flex items-start justify-between gap-3 mb-5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 text-red-700 dark:bg-gradient-to-br dark:from-red-800/70 dark:to-amber-500/20 dark:border-amber-500/35 dark:text-amber-300 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-amber-700 dark:text-amber-300/90">
                  Undian Pacu · Akses Terbatas
                </p>
                <h1 className="font-display text-xl font-bold text-stone-900 dark:text-stone-100 truncate">
                  Panel Administrator
                </h1>
              </div>
            </div>
            <ThemeToggleButton compact />
          </div>

          <p className="mb-5 text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
            {needsBootstrap
              ? 'Aktivasi pertama kali: tetapkan Nama dan Kata Sandi Administrator agar Anda dapat masuk kapan saja tanpa memerlukan layanan eksternal.'
              : googleSignInEnabled
              ? 'Masuk menggunakan Nama & Kata Sandi Administrator, atau gunakan akun Google admin.'
              : 'Masuk menggunakan Nama & Kata Sandi Administrator yang terdaftar di server.'}
          </p>

          <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
            <div>
              <label
                htmlFor="admin-name-input"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
              >
                Nama Administrator
              </label>
              <input
                id="admin-name-input"
                type="text"
                required
                minLength={2}
                maxLength={80}
                autoComplete="username"
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="Administrator Utama"
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-stone-50 dark:bg-[#1B1414] border border-stone-300 dark:border-[#362727] rounded-lg text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password-input"
                className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
              >
                {needsBootstrap ? 'Buat Kata Sandi Baru Admin (min. 6 karakter)' : 'Kata Sandi'}
              </label>
              <div className="relative">
                <input
                  id="admin-password-input"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={needsBootstrap ? 6 : 1}
                  maxLength={128}
                  autoComplete={needsBootstrap ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="w-full min-h-[44px] pl-3.5 pr-11 py-2.5 text-sm bg-stone-50 dark:bg-[#1B1414] border border-stone-300 dark:border-[#362727] rounded-lg text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={signingIn}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              <KeyRound className="w-4 h-4 shrink-0" />
              <span>
                {signingIn
                  ? 'Memproses...'
                  : needsBootstrap
                  ? 'Aktifkan & Masuk Panel Admin'
                  : 'Masuk dengan Nama & Sandi'}
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </form>

          {googleSignInEnabled && (
            <>
              <div className="relative my-4 flex items-center">
                <div className="flex-1 border-t border-stone-200 dark:border-[#2A1D1D]" />
                <span className="px-3 text-[11px] font-medium text-stone-500 dark:text-stone-400">
                  atau akun Google ({adminEmail})
                </span>
                <div className="flex-1 border-t border-stone-200 dark:border-[#2A1D1D]" />
              </div>

              <button
                type="button"
                onClick={handleGoogleAdminSignIn}
                disabled={signingIn}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-xs sm:text-sm font-semibold text-stone-800 dark:text-stone-200 bg-stone-100 hover:bg-stone-200 dark:bg-[#1F1717] dark:hover:bg-[#2A1E1E] border border-stone-300 dark:border-[#362727] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.98h5.33c-.23 1.47-1.69 4.31-5.33 4.31-3.21 0-5.83-2.66-5.83-5.94s2.62-5.94 5.83-5.94c1.83 0 3.05.78 3.75 1.45l2.55-2.46C16.84 3.97 14.71 3 12.18 3 7.2 3 3.18 7.03 3.18 12s4.02 9 9 9c5.19 0 8.64-3.65 8.64-8.79 0-.59-.06-1.05-.15-1.11z"
                  />
                </svg>
                <span>Masuk dengan Google (Admin)</span>
              </button>
            </>
          )}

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
              className="mt-4 p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-800/70 rounded-lg text-xs dark:text-emerald-200 leading-relaxed"
            >
              {authNotice}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
