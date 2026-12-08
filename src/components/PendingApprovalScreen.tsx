import React from 'react';
import {
  Ban,
  CheckCircle2,
  Clock,
  LogOut,
  MailCheck,
  RefreshCw,
  Send,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ThemeToggleButton } from './ThemeToggleButton';

export function PendingApprovalScreen() {
  const {
    firebaseUser,
    emailVerified,
    profile,
    signingIn,
    authError,
    authNotice,
    resendVerificationEmail,
    reloadCurrentUser,
    logout,
  } = useAuth();

  if (firebaseUser && !emailVerified) {
    return (
      <div className="min-h-screen bg-[#FAF7F4] dark:bg-[#0B0909] flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-red-700 via-amber-400 to-red-700" />
          <div className="p-8">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-lg border bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/60 dark:border-amber-700/60 dark:text-amber-300 flex items-center justify-center shrink-0">
                <MailCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                  Undian Pacu · Verifikasi Alamat Email
                </p>
                <h1 className="mt-1 font-display text-xl font-bold text-stone-900 dark:text-stone-100">
                  Verifikasi Email Anda Terlebih Dahulu
                </h1>
                <p className="mt-2 text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
                  Untuk keamanan sistem, silakan buka kotak masuk (atau folder Spam) pada email{' '}
                  <span className="font-semibold text-stone-900 dark:text-stone-100">
                    {firebaseUser.email}
                  </span>{' '}
                  dan klik tautan verifikasi yang telah kami kirimkan. Setelah itu tekan tombol cek di bawah.
                </p>
              </div>
            </div>

            {authError && (
              <div
                role="alert"
                className="mt-5 p-3.5 bg-red-50 border border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-800/70 rounded-lg text-xs dark:text-red-200 leading-relaxed"
              >
                {authError}
              </div>
            )}

            {authNotice && (
              <div
                role="status"
                className="mt-5 p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-700/60 rounded-lg text-xs dark:text-emerald-200 leading-relaxed"
              >
                {authNotice}
              </div>
            )}

            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void reloadCurrentUser()}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 shrink-0 ${signingIn ? 'animate-spin' : ''}`} />
                <span>{signingIn ? 'Memeriksa...' : 'Saya Sudah Verifikasi'}</span>
              </button>

              <button
                type="button"
                disabled={signingIn}
                onClick={() => void resendVerificationEmail()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-stone-800 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-200 dark:bg-[#1F1717] dark:hover:bg-[#2A1F1F] dark:border-[#362727] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <Send className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>Kirim Ulang Email</span>
              </button>
            </div>

            <div className="mt-4 flex items-center gap-2 text-xs text-stone-600 dark:text-stone-400">
              <CheckCircle2 className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Atau keluar lalu masuk dengan tombol Google untuk verifikasi otomatis.</span>
            </div>

            <div className="mt-6 pt-5 border-t border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between gap-3">
              <ThemeToggleButton compact />
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-red-50 hover:text-red-700 border border-stone-300 dark:text-stone-200 dark:bg-[#1F1717] dark:hover:bg-red-950/70 dark:border-[#362727] rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
                <span>Keluar Akun</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isSuspended = profile?.status === 'suspended';
  const isRejected = profile?.approvalStatus === 'rejected';

  return (
    <div className="min-h-screen bg-[#FAF7F4] dark:bg-[#0B0909] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-lg bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden">
        <div className="h-1 bg-gradient-to-r from-red-700 via-amber-400 to-red-700" />
        <div className="p-8">
          <div className="flex items-start gap-4">
            <div
              className={`w-11 h-11 rounded-lg border flex items-center justify-center shrink-0 ${
                isRejected || isSuspended
                  ? 'bg-red-50 border-red-200 text-red-700 dark:bg-red-950/70 dark:border-red-800/70 dark:text-red-400'
                  : 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/60 dark:border-amber-700/60 dark:text-amber-300'
              }`}
            >
              {isSuspended ? (
                <Ban className="w-5 h-5" />
              ) : isRejected ? (
                <XCircle className="w-5 h-5" />
              ) : (
                <Clock className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                Undian Pacu · Verifikasi Akses Masuk
              </p>
              <h1 className="mt-1 font-display text-xl font-bold text-stone-900 dark:text-stone-100">
                {isSuspended
                  ? 'Akun Dinonaktifkan Admin'
                  : isRejected
                  ? 'Permohonan Login Ditolak Admin'
                  : 'Menunggu Persetujuan (ACC) Admin'}
              </h1>
              <p className="mt-2 text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
                {isSuspended
                  ? 'Akses akun Anda saat ini sedang dinonaktifkan oleh Administrator. Silakan hubungi panitia atau admin untuk mengaktifkan kembali akun Anda.'
                  : isRejected
                  ? 'Administrator belum dapat menyetujui akses akun Anda untuk masuk ke portal Undian Pacu. Silakan hubungi panitia atau admin untuk informasi lebih lanjut.'
                  : 'Akun Anda telah berhasil didaftarkan. Sesuai ketentuan Undian Pacu, setiap login pengguna baru wajib di-ACC oleh Administrator terlebih dahulu sebelum dapat melihat data iven dan profil jalur.'}
              </p>
            </div>
          </div>

          <div className="mt-6 p-4 bg-[#FAF7F4] dark:bg-[#0E0B0B] border border-stone-200 dark:border-[#271C1C] rounded-lg space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-4">
              <span className="text-stone-600 dark:text-stone-400">Nama Akun</span>
              <span className="font-medium text-stone-900 dark:text-stone-100">
                {profile?.displayName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-stone-600 dark:text-stone-400">Email</span>
              <span className="font-medium text-stone-800 dark:text-stone-200 truncate">
                {profile?.email}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-stone-600 dark:text-stone-400">Status Akses</span>
              <span
                className={`font-semibold ${
                  isRejected || isSuspended
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-amber-700 dark:text-amber-300'
                }`}
              >
                {isSuspended
                  ? 'Dinonaktifkan'
                  : isRejected
                  ? 'Ditolak'
                  : 'Menunggu ACC Admin'}
              </span>
            </div>
          </div>

          {!isRejected && !isSuspended && (
            <div className="mt-4 flex items-center gap-2 text-xs text-stone-600 dark:text-stone-400">
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Halaman ini akan terbuka otomatis segera setelah Admin menyetujui akun Anda.</span>
            </div>
          )}

          <div className="mt-6 pt-5 border-t border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between gap-3">
            <ThemeToggleButton compact />
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-red-50 hover:text-red-700 border border-stone-300 dark:text-stone-200 dark:bg-[#1F1717] dark:hover:bg-red-950/70 dark:border-[#362727] rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
              <span>Keluar Akun</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
