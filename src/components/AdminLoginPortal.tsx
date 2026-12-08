import React, { useState } from 'react';
import { ArrowRight, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { requestUserPasswordReset } from '../lib/apiService';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../types/models';
import { ThemeToggleButton } from './ThemeToggleButton';

export function AdminLoginPortal() {
  const {
    signInWithGoogle,
    signInWithEmail,
    adminStatus,
    signingIn,
    authError,
    authNotice,
    clearNotice,
  } = useAuth();

  const adminEmail = adminStatus?.adminEmail || BOOTSTRAPPED_ADMIN_EMAIL;

  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [email, setEmail] = useState(adminEmail);
  const [password, setPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearNotice();
    setLocalError(null);
    setResetMessage(null);

    if (mode === 'forgot') {
      setResetBusy(true);
      try {
        const res = await requestUserPasswordReset(email.trim());
        setResetMessage(res.message);
      } catch (err) {
        setLocalError(
          err instanceof Error ? err.message : 'Gagal mengirim tautan reset kata sandi.'
        );
      } finally {
        setResetBusy(false);
      }
      return;
    }

    if (password.length < 6) {
      setLocalError('Kata sandi minimal 6 karakter.');
      return;
    }

    await signInWithEmail(email, password);
  };

  const shownError = localError || authError;

  return (
    <div className="min-h-screen bg-[#FAF7F4] dark:bg-[#0B0909] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden">
        <div className="h-1 bg-gradient-to-r from-red-700 via-amber-400 to-red-700" />
        <div className="p-8">
          <div className="flex items-start justify-between gap-3 mb-6">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 text-red-700 dark:bg-gradient-to-br dark:from-red-800/70 dark:to-amber-500/20 dark:border-amber-500/35 dark:text-amber-300 flex items-center justify-center shrink-0">
                {mode === 'forgot' ? <KeyRound className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-amber-700 dark:text-amber-300/90">
                  Undian Pacu · Akses Terbatas
                </p>
                <h1 className="font-display text-xl font-bold text-stone-900 dark:text-stone-100 truncate">
                  {mode === 'forgot' ? 'Reset Sandi Admin' : 'Panel Administrator'}
                </h1>
              </div>
            </div>
            <ThemeToggleButton compact />
          </div>

          {/* Primary Google Sign-In for Admin */}
          <button
            type="button"
            disabled={signingIn || resetBusy}
            onClick={() => {
              clearNotice();
              setLocalError(null);
              setResetMessage(null);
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
            <span>{signingIn ? 'Menghubungkan...' : 'Masuk dengan Google (Admin)'}</span>
          </button>

          <p className="mt-2 text-[11px] text-stone-500 dark:text-stone-400 text-center">
            Gunakan akun <span className="font-medium text-amber-700 dark:text-amber-300">{adminEmail}</span> atau akun admin yang telah disetujui.
          </p>

          <div className="relative my-5 flex items-center">
            <div className="flex-grow border-t border-stone-200 dark:border-[#2A1D1D]" />
            <span className="mx-3 shrink-0 text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
              atau email &amp; kata sandi
            </span>
            <div className="flex-grow border-t border-stone-200 dark:border-[#2A1D1D]" />
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div>
              <label htmlFor="adminEmail" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                Email Administrator
              </label>
              <input
                id="adminEmail"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@email.com"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none focus:border-red-700 dark:focus:border-amber-400 placeholder:text-stone-500"
              />
            </div>

            {mode === 'login' && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="adminPass" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Kata Sandi (Password)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      clearNotice();
                      setLocalError(null);
                      setResetMessage(null);
                    }}
                    className="text-xs font-medium text-amber-700 hover:text-amber-800 dark:text-amber-300 dark:hover:text-amber-200 hover:underline cursor-pointer"
                  >
                    Lupa kata sandi?
                  </button>
                </div>
                <input
                  id="adminPass"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi admin"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none focus:border-red-700 dark:focus:border-amber-400 placeholder:text-stone-500"
                />
              </div>
            )}

            {mode === 'forgot' && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 dark:bg-[#0B0909] dark:border-amber-500/25 rounded-lg text-xs dark:text-stone-300 leading-relaxed">
                Masukkan email admin untuk menerima tautan pengaturan ulang kata sandi di kotak masuk email Anda.
              </div>
            )}

            <button
              type="submit"
              disabled={signingIn || resetBusy}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              <Lock className="w-4 h-4 shrink-0 text-amber-200 dark:text-amber-300" />
              <span>
                {signingIn || resetBusy
                  ? 'Memproses...'
                  : mode === 'forgot'
                  ? 'Kirim Tautan Reset Sandi'
                  : 'Masuk Panel Admin'}
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>

            {mode === 'forgot' && (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setLocalError(null);
                  setResetMessage(null);
                }}
                className="w-full py-1.5 text-xs font-medium text-stone-600 hover:text-red-700 dark:text-stone-400 dark:hover:text-amber-300 transition-colors cursor-pointer"
              >
                Kembali ke login admin
              </button>
            )}
          </form>

          {shownError && (
            <div
              role="alert"
              className="mt-4 p-3.5 bg-red-50 border border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-800/70 rounded-lg text-xs dark:text-red-200 leading-relaxed"
            >
              {shownError}
            </div>
          )}

          {(authNotice || resetMessage) && (
            <div
              role="status"
              className="mt-4 p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-800/70 rounded-lg text-xs dark:text-emerald-200 leading-relaxed"
            >
              {resetMessage || authNotice}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
