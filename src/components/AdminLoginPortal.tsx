import React, { useEffect, useState } from 'react';
import { ArrowRight, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../types/models';
import { ThemeToggleButton } from './ThemeToggleButton';

export function AdminLoginPortal() {
  const {
    signInWithEmail,
    bootstrapAdmin,
    adminStatus,
    signingIn,
    authError,
    authNotice,
    clearNotice,
  } = useAuth();

  const needsBootstrap = Boolean(adminStatus?.needsBootstrap);
  const adminEmail = adminStatus?.adminEmail || BOOTSTRAPPED_ADMIN_EMAIL;

  const [email, setEmail] = useState(adminEmail);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (needsBootstrap) {
      setEmail(adminEmail);
    } else {
      setEmail('');
    }
    setPassword('');
    setConfirmPassword('');
    setLocalError(null);
  }, [needsBootstrap, adminEmail]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    clearNotice();
    setLocalError(null);

    if (needsBootstrap) {
      if (password.length < 6) {
        setLocalError('Kata sandi administrator minimal 6 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Konfirmasi kata sandi tidak cocok.');
        return;
      }
      void bootstrapAdmin(email, password);
      return;
    }

    void signInWithEmail(email, password);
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
                {needsBootstrap ? <KeyRound className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-amber-700 dark:text-amber-300/90">Undian Pacu · Akses Terbatas</p>
                <h1 className="font-display text-xl font-bold text-stone-900 dark:text-stone-100 truncate">
                  {needsBootstrap ? 'Aktivasi Admin Pertama' : 'Panel Administrator'}
                </h1>
              </div>
            </div>
            <ThemeToggleButton compact />
          </div>

          {needsBootstrap && (
            <div className="mb-5 p-3.5 bg-amber-50 border border-amber-200 text-amber-900 dark:bg-amber-950/35 dark:border-amber-600/35 rounded-lg text-xs dark:text-amber-200 leading-relaxed">
              Atur kata sandi untuk akun administrator{' '}
              <span className="font-semibold text-amber-800 dark:text-amber-300">{adminEmail}</span>{' '}
              untuk pertama kali. Setelah diaktifkan, gunakan email dan kata sandi tersebut untuk masuk ke panel admin.
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="adminEmail" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                Email Administrator
              </label>
              <input
                id="adminEmail"
                type="email"
                required
                readOnly={needsBootstrap}
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@email.com"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none focus:border-red-700 dark:focus:border-amber-400 read-only:bg-stone-100 read-only:text-amber-800 dark:read-only:bg-[#100C0C] dark:read-only:text-amber-200 placeholder:text-stone-500"
              />
            </div>

            <div>
              <label htmlFor="adminPass" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                {needsBootstrap ? 'Buat Kata Sandi Admin' : 'Kata Sandi (Password)'}
              </label>
              <input
                id="adminPass"
                type="password"
                required
                minLength={6}
                autoComplete={needsBootstrap ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={needsBootstrap ? 'Minimal 6 karakter' : 'Masukkan kata sandi admin'}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none focus:border-red-700 dark:focus:border-amber-400 placeholder:text-stone-500"
              />
            </div>

            {needsBootstrap && (
              <div>
                <label htmlFor="adminPassConfirm" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                  Konfirmasi Kata Sandi Admin
                </label>
                <input
                  id="adminPassConfirm"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi kata sandi admin"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none focus:border-red-700 dark:focus:border-amber-400 placeholder:text-stone-500"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={signingIn}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              <Lock className="w-4 h-4 shrink-0 text-amber-200 dark:text-amber-300" />
              <span>
                {signingIn
                  ? 'Memproses...'
                  : needsBootstrap
                  ? 'Aktifkan & Masuk Panel Admin'
                  : 'Masuk Panel Admin'}
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </form>

          {shownError && (
            <div
              role="alert"
              className="mt-4 p-3.5 bg-red-50 border border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-800/70 rounded-lg text-xs dark:text-red-200 leading-relaxed"
            >
              {shownError}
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
