import React from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../types/models';
import { ThemeToggleButton } from './ThemeToggleButton';

export function AdminLoginPortal() {
  const {
    signInWithGoogle,
    adminStatus,
    signingIn,
    authError,
    authNotice,
    clearNotice,
  } = useAuth();

  const adminEmail = adminStatus?.adminEmail || BOOTSTRAPPED_ADMIN_EMAIL;

  const handleGoogleAdminSignIn = () => {
    clearNotice();
    void signInWithGoogle();
  };

  return (
    <div className="min-h-screen bg-[#FAF7F4] dark:bg-[#0B0909] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden">
        <div className="h-1 bg-gradient-to-r from-red-700 via-amber-400 to-red-700" />
        <div className="p-8">
          <div className="flex items-start justify-between gap-3 mb-6">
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

          <p className="mb-6 text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
            Masuk menggunakan akun Google Administrator utama (
            <span className="font-medium text-amber-700 dark:text-amber-300">{adminEmail}</span>
            ) atau akun Google admin yang telah disetujui.
          </p>

          <button
            type="button"
            onClick={handleGoogleAdminSignIn}
            disabled={signingIn}
            className="w-full inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.98h5.33c-.23 1.47-1.69 4.31-5.33 4.31-3.21 0-5.83-2.66-5.83-5.94s2.62-5.94 5.83-5.94c1.83 0 3.05.78 3.75 1.45l2.55-2.46C16.84 3.97 14.71 3 12.18 3 7.2 3 3.18 7.03 3.18 12s4.02 9 9 9c5.19 0 8.64-3.65 8.64-8.79 0-.59-.06-1.05-.15-1.11z"
              />
            </svg>
            <span>
              {signingIn ? 'Menghubungkan ke Google...' : 'Masuk dengan Google (Admin)'}
            </span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>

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
