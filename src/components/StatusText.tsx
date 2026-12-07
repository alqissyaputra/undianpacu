import React from 'react';
import {
  Ban,
  CalendarClock,
  CheckCircle2,
  Clock,
  PlayCircle,
  ShieldCheck,
  Trophy,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { AccountStatus, ApprovalStatus, EventStatus, UserRole } from '../types/models';

export function ApprovalStatusLabel({ status }: { status: ApprovalStatus }) {
  switch (status) {
    case 'approved':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Di-ACC Admin</span>
        </span>
      );
    case 'rejected':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400 whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Ditolak</span>
        </span>
      );
    case 'pending':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>Menunggu ACC</span>
        </span>
      );
  }
}

export function EventStatusLabel({
  status,
  light = false,
}: {
  status: EventStatus;
  light?: boolean;
}) {
  switch (status) {
    case 'Berlangsung':
      return (
        <span
          className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${
            light ? 'text-amber-300' : 'text-amber-700 dark:text-amber-400'
          }`}
        >
          <PlayCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Berlangsung</span>
        </span>
      );
    case 'Selesai':
      return (
        <span
          className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${
            light ? 'text-emerald-300' : 'text-emerald-700 dark:text-emerald-400'
          }`}
        >
          <Trophy className="w-3.5 h-3.5 shrink-0" />
          <span>Selesai</span>
        </span>
      );
    case 'Akan Datang':
    default:
      return (
        <span
          className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${
            light ? 'text-stone-200' : 'text-stone-600 dark:text-stone-400'
          }`}
        >
          <CalendarClock className="w-3.5 h-3.5 shrink-0" />
          <span>Akan Datang</span>
        </span>
      );
  }
}

export function AccountStatusLabel({ status }: { status: AccountStatus }) {
  if (status === 'suspended') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400 whitespace-nowrap">
        <Ban className="w-3.5 h-3.5 shrink-0" />
        <span>Ditangguhkan</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
      <span>Aktif</span>
    </span>
  );
}

export function UserRoleLabel({ role }: { role: UserRole }) {
  if (role === 'admin') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 whitespace-nowrap">
        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
        <span>Admin</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 dark:text-stone-300 whitespace-nowrap">
      <UserCheck className="w-3.5 h-3.5 shrink-0" />
      <span>Pengguna</span>
    </span>
  );
}
