import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Ban,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  CloudUpload,
  Database,
  Eye,
  EyeOff,
  History,
  Images,
  Inbox,
  KeyRound,
  LayoutTemplate,
  Lock,
  Newspaper,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stamp,
  Tag,
  Trash2,
  Trophy,
  UserCheck,
  Users,
  Wand2,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { formatJalurDisplayName } from '../lib/themeUtils';
import {
  adminCreateAnnouncement,
  adminCreateArticle,
  adminDeleteAnnouncement,
  adminDeleteArticle,
  adminDeleteSuggestion,
  adminDeleteUser,
  adminGenerateMatchSummaryDraft,
  adminSetJalurPhotoApproval,
  adminSetUserApproval,
  adminSetUserPassword,
  adminToggleAnnouncementPublish,
  adminToggleUserRole,
  adminToggleUserStatus,
  adminUpdateArticle,
  adminUpdateEventChampions,
  adminUpdateJalurTukang,
  adminUpdateSuggestionStatus,
  adminUpdateUserDepartment,
  adminUpdateUserPhoto,
  createJalur,
  createPacuEvent,
  deleteJalur,
  deletePacuEvent,
  fetchAdminOverview,
  fetchEventDraw,
  recalculateAllJalurPoints,
  updateAdminPortalSettings,
  updateJalur,
  updatePacuEvent,
} from '../lib/apiService';
import { formatReadableFirebaseError } from '../lib/firebase';
import {
  checkFirebaseSyncHealth,
  type FirebaseHealthReport,
  type FirebaseSyncSummary,
  syncAllDataToFirebase,
} from '../lib/firebaseSync';
import { formatDateTime, formatEventDateRange } from '../lib/format';
import { extractLatestWinnersPodium } from '../lib/podiumUtils';
import {
  SCHEMA_LIMITS,
  validateAnnouncementInput,
  validateArticleInput,
  validateEventInput,
  validateJalurInput,
} from '../lib/validation';
import {
  Announcement,
  AnnouncementCategory,
  ApprovalStatus,
  Article,
  ArticleCategory,
  AuditLog,
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_ARTICLE_CATEGORIES,
  DEFAULT_LANDING_CONFIG,
  DEFAULT_PDF_WATERMARK_CONFIG,
  DEFAULT_PORTAL_SETTINGS,
  DEFAULT_SPONSOR_CONFIG,
  DEFAULT_THEME_CONFIG,
  DEFAULT_TUKANG_CATEGORIES,
  EventChampionEntry,
  EventStatus,
  getEventPredictionStatus,
  Jalur,
  JalurPhoto,
  LandingConfig,
  PacuEvent,
  PdfWatermarkConfig,
  PortalSettingsConfig,
  SponsorConfig,
  Suggestion,
  SuggestionStatus,
  ThemeConfig,
  TukangMember,
  UserProfile,
  UserRole,
} from '../types/models';
import { AiJalurImportModal } from './AiJalurImportModal';
import { AdminTab } from './AppShell';
import { DatabaseQuotaBackupPanel } from './DatabaseQuotaBackupPanel';
import { EventDrawWorkspace } from './EventDrawWorkspace';
import { HeadToHeadPanel } from './HeadToHeadPanel';
import { ImagePickerField } from './ImagePickerField';
import { JalurGalleryManagerModal } from './JalurGalleryManagerModal';
import { JalurName } from './JalurName';
import { LandingAppearancePanel } from './LandingAppearancePanel';
import { DEFAULT_EVENT_IMAGE, DEFAULT_JALUR_IMAGE, SafeMediaImage } from './SafeMediaImage';
import {
  AccountStatusLabel,
  ApprovalStatusLabel,
  EventStatusLabel,
  UserRoleLabel,
} from './StatusText';
import { WatermarkSettingsModal } from './WatermarkSettingsModal';

interface AdminPortalProps {
  activeTab: AdminTab;
  setActiveTab: (tab: AdminTab) => void;
}

const ANNOUNCEMENT_CATEGORIES: AnnouncementCategory[] = [
  'Umum',
  'Keamanan',
  'Pemeliharaan',
  'Kebijakan',
];
const EVENT_STATUS_OPTIONS: EventStatus[] = ['Akan Datang', 'Berlangsung', 'Selesai'];
const SUGGESTION_STATUS_OPTIONS: SuggestionStatus[] = ['Baru', 'Dibaca', 'Selesai'];

function toDateTimeLocalValue(ms?: number | null): string {
  if (!ms || !Number.isFinite(ms)) return '';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromDateTimeLocalValue(val: string): number | null {
  const clean = val.trim();
  if (!clean) return null;
  const parsed = Date.parse(clean);
  return Number.isFinite(parsed) ? parsed : null;
}

export function AdminPortal({ activeTab, setActiveTab }: AdminPortalProps) {
  const {
    user,
    firebaseUser,
    authReady,
    isAdmin,
    syncVersion,
    refreshPublicPortal,
    firebaseClientEnabled,
  } = useAuth();
  const { jalurUseAlphabetOnly, jalurTextTransform, setDefaultJalurPhotoUrl } = useTheme();
  const uid = user?.uid;

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [jalurList, setJalurList] = useState<Jalur[]>([]);
  const [jalurPhotos, setJalurPhotos] = useState<JalurPhoto[]>([]);
  const [events, setEvents] = useState<PacuEvent[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [landingConfig, setLandingConfig] = useState<LandingConfig>(DEFAULT_LANDING_CONFIG);
  const [pdfWatermarkConfig, setPdfWatermarkConfig] = useState<PdfWatermarkConfig>(
    DEFAULT_PDF_WATERMARK_CONFIG
  );
  const [sponsorConfig, setSponsorConfig] = useState<SponsorConfig>(DEFAULT_SPONSOR_CONFIG);
  const [themeConfig, setThemeConfig] = useState<ThemeConfig>(DEFAULT_THEME_CONFIG);
  const [portalSettings, setPortalSettings] =
    useState<PortalSettingsConfig>(DEFAULT_PORTAL_SETTINGS);
  const [watermarkModalOpen, setWatermarkModalOpen] = useState(false);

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
  const [evEstimatedJalur, setEvEstimatedJalur] = useState('0');
  const [evStatus, setEvStatus] = useState<EventStatus>('Akan Datang');
  const [evFotoUrl, setEvFotoUrl] = useState('');
  const [evStreamUrl, setEvStreamUrl] = useState('');
  const [evDescription, setEvDescription] = useState('');
  const [evPredictionsClosed, setEvPredictionsClosed] = useState(false);
  const [evPredictionsCloseAt, setEvPredictionsCloseAt] = useState('');
  const [evError, setEvError] = useState<string | null>(null);
  const [evBusy, setEvBusy] = useState(false);
  const [deleteEventTarget, setDeleteEventTarget] = useState<PacuEvent | null>(null);

  // Event Champions Podium Modal (#4)
  const [championsTargetEvent, setChampionsTargetEvent] = useState<PacuEvent | null>(null);
  const [championRows, setChampionRows] = useState<EventChampionEntry[]>([]);
  const [championsMarkFinished, setChampionsMarkFinished] = useState(false);
  const [championsBusy, setChampionsBusy] = useState(false);
  const [championsAutoLoading, setChampionsAutoLoading] = useState(false);
  const [championsAutoNotice, setChampionsAutoNotice] = useState<string | null>(null);
  const [championsError, setChampionsError] = useState<string | null>(null);

  // Jalur Form Modal, Tukang Modal, AI Import & Gallery Modal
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
  const [tukangTargetJalur, setTukangTargetJalur] = useState<Jalur | null>(null);
  const [tukangRows, setTukangRows] = useState<TukangMember[]>([]);
  const [tukangBusy, setTukangBusy] = useState(false);
  const [tukangError, setTukangError] = useState<string | null>(null);
  const [quickNewCategory, setQuickNewCategory] = useState('');
  const [quickCatBusy, setQuickCatBusy] = useState(false);
  const [recalcBusy, setRecalcBusy] = useState(false);
  const [photoApprovalBusyId, setPhotoApprovalBusyId] = useState<string | null>(null);
  const [defaultJalurPhotoModalOpen, setDefaultJalurPhotoModalOpen] = useState(false);
  const [defaultJalurPhotoDraft, setDefaultJalurPhotoDraft] = useState('');
  const [defaultJalurPhotoBusy, setDefaultJalurPhotoBusy] = useState(false);
  const [defaultJalurPhotoError, setDefaultJalurPhotoError] = useState<string | null>(null);

  // User ACC, Role, Avatar & Delete Management (#1 & #10)
  const [userSearch, setUserSearch] = useState('');
  const [approvalFilter, setApprovalFilter] = useState<'Semua' | ApprovalStatus>('Semua');
  const [userRoleFilter, setUserRoleFilter] = useState<'Semua' | UserRole>('Semua');
  const [confirmRoleTarget, setConfirmRoleTarget] = useState<UserProfile | null>(null);
  const [confirmStatusTarget, setConfirmStatusTarget] = useState<UserProfile | null>(null);
  const [deptEditTarget, setDeptEditTarget] = useState<UserProfile | null>(null);
  const [deptValue, setDeptValue] = useState('');
  const [photoEditTarget, setPhotoEditTarget] = useState<UserProfile | null>(null);
  const [photoEditUrl, setPhotoEditUrl] = useState('');
  const [deleteUserTarget, setDeleteUserTarget] = useState<UserProfile | null>(null);
  const [passwordEditTarget, setPasswordEditTarget] = useState<UserProfile | null>(null);
  const [newUserPassword, setNewUserPassword] = useState('');
  const [passwordModalError, setPasswordModalError] = useState<string | null>(null);
  const [userNotice, setUserNotice] = useState<string | null>(null);
  const [userActionBusy, setUserActionBusy] = useState(false);

  // Community Inbox: Suggestions (#6) & Media Articles
  const [inboxSubTab, setInboxSubTab] = useState<'suggestions' | 'articles'>('suggestions');
  const [suggestionFilter, setSuggestionFilter] = useState<'Semua' | SuggestionStatus>('Semua');
  const [deleteSuggestionTarget, setDeleteSuggestionTarget] = useState<Suggestion | null>(null);
  const [inboxBusyId, setInboxBusyId] = useState<string | null>(null);

  const [articleModalOpen, setArticleModalOpen] = useState(false);
  const [editingArticle, setEditingArticle] = useState<Article | null>(null);
  const [artTitle, setArtTitle] = useState('');
  const [artCategory, setArtCategory] = useState<ArticleCategory>('Berita');
  const [artSummary, setArtSummary] = useState('');
  const [artContent, setArtContent] = useState('');
  const [artImageUrl, setArtImageUrl] = useState('');
  const [artPublished, setArtPublished] = useState(true);
  const [artError, setArtError] = useState<string | null>(null);
  const [artBusy, setArtBusy] = useState(false);
  const [deleteArticleTarget, setDeleteArticleTarget] = useState<Article | null>(null);
  const [genNewsEventId, setGenNewsEventId] = useState('');
  const [genNewsBusy, setGenNewsBusy] = useState(false);
  const [adminArticleCatFilter, setAdminArticleCatFilter] = useState<string>('Semua');
  const [articleCatManagerOpen, setArticleCatManagerOpen] = useState(false);
  const [newArticleCatName, setNewArticleCatName] = useState('');
  const [editingArticleCatOld, setEditingArticleCatOld] = useState<string | null>(null);
  const [editingArticleCatVal, setEditingArticleCatVal] = useState('');
  const [articleCatBusy, setArticleCatBusy] = useState(false);
  const [articleCatMsg, setArticleCatMsg] = useState<string | null>(null);
  const [quickNewArticleCat, setQuickNewArticleCat] = useState('');
  const [quickArticleCatBusy, setQuickArticleCatBusy] = useState(false);

  // Announcements Modal
  const [annModalOpen, setAnnModalOpen] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annCategory, setAnnCategory] = useState<AnnouncementCategory>('Umum');
  const [annContent, setAnnContent] = useState('');
  const [annPublished, setAnnPublished] = useState(true);
  const [annError, setAnnError] = useState<string | null>(null);
  const [annBusy, setAnnBusy] = useState(false);
  const [deleteAnnTarget, setDeleteAnnTarget] = useState<Announcement | null>(null);

  // Firebase Sync Health & Manual Trigger
  const [fbHealth, setFbHealth] = useState<FirebaseHealthReport | null>(null);
  const [fbHealthLoading, setFbHealthLoading] = useState(false);
  const [fbSyncBusy, setFbSyncBusy] = useState(false);
  const [fbSyncStage, setFbSyncStage] = useState<string | null>(null);
  const [fbSyncResult, setFbSyncResult] = useState<FirebaseSyncSummary | null>(null);
  const [fbSyncError, setFbSyncError] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady || !uid || !isAdmin) return;
    let cancelled = false;

    if (!hasLoadedOverviewRef.current) {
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
        setSuggestions(res.suggestions || []);
        setArticles(res.articles || []);
        setLandingConfig(res.landingConfig);
        if (res.pdfWatermarkConfig) setPdfWatermarkConfig(res.pdfWatermarkConfig);
        if (res.sponsorConfig) setSponsorConfig(res.sponsorConfig);
        if (res.themeConfig) setThemeConfig(res.themeConfig);
        if (res.portalSettings) setPortalSettings(res.portalSettings);
        setLoadingOverview(false);
        if (firebaseClientEnabled) {
          setFbHealthLoading(true);
          void checkFirebaseSyncHealth({
            jalur: res.jalur.length,
            events: res.events.length,
            users: res.users.length,
          })
            .then((report) => {
              if (!cancelled) setFbHealth(report);
            })
            .catch(() => {})
            .finally(() => {
              if (!cancelled) setFbHealthLoading(false);
            });
        } else {
          setFbHealth(null);
          setFbHealthLoading(false);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setLoadingOverview(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, uid, isAdmin, syncVersion, firebaseClientEnabled]);

  const photosByJalur = useMemo(() => {
    const map = new Map<string, JalurPhoto[]>();
    jalurPhotos.forEach((photo) => {
      const existing = map.get(photo.jalurId) || [];
      existing.push(photo);
      map.set(photo.jalurId, existing);
    });
    return map;
  }, [jalurPhotos]);

  const jalurMap = useMemo(() => {
    const map = new Map<string, Jalur>();
    jalurList.forEach((j) => map.set(j.id, j));
    return map;
  }, [jalurList]);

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

  const pendingGalleryPhotos = useMemo(
    () => jalurPhotos.filter((p) => (p.approvalStatus || 'approved') === 'pending'),
    [jalurPhotos]
  );

  const unreadSuggestions = useMemo(
    () => suggestions.filter((s) => s.status === 'Baru'),
    [suggestions]
  );

  const kpis = useMemo(
    () => ({
      totalEvents: events.length,
      activeEvents: events.filter((e) => e.status === 'Berlangsung').length,
      totalJalur: jalurList.length,
      pendingAcc: pendingUsers.length,
      pendingPhotos: pendingGalleryPhotos.length,
      unreadSuggestions: unreadSuggestions.length,
    }),
    [events, jalurList, pendingUsers, pendingGalleryPhotos, unreadSuggestions]
  );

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

  const filteredSuggestions = useMemo(() => {
    if (suggestionFilter === 'Semua') return suggestions;
    return suggestions.filter((s) => s.status === suggestionFilter);
  }, [suggestions, suggestionFilter]);

  // Event Handlers
  const openCreateEventModal = () => {
    const today = new Date().toISOString().slice(0, 10);
    setEditingEvent(null);
    setEvName('');
    setEvLokasi('');
    setEvDate(today);
    setEvEndDate(today);
    setEvWinPoints('10');
    setEvEstimatedJalur('0');
    setEvStatus('Akan Datang');
    setEvFotoUrl('');
    setEvStreamUrl('');
    setEvDescription('');
    setEvPredictionsClosed(false);
    setEvPredictionsCloseAt('');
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
    setEvEstimatedJalur(String(ev.estimatedJalurCount || 0));
    setEvStatus(ev.status);
    setEvFotoUrl(ev.fotoUrl || '');
    setEvStreamUrl(ev.streamUrl || '');
    setEvDescription(ev.description || '');
    setEvPredictionsClosed(Boolean(ev.predictionsClosed));
    setEvPredictionsCloseAt(toDateTimeLocalValue(ev.predictionsCloseAt));
    setEvError(null);
    setEventModalOpen(true);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid) return;
    const pts = Number(evWinPoints);
    const est = Math.max(0, Math.min(200, Math.round(Number(evEstimatedJalur) || 0)));
    const effectiveEndDate = evEndDate.trim() || evDate.trim();
    const closeAtMs = fromDateTimeLocalValue(evPredictionsCloseAt);
    const err = validateEventInput({
      namaIven: evName,
      lokasi: evLokasi,
      tanggalMulai: evDate,
      tanggalSelesai: effectiveEndDate,
      winPoints: pts,
      fotoUrl: evFotoUrl,
      streamUrl: evStreamUrl,
      predictionsClosed: evPredictionsClosed,
      predictionsCloseAt: closeAtMs,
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
          estimatedJalurCount: est,
          status: evStatus,
          fotoUrl: evFotoUrl,
          streamUrl: evStreamUrl.trim(),
          description: evDescription.trim(),
          predictionsClosed: evPredictionsClosed,
          predictionsCloseAt: closeAtMs,
        });
      } else {
        const newId = await createPacuEvent({
          namaIven: evName,
          lokasi: evLokasi,
          tanggalMulai: evDate,
          tanggalSelesai: effectiveEndDate,
          winPoints: pts,
          estimatedJalurCount: est,
          status: evStatus,
          fotoUrl: evFotoUrl,
          streamUrl: evStreamUrl.trim(),
          description: evDescription.trim(),
          predictionsClosed: evPredictionsClosed,
          predictionsCloseAt: closeAtMs,
        });
        setSelectedEventId(newId);
      }
      setEventModalOpen(false);
      void refreshPublicPortal();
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
      void refreshPublicPortal();
    } finally {
      setEvBusy(false);
    }
  };

  // Kelola Juara Podium Handlers (#4)
  const openChampionsModal = (ev: PacuEvent) => {
    setChampionsTargetEvent(ev);
    const existing = ev.champions && ev.champions.length > 0 ? [...ev.champions] : [];
    if (existing.length === 0 && ev.championJalurId) {
      existing.push({
        rank: 1,
        jalurId: ev.championJalurId,
        jalurName: ev.championJalurName,
        hadiah: '',
      });
    }
    const hadSavedChampions = existing.length > 0;
    if (!hadSavedChampions) {
      existing.push(
        { rank: 1, jalurId: '', jalurName: '', hadiah: '' },
        { rank: 2, jalurId: '', jalurName: '', hadiah: '' },
        { rank: 3, jalurId: '', jalurName: '', hadiah: '' }
      );
    }
    setChampionRows(existing);
    setChampionsMarkFinished(ev.status === 'Selesai');
    setChampionsError(null);
    setChampionsAutoNotice(null);

    if (!hadSavedChampions) {
      setChampionsAutoLoading(true);
      void fetchEventDraw(ev.id)
        .then((draw) => {
          const autoRows = extractLatestWinnersPodium(draw.matches, []);
          if (autoRows.length > 0) {
            setChampionRows(autoRows);
            setChampionsAutoNotice(
              `Otomatis diisi ${autoRows.length} peringkat dari pemenang hilir terakhir. Admin tetap bebas mengubah atau menambah peringkat.`
            );
          }
        })
        .catch(() => {
          // Biarkan form kosong jika gagal mengambil undian
        })
        .finally(() => {
          setChampionsAutoLoading(false);
        });
    } else {
      setChampionsAutoLoading(false);
    }
  };

  const handlePullAutoChampions = async () => {
    if (!championsTargetEvent) return;
    setChampionsAutoLoading(true);
    setChampionsError(null);
    setChampionsAutoNotice(null);
    try {
      const draw = await fetchEventDraw(championsTargetEvent.id);
      const autoRows = extractLatestWinnersPodium(draw.matches, championRows);
      if (autoRows.length === 0) {
        setChampionsError('Belum ada pemenang hilir yang ditetapkan pada undian iven ini.');
      } else {
        setChampionRows(autoRows);
        setChampionsAutoNotice(
          `Berhasil mengambil ${autoRows.length} peringkat dari hasil pemenang hilir terakhir. Anda tetap dapat mengedit sebelum menyimpan.`
        );
      }
    } catch (err) {
      setChampionsError(
        err instanceof Error ? err.message : 'Gagal mengambil data pemenang hilir terakhir.'
      );
    } finally {
      setChampionsAutoLoading(false);
    }
  };

  const handleSaveChampions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!championsTargetEvent) return;
    const validRows = championRows
      .filter((r) => r.jalurId.trim())
      .map((r, idx) => {
        const jalurObj = jalurMap.get(r.jalurId);
        return {
          rank: Math.max(1, Math.round(Number(r.rank) || idx + 1)),
          jalurId: r.jalurId.trim(),
          jalurName: jalurObj?.namaJalur || r.jalurName || 'Jalur',
          hadiah: (r.hadiah || '').trim().slice(0, 120),
        };
      })
      .sort((a, b) => a.rank - b.rank);

    setChampionsBusy(true);
    setChampionsError(null);
    try {
      await adminUpdateEventChampions(
        championsTargetEvent.id,
        validRows,
        championsMarkFinished
      );
      setChampionsTargetEvent(null);
      void refreshPublicPortal();
    } catch (err) {
      setChampionsError(err instanceof Error ? err.message : 'Gagal menyimpan daftar juara.');
    } finally {
      setChampionsBusy(false);
    }
  };

  // Jalur & Tukang Handlers (#3)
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
      void refreshPublicPortal();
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
      void refreshPublicPortal();
    } finally {
      setJBusy(false);
    }
  };

  const handleRecalculatePoints = async () => {
    setRecalcBusy(true);
    try {
      await recalculateAllJalurPoints();
      void refreshPublicPortal();
    } finally {
      setRecalcBusy(false);
    }
  };

  const activeTukangCategories = useMemo(
    () =>
      portalSettings.tukangCategories && portalSettings.tukangCategories.length > 0
        ? portalSettings.tukangCategories
        : DEFAULT_TUKANG_CATEGORIES,
    [portalSettings.tukangCategories]
  );

  const openTukangModal = (j: Jalur) => {
    setTukangTargetJalur(j);
    const defaultRole = activeTukangCategories[0] || 'Togak Luan';
    const list =
      j.daftarTukang && j.daftarTukang.length > 0
        ? j.daftarTukang.map((t) => ({ nama: t.nama, peran: t.peran }))
        : [{ nama: '', peran: defaultRole }];
    setTukangRows(list);
    setTukangError(null);
    setQuickNewCategory('');
  };

  const handleQuickAddTukangCategory = async () => {
    const clean = quickNewCategory.trim().slice(0, 60);
    if (!clean) return;
    if (activeTukangCategories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setQuickNewCategory('');
      return;
    }
    setQuickCatBusy(true);
    setTukangError(null);
    try {
      const nextCats = [...activeTukangCategories, clean];
      const { updatedAt: _omit, ...rest } = portalSettings;
      const res = await updateAdminPortalSettings({
        ...rest,
        tukangCategories: nextCats,
      });
      setPortalSettings(res.portalSettings);
      setQuickNewCategory('');
      void refreshPublicPortal();
    } catch (err) {
      setTukangError(err instanceof Error ? err.message : 'Gagal menambah kategori baru.');
    } finally {
      setQuickCatBusy(false);
    }
  };

  const handleSaveTukang = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tukangTargetJalur) return;
    const cleaned = tukangRows
      .map((t) => ({
        nama: t.nama.trim().slice(0, 80),
        peran: t.peran.trim().slice(0, 60) || 'Kru Jalur',
      }))
      .filter((t) => t.nama.length > 0);
    setTukangBusy(true);
    setTukangError(null);
    try {
      await adminUpdateJalurTukang(tukangTargetJalur.id, cleaned);
      setTukangTargetJalur(null);
      void refreshPublicPortal();
    } catch (err) {
      setTukangError(err instanceof Error ? err.message : 'Gagal menyimpan daftar tukang.');
    } finally {
      setTukangBusy(false);
    }
  };

  const handlePhotoApproval = async (photoId: string, approvalStatus: ApprovalStatus) => {
    setPhotoApprovalBusyId(photoId);
    try {
      await adminSetJalurPhotoApproval(photoId, approvalStatus);
      void refreshPublicPortal();
    } finally {
      setPhotoApprovalBusyId(null);
    }
  };

  const openDefaultJalurPhotoModal = () => {
    setDefaultJalurPhotoDraft(portalSettings.defaultJalurPhotoUrl || '');
    setDefaultJalurPhotoError(null);
    setDefaultJalurPhotoModalOpen(true);
  };

  const handleSaveDefaultJalurPhoto = async (nextUrlOverride?: string) => {
    const nextUrl = typeof nextUrlOverride === 'string' ? nextUrlOverride : defaultJalurPhotoDraft;
    setDefaultJalurPhotoBusy(true);
    setDefaultJalurPhotoError(null);
    try {
      const { updatedAt: _omit, ...rest } = portalSettings;
      const res = await updateAdminPortalSettings({
        ...rest,
        defaultJalurPhotoUrl: nextUrl.trim(),
      });
      setPortalSettings(res.portalSettings);
      setDefaultJalurPhotoUrl(res.portalSettings.defaultJalurPhotoUrl || '');
      setDefaultJalurPhotoDraft(res.portalSettings.defaultJalurPhotoUrl || '');
      setDefaultJalurPhotoModalOpen(false);
      void refreshPublicPortal();
    } catch (err) {
      setDefaultJalurPhotoError(
        err instanceof Error ? err.message : 'Gagal menyimpan foto profil default jalur.'
      );
    } finally {
      setDefaultJalurPhotoBusy(false);
    }
  };

  // User ACC, Role, Avatar & Delete Handlers (#1 & #10)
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

  const handleSaveUserPhoto = async (nextUrl: string) => {
    if (!uid || !photoEditTarget) return;
    setUserActionBusy(true);
    try {
      await adminUpdateUserPhoto(photoEditTarget.uid, nextUrl);
      setUserNotice(
        nextUrl
          ? `Foto profil ${photoEditTarget.displayName} berhasil diperbarui.`
          : `Foto profil ${photoEditTarget.displayName} dikosongkan (default kosong).`
      );
      setPhotoEditTarget(null);
      void refreshPublicPortal();
    } catch (err) {
      setUserNotice(err instanceof Error ? err.message : 'Gagal memperbarui foto profil.');
    } finally {
      setUserActionBusy(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!uid || !deleteUserTarget) return;
    setUserActionBusy(true);
    try {
      const deletedName = deleteUserTarget.displayName;
      await adminDeleteUser(deleteUserTarget.uid);
      setDeleteUserTarget(null);
      setUserNotice(`Akun pengguna "${deletedName}" telah dihapus.`);
      void refreshPublicPortal();
    } catch (err) {
      setUserNotice(err instanceof Error ? err.message : 'Gagal menghapus akun pengguna.');
    } finally {
      setUserActionBusy(false);
    }
  };

  const handleSaveUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !passwordEditTarget) return;
    const minLen = passwordEditTarget.role === 'admin' ? 6 : 4;
    if (newUserPassword.length < minLen) {
      setPasswordModalError(`Kata sandi minimal ${minLen} karakter.`);
      return;
    }
    setUserActionBusy(true);
    setPasswordModalError(null);
    try {
      await adminSetUserPassword(passwordEditTarget.uid, newUserPassword);
      setUserNotice(`Kata sandi lokal untuk "${passwordEditTarget.displayName}" berhasil diperbarui.`);
      setPasswordEditTarget(null);
      setNewUserPassword('');
    } catch (err) {
      setPasswordModalError(err instanceof Error ? err.message : 'Gagal mengatur kata sandi.');
    } finally {
      setUserActionBusy(false);
    }
  };

  // Community Inbox: Suggestions & Articles (#6 + Auto-News)
  const handleUpdateSuggestionStatus = async (id: string, status: SuggestionStatus) => {
    setInboxBusyId(id);
    try {
      await adminUpdateSuggestionStatus(id, status);
    } finally {
      setInboxBusyId(null);
    }
  };

  const handleDeleteSuggestion = async () => {
    if (!deleteSuggestionTarget) return;
    setInboxBusyId(deleteSuggestionTarget.id);
    try {
      await adminDeleteSuggestion(deleteSuggestionTarget.id);
      setDeleteSuggestionTarget(null);
    } finally {
      setInboxBusyId(null);
    }
  };

  const activeArticleCategories = useMemo(
    () =>
      portalSettings.articleCategories && portalSettings.articleCategories.length > 0
        ? portalSettings.articleCategories
        : DEFAULT_ARTICLE_CATEGORIES,
    [portalSettings.articleCategories]
  );

  const articleCategoryOptions = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const c of [...activeArticleCategories, ...articles.map((a) => a.category)]) {
      const clean = (c || '').trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
    }
    return out;
  }, [activeArticleCategories, articles]);

  const filteredAdminArticles = useMemo(() => {
    if (adminArticleCatFilter === 'Semua') return articles;
    return articles.filter((a) => a.category === adminArticleCatFilter);
  }, [articles, adminArticleCatFilter]);

  useEffect(() => {
    if (
      adminArticleCatFilter !== 'Semua' &&
      !articleCategoryOptions.includes(adminArticleCatFilter)
    ) {
      setAdminArticleCatFilter('Semua');
    }
  }, [adminArticleCatFilter, articleCategoryOptions]);

  const persistArticleCategories = async (nextCats: string[], successMessage: string) => {
    setArticleCatBusy(true);
    setArticleCatMsg(null);
    try {
      const { updatedAt: _omit, ...rest } = portalSettings;
      const res = await updateAdminPortalSettings({
        ...rest,
        articleCategories: nextCats,
      });
      setPortalSettings(res.portalSettings);
      setArticleCatMsg(successMessage);
      void refreshPublicPortal();
    } catch (errObj) {
      setArticleCatMsg(
        errObj instanceof Error ? errObj.message : 'Gagal memperbarui kategori artikel.'
      );
    } finally {
      setArticleCatBusy(false);
    }
  };

  const handleAddArticleCategory = async () => {
    const clean = newArticleCatName.trim().slice(0, SCHEMA_LIMITS.ARTICLE_CATEGORY_MAX);
    if (clean.length < SCHEMA_LIMITS.ARTICLE_CATEGORY_MIN) {
      setArticleCatMsg(
        `Nama kategori minimal ${SCHEMA_LIMITS.ARTICLE_CATEGORY_MIN} karakter.`
      );
      return;
    }
    if (activeArticleCategories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setArticleCatMsg(`Kategori "${clean}" sudah ada.`);
      return;
    }
    await persistArticleCategories(
      [...activeArticleCategories, clean],
      `Kategori "${clean}" berhasil ditambahkan.`
    );
    setNewArticleCatName('');
  };

  const handleRenameArticleCategory = async (oldName: string) => {
    const cleanNew = editingArticleCatVal.trim().slice(0, SCHEMA_LIMITS.ARTICLE_CATEGORY_MAX);
    if (cleanNew.length < SCHEMA_LIMITS.ARTICLE_CATEGORY_MIN) {
      setArticleCatMsg(
        `Nama kategori minimal ${SCHEMA_LIMITS.ARTICLE_CATEGORY_MIN} karakter.`
      );
      return;
    }
    if (cleanNew === oldName) {
      setEditingArticleCatOld(null);
      return;
    }
    const conflict = activeArticleCategories.some(
      (c) => c !== oldName && c.toLowerCase() === cleanNew.toLowerCase()
    );
    if (conflict) {
      setArticleCatMsg(`Kategori "${cleanNew}" sudah ada.`);
      return;
    }
    setArticleCatBusy(true);
    setArticleCatMsg(null);
    try {
      const nextCats = activeArticleCategories.map((c) => (c === oldName ? cleanNew : c));
      const { updatedAt: _omit, ...rest } = portalSettings;
      const res = await updateAdminPortalSettings({
        ...rest,
        articleCategories: nextCats,
      });
      setPortalSettings(res.portalSettings);

      const affected = articles.filter((a) => a.category === oldName);
      for (const art of affected) {
        await adminUpdateArticle(art.id, { category: cleanNew });
      }
      if (affected.length > 0) {
        setArticles((prev) =>
          prev.map((a) => (a.category === oldName ? { ...a, category: cleanNew } : a))
        );
      }
      if (adminArticleCatFilter === oldName) {
        setAdminArticleCatFilter(cleanNew);
      }
      setEditingArticleCatOld(null);
      setArticleCatMsg(
        affected.length > 0
          ? `Kategori "${oldName}" diubah menjadi "${cleanNew}" (${affected.length} artikel ikut diperbarui).`
          : `Kategori "${oldName}" diubah menjadi "${cleanNew}".`
      );
      void refreshPublicPortal();
    } catch (errObj) {
      setArticleCatMsg(
        errObj instanceof Error ? errObj.message : 'Gagal mengubah nama kategori artikel.'
      );
    } finally {
      setArticleCatBusy(false);
    }
  };

  const handleDeleteArticleCategory = async (catName: string) => {
    if (activeArticleCategories.length <= 1) return;
    const nextCats = activeArticleCategories.filter((c) => c !== catName);
    await persistArticleCategories(
      nextCats,
      `Kategori "${catName}" dihapus dari daftar pilihan.`
    );
  };

  const handleQuickAddArticleCategoryInModal = async () => {
    const clean = quickNewArticleCat.trim().slice(0, SCHEMA_LIMITS.ARTICLE_CATEGORY_MAX);
    if (clean.length < SCHEMA_LIMITS.ARTICLE_CATEGORY_MIN) {
      setArtError(`Nama kategori minimal ${SCHEMA_LIMITS.ARTICLE_CATEGORY_MIN} karakter.`);
      return;
    }
    const existing = activeArticleCategories.find((c) => c.toLowerCase() === clean.toLowerCase());
    if (existing) {
      setArtCategory(existing);
      setQuickNewArticleCat('');
      return;
    }
    setQuickArticleCatBusy(true);
    setArtError(null);
    try {
      const { updatedAt: _omit, ...rest } = portalSettings;
      const res = await updateAdminPortalSettings({
        ...rest,
        articleCategories: [...activeArticleCategories, clean],
      });
      setPortalSettings(res.portalSettings);
      setArtCategory(clean);
      setQuickNewArticleCat('');
      void refreshPublicPortal();
    } catch (errObj) {
      setArtError(
        errObj instanceof Error ? errObj.message : 'Gagal menambah kategori artikel baru.'
      );
    } finally {
      setQuickArticleCatBusy(false);
    }
  };

  const openCreateArticleModal = () => {
    setEditingArticle(null);
    setArtTitle('');
    setArtCategory(activeArticleCategories[0] || 'Berita');
    setArtSummary('');
    setArtContent('');
    setArtImageUrl('');
    setArtPublished(true);
    setQuickNewArticleCat('');
    setArtError(null);
    setArticleModalOpen(true);
  };

  const openEditArticleModal = (a: Article) => {
    setEditingArticle(a);
    setArtTitle(a.title);
    setArtCategory(a.category);
    setArtSummary(a.summary);
    setArtContent(a.content);
    setArtImageUrl(a.imageUrl || '');
    setArtPublished(a.published);
    setQuickNewArticleCat('');
    setArtError(null);
    setArticleModalOpen(true);
  };

  const handleGenerateNewsFromEvent = async () => {
    const targetEv = events.find((e) => e.id === genNewsEventId) || events[0];
    if (!targetEv) return;
    setGenNewsBusy(true);
    try {
      const draw = await fetchEventDraw(targetEv.id);
      const draft = await adminGenerateMatchSummaryDraft(targetEv, draw.matches);
      setEditingArticle(null);
      setArtTitle(draft.title);
      setArtCategory(draft.category);
      setArtSummary(draft.summary);
      setArtContent(draft.content);
      setArtImageUrl(draft.imageUrl || '');
      setArtPublished(true);
      setQuickNewArticleCat('');
      setArtError(null);
      setArticleModalOpen(true);
    } finally {
      setGenNewsBusy(false);
    }
  };

  const handleSaveArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateArticleInput({
      title: artTitle,
      category: artCategory,
      content: artContent,
      imageUrl: artImageUrl,
    });
    if (err) {
      setArtError(err);
      return;
    }
    setArtBusy(true);
    setArtError(null);
    try {
      if (editingArticle) {
        await adminUpdateArticle(editingArticle.id, {
          title: artTitle,
          category: artCategory,
          summary: artSummary,
          content: artContent,
          imageUrl: artImageUrl,
          published: artPublished,
        });
      } else {
        await adminCreateArticle({
          title: artTitle,
          category: artCategory,
          summary: artSummary,
          content: artContent,
          imageUrl: artImageUrl,
          published: artPublished,
        });
      }
      setArticleModalOpen(false);
      void refreshPublicPortal();
    } catch (errObj) {
      setArtError(errObj instanceof Error ? errObj.message : 'Gagal menyimpan artikel.');
    } finally {
      setArtBusy(false);
    }
  };

  const handleDeleteArticle = async () => {
    if (!deleteArticleTarget) return;
    setArtBusy(true);
    try {
      await adminDeleteArticle(deleteArticleTarget.id);
      setDeleteArticleTarget(null);
      void refreshPublicPortal();
    } finally {
      setArtBusy(false);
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
      void refreshPublicPortal();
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
      void refreshPublicPortal();
    } finally {
      setAnnBusy(false);
    }
  };

  const handleRefreshFirebaseHealth = async () => {
    if (!firebaseClientEnabled) {
      setFbHealth(null);
      setFbHealthLoading(false);
      return;
    }
    setFbHealthLoading(true);
    setFbSyncError(null);
    try {
      const report = await checkFirebaseSyncHealth({
        jalur: jalurList.length,
        events: events.length,
        users: users.length,
      });
      setFbHealth(report);
    } catch (err) {
      setFbSyncError(formatReadableFirebaseError(err, 'Gagal memeriksa status Firebase.'));
    } finally {
      setFbHealthLoading(false);
    }
  };

  const handleSyncAllToFirebase = async () => {
    if (!firebaseClientEnabled) {
      setFbSyncError('Mode Hostinger Standalone aktif. Seluruh data tersimpan di PostgreSQL.');
      return;
    }
    if (!firebaseUser || !firebaseUser.emailVerified) {
      setFbSyncError(
        'Anda sedang masuk menggunakan Nama & Kata Sandi. Semua perubahan tetap tersimpan aman di database utama server. Untuk menulis langsung ke Firestore dari browser, masuk dengan akun Google Administrator terverifikasi.'
      );
      return;
    }
    setFbSyncBusy(true);
    setFbSyncError(null);
    setFbSyncStage('Mempersiapkan sinkronisasi...');
    try {
      const result = await syncAllDataToFirebase((stage) => {
        setFbSyncStage(stage);
      });
      setFbSyncResult(result);
      const report = await checkFirebaseSyncHealth({
        jalur: jalurList.length,
        events: events.length,
        users: users.length,
      });
      setFbHealth(report);
      await refreshPublicPortal();
    } catch (err) {
      setFbSyncError(formatReadableFirebaseError(err, 'Gagal menyinkronkan data ke Firebase.'));
    } finally {
      setFbSyncBusy(false);
      setFbSyncStage(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
                Ikhtisar Panel Panitia
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Ringkasan iven perlombaan, antrean ACC pengguna &amp; galeri, serta kotak saran komunitas.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('appearance')}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 dark:text-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LayoutTemplate className="w-4 h-4 text-theme-accent shrink-0" />
                <span>Tema, Sponsor &amp; Beranda</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('events');
                  openCreateEventModal();
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-theme-primary rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Buat Iven Baru</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Total Iven</p>
              <p className="mt-2 font-mono text-3xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {kpis.totalEvents}
              </p>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                {kpis.activeEvents} iven sedang berlangsung
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Jalur Terdaftar</p>
              <p className="mt-2 font-mono text-3xl font-bold text-theme-accent tabular-nums">
                {kpis.totalJalur}
              </p>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                {kpis.pendingPhotos} foto galeri tunggu ACC
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Menunggu ACC Login</p>
              <p className="mt-2 font-mono text-3xl font-bold text-theme-primary tabular-nums">
                {kpis.pendingAcc}
              </p>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                Pengguna baru perlu disetujui
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Saran Masuk Baru</p>
              <p className="mt-2 font-mono text-3xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {kpis.unreadSuggestions}
              </p>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                Dari total {suggestions.length} saran pengguna
              </p>
            </div>
          </div>

          {/* Database / Google Sheet Apps Script & Hostinger Migration Card */}
          {!firebaseClientEnabled ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 dark:bg-emerald-950/60 dark:border-emerald-800/60 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                    Database Google Sheet &amp; Hostinger Standalone
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    Hubungkan sinkronisasi otomatis Google Sheet via Apps Script atau ekspor backup SQL &amp; JSON lengkap.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('database')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-theme-primary rounded-lg cursor-pointer shrink-0 self-start sm:self-auto"
              >
                <Database className="w-4 h-4" />
                <span>Kelola Google Sheet &amp; Backup</span>
              </button>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 dark:bg-emerald-950/60 dark:border-emerald-800/60 dark:text-emerald-300 flex items-center justify-center shrink-0">
                    <Database className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                      Database Google Sheet (Apps Script) &amp; Sinkronisasi
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      Buat Google Sheet database otomatis, ambil kode &amp; alamat Apps Script, dan sinkronkan seluruh perubahan data secara otomatis.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab('database')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 dark:text-emerald-200 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 dark:border-emerald-800/60 rounded-lg transition-colors cursor-pointer"
                  >
                    <Database className="w-3.5 h-3.5" />
                    <span>Atur Google Sheet &amp; Apps Script</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRefreshFirebaseHealth()}
                    disabled={fbHealthLoading || fbSyncBusy}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 dark:text-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${fbHealthLoading ? 'animate-spin' : ''}`} />
                    <span>Cek Status</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSyncAllToFirebase()}
                    disabled={fbSyncBusy}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-theme-primary rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <CloudUpload className={`w-4 h-4 ${fbSyncBusy ? 'animate-pulse' : ''}`} />
                    <span>{fbSyncBusy ? 'Menyinkronkan...' : 'Sinkronkan Semua Data ke Firebase'}</span>
                  </button>
                </div>
              </div>

              {fbHealth && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1">
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 px-3 py-2">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Konfigurasi Portal</p>
                    <p className={`mt-0.5 text-xs font-semibold ${fbHealth.portalSettingsExists && fbHealth.adminDocExists ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                      {fbHealth.portalSettingsExists && fbHealth.adminDocExists ? 'Tersedia' : 'Perlu Sinkronisasi'}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 px-3 py-2">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Jalur di Firebase</p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                      {fbHealth.firestoreCounts.jalur} <span className="text-[11px] font-normal text-slate-500">/ {jalurList.length}</span>
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 px-3 py-2">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Iven di Firebase</p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                      {fbHealth.firestoreCounts.events} <span className="text-[11px] font-normal text-slate-500">/ {events.length}</span>
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 px-3 py-2">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Hilir di Firebase</p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                      {fbHealth.firestoreCounts.matches}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 px-3 py-2">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Pengguna di Firebase</p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                      {fbHealth.firestoreCounts.users} <span className="text-[11px] font-normal text-slate-500">/ {users.length}</span>
                    </p>
                  </div>
                </div>
              )}

              {fbHealth?.needsSync && !fbSyncBusy && !fbSyncResult && (
                <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
                  {fbHealth.reason || 'Data Firebase terdeteksi belum lengkap. Klik "Sinkronkan Semua Data ke Firebase" untuk memulihkan seluruh data.'}
                </div>
              )}

              {fbSyncStage && (
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300">
                  {fbSyncStage}
                </div>
              )}

              {fbSyncResult && !fbSyncBusy && (
                <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
                  Sinkronisasi selesai ({formatDateTime(fbSyncResult.syncedAt)}): {fbSyncResult.totalWritten} dokumen diperbarui/dipulihkan ({fbSyncResult.counts.jalur} jalur, {fbSyncResult.counts.events} iven, {fbSyncResult.counts.rounds} putaran, {fbSyncResult.counts.matches} hilir, {fbSyncResult.counts.articles} artikel, {fbSyncResult.counts.users} akun, {fbSyncResult.counts.appSettings} pengaturan).
                </div>
              )}

              {!firebaseUser && !fbSyncError && (
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                  Masuk dengan Nama &amp; Kata Sandi menyimpan seluruh data langsung ke database utama server. Penulisan manual ke Firestore dari browser hanya aktif saat masuk memakai akun Google Administrator.
                </div>
              )}

              {fbSyncError && (
                <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                  {fbSyncError}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Pending Login ACC Queue */}
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Antrean ACC Login Pengguna
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setApprovalFilter('pending');
                    setActiveTab('users');
                  }}
                  className="text-xs font-semibold text-theme-primary hover:underline cursor-pointer"
                >
                  Kelola Semua
                </button>
              </div>
              {loadingOverview ? (
                <div className="p-6 space-y-3">
                  <div className="h-10 bg-slate-200/70 dark:bg-slate-800 rounded animate-pulse" />
                  <div className="h-10 bg-slate-200/70 dark:bg-slate-800 rounded animate-pulse" />
                </div>
              ) : pendingUsers.length === 0 ? (
                <div className="p-8 text-center">
                  <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    Tidak ada antrean ACC login
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {pendingUsers.slice(0, 5).map((u) => (
                    <div key={u.uid} className="px-6 py-3.5 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {u.displayName}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 truncate">{u.email}</p>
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
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 dark:text-red-300 dark:bg-red-950/60 dark:border-red-800/60 rounded-md cursor-pointer"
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
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Iven Terbaru
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('events')}
                  className="text-xs font-semibold text-theme-primary hover:underline cursor-pointer"
                >
                  Semua Iven
                </button>
              </div>
              {loadingOverview ? (
                <div className="p-6 space-y-3">
                  <div className="h-10 bg-slate-200/70 dark:bg-slate-800 rounded animate-pulse" />
                  <div className="h-10 bg-slate-200/70 dark:bg-slate-800 rounded animate-pulse" />
                </div>
              ) : events.length === 0 ? (
                <div className="p-8 text-center">
                  <Trophy className="w-8 h-8 text-amber-500/70 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Belum ada iven</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {events.slice(0, 5).map((ev) => (
                    <div key={ev.id} className="px-6 py-3.5 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => {
                            setJumpRoundNum(null);
                            setJumpMatchId(null);
                            setSelectedEventId(ev.id);
                            setActiveTab('events');
                          }}
                          aria-label={`Buka iven ${ev.namaIven}`}
                          className="w-12 h-10 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 shrink-0 cursor-pointer hover:border-amber-500 transition-colors"
                        >
                          <SafeMediaImage
                            src={ev.fotoUrl}
                            fallbackSrc={DEFAULT_EVENT_IMAGE}
                            alt={ev.namaIven}
                            variant="event"
                          />
                        </button>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {ev.namaIven}
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                            {ev.lokasi} · {formatEventDateRange(ev.tanggalMulai, ev.tanggalSelesai)}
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
                        className="px-3 py-1.5 text-xs font-semibold bg-theme-soft border text-theme-primary rounded-md shrink-0 whitespace-nowrap cursor-pointer"
                      >
                        Buka Undian
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Pending Gallery Photos Preview (#2) */}
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  ACC Foto Galeri Pengguna ({pendingGalleryPhotos.length})
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('jalur')}
                  className="text-xs font-semibold text-theme-primary hover:underline cursor-pointer"
                >
                  Kelola Galeri
                </button>
              </div>
              {pendingGalleryPhotos.length === 0 ? (
                <div className="p-8 text-center">
                  <Images className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    Semua foto kiriman pengguna sudah ditinjau
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {pendingGalleryPhotos.slice(0, 4).map((p) => (
                    <div key={p.id} className="px-6 py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-10 rounded-lg overflow-hidden bg-slate-900 shrink-0">
                          <SafeMediaImage
                            src={p.imageUrl}
                            fallbackSrc={DEFAULT_JALUR_IMAGE}
                            alt={p.caption || 'Foto galeri'}
                            variant="jalur"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            <JalurName name={jalurMap.get(p.jalurId)?.namaJalur || 'Jalur'} />
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                            {p.uploadedByName || 'Pengguna'} · {p.caption || 'Tanpa keterangan'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={photoApprovalBusyId === p.id}
                          onClick={() => void handlePhotoApproval(p.id, 'approved')}
                          className="px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded cursor-pointer"
                        >
                          ACC
                        </button>
                        <button
                          type="button"
                          disabled={photoApprovalBusyId === p.id}
                          onClick={() => void handlePhotoApproval(p.id, 'rejected')}
                          className="px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 dark:text-red-300 dark:bg-red-950/60 rounded cursor-pointer"
                        >
                          Tolak
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Latest Suggestions Preview (#6) */}
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Kotak Saran Masuk ({unreadSuggestions.length} Baru)
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setInboxSubTab('suggestions');
                    setActiveTab('community_inbox');
                  }}
                  className="text-xs font-semibold text-theme-primary hover:underline cursor-pointer"
                >
                  Buka Kotak Saran
                </button>
              </div>
              {suggestions.length === 0 ? (
                <div className="p-8 text-center">
                  <Inbox className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    Belum ada saran dari pengguna
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {suggestions.slice(0, 4).map((s) => (
                    <div key={s.id} className="px-6 py-3 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {s.subject}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                          {s.userName} · {s.message}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                          s.status === 'Baru'
                            ? 'text-amber-600 dark:text-amber-400'
                            : s.status === 'Selesai'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-500'
                        }`}
                      >
                        {s.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* IVEN, UNDIAN & JUARA TAB */}
      {activeTab === 'events' &&
        (selectedEvent ? (
          <EventDrawWorkspace
            event={selectedEvent}
            allJalur={jalurList}
            isAdminMode={true}
            initialRoundNumber={jumpRoundNum}
            highlightedMatchId={jumpMatchId}
            h2hPair={h2hJalurAId && h2hJalurBId ? [h2hJalurAId, h2hJalurBId] : null}
            onEditEvent={() => openEditEventModal(selectedEvent)}
            onManageChampions={() => openChampionsModal(selectedEvent)}
            onEventUpdated={() => {
              void refreshPublicPortal();
              fetchAdminOverview()
                .then((res) => setEvents(res.events))
                .catch(() => {});
            }}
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
                <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
                  Kelola Iven, Undian &amp; Juara
                </h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Atur perkiraan jalur ikut, peserta &amp; slot booking, bagan hilir hingga Final Segitiga, dan podium juara.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setWatermarkModalOpen(true)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 dark:text-amber-300 dark:bg-slate-900 dark:hover:bg-slate-800 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Stamp className="w-4 h-4 shrink-0" />
                  <span>Setting Kop &amp; PDF</span>
                </button>
                <button
                  type="button"
                  onClick={openCreateEventModal}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-theme-primary rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Tambah Iven</span>
                </button>
              </div>
            </div>

            {loadingOverview ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="h-44 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
                <div className="h-44 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
              </div>
            ) : events.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
                <Trophy className="w-8 h-8 text-amber-500/70 mx-auto mb-3" />
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Belum ada iven pacu</p>
                <button
                  type="button"
                  onClick={openCreateEventModal}
                  className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-theme-primary rounded-lg cursor-pointer"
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
                    className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between hover:border-theme-accent transition-colors"
                  >
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          setJumpRoundNum(null);
                          setJumpMatchId(null);
                          setSelectedEventId(ev.id);
                        }}
                        aria-label={`Buka undian ${ev.namaIven}`}
                        className="relative h-52 w-full text-left bg-black overflow-hidden block cursor-pointer"
                      >
                        <SafeMediaImage
                          src={ev.fotoUrl}
                          fallbackSrc={DEFAULT_EVENT_IMAGE}
                          alt={ev.namaIven}
                          variant="event"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent" />
                        <div className="absolute inset-x-0 bottom-0 p-4 flex items-end justify-between gap-3">
                          <div className="min-w-0">
                            <EventStatusLabel status={ev.status} light />
                            <h2 className="mt-1 font-display text-lg font-bold text-white leading-snug">
                              {ev.namaIven}
                            </h2>
                          </div>
                          <span className="text-xs font-mono font-semibold text-amber-300 tabular-nums whitespace-nowrap shrink-0">
                            +{ev.winPoints} poin/menang
                          </span>
                        </div>
                      </button>

                      <div className="p-5 pb-0 space-y-1.5">
                        <p className="text-xs text-slate-700 dark:text-slate-300">
                          {ev.lokasi} · {formatEventDateRange(ev.tanggalMulai, ev.tanggalSelesai)}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                          {ev.participantIds?.length || 0}
                          {ev.estimatedJalurCount ? ` / est. ${ev.estimatedJalurCount}` : ''} jalur peserta · Putaran #{ev.currentRound}
                        </p>
                        {(() => {
                          const predSt = getEventPredictionStatus(ev);
                          return (
                            <p
                              className={`text-xs font-semibold flex items-center gap-1.5 ${
                                predSt.isOpen
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              <Lock className="w-3.5 h-3.5 shrink-0" />
                              <span>{predSt.label}</span>
                              {ev.predictionsCloseAt && (
                                <span className="font-mono text-[11px] opacity-85">
                                  ({formatDateTime(ev.predictionsCloseAt)})
                                </span>
                              )}
                            </p>
                          );
                        })()}
                        {(ev.champions && ev.champions.length > 0) ? (
                          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                            Juara 1: {ev.champions.find((c) => c.rank === 1)?.jalurName || ev.championJalurName} ({ev.champions.length} podium)
                          </p>
                        ) : ev.championJalurName ? (
                          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                            Juara: {ev.championJalurName}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="m-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditEventModal(ev)}
                          title="Edit info, foto & perkiraan jalur"
                          className="p-2 text-slate-500 hover:text-amber-700 hover:bg-amber-50 dark:text-slate-400 dark:hover:text-amber-300 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openChampionsModal(ev)}
                          title="Kelola Podium Juara Iven"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 dark:text-amber-300 dark:bg-amber-950/50 dark:border-amber-700/50 rounded-md cursor-pointer"
                        >
                          <Trophy className="w-3.5 h-3.5" />
                          <span>Juara</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteEventTarget(ev)}
                          title="Hapus iven"
                          className="p-2 text-slate-500 hover:text-red-700 hover:bg-red-50 dark:text-slate-400 dark:hover:text-red-400 dark:hover:bg-red-950/60 rounded-md cursor-pointer"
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
                        className="px-4 py-2 text-xs font-semibold bg-theme-primary rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Kelola Undian &amp; Peserta
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}

      {/* KELOLA JALUR, TUKANG & GALERI TAB */}
      {activeTab === 'jalur' && (
        <div className="space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
                Kelola Jalur, {portalSettings.tukangUnitLabel || 'Tukang'} &amp; Galeri
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Kelola master jalur, {portalSettings.tukangSectionTitle || 'Daftar Nama Tukang'}, serta setujui foto galeri kiriman pengguna.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={openDefaultJalurPhotoModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-300 hover:bg-slate-200 dark:text-slate-200 dark:bg-slate-900 dark:border-slate-700 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 text-theme-accent shrink-0" />
                <span>
                  {portalSettings.defaultJalurPhotoUrl
                    ? 'Foto Profil Default (Kustom)'
                    : 'Foto Profil Default'}
                </span>
              </button>
              <button
                type="button"
                disabled={recalcBusy}
                onClick={() => void handleRecalculatePoints()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-300 hover:bg-slate-200 dark:text-slate-200 dark:bg-slate-900 dark:border-slate-700 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-theme-accent ${recalcBusy ? 'animate-spin' : ''}`}
                />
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
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-theme-primary rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Tambah Jalur</span>
              </button>
            </div>
          </div>

          {/* Pending User Gallery Submissions Queue (#2) */}
          {pendingGalleryPhotos.length > 0 && (
            <div className="bg-amber-50/70 dark:bg-amber-950/20 border border-amber-300 dark:border-amber-700/50 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-amber-900 dark:text-amber-300">
                  Antrean ACC Foto Galeri Pengguna ({pendingGalleryPhotos.length})
                </h2>
                <span className="text-xs text-amber-800 dark:text-amber-200">
                  Foto di bawah belum tampil ke publik sebelum di-ACC admin.
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {pendingGalleryPhotos.map((p) => (
                  <div
                    key={p.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3 flex items-center gap-3"
                  >
                    <div className="w-16 h-12 rounded-md overflow-hidden bg-slate-900 shrink-0">
                      <SafeMediaImage
                        src={p.imageUrl}
                        fallbackSrc={DEFAULT_JALUR_IMAGE}
                        alt={p.caption || 'Foto galeri'}
                        variant="jalur"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        <JalurName name={jalurMap.get(p.jalurId)?.namaJalur || 'Jalur'} />
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                        Oleh: {p.uploadedByName || 'Pengguna'}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {p.caption || 'Tanpa keterangan'}
                      </p>
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={photoApprovalBusyId === p.id}
                        onClick={() => void handlePhotoApproval(p.id, 'approved')}
                        className="px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded cursor-pointer"
                      >
                        ACC
                      </button>
                      <button
                        type="button"
                        disabled={photoApprovalBusyId === p.id}
                        onClick={() => void handlePhotoApproval(p.id, 'rejected')}
                        className="px-2.5 py-1 text-[11px] font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 dark:text-red-300 dark:bg-red-950/60 rounded cursor-pointer"
                      >
                        Tolak
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="relative w-full max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={jalurSearch}
              onChange={(e) => setJalurSearch(e.target.value)}
              placeholder="Cari jalur, desa, kecamatan, kabupaten..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white text-slate-900 border border-slate-300 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700 rounded-lg focus:outline-none focus:border-theme-accent placeholder:text-slate-500"
            />
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {loadingOverview ? (
              <div className="p-6 space-y-3">
                <div className="h-11 bg-slate-200/70 dark:bg-slate-800 rounded animate-pulse" />
                <div className="h-11 bg-slate-200/70 dark:bg-slate-800 rounded animate-pulse" />
              </div>
            ) : filteredJalur.length === 0 ? (
              <div className="p-10 text-center">
                <Award className="w-8 h-8 text-amber-500/70 mx-auto mb-3" />
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Belum ada jalur terdaftar
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-600 dark:text-slate-400">
                      <th className="py-3 px-5 whitespace-nowrap">Rank</th>
                      <th className="py-3 px-4">Nama Jalur</th>
                      <th className="py-3 px-4 whitespace-nowrap">Desa Asal</th>
                      <th className="py-3 px-4 whitespace-nowrap">Kecamatan Asal</th>
                      <th className="py-3 px-4 whitespace-nowrap">Kabupaten</th>
                      <th className="py-3 px-4 whitespace-nowrap">Tukang</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Iven</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Menang</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Total Poin</th>
                      <th className="py-3 px-5 text-right whitespace-nowrap">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    {filteredJalur.map((j) => {
                      const rank = jalurList.findIndex((item) => item.id === j.id) + 1;
                      const photos = photosByJalur.get(j.id) || [];
                      const pendingCount = photos.filter(
                        (p) => (p.approvalStatus || 'approved') === 'pending'
                      ).length;
                      const tukangCount = j.daftarTukang?.length || 0;
                      return (
                        <tr
                          key={j.id}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                        >
                          <td className="py-3 px-5 font-mono text-xs font-semibold text-theme-primary tabular-nums">
                            #{rank}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 shrink-0">
                                <SafeMediaImage
                                  src={j.fotoUrl}
                                  fallbackSrc={DEFAULT_JALUR_IMAGE}
                                  alt={j.namaJalur}
                                  variant="jalur"
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  <JalurName name={j.namaJalur} />
                                </p>
                                <p className="text-xs text-slate-500 tabular-nums">
                                  {photos.length} foto
                                  {pendingCount > 0 ? ` · ${pendingCount} tunggu ACC` : ''}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-800 dark:text-slate-200 whitespace-nowrap">
                            {j.desaAsal}
                          </td>
                          <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {j.kecamatanAsal}
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {j.kabupatenAsal || '-'}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openTukangModal(j)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-theme-primary hover:underline cursor-pointer tabular-nums"
                            >
                              <Wrench className="w-3.5 h-3.5" />
                              <span>
                                {tukangCount} {portalSettings.tukangUnitLabel || 'Tukang'}
                              </span>
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                            {j.totalEvents}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                            {j.totalWins}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-theme-accent tabular-nums">
                            {j.totalPoints}
                          </td>
                          <td className="py-3 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setGalleryTargetJalur(j)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 dark:text-slate-200 dark:bg-slate-800 dark:border-slate-700 rounded-md cursor-pointer"
                                title="Kelola galeri foto jalur"
                              >
                                <Images className="w-3.5 h-3.5 text-theme-accent" />
                                <span className="tabular-nums">Galeri ({photos.length})</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditJalurModal(j)}
                                className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 dark:text-slate-400 dark:hover:text-amber-300 dark:hover:bg-slate-800 rounded cursor-pointer"
                                title="Edit profil & foto jalur"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteJalurTarget(j)}
                                className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 dark:text-slate-400 dark:hover:text-red-400 dark:hover:bg-red-950/60 rounded cursor-pointer"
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

      {/* USER MANAGEMENT, AVATAR (#1), DELETE (#10) & LOGIN ACC TAB */}
      {activeTab === 'users' && (
        <div className="space-y-5">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
              Kelola Pengguna &amp; ACC Login
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Setujui login pengguna, tambahkan atau kosongkan foto profil (#1), atur peran, dan hapus akun pengguna (#10).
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
                className="text-emerald-700 hover:text-emerald-900 dark:text-emerald-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1 p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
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
                        ? 'bg-theme-primary'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
                {(['Semua', 'admin', 'user'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setUserRoleFilter(r)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      userRoleFilter === r
                        ? 'bg-theme-primary'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {r === 'Semua' ? 'Semua Peran' : r === 'admin' ? 'Admin' : 'Pengguna'}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Cari nama, email, asal..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-white text-slate-900 border border-slate-300 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700 rounded-lg focus:outline-none focus:border-theme-accent placeholder:text-slate-500"
              />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {loadingOverview ? (
              <div className="p-6 space-y-3">
                <div className="h-11 bg-slate-200/70 dark:bg-slate-800 rounded animate-pulse" />
                <div className="h-11 bg-slate-200/70 dark:bg-slate-800 rounded animate-pulse" />
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="p-10 text-center">
                <Users className="w-8 h-8 text-amber-500/70 mx-auto mb-3" />
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Tidak ada pengguna ditemukan
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-600 dark:text-slate-400">
                      <th className="py-3 px-5">Pengguna &amp; Foto</th>
                      <th className="py-3 px-4 whitespace-nowrap">Asal / Unit</th>
                      <th className="py-3 px-4 whitespace-nowrap">Status ACC</th>
                      <th className="py-3 px-4 whitespace-nowrap">Peran</th>
                      <th className="py-3 px-4 whitespace-nowrap">Keaktifan</th>
                      <th className="py-3 px-5 text-right whitespace-nowrap">Tindakan Admin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    {filteredUsers.map((u) => {
                      const isSelf = u.uid === uid;
                      const isRootAdmin = u.email === BOOTSTRAPPED_ADMIN_EMAIL;
                      const appStatus: ApprovalStatus =
                        u.approvalStatus ||
                        (u.role === 'admin' || isRootAdmin ? 'approved' : 'pending');
                      return (
                        <tr
                          key={u.uid}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                        >
                          <td className="py-3 px-5">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center overflow-hidden shrink-0">
                                {u.photoURL ? (
                                  <img
                                    src={u.photoURL}
                                    alt={u.displayName}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <span className="text-[10px] font-medium text-slate-400">
                                    Kosong
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                  {u.displayName}{' '}
                                  {isSelf && (
                                    <span className="text-xs text-slate-500">(Anda)</span>
                                  )}
                                </p>
                                <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                                  {u.email.endsWith('@akun.pacu')
                                    ? 'Akun Nama & Kata Sandi'
                                    : u.email}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setDeptEditTarget(u);
                                setDeptValue(u.department || '');
                              }}
                              className="hover:text-theme-primary hover:underline underline-offset-2 cursor-pointer"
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
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 dark:text-red-300 dark:bg-red-950/60 rounded-md cursor-pointer"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>Tolak</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  setPhotoEditTarget(u);
                                  setPhotoEditUrl(u.photoURL || '');
                                }}
                                title="Atur atau kosongkan foto profil"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 dark:text-slate-200 dark:bg-slate-800 dark:border-slate-700 rounded-md cursor-pointer"
                              >
                                <Camera className="w-3.5 h-3.5 text-theme-accent" />
                                <span>Foto</span>
                              </button>

                              <button
                                type="button"
                                disabled={isRootAdmin && !isSelf}
                                onClick={() => {
                                  setPasswordEditTarget(u);
                                  setNewUserPassword('');
                                  setPasswordModalError(null);
                                }}
                                title="Atur atau reset kata sandi login lokal"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 dark:text-slate-200 dark:bg-slate-800 dark:border-slate-700 disabled:opacity-35 disabled:cursor-not-allowed rounded-md cursor-pointer"
                              >
                                <KeyRound className="w-3.5 h-3.5 text-theme-accent" />
                                <span>Sandi</span>
                              </button>

                              <button
                                type="button"
                                disabled={isSelf || isRootAdmin}
                                onClick={() => setConfirmRoleTarget(u)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 dark:text-slate-200 dark:bg-slate-800 dark:border-slate-700 disabled:opacity-35 disabled:cursor-not-allowed rounded-md cursor-pointer"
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
                                    ? 'text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 dark:text-amber-300 dark:bg-amber-950/50'
                                    : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/60'
                                }`}
                              >
                                <Ban className="w-3.5 h-3.5" />
                                <span>{u.status === 'active' ? 'Nonaktif' : 'Aktifkan'}</span>
                              </button>

                              <button
                                type="button"
                                disabled={isSelf || isRootAdmin}
                                onClick={() => setDeleteUserTarget(u)}
                                title="Hapus akun pengguna permanen"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 dark:text-red-300 dark:bg-red-950/60 dark:border-red-800/60 disabled:opacity-35 disabled:cursor-not-allowed rounded-md cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Hapus</span>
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

      {/* COMMUNITY INBOX: SARAN (#6) & MEDIA ARTICLES + AUTO-BERITA */}
      {activeTab === 'community_inbox' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
                Kotak Saran &amp; Artikel Media
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Tinjau saran dari pengguna dan terbitkan liputan berita atau artikel budaya otomatis dari hasil iven.
              </p>
            </div>
            <div className="inline-flex p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg self-start">
              <button
                type="button"
                onClick={() => setInboxSubTab('suggestions')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  inboxSubTab === 'suggestions'
                    ? 'bg-theme-primary'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Inbox className="w-3.5 h-3.5" />
                <span>Saran ({suggestions.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setInboxSubTab('articles')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  inboxSubTab === 'articles'
                    ? 'bg-theme-primary'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Newspaper className="w-3.5 h-3.5" />
                <span>Artikel Media ({articles.length})</span>
              </button>
            </div>
          </div>

          {inboxSubTab === 'suggestions' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-1.5 p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg w-fit">
                {(['Semua', ...SUGGESTION_STATUS_OPTIONS] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setSuggestionFilter(st)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      suggestionFilter === st
                        ? 'bg-theme-primary'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              {filteredSuggestions.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
                  <Inbox className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Tidak ada saran pada filter ini.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredSuggestions.map((s) => (
                    <div
                      key={s.id}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {s.userName}
                          </span>
                          <span>({s.userEmail})</span>
                          <span>·</span>
                          <span className="font-mono tabular-nums">
                            {formatDateTime(s.createdAt)}
                          </span>
                        </div>
                        <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                          {s.subject}
                        </h3>
                        <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line">
                          {s.message}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          aria-label={`Status saran ${s.subject}`}
                          disabled={inboxBusyId === s.id}
                          value={s.status}
                          onChange={(e) =>
                            void handleUpdateSuggestionStatus(
                              s.id,
                              e.target.value as SuggestionStatus
                            )
                          }
                          className="px-3 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                        >
                          {SUGGESTION_STATUS_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => setDeleteSuggestionTarget(s)}
                          className="p-2 text-slate-500 hover:text-red-700 hover:bg-red-50 dark:text-slate-400 dark:hover:text-red-400 rounded-lg cursor-pointer"
                          title="Hapus saran"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Pilih iven untuk ringkasan berita"
                    value={genNewsEventId || events[0]?.id || ''}
                    onChange={(e) => setGenNewsEventId(e.target.value)}
                    className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {events.length === 0 ? (
                      <option value="">Belum ada iven</option>
                    ) : (
                      events.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.namaIven}
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    type="button"
                    disabled={genNewsBusy || events.length === 0}
                    onClick={() => void handleGenerateNewsFromEvent()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>{genNewsBusy ? 'Menyusun...' : 'Auto-Berita Hasil Iven'}</span>
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setArticleCatManagerOpen((prev) => !prev);
                      setArticleCatMsg(null);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                      articleCatManagerOpen
                        ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-400 text-amber-800 dark:text-amber-200'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Tag className="w-3.5 h-3.5" />
                    <span>Kelola Kategori ({activeArticleCategories.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={openCreateArticleModal}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-theme-primary rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tulis Artikel Baru</span>
                  </button>
                </div>
              </div>

              {articleCatManagerOpen && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        <Tag className="w-4 h-4 text-theme-accent" />
                        <span>Kelola Kategori Artikel Media</span>
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Tambah, ubah nama (otomatis memperbarui artikel terkait), atau hapus kategori media.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {activeArticleCategories.map((cat) => {
                      const isEditing = editingArticleCatOld === cat;
                      const artCount = articles.filter((a) => a.category === cat).length;
                      return (
                        <div
                          key={cat}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60"
                        >
                          {isEditing ? (
                            <div className="flex items-center gap-1.5 flex-1 min-w-0">
                              <input
                                type="text"
                                maxLength={SCHEMA_LIMITS.ARTICLE_CATEGORY_MAX}
                                value={editingArticleCatVal}
                                onChange={(e) => setEditingArticleCatVal(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void handleRenameArticleCategory(cat);
                                  } else if (e.key === 'Escape') {
                                    setEditingArticleCatOld(null);
                                  }
                                }}
                                autoFocus
                                className="flex-1 min-w-0 px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-amber-400 rounded"
                              />
                              <button
                                type="button"
                                disabled={articleCatBusy}
                                onClick={() => void handleRenameArticleCategory(cat)}
                                title="Simpan perubahan nama"
                                className="p-1.5 bg-emerald-600 text-white rounded hover:bg-emerald-500 disabled:opacity-50 cursor-pointer shrink-0"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={articleCatBusy}
                                onClick={() => setEditingArticleCatOld(null)}
                                title="Batal"
                                className="p-1.5 bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded cursor-pointer shrink-0"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {cat}
                                </p>
                                <p className="text-[11px] text-slate-500">{artCount} artikel</p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={articleCatBusy}
                                  onClick={() => {
                                    setEditingArticleCatOld(cat);
                                    setEditingArticleCatVal(cat);
                                    setArticleCatMsg(null);
                                  }}
                                  title="Ubah nama kategori"
                                  className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 dark:text-slate-400 dark:hover:bg-slate-800 rounded cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={articleCatBusy || activeArticleCategories.length <= 1}
                                  onClick={() => void handleDeleteArticleCategory(cat)}
                                  title="Hapus kategori"
                                  className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 dark:text-slate-400 dark:hover:bg-red-950/60 disabled:opacity-30 rounded cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      maxLength={SCHEMA_LIMITS.ARTICLE_CATEGORY_MAX}
                      value={newArticleCatName}
                      onChange={(e) => setNewArticleCatName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleAddArticleCategory();
                        }
                      }}
                      placeholder="Nama kategori baru (mis. Liputan Tepian, Tokoh & Tradisi)..."
                      className="flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={
                        articleCatBusy ||
                        newArticleCatName.trim().length < SCHEMA_LIMITS.ARTICLE_CATEGORY_MIN
                      }
                      onClick={() => void handleAddArticleCategory()}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 disabled:opacity-40 rounded-lg cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah Kategori</span>
                    </button>
                  </div>

                  {articleCatMsg && (
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{articleCatMsg}</span>
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                {['Semua', ...articleCategoryOptions].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setAdminArticleCatFilter(cat)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                      adminArticleCatFilter === cat
                        ? 'bg-theme-primary border-transparent'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {filteredAdminArticles.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
                  <Newspaper className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Belum ada artikel media pada kategori ini.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredAdminArticles.map((a) => (
                    <div
                      key={a.id}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between"
                    >
                      <div>
                        <div className="h-36 bg-slate-900 overflow-hidden">
                          <SafeMediaImage
                            src={a.imageUrl}
                            fallbackSrc={DEFAULT_EVENT_IMAGE}
                            alt={a.title}
                            variant="event"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-4 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-theme-accent">{a.category}</span>
                            <span
                              className={
                                a.published
                                  ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                  : 'text-amber-600 font-medium'
                              }
                            >
                              {a.published ? 'Tayang' : 'Draf'}
                            </span>
                          </div>
                          <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                            {a.title}
                          </h3>
                          <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                            {a.summary || a.content}
                          </p>
                        </div>
                      </div>
                      <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500 truncate">
                          {a.authorName} · {formatDateTime(a.createdAt)}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              void adminUpdateArticle(a.id, { published: !a.published })
                            }
                            className="p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 rounded cursor-pointer"
                            title={a.published ? 'Jadikan Draf' : 'Tayangkan'}
                          >
                            {a.published ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditArticleModal(a)}
                            className="p-1.5 text-slate-600 hover:text-amber-700 hover:bg-amber-50 dark:text-slate-300 dark:hover:bg-slate-800 rounded cursor-pointer"
                            title="Edit artikel"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteArticleTarget(a)}
                            className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 dark:text-slate-300 dark:hover:bg-red-950/60 rounded cursor-pointer"
                            title="Hapus artikel"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ANNOUNCEMENTS TAB */}
      {activeTab === 'announcements' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
                Kelola Pengumuman
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Terbitkan jadwal undian dan informasi resmi kepada seluruh pengguna.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAnnModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-theme-primary rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Buat Pengumuman</span>
            </button>
          </div>

          {loadingOverview ? (
            <div className="h-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
          ) : announcements.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
              <Bell className="w-8 h-8 text-amber-500/70 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Belum ada pengumuman
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {announcements.map((ann) => (
                <div
                  key={ann.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-medium text-theme-accent">{ann.category}</span>
                      <span>·</span>
                      <span
                        className={
                          ann.published
                            ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                            : 'text-amber-700 dark:text-amber-300 font-medium'
                        }
                      >
                        {ann.published ? 'Tayang' : 'Draf'}
                      </span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">{formatDateTime(ann.createdAt)}</span>
                    </div>
                    <h2 className="mt-2 font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                      {ann.title}
                    </h2>
                    <p className="mt-2 text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line">
                      {ann.content}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void adminToggleAnnouncementPublish(ann.id, !ann.published)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 dark:text-slate-200 dark:bg-slate-800 dark:border-slate-700 rounded-lg cursor-pointer"
                    >
                      {ann.published ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>{ann.published ? 'Draf' : 'Tayangkan'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteAnnTarget(ann)}
                      className="p-2 text-slate-500 hover:text-red-700 hover:bg-red-50 dark:text-slate-400 dark:hover:text-red-400 rounded-lg cursor-pointer"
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

      {/* THEME, SPONSOR, PUBLIC PORTAL & LANDING APPEARANCE TAB (#7, #9, #11, #20) */}
      {activeTab === 'appearance' && (
        <LandingAppearancePanel
          config={landingConfig}
          sponsorConfig={sponsorConfig}
          themeConfig={themeConfig}
          portalSettings={portalSettings}
          loading={loadingOverview}
          onSaved={(next) => {
            setLandingConfig(next);
            void refreshPublicPortal();
          }}
          onSavedSponsor={(next) => {
            setSponsorConfig(next);
            void refreshPublicPortal();
          }}
          onSavedTheme={(next) => {
            setThemeConfig(next);
            void refreshPublicPortal();
          }}
          onSavedPortalSettings={(next) => {
            setPortalSettings(next);
            void refreshPublicPortal();
          }}
        />
      )}

      {/* DATABASE QUOTA & BACKUP TAB */}
      {activeTab === 'database' && (
        <DatabaseQuotaBackupPanel
          firebaseEnabled={firebaseClientEnabled}
          firebaseSignedIn={Boolean(firebaseUser?.emailVerified)}
          fbHealth={fbHealth}
          fbHealthLoading={fbHealthLoading}
          fbSyncBusy={fbSyncBusy}
          fbSyncStage={fbSyncStage}
          fbSyncResult={fbSyncResult}
          fbSyncError={fbSyncError}
          onRefreshFirebaseHealth={handleRefreshFirebaseHealth}
          onSyncAllToFirebase={handleSyncAllToFirebase}
          onRestoredData={async () => {
            await refreshPublicPortal();
          }}
        />
      )}

      {/* AUDIT LOG TAB */}
      {activeTab === 'audit' && (
        <div className="space-y-5">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
              Log Aktivitas Sistem
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Catatan permanen seluruh undian, penetapan pemenang, ACC pengguna, tema, dan perubahan jalur.
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {loadingOverview ? (
              <div className="p-6 space-y-3">
                <div className="h-10 bg-slate-200/70 dark:bg-slate-800 rounded animate-pulse" />
              </div>
            ) : auditLogs.length === 0 ? (
              <div className="p-10 text-center">
                <History className="w-8 h-8 text-amber-500/70 mx-auto mb-3" />
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Belum ada catatan audit
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-600 dark:text-slate-400">
                      <th className="py-3 px-5 whitespace-nowrap">Waktu</th>
                      <th className="py-3 px-4 whitespace-nowrap">Admin</th>
                      <th className="py-3 px-4 whitespace-nowrap">Aksi</th>
                      <th className="py-3 px-4 whitespace-nowrap">Sasaran</th>
                      <th className="py-3 px-5">Rincian</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="py-3 px-5 text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {formatDateTime(log.createdAt)}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {log.actorName}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-theme-primary whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {log.targetLabel}
                        </td>
                        <td className="py-3 px-5 text-xs text-slate-600 dark:text-slate-400">
                          {log.details}
                        </td>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden max-h-[90vh] flex flex-col shadow-2xl">
            <div className="h-1 bg-theme-stripe shrink-0" />
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                {editingEvent ? 'Ubah Info & Foto Iven' : 'Buat Iven Pacu Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setEventModalOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEvent} className="p-6 space-y-4 overflow-y-auto">
              <ImagePickerField
                label="Foto Sampul / Banner Iven (Opsional)"
                value={evFotoUrl}
                onChange={setEvFotoUrl}
                fallbackPreview={DEFAULT_EVENT_IMAGE}
                aspectClass="aspect-[16/9]"
                helperText="Ditampilkan pada banner atas iven dan kartu prestasi juara jalur."
              />

              <div>
                <label htmlFor="evName" className="block text-sm font-medium mb-1">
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
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-theme-accent"
                />
              </div>

              <div>
                <label htmlFor="evLokasi" className="block text-sm font-medium mb-1">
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
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-theme-accent"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="evDate" className="block text-sm font-medium mb-1">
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
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="evEndDate" className="block text-sm font-medium mb-1">
                    Sampai Tanggal
                  </label>
                  <input
                    id="evEndDate"
                    type="date"
                    required
                    min={evDate || undefined}
                    value={evEndDate}
                    onChange={(e) => setEvEndDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="evPts" className="block text-sm font-medium mb-1">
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
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="evEst" className="block text-sm font-medium mb-1">
                    Perkiraan Jumlah Jalur Ikut
                  </label>
                  <input
                    id="evEst"
                    type="number"
                    min={0}
                    max={200}
                    value={evEstimatedJalur}
                    onChange={(e) => setEvEstimatedJalur(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="evStatus" className="block text-sm font-medium mb-1">
                    Status Iven
                  </label>
                  <select
                    id="evStatus"
                    value={evStatus}
                    onChange={(e) => setEvStatus(e.target.value as EventStatus)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {EVENT_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="evStream" className="block text-sm font-medium mb-1">
                    URL Live Streaming (Opsional)
                  </label>
                  <input
                    id="evStream"
                    type="url"
                    value={evStreamUrl}
                    onChange={(e) => setEvStreamUrl(e.target.value)}
                    placeholder="https://youtube.com/watch?v=..."
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="evDesc" className="block text-sm font-medium mb-1">
                  Keterangan Iven (Opsional)
                </label>
                <textarea
                  id="evDesc"
                  rows={3}
                  maxLength={SCHEMA_LIMITS.EVENT_DESC_MAX}
                  value={evDescription}
                  onChange={(e) => setEvDescription(e.target.value)}
                  placeholder="Informasi lokasi gelanggang, jadwal pencabutan undian, dan aturan lomba..."
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              {/* Per-event Kontrol Tebak Pemenang */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-theme-accent shrink-0" />
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Kontrol Tebak Pemenang (Khusus Iven Ini)
                  </p>
                </div>

                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={evPredictionsClosed}
                    onChange={(e) => setEvPredictionsClosed(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded accent-amber-500"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-300">
                    <strong className="block text-slate-900 dark:text-white">
                      Tutup Tebak Pemenang Secara Manual
                    </strong>
                    Centang jika panitia ingin langsung mengunci tebakan di iven ini (bisa dibuka kembali kapan saja).
                  </span>
                </label>

                <div className="space-y-1.5">
                  <label htmlFor="evPredCloseAt" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Jadwal Tutup Otomatis (Beda Tiap Iven · Opsional)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      id="evPredCloseAt"
                      type="datetime-local"
                      value={evPredictionsCloseAt}
                      onChange={(e) => setEvPredictionsCloseAt(e.target.value)}
                      className="flex-1 min-w-[200px] px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                    {evPredictionsCloseAt && (
                      <button
                        type="button"
                        onClick={() => setEvPredictionsCloseAt('')}
                        className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Kosongkan Jadwal
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Tebakan untuk seluruh hilir di iven ini otomatis terkunci begitu melewati tanggal &amp; jam ini.
                  </p>
                </div>
              </div>

              {evError && (
                <p className="text-sm text-red-800 bg-red-50 border border-red-200 dark:text-red-200 dark:bg-red-950/60 rounded-lg p-3">
                  {evError}
                </p>
              )}

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEventModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 dark:text-slate-300 dark:bg-slate-800 dark:border-slate-700 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={evBusy}
                  className="px-5 py-2 text-sm font-semibold bg-theme-primary disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {evBusy ? 'Menyimpan...' : 'Simpan Iven'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EVENT CHAMPIONS PODIUM MODAL (#4) */}
      {championsTargetEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden max-h-[90vh] flex flex-col shadow-2xl">
            <div className="h-1 bg-theme-stripe shrink-0" />
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  Kelola Juara Podium Iven
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">{championsTargetEvent.namaIven}</p>
              </div>
              <button
                type="button"
                onClick={() => setChampionsTargetEvent(null)}
                className="p-1 text-slate-500 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveChampions} className="p-6 space-y-4 overflow-y-auto">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Podium otomatis terisi dari pemenang akhir undian, tersinkron ke Profil Jalur &amp; foto iven, dan bebas diubah Admin.
                </p>
                <button
                  type="button"
                  disabled={championsAutoLoading || championsBusy}
                  onClick={() => void handlePullAutoChampions()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-400/70 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${championsAutoLoading ? 'animate-spin' : ''}`} />
                  <span>{championsAutoLoading ? 'Mengambil...' : 'Ambil Pemenang Terakhir'}</span>
                </button>
              </div>

              {championsAutoNotice && (
                <div className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 rounded-lg p-2.5">
                  {championsAutoNotice}
                </div>
              )}

              <div className="space-y-3">
                {championRows.map((row, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  >
                    <div className="col-span-3 sm:col-span-2">
                      <label className="block text-[11px] text-slate-500 mb-0.5">Juara</label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={row.rank}
                        onChange={(e) => {
                          const next = [...championRows];
                          next[idx] = { ...row, rank: Number(e.target.value) || 1 };
                          setChampionRows(next);
                        }}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                      />
                    </div>
                    <div className="col-span-9 sm:col-span-5">
                      <label className="block text-[11px] text-slate-500 mb-0.5">Nama Jalur</label>
                      <select
                        value={row.jalurId}
                        onChange={(e) => {
                          const selectedId = e.target.value;
                          const jObj = jalurMap.get(selectedId);
                          const next = [...championRows];
                          next[idx] = {
                            ...row,
                            jalurId: selectedId,
                            jalurName: jObj?.namaJalur || '',
                          };
                          setChampionRows(next);
                        }}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                      >
                        <option value="">-- Pilih Jalur --</option>
                        {jalurList.map((j) => (
                          <option key={j.id} value={j.id}>
                            {formatJalurDisplayName(j.namaJalur, jalurUseAlphabetOnly, jalurTextTransform)} ({j.desaAsal})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-10 sm:col-span-4">
                      <label className="block text-[11px] text-slate-500 mb-0.5">
                        Keterangan / Hadiah
                      </label>
                      <input
                        type="text"
                        value={row.hadiah || ''}
                        onChange={(e) => {
                          const next = [...championRows];
                          next[idx] = { ...row, hadiah: e.target.value };
                          setChampionRows(next);
                        }}
                        placeholder="Piala / Tonggol..."
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1 flex justify-end pt-4">
                      <button
                        type="button"
                        onClick={() =>
                          setChampionRows((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setChampionRows((prev) => [
                      ...prev,
                      { rank: prev.length + 1, jalurId: '', jalurName: '', hadiah: '' },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-theme-primary bg-theme-soft border rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Peringkat Juara</span>
                </button>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={championsMarkFinished}
                    onChange={(e) => setChampionsMarkFinished(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                  <span>Tandai iven berstatus Selesai</span>
                </label>
              </div>

              {championsError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                  {championsError}
                </p>
              )}

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setChampionsTargetEvent(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 border border-slate-300 dark:text-slate-300 dark:bg-slate-800 dark:border-slate-700 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={championsBusy}
                  className="px-5 py-2 text-sm font-semibold bg-theme-primary disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {championsBusy ? 'Menyimpan...' : 'Simpan Juara'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE EVENT MODAL */}
      {deleteEventTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-base font-bold">Hapus Iven?</h2>
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Iven <span className="font-semibold text-theme-primary">&quot;{deleteEventTarget.namaIven}&quot;</span> beserta seluruh putaran dan hilirnya akan dihapus permanen.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteEventTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 border border-slate-300 dark:text-slate-300 dark:bg-slate-800 rounded-lg cursor-pointer"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden max-h-[90vh] flex flex-col shadow-2xl">
            <div className="h-1 bg-theme-stripe shrink-0" />
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
              <h2 className="font-display text-base font-bold">
                {editingJalur ? 'Edit Profil & Foto Jalur' : 'Tambah Jalur Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setJalurModalOpen(false)}
                className="p-1 text-slate-500 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveJalur} className="p-6 space-y-4 overflow-y-auto">
              <ImagePickerField
                label="Foto Profil Jalur (Opsional)"
                value={jFotoUrl}
                onChange={setJFotoUrl}
                fallbackPreview={portalSettings.defaultJalurPhotoUrl || DEFAULT_JALUR_IMAGE}
                aspectClass="aspect-[4/3]"
              />
              <div>
                <label htmlFor="jNama" className="block text-sm font-medium mb-1">
                  Nama Jalur
                </label>
                <input
                  id="jNama"
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.JALUR_NAME_MAX}
                  value={jNama}
                  onChange={(e) => setJNama(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="jDesa" className="block text-sm font-medium mb-1">
                    Desa Asal
                  </label>
                  <input
                    id="jDesa"
                    type="text"
                    required
                    maxLength={SCHEMA_LIMITS.DESA_MAX}
                    value={jDesa}
                    onChange={(e) => setJDesa(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="jKec" className="block text-sm font-medium mb-1">
                    Kecamatan Asal
                  </label>
                  <input
                    id="jKec"
                    type="text"
                    required
                    maxLength={SCHEMA_LIMITS.KECAMATAN_MAX}
                    value={jKec}
                    onChange={(e) => setJKec(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="jKab" className="block text-sm font-medium mb-1">
                  Kabupaten Asal
                </label>
                <input
                  id="jKab"
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.KABUPATEN_MAX}
                  value={jKab}
                  onChange={(e) => setJKab(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="jAlamatSingkat" className="block text-sm font-medium mb-1">
                  Alamat Singkatan (Ekspor PDF)
                </label>
                <input
                  id="jAlamatSingkat"
                  type="text"
                  maxLength={SCHEMA_LIMITS.ALAMAT_SINGKAT_MAX}
                  value={jAlamatSingkat}
                  onChange={(e) => setJAlamatSingkat(e.target.value)}
                  placeholder="Contoh: Pauh Angit, Pangean"
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              {jError && (
                <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg p-3">
                  {jError}
                </p>
              )}
              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setJalurModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 border border-slate-300 dark:text-slate-300 dark:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={jBusy}
                  className="px-5 py-2 text-sm font-semibold bg-theme-primary disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {jBusy ? 'Menyimpan...' : 'Simpan Jalur'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TUKANG / PERSONEL JALUR MODAL (#3) */}
      {tukangTargetJalur && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden max-h-[90vh] flex flex-col shadow-2xl">
            <div className="h-1 bg-theme-stripe shrink-0" />
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold truncate">
                  {portalSettings.tukangSectionTitle || 'Daftar Nama Tukang'}
                </h2>
                <p className="text-xs text-slate-500 truncate">
                  <JalurName name={tukangTargetJalur.namaJalur} />
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setTukangTargetJalur(null);
                    setActiveTab('appearance');
                  }}
                  className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-theme-soft text-theme-primary border cursor-pointer"
                >
                  Ubah Judul &amp; Kategori
                </button>
                <button
                  type="button"
                  onClick={() => setTukangTargetJalur(null)}
                  className="p-1 text-slate-500 rounded cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <form onSubmit={handleSaveTukang} className="p-6 space-y-4 overflow-y-auto">
              {/* Quick Add Global Category */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Tambah Kategori Peran Baru (otomatis tersedia untuk semua jalur):
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={60}
                    value={quickNewCategory}
                    onChange={(e) => setQuickNewCategory(e.target.value)}
                    placeholder="Contoh: Togak Luan, Tukang Onjai..."
                    className="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <button
                    type="button"
                    disabled={quickCatBusy || !quickNewCategory.trim()}
                    onClick={() => void handleQuickAddTukangCategory()}
                    className="px-3 py-1.5 text-xs font-bold rounded-lg bg-amber-500 text-slate-950 disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    {quickCatBusy ? '...' : '+ Tambah'}
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                {tukangRows.map((row, idx) => {
                  const hasCustomValue =
                    row.peran.trim().length > 0 &&
                    !activeTukangCategories.some(
                      (c) => c.toLowerCase() === row.peran.trim().toLowerCase()
                    );
                  return (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        value={row.nama}
                        onChange={(e) => {
                          const next = [...tukangRows];
                          next[idx] = { ...row, nama: e.target.value };
                          setTukangRows(next);
                        }}
                        placeholder={`Nama lengkap ${portalSettings.tukangUnitLabel || 'tukang'}...`}
                        className="col-span-6 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                      <select
                        value={row.peran}
                        onChange={(e) => {
                          const next = [...tukangRows];
                          next[idx] = { ...row, peran: e.target.value };
                          setTukangRows(next);
                        }}
                        className="col-span-5 px-2.5 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                      >
                        {hasCustomValue && <option value={row.peran}>{row.peran}</option>}
                        {activeTukangCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setTukangRows((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="col-span-1 p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() =>
                  setTukangRows((prev) => [
                    ...prev,
                    { nama: '', peran: activeTukangCategories[0] || 'Togak Luan' },
                  ])
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-theme-primary bg-theme-soft border rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah {portalSettings.tukangUnitLabel || 'Tukang'}</span>
              </button>

              {tukangError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                  {tukangError}
                </p>
              )}

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setTukangTargetJalur(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 border border-slate-300 dark:text-slate-300 dark:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={tukangBusy}
                  className="px-5 py-2 text-sm font-semibold bg-theme-primary disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {tukangBusy
                    ? 'Menyimpan...'
                    : `Simpan ${portalSettings.tukangSectionTitle || 'Daftar Nama Tukang'}`}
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
          onImported={() => {
            void refreshPublicPortal();
          }}
          onClose={() => setAiImportOpen(false)}
        />
      )}

      {/* DELETE JALUR MODAL */}
      {deleteJalurTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-base font-bold">Hapus Jalur?</h2>
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Data jalur <span className="font-semibold text-theme-primary">&quot;<JalurName name={deleteJalurTarget.namaJalur} />&quot;</span> akan dihapus dari daftar master.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteJalurTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 border border-slate-300 dark:text-slate-300 dark:bg-slate-800 rounded-lg cursor-pointer"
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

      {/* DEFAULT JALUR PROFILE PHOTO MODAL */}
      {defaultJalurPhotoModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden max-h-[90vh] flex flex-col shadow-2xl">
            <div className="h-1 bg-theme-stripe shrink-0" />
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Foto Profil Default Jalur
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Otomatis dipakai untuk seluruh jalur yang belum memiliki foto profil khusus.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDefaultJalurPhotoModalOpen(false)}
                className="p-1 text-slate-500 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 overflow-y-auto">
              <ImagePickerField
                label="Unggah / Pilih Foto Default Jalur"
                value={defaultJalurPhotoDraft}
                onChange={setDefaultJalurPhotoDraft}
                fallbackPreview={DEFAULT_JALUR_IMAGE}
                aspectClass="aspect-[4/3]"
                helperText="Jalur yang sudah memiliki foto profil sendiri tetap menampilkan foto masing-masing."
              />

              {defaultJalurPhotoError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
                  {defaultJalurPhotoError}
                </p>
              )}

              <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={defaultJalurPhotoBusy}
                  onClick={() => void handleSaveDefaultJalurPhoto('')}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 dark:text-slate-300 dark:bg-slate-800 dark:border-slate-700 rounded-lg cursor-pointer"
                >
                  Kembalikan Foto Bawaan
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDefaultJalurPhotoModalOpen(false)}
                    className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 border border-slate-300 dark:text-slate-300 dark:bg-slate-800 rounded-lg cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={defaultJalurPhotoBusy}
                    onClick={() => void handleSaveDefaultJalurPhoto()}
                    className="px-5 py-2 text-sm font-semibold bg-theme-primary disabled:opacity-50 rounded-lg cursor-pointer"
                  >
                    {defaultJalurPhotoBusy ? 'Menyimpan...' : 'Simpan Foto Default'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EDIT USER PHOTO MODAL (#1) */}
      {photoEditTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold">Foto Profil Pengguna</h2>
              <button
                type="button"
                onClick={() => setPhotoEditTarget(null)}
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Atur foto profil untuk <strong>{photoEditTarget.displayName}</strong>. Secara bawaan akun baru kosong hingga ditambahkan admin.
            </p>
            <ImagePickerField
              label="Foto Profil (Opsional)"
              value={photoEditUrl}
              onChange={setPhotoEditUrl}
              aspectClass="aspect-square max-w-[180px]"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                disabled={userActionBusy}
                onClick={() => void handleSaveUserPhoto('')}
                className="px-3 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 dark:text-red-300 dark:bg-red-950/60 rounded-lg cursor-pointer"
              >
                Kosongkan Foto
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPhotoEditTarget(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-300 dark:text-slate-300 dark:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={userActionBusy}
                  onClick={() => void handleSaveUserPhoto(photoEditUrl)}
                  className="px-4 py-2 text-xs font-semibold bg-theme-primary rounded-lg cursor-pointer"
                >
                  {userActionBusy ? 'Menyimpan...' : 'Simpan Foto'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DELETE USER MODAL (#10) */}
      {deleteUserTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-base font-bold text-red-700 dark:text-red-400">
              Hapus Akun Pengguna?
            </h2>
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Akun{' '}
              <span className="font-semibold">
                {deleteUserTarget.displayName}
              </span>
              {!deleteUserTarget.email.endsWith('@akun.pacu') ? ` (${deleteUserTarget.email})` : ''}{' '}
              beserta data prediksi dan saran terkait akan dihapus permanen.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteUserTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 border border-slate-300 dark:text-slate-300 dark:bg-slate-800 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={userActionBusy}
                onClick={() => void handleDeleteUser()}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {userActionBusy ? 'Menghapus...' : 'Ya, Hapus Akun'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SET USER PASSWORD MODAL */}
      {passwordEditTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-theme-accent" />
                <span>Atur Kata Sandi Login</span>
              </h2>
              <button
                type="button"
                onClick={() => setPasswordEditTarget(null)}
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Tetapkan kata sandi baru agar <strong>{passwordEditTarget.displayName}</strong> dapat masuk memakai Nama &amp; Kata Sandi tanpa akun Google.
            </p>
            <form onSubmit={handleSaveUserPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Kata Sandi Baru ({passwordEditTarget.role === 'admin' ? 'min. 6 karakter' : 'min. 4 karakter'})
                </label>
                <input
                  type="password"
                  required
                  minLength={passwordEditTarget.role === 'admin' ? 6 : 4}
                  maxLength={72}
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                  placeholder="Masukkan kata sandi baru..."
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              {passwordModalError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                  {passwordModalError}
                </p>
              )}
              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setPasswordEditTarget(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 border border-slate-300 dark:text-slate-300 dark:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={userActionBusy}
                  className="px-4 py-2 text-sm font-semibold bg-theme-primary disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {userActionBusy ? 'Menyimpan...' : 'Simpan Kata Sandi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM ROLE CHANGE MODAL */}
      {confirmRoleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-base font-bold">
                  {confirmRoleTarget.role === 'admin'
                    ? 'Cabut Hak Akses Admin?'
                    : 'Promosikan Menjadi Admin?'}
                </h2>
                <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">
                  Akun{' '}
                  <span className="font-medium text-theme-primary">
                    {confirmRoleTarget.email.endsWith('@akun.pacu')
                      ? confirmRoleTarget.displayName
                      : confirmRoleTarget.email}
                  </span>{' '}
                  akan diubah perannya menjadi{' '}
                  <span className="font-semibold">
                    {confirmRoleTarget.role === 'admin' ? 'Pengguna' : 'Administrator'}
                  </span>.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmRoleTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 border border-slate-300 dark:text-slate-300 dark:bg-slate-800 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={userActionBusy}
                onClick={() => void handleConfirmRoleChange()}
                className="px-4 py-2 text-sm font-semibold bg-theme-primary disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {userActionBusy ? 'Memproses...' : 'Konfirmasi'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM STATUS CHANGE MODAL */}
      {confirmStatusTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-base font-bold">
              {confirmStatusTarget.status === 'active'
                ? 'Tangguhkan Akun?'
                : 'Aktifkan Kembali Akun?'}
            </h2>
            <p className="text-sm text-slate-700 dark:text-slate-300">
              {confirmStatusTarget.status === 'active'
                ? `Akun ${confirmStatusTarget.email.endsWith('@akun.pacu') ? confirmStatusTarget.displayName : confirmStatusTarget.email} akan ditangguhkan.`
                : `Akun ${confirmStatusTarget.email.endsWith('@akun.pacu') ? confirmStatusTarget.displayName : confirmStatusTarget.email} akan diaktifkan kembali.`}
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmStatusTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 border border-slate-300 dark:text-slate-300 dark:bg-slate-800 rounded-lg cursor-pointer"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-base font-bold">Atur Asal / Unit Pengguna</h2>
            <p className="text-xs font-medium text-theme-primary">{deptEditTarget.displayName}</p>
            <form onSubmit={handleSaveDepartment} className="space-y-4">
              <input
                type="text"
                maxLength={SCHEMA_LIMITS.DEPARTMENT_MAX}
                value={deptValue}
                onChange={(e) => setDeptValue(e.target.value)}
                placeholder="Kecamatan / desa / instansi..."
                className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setDeptEditTarget(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 border border-slate-300 dark:text-slate-300 dark:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={userActionBusy}
                  className="px-4 py-2 text-sm font-semibold bg-theme-primary disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {userActionBusy ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE SUGGESTION MODAL */}
      {deleteSuggestionTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-base font-bold">Hapus Saran?</h2>
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Saran &quot;{deleteSuggestionTarget.subject}&quot; akan dihapus permanen.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteSuggestionTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 border border-slate-300 dark:text-slate-300 dark:bg-slate-800 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={inboxBusyId === deleteSuggestionTarget.id}
                onClick={() => void handleDeleteSuggestion()}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 rounded-lg cursor-pointer"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ARTICLE CREATE/EDIT MODAL */}
      {articleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden max-h-[90vh] flex flex-col shadow-2xl">
            <div className="h-1 bg-theme-stripe shrink-0" />
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
              <h2 className="font-display text-base font-bold">
                {editingArticle ? 'Edit Artikel Media' : 'Tulis Artikel Media'}
              </h2>
              <button
                type="button"
                onClick={() => setArticleModalOpen(false)}
                className="p-1 text-slate-500 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveArticle} className="p-6 space-y-4 overflow-y-auto">
              <ImagePickerField
                label="Gambar Sampul Artikel"
                value={artImageUrl}
                onChange={setArtImageUrl}
                fallbackPreview={DEFAULT_EVENT_IMAGE}
                aspectClass="aspect-[16/9]"
              />
              <div>
                <label className="block text-sm font-medium mb-1">Judul Artikel</label>
                <input
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.ARTICLE_TITLE_MAX}
                  value={artTitle}
                  onChange={(e) => setArtTitle(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="block text-sm font-medium">Kategori</label>
                  <select
                    value={artCategory}
                    onChange={(e) => setArtCategory(e.target.value as ArticleCategory)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {(articleCategoryOptions.includes(artCategory)
                      ? articleCategoryOptions
                      : [artCategory, ...articleCategoryOptions].filter(Boolean)
                    ).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      maxLength={SCHEMA_LIMITS.ARTICLE_CATEGORY_MAX}
                      value={quickNewArticleCat}
                      onChange={(e) => setQuickNewArticleCat(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleQuickAddArticleCategoryInModal();
                        }
                      }}
                      placeholder="Kategori baru..."
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={
                        quickArticleCatBusy ||
                        quickNewArticleCat.trim().length < SCHEMA_LIMITS.ARTICLE_CATEGORY_MIN
                      }
                      onClick={() => void handleQuickAddArticleCategoryInModal()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-amber-500 text-slate-950 disabled:opacity-40 rounded-lg cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah</span>
                    </button>
                  </div>
                </div>
                <div className="flex items-center sm:items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={artPublished}
                      onChange={(e) => setArtPublished(e.target.checked)}
                      className="w-4 h-4 rounded"
                    />
                    <span>Langsung tayangkan</span>
                  </label>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Ringkasan Singkat</label>
                <input
                  type="text"
                  maxLength={SCHEMA_LIMITS.ARTICLE_SUMMARY_MAX}
                  value={artSummary}
                  onChange={(e) => setArtSummary(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Isi Artikel</label>
                <textarea
                  rows={6}
                  required
                  maxLength={SCHEMA_LIMITS.ARTICLE_CONTENT_MAX}
                  value={artContent}
                  onChange={(e) => setArtContent(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              {artError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
                  {artError}
                </p>
              )}
              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setArticleModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 border border-slate-300 dark:text-slate-300 dark:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={artBusy}
                  className="px-5 py-2 text-sm font-semibold bg-theme-primary disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {artBusy ? 'Menyimpan...' : 'Simpan Artikel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE ARTICLE MODAL */}
      {deleteArticleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-base font-bold">Hapus Artikel?</h2>
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Artikel &quot;{deleteArticleTarget.title}&quot; akan dihapus permanen.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteArticleTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 border border-slate-300 dark:text-slate-300 dark:bg-slate-800 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={artBusy}
                onClick={() => void handleDeleteArticle()}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 rounded-lg cursor-pointer"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE ANNOUNCEMENT MODAL */}
      {annModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-2xl">
            <div className="h-1 bg-theme-stripe" />
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-base font-bold">Terbitkan Pengumuman Baru</h2>
              <button
                type="button"
                onClick={() => setAnnModalOpen(false)}
                className="p-1 text-slate-500 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateAnnouncement} className="p-6 space-y-4">
              <div>
                <label htmlFor="annTitle" className="block text-sm font-medium mb-1">
                  Judul Pengumuman
                </label>
                <input
                  id="annTitle"
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.ANNOUNCEMENT_TITLE_MAX}
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="annCategory" className="block text-sm font-medium mb-1">
                    Kategori
                  </label>
                  <select
                    id="annCategory"
                    value={annCategory}
                    onChange={(e) => setAnnCategory(e.target.value as AnnouncementCategory)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {ANNOUNCEMENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={annPublished}
                      onChange={(e) => setAnnPublished(e.target.checked)}
                      className="w-4 h-4 rounded"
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
                  className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              {annError && (
                <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg p-3">
                  {annError}
                </p>
              )}

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setAnnModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 border border-slate-300 dark:text-slate-300 dark:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={annBusy}
                  className="px-5 py-2 text-sm font-semibold bg-theme-primary disabled:opacity-50 rounded-lg cursor-pointer"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-2xl">
            <h2 className="font-display text-base font-bold">Hapus Pengumuman?</h2>
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Pengumuman <span className="font-semibold text-theme-primary">&quot;{deleteAnnTarget.title}&quot;</span> akan dihapus permanen.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteAnnTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 border border-slate-300 dark:text-slate-300 dark:bg-slate-800 rounded-lg cursor-pointer"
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
