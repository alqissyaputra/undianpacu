import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Ban,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  History,
  Images,
  KeyRound,
  LayoutTemplate,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stamp,
  Trash2,
  Trophy,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  adminCreateAnnouncement,
  adminDeleteAnnouncement,
  adminResetUserPassword,
  adminSetUserApproval,
  adminToggleAnnouncementPublish,
  adminToggleUserRole,
  adminToggleUserStatus,
  adminUpdateUserDepartment,
  createJalur,
  createPacuEvent,
  deleteJalur,
  deletePacuEvent,
  fetchAdminOverview,
  recalculateAllJalurPoints,
  updateJalur,
  updatePacuEvent,
} from '../lib/apiService';
import { formatDateTime, formatEventDateRange } from '../lib/format';
import {
  SCHEMA_LIMITS,
  validateAnnouncementInput,
  validateEventInput,
  validateJalurInput,
} from '../lib/validation';
import {
  Announcement,
  AnnouncementCategory,
  ApprovalStatus,
  AuditLog,
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_LANDING_CONFIG,
  DEFAULT_PDF_WATERMARK_CONFIG,
  EventStatus,
  Jalur,
  JalurPhoto,
  LandingConfig,
  PacuEvent,
  PdfWatermarkConfig,
  UserProfile,
  UserRole,
} from '../types/models';
import { AiJalurImportModal } from './AiJalurImportModal';
import { AdminTab } from './AppShell';
import { EventDrawWorkspace } from './EventDrawWorkspace';
import { HeadToHeadPanel } from './HeadToHeadPanel';
import { ImagePickerField } from './ImagePickerField';
import { JalurGalleryManagerModal } from './JalurGalleryManagerModal';
import { LandingAppearancePanel } from './LandingAppearancePanel';
import { WatermarkSettingsModal } from './WatermarkSettingsModal';
import { DEFAULT_EVENT_IMAGE, DEFAULT_JALUR_IMAGE, SafeMediaImage } from './SafeMediaImage';
import {
  AccountStatusLabel,
  ApprovalStatusLabel,
  EventStatusLabel,
  UserRoleLabel,
} from './StatusText';

interface AdminPortalProps {
  activeTab: AdminTab;
  setActiveTab: (tab: AdminTab) => void;
}

const ANNOUNCEMENT_CATEGORIES: AnnouncementCategory[] = ['Umum', 'Keamanan', 'Pemeliharaan', 'Kebijakan'];
const EVENT_STATUS_OPTIONS: EventStatus[] = ['Akan Datang', 'Berlangsung', 'Selesai'];

function generateRandomPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let result = '';
  for (let i = 0; i < 8; i += 1) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export function AdminPortal({ activeTab, setActiveTab }: AdminPortalProps) {
  const { user, authReady, isAdmin, syncVersion } = useAuth();
  const uid = user?.uid;

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [jalurList, setJalurList] = useState<Jalur[]>([]);
  const [jalurPhotos, setJalurPhotos] = useState<JalurPhoto[]>([]);
  const [events, setEvents] = useState<PacuEvent[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [landingConfig, setLandingConfig] = useState<LandingConfig>(DEFAULT_LANDING_CONFIG);
  const [pdfWatermarkConfig, setPdfWatermarkConfig] = useState<PdfWatermarkConfig>(
    DEFAULT_PDF_WATERMARK_CONFIG
  );
  const [watermarkModalOpen, setWatermarkModalOpen] = useState(false);

  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loadingJalur, setLoadingJalur] = useState(true);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [loadingAnnouncements, setLoadingAnnouncements] = useState(true);
  const [loadingAudit, setLoadingAudit] = useState(true);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const hasLoadedOverviewRef = useRef(false);

  // Selected Event for Draw Management & Head-to-Head Sync
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [jumpRoundNum, setJumpRoundNum] = useState<number | null>(null);
  const [jumpMatchId, setJumpMatchId] = useState<string | null>(null);
  const [h2hJalurAId, setH2hJalurAId] = useState('');
  const [h2hJalurBId, setH2hJalurBId] = useState('');

  // Event Form Modal
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<PacuEvent | null>(null);
  const [evName, setEvName] = useState('');
  const [evLokasi, setEvLokasi] = useState('');
  const [evDate, setEvDate] = useState('');
  const [evEndDate, setEvEndDate] = useState('');
  const [evWinPoints, setEvWinPoints] = useState('10');
  const [evStatus, setEvStatus] = useState<EventStatus>('Akan Datang');
  const [evFotoUrl, setEvFotoUrl] = useState('');
  const [evError, setEvError] = useState<string | null>(null);
  const [evBusy, setEvBusy] = useState(false);
  const [deleteEventTarget, setDeleteEventTarget] = useState<PacuEvent | null>(null);

  // Jalur Form Modal, AI Import Modal & Gallery Modal
  const [jalurSearch, setJalurSearch] = useState('');
  const [jalurModalOpen, setJalurModalOpen] = useState(false);
  const [aiImportOpen, setAiImportOpen] = useState(false);
  const [editingJalur, setEditingJalur] = useState<Jalur | null>(null);
  const [jNama, setJNama] = useState('');
  const [jDesa, setJDesa] = useState('');
  const [jKec, setJKec] = useState('');
  const [jKab, setJKab] = useState('');
  const [jAlamatSingkat, setJAlamatSingkat] = useState('');
  const [jFotoUrl, setJFotoUrl] = useState('');
  const [jError, setJError] = useState<string | null>(null);
  const [jBusy, setJBusy] = useState(false);
  const [deleteJalurTarget, setDeleteJalurTarget] = useState<Jalur | null>(null);
  const [galleryTargetJalur, setGalleryTargetJalur] = useState<Jalur | null>(null);
  const [recalcBusy, setRecalcBusy] = useState(false);

  // User ACC, Role & Password Reset Management
  const [userSearch, setUserSearch] = useState('');
  const [approvalFilter, setApprovalFilter] = useState<'Semua' | ApprovalStatus>('Semua');
  const [userRoleFilter, setUserRoleFilter] = useState<'Semua' | UserRole>('Semua');
  const [confirmRoleTarget, setConfirmRoleTarget] = useState<UserProfile | null>(null);
  const [confirmStatusTarget, setConfirmStatusTarget] = useState<UserProfile | null>(null);
  const [deptEditTarget, setDeptEditTarget] = useState<UserProfile | null>(null);
  const [deptValue, setDeptValue] = useState('');
  const [resetPassTarget, setResetPassTarget] = useState<UserProfile | null>(null);
  const [resetPassDraft, setResetPassDraft] = useState('');
  const [resetPassShow, setResetPassShow] = useState(true);
  const [resetPassError, setResetPassError] = useState<string | null>(null);
  const [resetPassCopied, setResetPassCopied] = useState(false);
  const [userNotice, setUserNotice] = useState<string | null>(null);
  const [userActionBusy, setUserActionBusy] = useState(false);

  // Announcements Modal
  const [annModalOpen, setAnnModalOpen] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annCategory, setAnnCategory] = useState<AnnouncementCategory>('Umum');
  const [annContent, setAnnContent] = useState('');
  const [annPublished, setAnnPublished] = useState(true);
  const [annError, setAnnError] = useState<string | null>(null);
  const [annBusy, setAnnBusy] = useState(false);
  const [deleteAnnTarget, setDeleteAnnTarget] = useState<Announcement | null>(null);

  useEffect(() => {
    if (!authReady || !uid || !isAdmin) return;
    let cancelled = false;

    if (!hasLoadedOverviewRef.current) {
      setLoadingUsers(true);
      setLoadingJalur(true);
      setLoadingEvents(true);
      setLoadingAnnouncements(true);
      setLoadingAudit(true);
      setLoadingOverview(true);
    }

    fetchAdminOverview()
      .then((res) => {
        if (cancelled) return;
        hasLoadedOverviewRef.current = true;
        setUsers(res.users);
        setJalurList(res.jalur);
        setJalurPhotos(res.jalurPhotos);
        setEvents(res.events);
        setAnnouncements(res.announcements);
        setAuditLogs(res.auditLogs);
        setLandingConfig(res.landingConfig);
        if (res.pdfWatermarkConfig) {
          setPdfWatermarkConfig(res.pdfWatermarkConfig);
        }
        setLoadingUsers(false);
        setLoadingJalur(false);
        setLoadingEvents(false);
        setLoadingAnnouncements(false);
        setLoadingAudit(false);
        setLoadingOverview(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadingUsers(false);
        setLoadingJalur(false);
        setLoadingEvents(false);
        setLoadingAnnouncements(false);
        setLoadingAudit(false);
        setLoadingOverview(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, uid, isAdmin, syncVersion]);

  const photosByJalur = useMemo(() => {
    const map = new Map<string, JalurPhoto[]>();
    jalurPhotos.forEach((photo) => {
      const existing = map.get(photo.jalurId) || [];
      existing.push(photo);
      map.set(photo.jalurId, existing);
    });
    return map;
  }, [jalurPhotos]);

  const existingJalurNames = useMemo(
    () => new Set(jalurList.map((j) => j.namaJalur)),
    [jalurList]
  );

  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) || null,
    [events, selectedEventId]
  );

  const pendingUsers = useMemo(
    () =>
      users.filter(
        (u) =>
          u.role !== 'admin' &&
          u.email !== BOOTSTRAPPED_ADMIN_EMAIL &&
          (u.approvalStatus || 'pending') === 'pending'
      ),
    [users]
  );

  const resetRequestsCount = useMemo(
    () => users.filter((u) => Boolean(u.passwordResetRequestedAt)).length,
    [users]
  );

  const kpis = useMemo(() => {
    return {
      totalEvents: events.length,
      totalJalur: jalurList.length,
      pendingAcc: pendingUsers.length,
      activeEvents: events.filter((e) => e.status === 'Berlangsung').length,
    };
  }, [events, jalurList, pendingUsers]);

  const filteredJalur = useMemo(() => {
    const q = jalurSearch.trim().toLowerCase();
    if (!q) return jalurList;
    return jalurList.filter(
      (j) =>
        j.namaJalur.toLowerCase().includes(q) ||
        j.desaAsal.toLowerCase().includes(q) ||
        j.kecamatanAsal.toLowerCase().includes(q) ||
        (j.kabupatenAsal || '').toLowerCase().includes(q) ||
        (j.alamatSingkat || '').toLowerCase().includes(q)
    );
  }, [jalurList, jalurSearch]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      const appStatus: ApprovalStatus =
        u.approvalStatus ||
        (u.role === 'admin' || u.email === BOOTSTRAPPED_ADMIN_EMAIL ? 'approved' : 'pending');
      if (approvalFilter !== 'Semua' && appStatus !== approvalFilter) return false;
      if (userRoleFilter !== 'Semua' && u.role !== userRoleFilter) return false;
      if (q) {
        return (
          u.displayName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.department.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [users, approvalFilter, userRoleFilter, userSearch]);

  // Event Handlers
  const openCreateEventModal = () => {
    const today = new Date().toISOString().slice(0, 10);
    setEditingEvent(null);
    setEvName('');
    setEvLokasi('');
    setEvDate(today);
    setEvEndDate(today);
    setEvWinPoints('10');
    setEvStatus('Akan Datang');
    setEvFotoUrl('');
    setEvError(null);
    setEventModalOpen(true);
  };

  const openEditEventModal = (ev: PacuEvent) => {
    setEditingEvent(ev);
    setEvName(ev.namaIven);
    setEvLokasi(ev.lokasi);
    setEvDate(ev.tanggalMulai);
    setEvEndDate(ev.tanggalSelesai || ev.tanggalMulai);
    setEvWinPoints(String(ev.winPoints));
    setEvStatus(ev.status);
    setEvFotoUrl(ev.fotoUrl || '');
    setEvError(null);
    setEventModalOpen(true);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid) return;
    const pts = Number(evWinPoints);
    const effectiveEndDate = evEndDate.trim() || evDate.trim();
    const err = validateEventInput({
      namaIven: evName,
      lokasi: evLokasi,
      tanggalMulai: evDate,
      tanggalSelesai: effectiveEndDate,
      winPoints: pts,
      fotoUrl: evFotoUrl,
    });
    if (err) {
      setEvError(err);
      return;
    }

    setEvBusy(true);
    setEvError(null);
    try {
      if (editingEvent) {
        await updatePacuEvent(editingEvent.id, {
          namaIven: evName,
          lokasi: evLokasi,
          tanggalMulai: evDate,
          tanggalSelesai: effectiveEndDate,
          winPoints: pts,
          status: evStatus,
          fotoUrl: evFotoUrl,
        });
      } else {
        const newId = await createPacuEvent({
          namaIven: evName,
          lokasi: evLokasi,
          tanggalMulai: evDate,
          tanggalSelesai: effectiveEndDate,
          winPoints: pts,
          status: evStatus,
          fotoUrl: evFotoUrl,
        });
        setSelectedEventId(newId);
      }
      setEventModalOpen(false);
    } catch (errObj) {
      setEvError(errObj instanceof Error ? errObj.message : 'Gagal menyimpan iven.');
    } finally {
      setEvBusy(false);
    }
  };

  const handleDeleteEvent = async () => {
    if (!uid || !deleteEventTarget) return;
    setEvBusy(true);
    try {
      await deletePacuEvent(deleteEventTarget.id);
      if (selectedEventId === deleteEventTarget.id) setSelectedEventId(null);
      setDeleteEventTarget(null);
    } finally {
      setEvBusy(false);
    }
  };

  // Jalur Handlers
  const openCreateJalurModal = () => {
    setEditingJalur(null);
    setJNama('');
    setJDesa('');
    setJKec('');
    setJKab('Kuantan Singingi');
    setJAlamatSingkat('');
    setJFotoUrl('');
    setJError(null);
    setJalurModalOpen(true);
  };

  const openEditJalurModal = (j: Jalur) => {
    setEditingJalur(j);
    setJNama(j.namaJalur);
    setJDesa(j.desaAsal);
    setJKec(j.kecamatanAsal);
    setJKab(j.kabupatenAsal || '');
    setJAlamatSingkat(j.alamatSingkat || '');
    setJFotoUrl(j.fotoUrl || '');
    setJError(null);
    setJalurModalOpen(true);
  };

  const handleSaveJalur = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid) return;
    const err = validateJalurInput({
      namaJalur: jNama,
      desaAsal: jDesa,
      kecamatanAsal: jKec,
      kabupatenAsal: jKab,
      alamatSingkat: jAlamatSingkat,
      fotoUrl: jFotoUrl,
    });
    if (err) {
      setJError(err);
      return;
    }
    setJBusy(true);
    setJError(null);
    try {
      if (editingJalur) {
        await updateJalur(editingJalur.id, {
          namaJalur: jNama,
          desaAsal: jDesa,
          kecamatanAsal: jKec,
          kabupatenAsal: jKab,
          alamatSingkat: jAlamatSingkat,
          fotoUrl: jFotoUrl,
        });
      } else {
        await createJalur({
          namaJalur: jNama,
          desaAsal: jDesa,
          kecamatanAsal: jKec,
          kabupatenAsal: jKab,
          alamatSingkat: jAlamatSingkat,
          fotoUrl: jFotoUrl,
        });
      }
      setJalurModalOpen(false);
    } catch (errObj) {
      setJError(errObj instanceof Error ? errObj.message : 'Gagal menyimpan jalur.');
    } finally {
      setJBusy(false);
    }
  };

  const handleDeleteJalur = async () => {
    if (!uid || !deleteJalurTarget) return;
    setJBusy(true);
    try {
      await deleteJalur(deleteJalurTarget.id);
      setDeleteJalurTarget(null);
    } finally {
      setJBusy(false);
    }
  };

  const handleRecalculatePoints = async () => {
    setRecalcBusy(true);
    try {
      await recalculateAllJalurPoints();
    } finally {
      setRecalcBusy(false);
    }
  };

  // User ACC, Role & Password Reset Handlers
  const handleConfirmRoleChange = async () => {
    if (!uid || !confirmRoleTarget) return;
    setUserActionBusy(true);
    const nextRole: UserRole = confirmRoleTarget.role === 'admin' ? 'user' : 'admin';
    try {
      await adminToggleUserRole(confirmRoleTarget.uid, nextRole);
      setConfirmRoleTarget(null);
    } finally {
      setUserActionBusy(false);
    }
  };

  const handleConfirmStatusChange = async () => {
    if (!uid || !confirmStatusTarget) return;
    setUserActionBusy(true);
    const nextStatus = confirmStatusTarget.status === 'active' ? 'suspended' : 'active';
    try {
      await adminToggleUserStatus(confirmStatusTarget.uid, nextStatus);
      setConfirmStatusTarget(null);
    } finally {
      setUserActionBusy(false);
    }
  };

  const handleSaveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !deptEditTarget) return;
    setUserActionBusy(true);
    try {
      await adminUpdateUserDepartment(deptEditTarget.uid, deptValue);
      setDeptEditTarget(null);
    } finally {
      setUserActionBusy(false);
    }
  };

  const openResetPassModal = (u: UserProfile) => {
    setResetPassTarget(u);
    setResetPassDraft(generateRandomPassword());
    setResetPassShow(true);
    setResetPassError(null);
    setResetPassCopied(false);
  };

  const handleCopyResetPass = async () => {
    if (!resetPassDraft) return;
    try {
      await navigator.clipboard.writeText(resetPassDraft);
      setResetPassCopied(true);
      setTimeout(() => setResetPassCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored if blocked by browser context
    }
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPassTarget) return;
    if (resetPassDraft.length < 6) {
      setResetPassError('Kata sandi baru minimal 6 karakter.');
      return;
    }

    setUserActionBusy(true);
    setResetPassError(null);
    try {
      await adminResetUserPassword(resetPassTarget.uid, resetPassDraft);
      setUserNotice(
        `Kata sandi akun "${resetPassTarget.displayName}" berhasil direset. Sesi login lama pengguna tersebut telah dicabut.`
      );
      setResetPassTarget(null);
      setResetPassDraft('');
    } catch (err) {
      setResetPassError(err instanceof Error ? err.message : 'Gagal mereset kata sandi pengguna.');
    } finally {
      setUserActionBusy(false);
    }
  };

  // Announcement Handlers
  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid) return;
    const errMsg = validateAnnouncementInput({ title: annTitle, content: annContent });
    if (errMsg) {
      setAnnError(errMsg);
      return;
    }
    setAnnBusy(true);
    setAnnError(null);
    try {
      await adminCreateAnnouncement({
        title: annTitle,
        content: annContent,
        category: annCategory,
        published: annPublished,
      });
      setAnnModalOpen(false);
      setAnnTitle('');
      setAnnContent('');
      setAnnCategory('Umum');
      setAnnPublished(true);
    } catch (err) {
      setAnnError(err instanceof Error ? err.message : 'Gagal menerbitkan pengumuman.');
    } finally {
      setAnnBusy(false);
    }
  };

  const handleDeleteAnnouncement = async () => {
    if (!uid || !deleteAnnTarget) return;
    setAnnBusy(true);
    try {
      await adminDeleteAnnouncement(deleteAnnTarget.id);
      setDeleteAnnTarget(null);
    } finally {
      setAnnBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-100">Ikhtisar Undian Pacu</h1>
              <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
                Ringkasan iven perlombaan, master jalur terdaftar, dan antrean ACC login pengguna.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('appearance')}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-stone-700 bg-white hover:bg-stone-100 border border-stone-300 dark:text-stone-200 dark:bg-[#141010] dark:hover:bg-[#1D1515] dark:border-[#332424] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LayoutTemplate className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
                <span>Tampilan Login</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('events');
                  openCreateEventModal();
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Buat Iven Baru</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-5">
              <p className="text-xs font-medium text-stone-600 dark:text-stone-400">Total Iven</p>
              <p className="mt-2 font-mono text-3xl font-bold text-stone-900 dark:text-stone-100 tabular-nums">
                {kpis.totalEvents}
              </p>
              <p className="mt-1.5 text-xs text-stone-600 dark:text-stone-400">
                {kpis.activeEvents} iven sedang berlangsung
              </p>
            </div>
            <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-5">
              <p className="text-xs font-medium text-stone-600 dark:text-stone-400">Jalur Terdaftar</p>
              <p className="mt-2 font-mono text-3xl font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                {kpis.totalJalur}
              </p>
              <p className="mt-1.5 text-xs text-stone-600 dark:text-stone-400">Profil jalur &amp; klasemen poin</p>
            </div>
            <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-5">
              <p className="text-xs font-medium text-stone-600 dark:text-stone-400">Menunggu ACC Login</p>
              <p className="mt-2 font-mono text-3xl font-bold text-red-700 dark:text-red-400 tabular-nums">
                {kpis.pendingAcc}
              </p>
              <p className="mt-1.5 text-xs text-stone-600 dark:text-stone-400">
                {resetRequestsCount > 0
                  ? `${resetRequestsCount} permintaan reset sandi`
                  : 'Pengguna baru perlu disetujui'}
              </p>
            </div>
            <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-5">
              <p className="text-xs font-medium text-stone-600 dark:text-stone-400">Total Akun</p>
              <p className="mt-2 font-mono text-3xl font-bold text-stone-900 dark:text-stone-100 tabular-nums">
                {users.length}
              </p>
              <p className="mt-1.5 text-xs text-stone-600 dark:text-stone-400">Admin &amp; pengguna terdaftar</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Pending Login ACC Queue */}
            <div className="lg:col-span-6 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                  Antrean ACC Login Pengguna
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setApprovalFilter('pending');
                    setActiveTab('users');
                  }}
                  className="text-xs font-medium text-red-700 hover:text-red-800 dark:text-amber-300 dark:hover:text-amber-200 cursor-pointer"
                >
                  Kelola Semua
                </button>
              </div>
              {loadingUsers ? (
                <div className="p-6 space-y-3">
                  <div className="h-10 bg-stone-200/70 dark:bg-[#1D1515] rounded animate-pulse" />
                  <div className="h-10 bg-stone-200/70 dark:bg-[#1D1515] rounded animate-pulse" />
                </div>
              ) : pendingUsers.length === 0 ? (
                <div className="p-8 text-center">
                  <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-medium text-stone-800 dark:text-stone-200">Tidak ada antrean ACC</p>
                  <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                    Seluruh pengguna yang mendaftar sudah ditinjau.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-stone-200 dark:divide-[#221818]">
                  {pendingUsers.slice(0, 5).map((u) => (
                    <div key={u.uid} className="px-6 py-3.5 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-stone-900 dark:text-stone-100 truncate">{u.displayName}</p>
                        <p className="text-xs text-stone-600 dark:text-stone-400 truncate">{u.email}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void adminSetUserApproval(u.uid, 'approved')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded-md cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>ACC</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void adminSetUserApproval(u.uid, 'rejected')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 dark:text-red-300 dark:bg-red-950/60 dark:hover:bg-red-900/70 dark:border-red-800/60 rounded-md cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Tolak</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Active Events Preview */}
            <div className="lg:col-span-6 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                  Iven Terbaru
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('events')}
                  className="text-xs font-medium text-red-700 hover:text-red-800 dark:text-amber-300 dark:hover:text-amber-200 cursor-pointer"
                >
                  Semua Iven
                </button>
              </div>
              {loadingEvents ? (
                <div className="p-6 space-y-3">
                  <div className="h-10 bg-stone-200/70 dark:bg-[#1D1515] rounded animate-pulse" />
                  <div className="h-10 bg-stone-200/70 dark:bg-[#1D1515] rounded animate-pulse" />
                </div>
              ) : events.length === 0 ? (
                <div className="p-8 text-center">
                  <Trophy className="w-8 h-8 text-amber-500/70 dark:text-amber-400/60 mx-auto mb-2" />
                  <p className="text-sm font-medium text-stone-800 dark:text-stone-200">Belum ada iven</p>
                  <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                    Buat iven pertama untuk mulai mengundi jalur.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-stone-200 dark:divide-[#221818]">
                  {events.slice(0, 5).map((ev) => (
                    <div key={ev.id} className="px-6 py-3.5 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-10 rounded-lg overflow-hidden border border-stone-200 dark:border-[#332424] bg-stone-900 dark:bg-black shrink-0">
                          <SafeMediaImage
                            src={ev.fotoUrl}
                            fallbackSrc={DEFAULT_EVENT_IMAGE}
                            alt={ev.namaIven}
                            variant="event"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-stone-900 dark:text-stone-100 truncate">{ev.namaIven}</p>
                          <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5 truncate">
                            {ev.lokasi} · {formatEventDateRange(ev.tanggalMulai, ev.tanggalSelesai)} · +{ev.winPoints} poin/menang
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setJumpRoundNum(null);
                          setJumpMatchId(null);
                          setSelectedEventId(ev.id);
                          setActiveTab('events');
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 dark:text-amber-300 dark:bg-red-950/50 dark:hover:bg-red-900/60 dark:border-amber-500/30 rounded-md shrink-0 whitespace-nowrap cursor-pointer"
                      >
                        Buka Undian
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* IVEN & UNDIAN TAB */}
      {activeTab === 'events' && (
        selectedEvent ? (
          <EventDrawWorkspace
            event={selectedEvent}
            allJalur={jalurList}
            isAdminMode={true}
            initialRoundNumber={jumpRoundNum}
            highlightedMatchId={jumpMatchId}
            h2hPair={h2hJalurAId && h2hJalurBId ? [h2hJalurAId, h2hJalurBId] : null}
            onEditEvent={() => openEditEventModal(selectedEvent)}
            onInspectHeadToHead={(aId, bId) => {
              setH2hJalurAId(aId);
              setH2hJalurBId(bId);
              setActiveTab('head2head');
            }}
            onBack={() => {
              setSelectedEventId(null);
              setJumpRoundNum(null);
              setJumpMatchId(null);
            }}
          />
        ) : (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-100">Kelola Iven &amp; Undian</h1>
                <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
                  Buat beberapa iven, atur poin kemenangan tiap iven, masukkan jalur peserta, dan jalankan undian gugur.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setWatermarkModalOpen(true)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 dark:text-amber-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Stamp className="w-4 h-4 shrink-0" />
                  <span>Setting Kop &amp; PDF</span>
                </button>
                <button
                  type="button"
                  onClick={openCreateEventModal}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Tambah Iven</span>
                </button>
              </div>
            </div>

            {loadingEvents ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="h-44 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl animate-pulse" />
                <div className="h-44 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl animate-pulse" />
              </div>
            ) : events.length === 0 ? (
              <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-10 text-center">
                <Trophy className="w-8 h-8 text-amber-500/70 dark:text-amber-400/60 mx-auto mb-3" />
                <p className="text-sm font-medium text-stone-800 dark:text-stone-200">Belum ada iven pacu</p>
                <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                  Tambahkan iven baru untuk mengatur daftar peserta dan undian putaran.
                </p>
                <button
                  type="button"
                  onClick={openCreateEventModal}
                  className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-600 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Buat Iven Pertama</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {events.map((ev) => (
                  <div
                    key={ev.id}
                    className="group bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden flex flex-col justify-between hover:border-red-400 dark:hover:border-amber-500/45 transition-colors shadow-xs dark:shadow-none"
                  >
                    <div>
                      <div className="relative h-44 bg-black overflow-hidden">
                        <SafeMediaImage
                          src={ev.fotoUrl}
                          fallbackSrc={DEFAULT_EVENT_IMAGE}
                          alt={ev.namaIven}
                          variant="event"
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent" />
                        <div className="absolute inset-x-0 bottom-0 p-4 flex items-end justify-between gap-3">
                          <div className="min-w-0">
                            <EventStatusLabel status={ev.status} light />
                            <h2 className="mt-1 font-display text-lg font-bold text-white leading-snug line-clamp-2">
                              {ev.namaIven}
                            </h2>
                          </div>
                          <span className="text-xs font-mono font-semibold text-amber-300 tabular-nums whitespace-nowrap shrink-0">
                            +{ev.winPoints} poin/menang
                          </span>
                        </div>
                      </div>

                      <div className="p-5 pb-0 space-y-2">
                        <p className="text-xs text-stone-700 dark:text-stone-300">
                          {ev.lokasi} · {formatEventDateRange(ev.tanggalMulai, ev.tanggalSelesai)}
                        </p>
                        <p className="text-xs text-stone-600 dark:text-stone-400 font-mono tabular-nums">
                          {ev.participantIds?.length || 0} jalur peserta · Putaran aktif #{ev.currentRound}
                        </p>
                        {ev.championJalurName && (
                          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                            Juara: {ev.championJalurName}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="m-5 mb-5 pt-4 border-t border-stone-200 dark:border-[#221818] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditEventModal(ev)}
                          title="Edit info, foto & poin iven"
                          className="p-2 text-stone-500 hover:text-amber-700 hover:bg-amber-50 dark:text-stone-400 dark:hover:text-amber-300 dark:hover:bg-[#1E1616] rounded-md cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteEventTarget(ev)}
                          title="Hapus iven"
                          className="p-2 text-stone-500 hover:text-red-700 hover:bg-red-50 dark:text-stone-400 dark:hover:text-red-400 dark:hover:bg-red-950/60 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setJumpRoundNum(null);
                          setJumpMatchId(null);
                          setSelectedEventId(ev.id);
                        }}
                        className="px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-600 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Kelola Undian &amp; Peserta
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      )}

      {/* KELOLA JALUR TAB */}
      {activeTab === 'jalur' && (
        <div className="space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-100">Kelola Jalur</h1>
              <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
                Master data nama jalur, desa, kecamatan, kabupaten asal, serta ranking poin keseluruhan iven.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={recalcBusy}
                onClick={() => void handleRecalculatePoints()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-stone-700 bg-stone-100 border border-stone-300 hover:bg-stone-200 dark:text-stone-200 dark:bg-[#1B1414] dark:border-[#332424] dark:hover:bg-[#261C1C] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-amber-600 dark:text-amber-400 ${recalcBusy ? 'animate-spin' : ''}`} />
                <span>Hitung Ulang Poin</span>
              </button>
              <button
                type="button"
                onClick={() => setAiImportOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Import Jalur (AI)</span>
              </button>
              <button
                type="button"
                onClick={openCreateJalurModal}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-600 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Tambah Jalur</span>
              </button>
            </div>
          </div>

          <div className="relative w-full max-w-sm">
            <Search className="w-4 h-4 text-stone-400 dark:text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={jalurSearch}
              onChange={(e) => setJalurSearch(e.target.value)}
              placeholder="Cari jalur, desa, kecamatan, kabupaten..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#141010] dark:text-stone-100 dark:border-[#2D2020] dark:focus:border-amber-400 rounded-lg focus:outline-none placeholder:text-stone-500"
            />
          </div>

          <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden">
            {loadingJalur ? (
              <div className="p-6 space-y-3">
                <div className="h-11 bg-stone-200/70 dark:bg-[#1D1515] rounded animate-pulse" />
                <div className="h-11 bg-stone-200/70 dark:bg-[#1D1515] rounded animate-pulse" />
              </div>
            ) : filteredJalur.length === 0 ? (
              <div className="p-10 text-center">
                <Award className="w-8 h-8 text-amber-500/70 dark:text-amber-400/60 mx-auto mb-3" />
                <p className="text-sm font-medium text-stone-800 dark:text-stone-200">Belum ada jalur terdaftar</p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setAiImportOpen(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 rounded-lg cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Import Jalur (AI)</span>
                  </button>
                  <button
                    type="button"
                    onClick={openCreateJalurModal}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-600 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Jalur Pertama</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-stone-200 dark:border-[#2A1D1D] bg-[#FAF7F4] dark:bg-[#0E0B0B] text-xs font-medium text-stone-600 dark:text-stone-400">
                      <th className="py-3 px-5 whitespace-nowrap">Rank</th>
                      <th className="py-3 px-4">Nama Jalur</th>
                      <th className="py-3 px-4 whitespace-nowrap">Desa Asal</th>
                      <th className="py-3 px-4 whitespace-nowrap">Kecamatan Asal</th>
                      <th className="py-3 px-4 whitespace-nowrap">Kabupaten</th>
                      <th className="py-3 px-4 whitespace-nowrap">Alamat Singkat (PDF)</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Iven</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Menang</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Total Poin</th>
                      <th className="py-3 px-5 text-right whitespace-nowrap">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 dark:divide-[#221818] text-sm">
                    {filteredJalur.map((j) => {
                      const rank = jalurList.findIndex((item) => item.id === j.id) + 1;
                      const galleryCount = photosByJalur.get(j.id)?.length || 0;
                      return (
                        <tr key={j.id} className="hover:bg-[#FAF7F4] dark:hover:bg-[#1B1313] transition-colors">
                          <td className="py-3 px-5 font-mono text-xs font-semibold text-red-700 dark:text-amber-300 tabular-nums">
                            #{rank}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-lg overflow-hidden border border-stone-200 dark:border-[#332424] bg-stone-900 dark:bg-black shrink-0">
                                <SafeMediaImage
                                  src={j.fotoUrl}
                                  fallbackSrc={DEFAULT_JALUR_IMAGE}
                                  alt={j.namaJalur}
                                  variant="jalur"
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-stone-900 dark:text-stone-100 truncate">{j.namaJalur}</p>
                                {galleryCount > 0 && (
                                  <p className="text-xs text-stone-600 dark:text-stone-400 tabular-nums">
                                    {galleryCount} foto galeri
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-stone-800 dark:text-stone-200 whitespace-nowrap">{j.desaAsal}</td>
                          <td className="py-3 px-4 text-stone-700 dark:text-stone-300 whitespace-nowrap">{j.kecamatanAsal}</td>
                          <td className="py-3 px-4 text-stone-600 dark:text-stone-400 whitespace-nowrap">
                            {j.kabupatenAsal || '-'}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {j.alamatSingkat ? (
                              <span className="font-medium text-amber-800 dark:text-amber-300">
                                {j.alamatSingkat}
                              </span>
                            ) : (
                              <span className="text-xs italic text-stone-400 dark:text-stone-500">
                                Otomatis ({j.desaAsal}, {j.kecamatanAsal})
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-stone-600 dark:text-stone-400 tabular-nums">
                            {j.totalEvents}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-stone-700 dark:text-stone-300 tabular-nums">
                            {j.totalWins}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                            {j.totalPoints}
                          </td>
                          <td className="py-3 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setGalleryTargetJalur(j)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-200 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-md cursor-pointer"
                                title="Kelola galeri foto jalur"
                              >
                                <Images className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                <span className="tabular-nums">Galeri ({galleryCount})</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditJalurModal(j)}
                                className="p-1.5 text-stone-500 hover:text-amber-700 hover:bg-amber-50 dark:text-stone-400 dark:hover:text-amber-300 dark:hover:bg-[#1E1616] rounded cursor-pointer"
                                title="Edit profil & foto jalur"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteJalurTarget(j)}
                                className="p-1.5 text-stone-500 hover:text-red-700 hover:bg-red-50 dark:text-stone-400 dark:hover:text-red-400 dark:hover:bg-red-950/60 rounded cursor-pointer"
                                title="Hapus jalur"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* HEAD TO HEAD TAB */}
      {activeTab === 'head2head' && (
        <HeadToHeadPanel
          allJalur={jalurList}
          selectedAId={h2hJalurAId}
          selectedBId={h2hJalurBId}
          onSelectPair={(aId, bId) => {
            setH2hJalurAId(aId);
            setH2hJalurBId(bId);
          }}
          onOpenMatchInBracket={(eventId, roundNumber, matchId) => {
            setSelectedEventId(eventId);
            setJumpRoundNum(roundNumber);
            setJumpMatchId(matchId);
            setActiveTab('events');
          }}
        />
      )}

      {/* USER MANAGEMENT & LOGIN ACC TAB */}
      {activeTab === 'users' && (
        <div className="space-y-5">
          <div>
            <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-100">
              Kelola Pengguna &amp; ACC Login
            </h1>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
              Setujui (ACC) atau tolak login pengguna baru, atur peran, reset kata sandi pengguna, dan kelola keaktifan akun.
            </p>
          </div>

          {userNotice && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-700/50 dark:text-emerald-200 rounded-xl flex items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{userNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setUserNotice(null)}
                className="text-emerald-700 hover:text-emerald-900 dark:text-emerald-300 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1 p-1 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-lg">
                {(
                  [
                    { key: 'Semua', label: 'Semua' },
                    { key: 'pending', label: `Menunggu ACC (${pendingUsers.length})` },
                    { key: 'approved', label: 'Di-ACC' },
                    { key: 'rejected', label: 'Ditolak' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setApprovalFilter(item.key)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      approvalFilter === item.key
                        ? 'bg-red-700 text-white'
                        : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-1 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-lg">
                {(['Semua', 'admin', 'user'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setUserRoleFilter(r)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      userRoleFilter === r
                        ? 'bg-red-700 text-white'
                        : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                    }`}
                  >
                    {r === 'Semua' ? 'Semua Peran' : r === 'admin' ? 'Admin' : 'Pengguna'}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-stone-400 dark:text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Cari nama, email, asal..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#141010] dark:text-stone-100 dark:border-[#2D2020] dark:focus:border-amber-400 rounded-lg focus:outline-none placeholder:text-stone-500"
              />
            </div>
          </div>

          <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden">
            {loadingUsers ? (
              <div className="p-6 space-y-3">
                <div className="h-11 bg-stone-200/70 dark:bg-[#1D1515] rounded animate-pulse" />
                <div className="h-11 bg-stone-200/70 dark:bg-[#1D1515] rounded animate-pulse" />
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="p-10 text-center">
                <Users className="w-8 h-8 text-amber-500/70 dark:text-amber-400/60 mx-auto mb-3" />
                <p className="text-sm font-medium text-stone-800 dark:text-stone-200">Tidak ada pengguna ditemukan</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-stone-200 dark:border-[#2A1D1D] bg-[#FAF7F4] dark:bg-[#0E0B0B] text-xs font-medium text-stone-600 dark:text-stone-400">
                      <th className="py-3 px-5">Nama &amp; Email</th>
                      <th className="py-3 px-4 whitespace-nowrap">Asal / Unit</th>
                      <th className="py-3 px-4 whitespace-nowrap">Status ACC</th>
                      <th className="py-3 px-4 whitespace-nowrap">Peran</th>
                      <th className="py-3 px-4 whitespace-nowrap">Keaktifan</th>
                      <th className="py-3 px-5 text-right whitespace-nowrap">Tindakan Admin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 dark:divide-[#221818] text-sm">
                    {filteredUsers.map((u) => {
                      const isSelf = u.uid === uid;
                      const isRootAdmin = u.email === BOOTSTRAPPED_ADMIN_EMAIL;
                      const appStatus: ApprovalStatus =
                        u.approvalStatus || (u.role === 'admin' || isRootAdmin ? 'approved' : 'pending');
                      return (
                        <tr key={u.uid} className="hover:bg-[#FAF7F4] dark:hover:bg-[#1B1313] transition-colors">
                          <td className="py-3 px-5">
                            <div className="min-w-0">
                              <p className="font-medium text-stone-900 dark:text-stone-100 truncate">
                                {u.displayName}{' '}
                                {isSelf && <span className="text-xs text-stone-500 dark:text-stone-400">(Anda)</span>}
                              </p>
                              <p className="text-xs text-stone-600 dark:text-stone-400 truncate">{u.email}</p>
                              {u.passwordResetRequestedAt && (
                                <p className="mt-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                                  Minta Reset Sandi
                                </p>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-stone-700 dark:text-stone-300 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setDeptEditTarget(u);
                                setDeptValue(u.department || '');
                              }}
                              className="hover:text-red-700 dark:hover:text-amber-300 hover:underline underline-offset-2 cursor-pointer"
                            >
                              {u.department || 'Tetapkan asal'}
                            </button>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <ApprovalStatusLabel status={appStatus} />
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <UserRoleLabel role={u.role} />
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <AccountStatusLabel status={u.status} />
                          </td>
                          <td className="py-3 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {!isSelf && !isRootAdmin && appStatus !== 'approved' && (
                                <button
                                  type="button"
                                  onClick={() => void adminSetUserApproval(u.uid, 'approved')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded-md cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>ACC</span>
                                </button>
                              )}
                              {!isSelf && !isRootAdmin && appStatus === 'pending' && (
                                <button
                                  type="button"
                                  onClick={() => void adminSetUserApproval(u.uid, 'rejected')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 dark:text-red-300 dark:bg-red-950/60 dark:hover:bg-red-900/70 dark:border-red-800/60 rounded-md cursor-pointer"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>Tolak</span>
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={isSelf || isRootAdmin}
                                onClick={() => openResetPassModal(u)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 dark:text-amber-300 dark:bg-amber-950/40 dark:hover:bg-amber-900/50 dark:border-amber-500/35 disabled:opacity-35 disabled:cursor-not-allowed rounded-md cursor-pointer"
                                title="Reset kata sandi pengguna"
                              >
                                <KeyRound className="w-3.5 h-3.5" />
                                <span>Reset Sandi</span>
                              </button>

                              <button
                                type="button"
                                disabled={isSelf || isRootAdmin}
                                onClick={() => setConfirmRoleTarget(u)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-200 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] disabled:opacity-35 disabled:cursor-not-allowed rounded-md cursor-pointer"
                              >
                                {u.role === 'admin' ? (
                                  <>
                                    <UserCheck className="w-3.5 h-3.5" />
                                    <span>Pengguna</span>
                                  </>
                                ) : (
                                  <>
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                    <span>Admin</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                disabled={isSelf || isRootAdmin}
                                onClick={() => setConfirmStatusTarget(u)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer ${
                                  u.status === 'active'
                                    ? 'text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 dark:text-red-300 dark:bg-red-950/60 dark:hover:bg-red-900/70 dark:border-red-800/60'
                                    : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/70 dark:border-emerald-800/60'
                                }`}
                              >
                                <Ban className="w-3.5 h-3.5" />
                                <span>{u.status === 'active' ? 'Nonaktif' : 'Aktifkan'}</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ANNOUNCEMENTS TAB */}
      {activeTab === 'announcements' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-100">Kelola Pengumuman</h1>
              <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
                Terbitkan jadwal undian dan informasi resmi kepada seluruh pengguna.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAnnModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Buat Pengumuman</span>
            </button>
          </div>

          {loadingAnnouncements ? (
            <div className="space-y-4">
              <div className="h-28 bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl animate-pulse" />
            </div>
          ) : announcements.length === 0 ? (
            <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-10 text-center">
              <Bell className="w-8 h-8 text-amber-500/70 dark:text-amber-400/60 mx-auto mb-3" />
              <p className="text-sm font-medium text-stone-800 dark:text-stone-200">Belum ada pengumuman</p>
            </div>
          ) : (
            <div className="space-y-4">
              {announcements.map((ann) => (
                <div
                  key={ann.id}
                  className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                      <span className="font-medium text-amber-700 dark:text-amber-300">{ann.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className={ann.published ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-amber-700 dark:text-amber-300 font-medium'}>
                        {ann.published ? 'Tayang' : 'Draf'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatDateTime(ann.createdAt)}</span>
                    </div>
                    <h2 className="mt-2 font-display text-lg font-bold text-stone-900 dark:text-stone-100">
                      {ann.title}
                    </h2>
                    <p className="mt-2 text-sm text-stone-700 dark:text-stone-300 whitespace-pre-line">{ann.content}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        void adminToggleAnnouncementPublish(ann.id, !ann.published)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-200 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg cursor-pointer"
                    >
                      {ann.published ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>{ann.published ? 'Draf' : 'Tayangkan'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteAnnTarget(ann)}
                      className="p-2 text-stone-500 hover:text-red-700 hover:bg-red-50 dark:text-stone-400 dark:hover:text-red-400 dark:hover:bg-red-950/60 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* LANDING APPEARANCE TAB */}
      {activeTab === 'appearance' && (
        <LandingAppearancePanel
          config={landingConfig}
          loading={loadingOverview}
          onSaved={setLandingConfig}
        />
      )}

      {/* AUDIT LOG TAB */}
      {activeTab === 'audit' && (
        <div className="space-y-5">
          <div>
            <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-100">Log Aktivitas Sistem</h1>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
              Catatan permanen seluruh undian, penetapan pemenang, ACC pengguna, reset sandi, dan perubahan jalur.
            </p>
          </div>

          <div className="bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden">
            {loadingAudit ? (
              <div className="p-6 space-y-3">
                <div className="h-10 bg-stone-200/70 dark:bg-[#1D1515] rounded animate-pulse" />
              </div>
            ) : auditLogs.length === 0 ? (
              <div className="p-10 text-center">
                <History className="w-8 h-8 text-amber-500/70 dark:text-amber-400/60 mx-auto mb-3" />
                <p className="text-sm font-medium text-stone-800 dark:text-stone-200">Belum ada catatan audit</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-stone-200 dark:border-[#2A1D1D] bg-[#FAF7F4] dark:bg-[#0E0B0B] text-xs font-medium text-stone-600 dark:text-stone-400">
                      <th className="py-3 px-5 whitespace-nowrap">Waktu</th>
                      <th className="py-3 px-4 whitespace-nowrap">Admin</th>
                      <th className="py-3 px-4 whitespace-nowrap">Aksi</th>
                      <th className="py-3 px-4 whitespace-nowrap">Sasaran</th>
                      <th className="py-3 px-5">Rincian</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 dark:divide-[#221818] text-sm">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-[#FAF7F4] dark:hover:bg-[#1B1313]">
                        <td className="py-3 px-5 text-xs font-mono text-stone-600 dark:text-stone-400 tabular-nums whitespace-nowrap">
                          {formatDateTime(log.createdAt)}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-stone-900 dark:text-stone-100 whitespace-nowrap">
                          {log.actorName}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-red-700 dark:text-amber-300 whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="py-3 px-4 text-xs text-stone-700 dark:text-stone-300 whitespace-nowrap">
                          {log.targetLabel}
                        </td>
                        <td className="py-3 px-5 text-xs text-stone-600 dark:text-stone-400">{log.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* EVENT CREATE/EDIT MODAL */}
      {eventModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden max-h-[90vh] flex flex-col shadow-2xl">
            <div className="h-0.5 bg-gradient-to-r from-red-700 via-amber-400 to-red-700 shrink-0" />
            <div className="px-6 py-4 border-b border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between shrink-0">
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                {editingEvent ? 'Ubah Info & Foto Iven' : 'Buat Iven Pacu Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setEventModalOpen(false)}
                className="p-1 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEvent} className="p-6 space-y-4 overflow-y-auto">
              <ImagePickerField
                label="Foto Sampul Iven (Opsional)"
                value={evFotoUrl}
                onChange={setEvFotoUrl}
                fallbackPreview={DEFAULT_EVENT_IMAGE}
                aspectClass="aspect-[16/9]"
                helperText="Ditampilkan pada kartu daftar iven dan banner atas bagan undian."
              />

              <div>
                <label htmlFor="evName" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Nama Iven
                </label>
                <input
                  id="evName"
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.EVENT_NAME_MAX}
                  value={evName}
                  onChange={(e) => setEvName(e.target.value)}
                  placeholder="Contoh: Pacu Jalur Tepian Narosa 2026"
                  className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400 placeholder:text-stone-500"
                />
              </div>

              <div>
                <label htmlFor="evLokasi" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Lokasi Tepian
                </label>
                <input
                  id="evLokasi"
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.LOKASI_MAX}
                  value={evLokasi}
                  onChange={(e) => setEvLokasi(e.target.value)}
                  placeholder="Contoh: Tepian Narosa, Teluk Kuantan"
                  className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400 placeholder:text-stone-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="evDate" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Dari Tanggal
                  </label>
                  <input
                    id="evDate"
                    type="date"
                    required
                    value={evDate}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setEvDate(nextStart);
                      if (!evEndDate || (nextStart && evEndDate < nextStart)) {
                        setEvEndDate(nextStart);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400"
                  />
                </div>
                <div>
                  <label htmlFor="evEndDate" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Sampai Tanggal
                  </label>
                  <input
                    id="evEndDate"
                    type="date"
                    required
                    min={evDate || undefined}
                    value={evEndDate}
                    onChange={(e) => setEvEndDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400"
                  />
                </div>
                <div>
                  <label htmlFor="evPts" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Poin per Menang
                  </label>
                  <input
                    id="evPts"
                    type="number"
                    min={1}
                    max={SCHEMA_LIMITS.WIN_POINTS_MAX}
                    required
                    value={evWinPoints}
                    onChange={(e) => setEvWinPoints(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400"
                  />
                </div>
                <div>
                  <label htmlFor="evStatus" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Status Iven
                  </label>
                  <select
                    id="evStatus"
                    value={evStatus}
                    onChange={(e) => setEvStatus(e.target.value as EventStatus)}
                    className="w-full px-3 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:border-[#332424] rounded-lg dark:bg-[#0B0909] dark:text-stone-100 focus:outline-none dark:focus:border-amber-400"
                  >
                    {EVENT_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {evError && (
                <p className="text-sm text-red-800 bg-red-50 border border-red-200 dark:text-red-200 dark:bg-red-950/60 dark:border-red-800/70 rounded-lg p-3">
                  {evError}
                </p>
              )}

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEventModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={evBusy}
                  className="px-5 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {evBusy ? 'Menyimpan...' : 'Simpan Iven'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE EVENT MODAL */}
      {deleteEventTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">Hapus Iven?</h2>
            <p className="text-sm text-stone-700 dark:text-stone-300">
              Iven <span className="font-semibold text-red-700 dark:text-amber-300">&quot;{deleteEventTarget.namaIven}&quot;</span> beserta
              seluruh putaran dan hasil hilirnya akan dihapus permanen. Poin jalur akan dihitung ulang.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteEventTarget(null)}
                className="px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={evBusy}
                onClick={() => void handleDeleteEvent()}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {evBusy ? 'Menghapus...' : 'Ya, Hapus Iven'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* JALUR CREATE/EDIT MODAL */}
      {jalurModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden max-h-[90vh] flex flex-col shadow-2xl">
            <div className="h-0.5 bg-gradient-to-r from-red-700 via-amber-400 to-red-700 shrink-0" />
            <div className="px-6 py-4 border-b border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between shrink-0">
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                {editingJalur ? 'Edit Profil & Foto Jalur' : 'Tambah Jalur Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setJalurModalOpen(false)}
                className="p-1 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveJalur} className="p-6 space-y-4 overflow-y-auto">
              <ImagePickerField
                label="Foto Profil Jalur (Opsional)"
                value={jFotoUrl}
                onChange={setJFotoUrl}
                fallbackPreview={DEFAULT_JALUR_IMAGE}
                aspectClass="aspect-[4/3]"
                helperText="Foto utama yang tampil di profil jalur, kartu unggulan, dan bagan hilir."
              />

              <div>
                <label htmlFor="jNama" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Nama Jalur
                </label>
                <input
                  id="jNama"
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.JALUR_NAME_MAX}
                  value={jNama}
                  onChange={(e) => setJNama(e.target.value)}
                  placeholder="Contoh: Siposan Rimbo"
                  className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400 placeholder:text-stone-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="jDesa" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Desa Asal
                  </label>
                  <input
                    id="jDesa"
                    type="text"
                    required
                    maxLength={SCHEMA_LIMITS.DESA_MAX}
                    value={jDesa}
                    onChange={(e) => setJDesa(e.target.value)}
                    placeholder="Contoh: Pauh Angit"
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400 placeholder:text-stone-500"
                  />
                </div>
                <div>
                  <label htmlFor="jKec" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Kecamatan Asal
                  </label>
                  <input
                    id="jKec"
                    type="text"
                    required
                    maxLength={SCHEMA_LIMITS.KECAMATAN_MAX}
                    value={jKec}
                    onChange={(e) => setJKec(e.target.value)}
                    placeholder="Contoh: Pangean"
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400 placeholder:text-stone-500"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="jKab" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Kabupaten Asal
                </label>
                <input
                  id="jKab"
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.KABUPATEN_MAX}
                  value={jKab}
                  onChange={(e) => setJKab(e.target.value)}
                  placeholder="Contoh: Kuantan Singingi"
                  className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400 placeholder:text-stone-500"
                />
              </div>

              <div>
                <label htmlFor="jAlamatSingkat" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Alamat Singkatan (Ekspor PDF)
                </label>
                <input
                  id="jAlamatSingkat"
                  type="text"
                  maxLength={SCHEMA_LIMITS.ALAMAT_SINGKAT_MAX}
                  value={jAlamatSingkat}
                  onChange={(e) => setJAlamatSingkat(e.target.value)}
                  placeholder="Contoh: Pauh Angit, Pangean"
                  className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400 placeholder:text-stone-500"
                />
                <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                  Singkatan alamat yang ditampilkan pada kolom alamat saat ekspor PDF undian. Jika dikosongkan, otomatis memakai Desa &amp; Kecamatan.
                </p>
              </div>

              {jError && (
                <p className="text-sm text-red-800 bg-red-50 border border-red-200 dark:text-red-200 dark:bg-red-950/60 dark:border-red-800/70 rounded-lg p-3">
                  {jError}
                </p>
              )}

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setJalurModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={jBusy}
                  className="px-5 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {jBusy ? 'Menyimpan...' : 'Simpan Jalur'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* AI PASTE-IMPORT MODAL */}
      {aiImportOpen && (
        <AiJalurImportModal
          existingNames={existingJalurNames}
          onImported={() => {}}
          onClose={() => setAiImportOpen(false)}
        />
      )}

      {/* DELETE JALUR MODAL */}
      {deleteJalurTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">Hapus Jalur?</h2>
            <p className="text-sm text-stone-700 dark:text-stone-300">
              Data jalur <span className="font-semibold text-red-700 dark:text-amber-300">&quot;{deleteJalurTarget.namaJalur}&quot;</span> akan
              dihapus dari daftar master.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteJalurTarget(null)}
                className="px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={jBusy}
                onClick={() => void handleDeleteJalur()}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {jBusy ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RESET USER PASSWORD MODAL */}
      {resetPassTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden shadow-2xl">
            <div className="h-0.5 bg-gradient-to-r from-red-700 via-amber-400 to-red-700" />
            <div className="px-6 py-4 border-b border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                  Reset Kata Sandi Pengguna
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setResetPassTarget(null)}
                className="p-1 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmResetPassword} className="p-6 space-y-4">
              <div className="p-3 bg-[#FAF7F4] dark:bg-[#0E0B0B] border border-stone-200 dark:border-[#2A1D1D] rounded-lg">
                <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">{resetPassTarget.displayName}</p>
                <p className="text-xs text-stone-600 dark:text-stone-400">{resetPassTarget.email}</p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="adminResetPass" className="text-xs font-medium text-stone-700 dark:text-stone-300">
                    Kata Sandi Baru (Minimal 6 Karakter)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetPassDraft(generateRandomPassword());
                      setResetPassCopied(false);
                    }}
                    className="text-xs font-medium text-red-700 hover:text-red-800 dark:text-amber-300 dark:hover:text-amber-200 cursor-pointer"
                  >
                    Buat Sandi Acak
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      id="adminResetPass"
                      type={resetPassShow ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={resetPassDraft}
                      onChange={(e) => {
                        setResetPassDraft(e.target.value);
                        setResetPassCopied(false);
                      }}
                      className="w-full pr-9 pl-3.5 py-2 text-sm font-mono bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400"
                    />
                    <button
                      type="button"
                      onClick={() => setResetPassShow((p) => !p)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200 cursor-pointer"
                      title={resetPassShow ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                    >
                      {resetPassShow ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyResetPass()}
                    title="Salin kata sandi"
                    className="px-3 py-2 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-200 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>{resetPassCopied ? 'Tersalin' : 'Salin'}</span>
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  Catat atau salin kata sandi baru ini untuk diberikan kepada pengguna. Semua sesi login lama milik akun ini akan otomatis dihentikan.
                </p>
              </div>

              {resetPassError && (
                <p className="text-xs text-red-800 bg-red-50 border border-red-200 dark:text-red-200 dark:bg-red-950/60 dark:border-red-800/70 rounded-lg p-3">
                  {resetPassError}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setResetPassTarget(null)}
                  className="px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={userActionBusy}
                  className="px-4 py-2 text-sm font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {userActionBusy ? 'Menyimpan...' : 'Simpan Sandi Baru'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM ROLE CHANGE MODAL */}
      {confirmRoleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                  {confirmRoleTarget.role === 'admin'
                    ? 'Cabut Hak Akses Admin?'
                    : 'Promosikan Menjadi Admin?'}
                </h2>
                <p className="mt-1 text-sm text-stone-700 dark:text-stone-300">
                  Akun <span className="font-medium text-red-700 dark:text-amber-300">{confirmRoleTarget.email}</span> akan
                  diubah perannya menjadi{' '}
                  <span className="font-semibold text-stone-900 dark:text-stone-100">
                    {confirmRoleTarget.role === 'admin' ? 'Pengguna' : 'Administrator'}
                  </span>
                  .
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmRoleTarget(null)}
                className="px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={userActionBusy}
                onClick={() => void handleConfirmRoleChange()}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {userActionBusy ? 'Memproses...' : 'Konfirmasi'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM STATUS CHANGE MODAL */}
      {confirmStatusTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
              {confirmStatusTarget.status === 'active'
                ? 'Tangguhkan Akun?'
                : 'Aktifkan Kembali Akun?'}
            </h2>
            <p className="text-sm text-stone-700 dark:text-stone-300">
              {confirmStatusTarget.status === 'active'
                ? `Akun ${confirmStatusTarget.email} akan ditangguhkan.`
                : `Akun ${confirmStatusTarget.email} akan diaktifkan kembali.`}
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmStatusTarget(null)}
                className="px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={userActionBusy}
                onClick={() => void handleConfirmStatusChange()}
                className={`px-4 py-2 text-sm font-semibold text-white rounded-lg disabled:opacity-50 cursor-pointer ${
                  confirmStatusTarget.status === 'active'
                    ? 'bg-red-700 hover:bg-red-600'
                    : 'bg-emerald-700 hover:bg-emerald-600'
                }`}
              >
                {userActionBusy ? 'Memproses...' : 'Ya, Lanjutkan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EDIT DEPARTMENT MODAL */}
      {deptEditTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
              Atur Asal / Unit Pengguna
            </h2>
            <p className="text-xs font-medium text-red-700 dark:text-amber-300">{deptEditTarget.displayName}</p>
            <form onSubmit={handleSaveDepartment} className="space-y-4">
              <input
                type="text"
                maxLength={SCHEMA_LIMITS.DEPARTMENT_MAX}
                value={deptValue}
                onChange={(e) => setDeptValue(e.target.value)}
                placeholder="Kecamatan / desa / instansi..."
                className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400 placeholder:text-stone-500"
              />
              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setDeptEditTarget(null)}
                  className="px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={userActionBusy}
                  className="px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {userActionBusy ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE ANNOUNCEMENT MODAL */}
      {annModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden shadow-2xl">
            <div className="h-0.5 bg-gradient-to-r from-red-700 via-amber-400 to-red-700" />
            <div className="px-6 py-4 border-b border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                Terbitkan Pengumuman Baru
              </h2>
              <button
                type="button"
                onClick={() => setAnnModalOpen(false)}
                className="p-1 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateAnnouncement} className="p-6 space-y-4">
              <div>
                <label htmlFor="annTitle" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Judul Pengumuman
                </label>
                <input
                  id="annTitle"
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.ANNOUNCEMENT_TITLE_MAX}
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="annCategory" className="block text-sm font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Kategori
                  </label>
                  <select
                    id="annCategory"
                    value={annCategory}
                    onChange={(e) => setAnnCategory(e.target.value as AnnouncementCategory)}
                    className="w-full px-3 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:border-[#332424] rounded-lg dark:bg-[#0B0909] dark:text-stone-100 focus:outline-none dark:focus:border-amber-400"
                  >
                    {ANNOUNCEMENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-sm text-stone-700 dark:text-stone-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={annPublished}
                      onChange={(e) => setAnnPublished(e.target.checked)}
                      className="w-4 h-4 rounded border-stone-300 dark:border-[#332424] bg-[#FAF7F4] dark:bg-[#0B0909] accent-red-700 dark:accent-amber-400"
                    />
                    <span>Langsung tayangkan</span>
                  </label>
                </div>
              </div>

              <div>
                <textarea
                  rows={5}
                  required
                  maxLength={SCHEMA_LIMITS.ANNOUNCEMENT_CONTENT_MAX}
                  value={annContent}
                  onChange={(e) => setAnnContent(e.target.value)}
                  placeholder="Isi pengumuman..."
                  className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 focus:border-red-700 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none dark:focus:border-amber-400 placeholder:text-stone-500"
                />
              </div>

              {annError && (
                <p className="text-sm text-red-800 bg-red-50 border border-red-200 dark:text-red-200 dark:bg-red-950/60 dark:border-red-800/70 rounded-lg p-3">
                  {annError}
                </p>
              )}

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setAnnModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={annBusy}
                  className="px-5 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {annBusy ? 'Menyimpan...' : 'Simpan Pengumuman'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE ANNOUNCEMENT MODAL */}
      {deleteAnnTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">Hapus Pengumuman?</h2>
            <p className="text-sm text-stone-700 dark:text-stone-300">
              Pengumuman <span className="font-semibold text-red-700 dark:text-amber-300">&quot;{deleteAnnTarget.title}&quot;</span> akan
              dihapus permanen.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteAnnTarget(null)}
                className="px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={annBusy}
                onClick={() => void handleDeleteAnnouncement()}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {annBusy ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* JALUR GALLERY MANAGER MODAL */}
      {galleryTargetJalur && (
        <JalurGalleryManagerModal
          jalur={galleryTargetJalur}
          photos={photosByJalur.get(galleryTargetJalur.id) || []}
          onClose={() => setGalleryTargetJalur(null)}
        />
      )}

      {/* PDF WATERMARK SETTINGS MODAL */}
      <WatermarkSettingsModal
        open={watermarkModalOpen}
        config={pdfWatermarkConfig}
        onClose={() => setWatermarkModalOpen(false)}
        onSaved={(updated) => setPdfWatermarkConfig(updated)}
      />
    </div>
  );
}
