import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AccountStatus,
  Announcement,
  AnnouncementCategory,
  ApprovalStatus,
  Article,
  ArticleCategory,
  AuditLog,
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_LANDING_CONFIG,
  DEFAULT_REWARD_CATALOG,
  DEFAULT_SPONSOR_CONFIG,
  DEFAULT_THEME_CONFIG,
  EventBookingSlot,
  EventChampionEntry,
  EventGalleryItem,
  EventStatus,
  Jalur,
  JalurPhoto,
  LandingConfig,
  MatchType,
  PacuEvent,
  PacuMatch,
  PacuRound,
  PdfWatermarkConfig,
  PortalSettingsConfig,
  Prediction,
  PredictionStatus,
  RewardRedemption,
  SponsorConfig,
  Suggestion,
  SuggestionStatus,
  ThemeConfig,
  TukangMember,
  UserProfile,
  UserRole,
  WinnerSide,
  getEventPredictionStatus,
  normalizePortalSettingsConfig,
} from '../types/models';
import {
  handleFirestoreError,
  OperationType,
  requireFirebaseAuth,
  requireFirestoreDb,
  toMillis,
} from './firebase';
import { trackFirestoreReadUnits } from './firestoreUsageTracker';
import { buildSeedArticles, buildSeedEventsAndDraws, buildSeedJalur } from './seedData';
import { computeAutoPodiumFromMatches } from './podiumUtils';
import { SCHEMA_LIMITS, isSafeImageUrl, sanitizeString } from './validation';

function newClientId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

function formatJalurAsal(j: Pick<Jalur, 'desaAsal' | 'kecamatanAsal' | 'kabupatenAsal'>): string {
  return [
    j.desaAsal ? `Desa ${j.desaAsal}` : '',
    j.kecamatanAsal ? `Kec. ${j.kecamatanAsal}` : '',
    j.kabupatenAsal ? `Kab. ${j.kabupatenAsal}` : '',
  ]
    .filter(Boolean)
    .join(', ')
    .slice(0, 200);
}

function requireCurrentFirebaseUid(): { uid: string; displayName: string; email: string } {
  const cur = requireFirebaseAuth().currentUser;
  if (!cur) {
    throw new Error('Sesi login Google diperlukan.');
  }
  return {
    uid: cur.uid,
    displayName:
      sanitizeString(cur.displayName || cur.email || 'Pengguna', SCHEMA_LIMITS.DISPLAY_NAME_MAX) || 'Pengguna',
    email: sanitizeString(cur.email || '', SCHEMA_LIMITS.EMAIL_MAX).toLowerCase(),
  };
}

function parseTukangArray(raw: unknown): TukangMember[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
    .slice(0, 80)
    .map((t) => ({
      nama: sanitizeString(String(t.nama || ''), 80),
      peran: sanitizeString(String(t.peran || 'Anggota'), 60) || 'Anggota',
    }))
    .filter((t) => t.nama.length >= 1);
}

function mapUserDoc(id: string, d: Record<string, unknown>): UserProfile {
  return {
    uid: typeof d.uid === 'string' ? d.uid : id,
    displayName: typeof d.displayName === 'string' ? d.displayName : 'Pengguna',
    email: typeof d.email === 'string' ? d.email : '',
    photoURL: typeof d.photoURL === 'string' ? d.photoURL : '',
    department: typeof d.department === 'string' ? d.department : '',
    phone: typeof d.phone === 'string' ? d.phone : '',
    role: d.role === 'admin' ? 'admin' : 'user',
    status: d.status === 'suspended' ? 'suspended' : 'active',
    approvalStatus:
      d.approvalStatus === 'approved' || d.approvalStatus === 'rejected'
        ? d.approvalStatus
        : 'pending',
    points: typeof d.points === 'number' ? d.points : 0,
    badges: Array.isArray(d.badges) ? d.badges.filter((b): b is string => typeof b === 'string') : [],
    passwordResetRequestedAt: null,
    createdAt: toMillis(d.createdAt),
    updatedAt: toMillis(d.updatedAt),
  };
}

function mapJalurDoc(id: string, d: Record<string, unknown>): Jalur {
  return {
    id,
    namaJalur: String(d.namaJalur || ''),
    desaAsal: String(d.desaAsal || ''),
    kecamatanAsal: String(d.kecamatanAsal || ''),
    kabupatenAsal: String(d.kabupatenAsal || ''),
    alamatSingkat: typeof d.alamatSingkat === 'string' ? d.alamatSingkat : '',
    fotoUrl: typeof d.fotoUrl === 'string' ? d.fotoUrl : '',
    daftarTukang: parseTukangArray(d.daftarTukang),
    totalPoints: typeof d.totalPoints === 'number' ? d.totalPoints : 0,
    totalWins: typeof d.totalWins === 'number' ? d.totalWins : 0,
    totalEvents: typeof d.totalEvents === 'number' ? d.totalEvents : 0,
    createdBy: String(d.createdBy || ''),
    createdAt: toMillis(d.createdAt),
    updatedAt: toMillis(d.updatedAt),
  };
}

function mapPhotoDoc(id: string, d: Record<string, unknown>): JalurPhoto {
  return {
    id,
    jalurId: String(d.jalurId || ''),
    imageUrl: String(d.imageUrl || ''),
    caption: String(d.caption || ''),
    uploadedBy: String(d.uploadedBy || ''),
    uploadedByName: typeof d.uploadedByName === 'string' ? d.uploadedByName : '',
    approvalStatus:
      d.approvalStatus === 'pending' || d.approvalStatus === 'rejected' ? d.approvalStatus : 'approved',
    createdAt: toMillis(d.createdAt),
  };
}

function mapEventDoc(id: string, d: Record<string, unknown>): PacuEvent {
  return {
    id,
    namaIven: String(d.namaIven || ''),
    lokasi: String(d.lokasi || ''),
    tanggalMulai: String(d.tanggalMulai || ''),
    tanggalSelesai: typeof d.tanggalSelesai === 'string' ? d.tanggalSelesai : String(d.tanggalMulai || ''),
    fotoUrl: typeof d.fotoUrl === 'string' ? d.fotoUrl : '',
    description: typeof d.description === 'string' ? d.description : '',
    estimatedJalurCount: typeof d.estimatedJalurCount === 'number' ? d.estimatedJalurCount : 0,
    bookingSlots: Array.isArray(d.bookingSlots) ? (d.bookingSlots as EventBookingSlot[]) : [],
    eventGallery: Array.isArray(d.eventGallery) ? (d.eventGallery as EventGalleryItem[]) : [],
    champions: Array.isArray(d.champions) ? (d.champions as EventChampionEntry[]) : [],
    streamUrl: typeof d.streamUrl === 'string' ? d.streamUrl : '',
    winPoints: typeof d.winPoints === 'number' ? d.winPoints : 10,
    status: (['Akan Datang', 'Berlangsung', 'Selesai'].includes(String(d.status))
      ? d.status
      : 'Akan Datang') as EventStatus,
    currentRound: typeof d.currentRound === 'number' ? d.currentRound : 1,
    participantIds: Array.isArray(d.participantIds)
      ? d.participantIds.filter((x): x is string => typeof x === 'string')
      : [],
    championJalurId: typeof d.championJalurId === 'string' ? d.championJalurId : '',
    championJalurName: typeof d.championJalurName === 'string' ? d.championJalurName : '',
    predictionsClosed: Boolean(d.predictionsClosed),
    predictionsCloseAt:
      typeof d.predictionsCloseAt === 'number' && Number.isFinite(d.predictionsCloseAt)
        ? d.predictionsCloseAt
        : null,
    createdBy: String(d.createdBy || ''),
    createdAt: toMillis(d.createdAt),
    updatedAt: toMillis(d.updatedAt),
  };
}

function mapRoundDoc(id: string, d: Record<string, unknown>): PacuRound {
  return {
    id,
    eventId: String(d.eventId || ''),
    dayNumber: typeof d.dayNumber === 'number' ? d.dayNumber : 1,
    roundNumber: typeof d.roundNumber === 'number' ? d.roundNumber : 1,
    roundName: String(d.roundName || ''),
    targetJalurCount: typeof d.targetJalurCount === 'number' ? d.targetJalurCount : 0,
    createdAt: toMillis(d.createdAt),
    updatedAt: toMillis(d.updatedAt),
  };
}

function mapMatchDoc(id: string, d: Record<string, unknown>): PacuMatch {
  return {
    id,
    eventId: String(d.eventId || ''),
    roundId: String(d.roundId || ''),
    roundNumber: typeof d.roundNumber === 'number' ? d.roundNumber : 1,
    matchOrder: typeof d.matchOrder === 'number' ? d.matchOrder : 1,
    jalurKiriId: typeof d.jalurKiriId === 'string' ? d.jalurKiriId : '',
    jalurKiriName: typeof d.jalurKiriName === 'string' ? d.jalurKiriName : '',
    jalurKiriAsal: typeof d.jalurKiriAsal === 'string' ? d.jalurKiriAsal : '',
    jalurKananId: typeof d.jalurKananId === 'string' ? d.jalurKananId : '',
    jalurKananName: typeof d.jalurKananName === 'string' ? d.jalurKananName : '',
    jalurKananAsal: typeof d.jalurKananAsal === 'string' ? d.jalurKananAsal : '',
    isBay: Boolean(d.isBay),
    isRacing: Boolean(d.isRacing),
    matchType:
      d.matchType === 'final_segitiga' ||
      d.matchType === 'perebutan_juara_2' ||
      d.matchType === 'perebutan_juara_3_4' ||
      d.matchType === 'perebutan_juara_3_4_cabut_undi'
        ? (d.matchType as MatchType)
        : 'regular',
    winnerSide: (['kiri', 'kanan', 'bay', 'none'].includes(String(d.winnerSide))
      ? d.winnerSide
      : 'none') as WinnerSide,
    winnerJalurId: typeof d.winnerJalurId === 'string' ? d.winnerJalurId : '',
    winnerJalurName: typeof d.winnerJalurName === 'string' ? d.winnerJalurName : '',
    keterangan: typeof d.keterangan === 'string' ? d.keterangan : '',
    createdAt: toMillis(d.createdAt),
    updatedAt: toMillis(d.updatedAt),
  };
}

function mapAnnouncementDoc(id: string, d: Record<string, unknown>): Announcement {
  return {
    id,
    title: String(d.title || ''),
    content: String(d.content || ''),
    category: (['Umum', 'Keamanan', 'Pemeliharaan', 'Kebijakan'].includes(String(d.category))
      ? d.category
      : 'Umum') as AnnouncementCategory,
    authorId: String(d.authorId || ''),
    authorName: String(d.authorName || ''),
    published: Boolean(d.published),
    createdAt: toMillis(d.createdAt),
    updatedAt: toMillis(d.updatedAt),
  };
}

function mapAuditDoc(id: string, d: Record<string, unknown>): AuditLog {
  return {
    id,
    actorId: String(d.actorId || ''),
    actorName: String(d.actorName || ''),
    action: String(d.action || ''),
    targetId: String(d.targetId || ''),
    targetLabel: String(d.targetLabel || ''),
    details: String(d.details || ''),
    createdAt: toMillis(d.createdAt),
  };
}

function mapSuggestionDoc(id: string, d: Record<string, unknown>): Suggestion {
  return {
    id,
    userId: String(d.userId || ''),
    userName: String(d.userName || ''),
    userEmail: String(d.userEmail || ''),
    subject: String(d.subject || ''),
    message: String(d.message || ''),
    status: (['Baru', 'Dibaca', 'Selesai'].includes(String(d.status))
      ? d.status
      : 'Baru') as SuggestionStatus,
    createdAt: toMillis(d.createdAt),
    updatedAt: toMillis(d.updatedAt),
  };
}

function mapArticleDoc(id: string, d: Record<string, unknown>): Article {
  const rawCat = String(d.category || '').trim().slice(0, SCHEMA_LIMITS.ARTICLE_CATEGORY_MAX);
  return {
    id,
    title: String(d.title || ''),
    category: rawCat.length >= SCHEMA_LIMITS.ARTICLE_CATEGORY_MIN ? rawCat : 'Berita',
    summary: String(d.summary || ''),
    content: String(d.content || ''),
    imageUrl: String(d.imageUrl || ''),
    authorId: String(d.authorId || ''),
    authorName: String(d.authorName || ''),
    published: Boolean(d.published),
    createdAt: toMillis(d.createdAt),
    updatedAt: toMillis(d.updatedAt),
  };
}

function mapPredictionDoc(id: string, d: Record<string, unknown>): Prediction {
  return {
    id,
    userId: String(d.userId || ''),
    userName: String(d.userName || ''),
    eventId: String(d.eventId || ''),
    matchId: String(d.matchId || ''),
    predictedJalurId: String(d.predictedJalurId || ''),
    predictedJalurName: String(d.predictedJalurName || ''),
    status: (['won', 'lost', 'pending'].includes(String(d.status))
      ? d.status
      : 'pending') as PredictionStatus,
    pointsAwarded: typeof d.pointsAwarded === 'number' ? d.pointsAwarded : 0,
    createdAt: toMillis(d.createdAt),
    updatedAt: toMillis(d.updatedAt),
  };
}

function mapRedemptionDoc(id: string, d: Record<string, unknown>): RewardRedemption {
  return {
    id,
    userId: String(d.userId || ''),
    userName: String(d.userName || ''),
    rewardId: String(d.rewardId || ''),
    rewardTitle: String(d.rewardTitle || ''),
    costPoints: typeof d.costPoints === 'number' ? d.costPoints : 0,
    status: String(d.status || 'Diproses Panitia'),
    createdAt: toMillis(d.createdAt),
  };
}

async function appendFsAuditLog(
  action: string,
  targetId: string,
  targetLabel: string,
  details: string
): Promise<void> {
  const actor = requireCurrentFirebaseUid();
  const id = newClientId('log');
  const path = `audit_logs/${id}`;
  try {
    await setDoc(doc(requireFirestoreDb(), 'audit_logs', id), {
      actorId: actor.uid,
      actorName: sanitizeString(actor.displayName, SCHEMA_LIMITS.DISPLAY_NAME_MAX) || 'Admin',
      action: sanitizeString(action, SCHEMA_LIMITS.AUDIT_ACTION_MAX) || 'Aksi Admin',
      targetId: sanitizeString(targetId, SCHEMA_LIMITS.UID_MAX) || 'system',
      targetLabel: sanitizeString(targetLabel, SCHEMA_LIMITS.AUDIT_TARGET_LABEL_MAX) || 'Sistem',
      details: sanitizeString(details, SCHEMA_LIMITS.AUDIT_DETAILS_MAX) || '-',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function ensureFirestoreUserDoc(serverUser?: UserProfile | null): Promise<UserProfile> {
  const fbUser = requireFirebaseAuth().currentUser;
  if (!fbUser) {
    throw new Error('Sesi login Google diperlukan.');
  }
  const userPath = `users/${fbUser.uid}`;
  let snap;
  try {
    snap = await getDoc(doc(requireFirestoreDb(), 'users', fbUser.uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  const email = (serverUser?.email || fbUser.email || '').trim().slice(0, SCHEMA_LIMITS.EMAIL_MAX);
  const isBootAdmin = email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  const desiredDisplayName =
    sanitizeString(
      serverUser?.displayName || fbUser.displayName || email.split('@')[0] || 'Pengguna',
      SCHEMA_LIMITS.DISPLAY_NAME_MAX
    ) || 'Pengguna';
  const desiredRole: UserRole = isBootAdmin || serverUser?.role === 'admin' ? 'admin' : 'user';
  const desiredStatus: AccountStatus = isBootAdmin
    ? 'active'
    : serverUser?.status === 'suspended'
    ? 'suspended'
    : 'active';
  const desiredApproval: ApprovalStatus = isBootAdmin || desiredRole === 'admin'
    ? 'approved'
    : serverUser?.approvalStatus || 'pending';

  if (snap.exists()) {
    const profile = mapUserDoc(snap.id, snap.data() as Record<string, unknown>);
    const effectiveIsAdmin = isBootAdmin || desiredRole === 'admin' || profile.role === 'admin';

    // Pastikan dokumen /admins/{uid} selalu ada (auto-heal jika terhapus di Firebase)
    if (effectiveIsAdmin) {
      try {
        const adminSnap = await getDoc(doc(requireFirestoreDb(), 'admins', fbUser.uid));
        if (!adminSnap.exists()) {
          await setDoc(doc(requireFirestoreDb(), 'admins', fbUser.uid), {
            uid: fbUser.uid,
            email: email.toLowerCase(),
            grantedBy: fbUser.uid,
            createdAt: serverTimestamp(),
          });
        }
      } catch {
        // Jika admin grant terhapus untuk non-bootstrapped admin, tunggu sinkronisasi Root Admin
      }
    }

    const patch: Record<string, unknown> = {};
    if (serverUser) {
      if (desiredDisplayName && desiredDisplayName !== profile.displayName) {
        patch.displayName = desiredDisplayName;
      }
      if ((serverUser.department || '') !== profile.department) {
        patch.department = sanitizeString(serverUser.department || '', SCHEMA_LIMITS.DEPARTMENT_MAX);
      }
      if ((serverUser.phone || '') !== profile.phone) {
        patch.phone = sanitizeString(serverUser.phone || '', SCHEMA_LIMITS.PHONE_MAX);
      }
      if (effectiveIsAdmin && (serverUser.photoURL || '') !== profile.photoURL) {
        patch.photoURL = sanitizeString(serverUser.photoURL || '', SCHEMA_LIMITS.IMAGE_URL_MAX);
      }
      if (typeof serverUser.points === 'number' && serverUser.points !== profile.points) {
        patch.points = Math.max(0, Math.round(serverUser.points));
      }
      if (
        Array.isArray(serverUser.badges) &&
        JSON.stringify(serverUser.badges) !== JSON.stringify(profile.badges)
      ) {
        patch.badges = serverUser.badges.slice(0, 50);
      }
      if (isBootAdmin || profile.role === 'admin') {
        if (desiredRole !== profile.role) patch.role = desiredRole;
        if (desiredStatus !== profile.status) patch.status = desiredStatus;
        if (desiredApproval !== profile.approvalStatus) patch.approvalStatus = desiredApproval;
      }
    } else if (
      isBootAdmin &&
      (profile.role !== 'admin' || profile.approvalStatus !== 'approved' || profile.status !== 'active')
    ) {
      patch.role = 'admin';
      patch.status = 'active';
      patch.approvalStatus = 'approved';
    }

    if (Object.keys(patch).length > 0) {
      patch.updatedAt = serverTimestamp();
      try {
        await updateDoc(doc(requireFirestoreDb(), 'users', fbUser.uid), patch);
      } catch (err) {
        if (!serverUser) {
          handleFirestoreError(err, OperationType.UPDATE, userPath);
        }
      }
    }

    return {
      ...profile,
      ...(serverUser || {}),
      role: isBootAdmin ? 'admin' : (patch.role as UserRole | undefined) || profile.role,
      status: isBootAdmin ? 'active' : (patch.status as AccountStatus | undefined) || profile.status,
      approvalStatus: isBootAdmin
        ? 'approved'
        : (patch.approvalStatus as ApprovalStatus | undefined) || profile.approvalStatus,
    };
  }

  // Requirement #1: Default profile photo MUST be empty unless explicitly set by Admin
  const photoURL =
    serverUser && isBootAdmin
      ? sanitizeString(serverUser.photoURL || '', SCHEMA_LIMITS.IMAGE_URL_MAX)
      : '';

  const batch = writeBatch(requireFirestoreDb());
  if (isBootAdmin) {
    batch.set(doc(requireFirestoreDb(), 'admins', fbUser.uid), {
      uid: fbUser.uid,
      email: email.toLowerCase(),
      grantedBy: fbUser.uid,
      createdAt: serverTimestamp(),
    });
  }

  const createRole: UserRole = isBootAdmin ? 'admin' : 'user';
  const createApproval: ApprovalStatus = isBootAdmin ? 'approved' : 'pending';
  const createDept = sanitizeString(
    serverUser?.department || (isBootAdmin ? 'Panitia Undian Pacu' : ''),
    SCHEMA_LIMITS.DEPARTMENT_MAX
  );
  const createPhone = sanitizeString(serverUser?.phone || '', SCHEMA_LIMITS.PHONE_MAX);

  batch.set(doc(requireFirestoreDb(), 'users', fbUser.uid), {
    uid: fbUser.uid,
    displayName: desiredDisplayName,
    email,
    photoURL,
    department: createDept,
    phone: createPhone,
    role: createRole,
    status: 'active',
    approvalStatus: createApproval,
    points: serverUser && typeof serverUser.points === 'number' ? Math.max(0, Math.round(serverUser.points)) : 0,
    badges: serverUser && Array.isArray(serverUser.badges) ? serverUser.badges.slice(0, 50) : [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, userPath);
  }

  return serverUser || {
    uid: fbUser.uid,
    displayName: desiredDisplayName,
    email,
    photoURL,
    department: createDept,
    phone: createPhone,
    role: createRole,
    status: 'active',
    approvalStatus: createApproval,
    points: 0,
    badges: [],
    passwordResetRequestedAt: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

async function fetchFsSetting<T>(settingKey: string): Promise<(Partial<T> & { updatedAt: number | null }) | null> {
  try {
    const snap = await getDoc(doc(requireFirestoreDb(), 'app_settings', settingKey));
    if (!snap.exists()) return null;
    const data = snap.data() as { payload?: Partial<T>; updatedAt?: unknown };
    return {
      ...(data.payload || ({} as Partial<T>)),
      updatedAt: toMillis(data.updatedAt),
    } as Partial<T> & { updatedAt: number | null };
  } catch {
    return null;
  }
}

export async function fsFetchPublicLandingConfig(): Promise<Partial<LandingConfig> | null> {
  return fetchFsSetting<LandingConfig>('landing');
}

export async function fsFetchWatermarkConfig(): Promise<Partial<PdfWatermarkConfig> | null> {
  return fetchFsSetting<PdfWatermarkConfig>('watermark');
}

export async function fsFetchSponsorConfig(): Promise<Partial<SponsorConfig> | null> {
  return fetchFsSetting<SponsorConfig>('sponsor');
}

export async function fsFetchThemeConfig(): Promise<Partial<ThemeConfig> | null> {
  return fetchFsSetting<ThemeConfig>('theme');
}

export async function fsFetchPortalSettings(): Promise<Partial<PortalSettingsConfig> | null> {
  return fetchFsSetting<PortalSettingsConfig>('portal');
}

export async function fsUpdateOwnProfile(input: {
  displayName: string;
  department: string;
  phone: string;
}): Promise<UserProfile> {
  const actor = requireCurrentFirebaseUid();
  const path = `users/${actor.uid}`;
  try {
    await updateDoc(doc(requireFirestoreDb(), 'users', actor.uid), {
      displayName: sanitizeString(input.displayName, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
      department: sanitizeString(input.department, SCHEMA_LIMITS.DEPARTMENT_MAX),
      phone: sanitizeString(input.phone, SCHEMA_LIMITS.PHONE_MAX),
      updatedAt: serverTimestamp(),
    });
    const updatedSnap = await getDoc(doc(requireFirestoreDb(), 'users', actor.uid));
    if (!updatedSnap.exists()) {
      throw new Error('Profil pengguna tidak ditemukan.');
    }
    return mapUserDoc(updatedSnap.id, updatedSnap.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsFetchPublicPortalData() {
  const now = Date.now();
  const [
    landingCfg,
    sponsorCfg,
    themeCfg,
    portalCfg,
    evSnap,
    jSnap,
    mSnap,
    pSnap,
    annSnap,
    artSnap,
  ] = await Promise.all([
    fsFetchPublicLandingConfig(),
    fsFetchSponsorConfig(),
    fsFetchThemeConfig(),
    fsFetchPortalSettings(),
    getDocs(query(collection(requireFirestoreDb(), 'events'), limit(100))).catch(() => null),
    getDocs(query(collection(requireFirestoreDb(), 'jalur'), limit(250))).catch(() => null),
    getDocs(query(collection(requireFirestoreDb(), 'matches'), limit(500))).catch(() => null),
    getDocs(query(collection(requireFirestoreDb(), 'jalur_photos'), limit(300))).catch(() => null),
    getDocs(query(collection(requireFirestoreDb(), 'announcements'), where('published', '==', true), limit(50))).catch(() => null),
    getDocs(query(collection(requireFirestoreDb(), 'articles'), where('published', '==', true), limit(50))).catch(() => null),
  ]);

  trackFirestoreReadUnits(
    4 +
      (evSnap?.size || 0) +
      (jSnap?.size || 0) +
      (mSnap?.size || 0) +
      (pSnap?.size || 0) +
      (annSnap?.size || 0) +
      (artSnap?.size || 0)
  );

  const portalSettings: PortalSettingsConfig = normalizePortalSettingsConfig(portalCfg);

  let eventsList = evSnap
    ? evSnap.docs.map((d) => mapEventDoc(d.id, d.data() as Record<string, unknown>))
    : [];
  let jalurList = jSnap
    ? jSnap.docs.map((d) => mapJalurDoc(d.id, d.data() as Record<string, unknown>))
    : [];
  let matchesList = mSnap
    ? mSnap.docs.map((d) => mapMatchDoc(d.id, d.data() as Record<string, unknown>))
    : [];
  let articlesList = artSnap
    ? artSnap.docs.map((d) => mapArticleDoc(d.id, d.data() as Record<string, unknown>))
    : [];

  // Realistic initial fallback if Firestore is brand-new / empty
  if (jalurList.length === 0 && eventsList.length === 0) {
    const seedJ = buildSeedJalur(now);
    const seedE = buildSeedEventsAndDraws(now);
    const seedA = buildSeedArticles(now);
    jalurList = seedJ.map((j) => ({ ...j, createdBy: 'seed', createdAt: now, updatedAt: now }));
    eventsList = seedE.events.map((e) => ({ ...e, createdBy: 'seed', createdAt: now, updatedAt: now }));
    matchesList = seedE.matches.map((m) => ({ ...m, createdAt: now, updatedAt: now }));
    articlesList = seedA.map((a) => ({ ...a, createdAt: now, updatedAt: now }));
  }

  eventsList.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  jalurList.sort((a, b) =>
    b.totalPoints !== a.totalPoints
      ? b.totalPoints - a.totalPoints
      : b.totalWins !== a.totalWins
      ? b.totalWins - a.totalWins
      : a.namaJalur.localeCompare(b.namaJalur, 'id')
  );

  const photosList = pSnap
    ? pSnap.docs
        .map((d) => mapPhotoDoc(d.id, d.data() as Record<string, unknown>))
        .filter((p) => p.approvalStatus === 'approved')
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
    : [];

  const annList = annSnap
    ? annSnap.docs
        .map((d) => mapAnnouncementDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
    : [];

  articlesList.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));

  return {
    landingConfig: { ...DEFAULT_LANDING_CONFIG, ...(landingCfg || {}) },
    sponsorConfig: { ...DEFAULT_SPONSOR_CONFIG, ...(sponsorCfg || {}) },
    themeConfig: { ...DEFAULT_THEME_CONFIG, ...(themeCfg || {}) },
    portalSettings,
    stats: {
      totalEvents: eventsList.length,
      totalJalur: jalurList.length,
      totalMatches: matchesList.length,
      totalUsers: 1,
    },
    leaderboard: [],
    events: portalSettings.publicEventsEnabled ? eventsList : eventsList.slice(0, 6),
    jalur: portalSettings.publicEventsEnabled ? jalurList : [],
    jalurPhotos: portalSettings.publicEventsEnabled ? photosList : [],
    allMatches: portalSettings.publicEventsEnabled ? matchesList : [],
    announcements: annList,
    articles: articlesList,
    predictions: [],
    rewardCatalog: DEFAULT_REWARD_CATALOG,
  };
}

export async function fsFetchPortalData(isAdmin = false) {
  // Requirement #5: Use limit + JS sort to avoid composite index gaps or missing serverTimestamp docs
  const [
    evSnap,
    jSnap,
    mSnap,
    pSnap,
    annSnap,
    artSnap,
    predSnap,
    uSnap,
    sponsorCfg,
    themeCfg,
    portalCfg,
  ] = await Promise.all([
    getDocs(query(collection(requireFirestoreDb(), 'events'), limit(100))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'events')
    ),
    getDocs(query(collection(requireFirestoreDb(), 'jalur'), limit(250))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'jalur')
    ),
    getDocs(query(collection(requireFirestoreDb(), 'matches'), limit(500))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'matches')
    ),
    getDocs(query(collection(requireFirestoreDb(), 'jalur_photos'), limit(300))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'jalur_photos')
    ),
    getDocs(
      isAdmin
        ? query(collection(requireFirestoreDb(), 'announcements'), limit(100))
        : query(collection(requireFirestoreDb(), 'announcements'), where('published', '==', true), limit(100))
    ).catch((err) => handleFirestoreError(err, OperationType.LIST, 'announcements')),
    getDocs(
      isAdmin
        ? query(collection(requireFirestoreDb(), 'articles'), limit(100))
        : query(collection(requireFirestoreDb(), 'articles'), where('published', '==', true), limit(100))
    ).catch((err) => handleFirestoreError(err, OperationType.LIST, 'articles')),
    getDocs(query(collection(requireFirestoreDb(), 'predictions'), limit(300))).catch(() => null),
    getDocs(query(collection(requireFirestoreDb(), 'users'), limit(250))).catch(() => null),
    fsFetchSponsorConfig(),
    fsFetchThemeConfig(),
    fsFetchPortalSettings(),
  ]);

  trackFirestoreReadUnits(
    3 +
      evSnap.size +
      jSnap.size +
      mSnap.size +
      pSnap.size +
      annSnap.size +
      artSnap.size +
      (predSnap?.size || 0) +
      (uSnap?.size || 0)
  );

  const eventsList = evSnap.docs
    .map((d) => mapEventDoc(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));

  const jalurList = jSnap.docs
    .map((d) => mapJalurDoc(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) =>
      b.totalPoints !== a.totalPoints
        ? b.totalPoints - a.totalPoints
        : b.totalWins !== a.totalWins
        ? b.totalWins - a.totalWins
        : a.namaJalur.localeCompare(b.namaJalur, 'id')
    );

  const allMatches = mSnap.docs.map((d) => mapMatchDoc(d.id, d.data() as Record<string, unknown>));

  const jalurPhotos = pSnap.docs
    .map((d) => mapPhotoDoc(d.id, d.data() as Record<string, unknown>))
    .filter((p) => isAdmin || p.approvalStatus === 'approved')
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));

  const announcementsList = annSnap.docs
    .map((d) => mapAnnouncementDoc(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));

  const articlesList = artSnap.docs
    .map((d) => mapArticleDoc(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));

  const predictionsList = predSnap
    ? predSnap.docs
        .map((d) => mapPredictionDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
    : [];

  const usersList = uSnap ? uSnap.docs.map((d) => mapUserDoc(d.id, d.data() as Record<string, unknown>)) : [];
  const leaderboard = usersList
    .filter((u) => u.status === 'active')
    .sort((a, b) => b.points - a.points)
    .slice(0, 10)
    .map((u) => ({
      uid: u.uid,
      displayName: u.displayName,
      photoURL: u.photoURL,
      points: u.points,
      badges: u.badges,
      department: u.department,
    }));

  return {
    events: eventsList,
    jalur: jalurList,
    allMatches,
    jalurPhotos,
    announcements: announcementsList,
    articles: articlesList,
    predictions: predictionsList,
    leaderboard,
    stats: {
      totalEvents: eventsList.length,
      totalJalur: jalurList.length,
      totalMatches: allMatches.length,
      totalUsers: usersList.length,
    },
    sponsorConfig: { ...DEFAULT_SPONSOR_CONFIG, ...(sponsorCfg || {}) },
    themeConfig: { ...DEFAULT_THEME_CONFIG, ...(themeCfg || {}) },
    portalSettings: normalizePortalSettingsConfig(portalCfg),
    rewardCatalog: DEFAULT_REWARD_CATALOG,
  };
}

export async function fsFetchEventDraw(eventId: string): Promise<{
  rounds: PacuRound[];
  matches: PacuMatch[];
  pdfWatermarkConfig: Partial<PdfWatermarkConfig> | null;
}> {
  const [rSnap, mSnap, wmCfg] = await Promise.all([
    getDocs(query(collection(requireFirestoreDb(), 'rounds'), where('eventId', '==', eventId), limit(60))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'rounds')
    ),
    getDocs(query(collection(requireFirestoreDb(), 'matches'), where('eventId', '==', eventId), limit(400))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'matches')
    ),
    fsFetchWatermarkConfig(),
  ]);

  const roundsList = rSnap.docs
    .map((d) => mapRoundDoc(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => a.roundNumber - b.roundNumber);
  const matchesList = mSnap.docs
    .map((d) => mapMatchDoc(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => (a.roundNumber !== b.roundNumber ? a.roundNumber - b.roundNumber : a.matchOrder - b.matchOrder));

  return { rounds: roundsList, matches: matchesList, pdfWatermarkConfig: wmCfg };
}

export async function fsFetchJalurMatches(jalurId: string): Promise<PacuMatch[]> {
  try {
    const [kiriSnap, kananSnap] = await Promise.all([
      getDocs(query(collection(requireFirestoreDb(), 'matches'), where('jalurKiriId', '==', jalurId), limit(150))),
      getDocs(query(collection(requireFirestoreDb(), 'matches'), where('jalurKananId', '==', jalurId), limit(150))),
    ]);
    const map = new Map<string, PacuMatch>();
    for (const d of [...kiriSnap.docs, ...kananSnap.docs]) {
      map.set(d.id, mapMatchDoc(d.id, d.data() as Record<string, unknown>));
    }
    return Array.from(map.values()).sort((a, b) => (b.roundNumber ?? 0) - (a.roundNumber ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'matches');
  }
}

export async function fsFetchHeadToHead(jalurAId: string, jalurBId: string) {
  const [jASnap, jBSnap, mASnap, evSnap, rSnap] = await Promise.all([
    getDoc(doc(requireFirestoreDb(), 'jalur', jalurAId)).catch((err) =>
      handleFirestoreError(err, OperationType.GET, `jalur/${jalurAId}`)
    ),
    getDoc(doc(requireFirestoreDb(), 'jalur', jalurBId)).catch((err) =>
      handleFirestoreError(err, OperationType.GET, `jalur/${jalurBId}`)
    ),
    getDocs(query(collection(requireFirestoreDb(), 'matches'), where('jalurKiriId', 'in', [jalurAId, jalurBId]), limit(300))).catch(
      (err) => handleFirestoreError(err, OperationType.LIST, 'matches')
    ),
    getDocs(query(collection(requireFirestoreDb(), 'events'), limit(100))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'events')
    ),
    getDocs(query(collection(requireFirestoreDb(), 'rounds'), limit(300))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'rounds')
    ),
  ]);

  if (!jASnap.exists() || !jBSnap.exists()) {
    throw new Error('Salah satu jalur tidak ditemukan.');
  }

  const jalurA = mapJalurDoc(jASnap.id, jASnap.data() as Record<string, unknown>);
  const jalurB = mapJalurDoc(jBSnap.id, jBSnap.data() as Record<string, unknown>);
  const evMap = new Map(evSnap.docs.map((d) => [d.id, mapEventDoc(d.id, d.data() as Record<string, unknown>)]));
  const rMap = new Map(rSnap.docs.map((d) => [d.id, mapRoundDoc(d.id, d.data() as Record<string, unknown>)]));

  const matched = mASnap.docs
    .map((d) => mapMatchDoc(d.id, d.data() as Record<string, unknown>))
    .filter(
      (m) =>
        (m.jalurKiriId === jalurAId && m.jalurKananId === jalurBId) ||
        (m.jalurKiriId === jalurBId && m.jalurKananId === jalurAId)
    )
    .map((m) => {
      const ev = evMap.get(m.eventId);
      const r = rMap.get(m.roundId);
      return {
        ...m,
        eventName: ev?.namaIven || 'Iven',
        eventStatus: ev?.status || ('Akan Datang' as EventStatus),
        eventLokasi: ev?.lokasi || '',
        eventTanggal: ev?.tanggalMulai || '',
        winPoints: ev?.winPoints || 0,
        dayNumber: r?.dayNumber || 1,
        roundName: r?.roundName || `Putaran ke-${m.roundNumber}`,
      };
    })
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));

  let aWins = 0;
  let bWins = 0;
  let pendingCount = 0;
  for (const m of matched) {
    if (m.winnerJalurId === jalurAId) aWins += 1;
    else if (m.winnerJalurId === jalurBId) bWins += 1;
    else pendingCount += 1;
  }

  return {
    jalurA,
    jalurB,
    summary: { totalMeetings: matched.length, aWins, bWins, pendingCount },
    matches: matched,
  };
}

export async function fsFetchAdminOverview() {
  // Requirement #5: Single collection scans with JS sort to eliminate Firestore composite index issues
  const [
    uSnap,
    evSnap,
    jSnap,
    pSnap,
    annSnap,
    logSnap,
    suggSnap,
    artSnap,
    landingCfg,
    wmCfg,
    sponsorCfg,
    themeCfg,
    portalCfg,
  ] = await Promise.all([
    getDocs(query(collection(requireFirestoreDb(), 'users'), limit(300))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'users')
    ),
    getDocs(query(collection(requireFirestoreDb(), 'events'), limit(100))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'events')
    ),
    getDocs(query(collection(requireFirestoreDb(), 'jalur'), limit(250))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'jalur')
    ),
    getDocs(query(collection(requireFirestoreDb(), 'jalur_photos'), limit(300))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'jalur_photos')
    ),
    getDocs(query(collection(requireFirestoreDb(), 'announcements'), limit(100))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'announcements')
    ),
    getDocs(query(collection(requireFirestoreDb(), 'audit_logs'), limit(200))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'audit_logs')
    ),
    getDocs(query(collection(requireFirestoreDb(), 'suggestions'), limit(200))).catch(() => null),
    getDocs(query(collection(requireFirestoreDb(), 'articles'), limit(100))).catch(() => null),
    fsFetchPublicLandingConfig(),
    fsFetchWatermarkConfig(),
    fsFetchSponsorConfig(),
    fsFetchThemeConfig(),
    fsFetchPortalSettings(),
  ]);

  trackFirestoreReadUnits(
    5 +
      uSnap.size +
      evSnap.size +
      jSnap.size +
      pSnap.size +
      annSnap.size +
      logSnap.size +
      (suggSnap?.size || 0) +
      (artSnap?.size || 0)
  );

  return {
    users: uSnap.docs
      .map((d) => mapUserDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)),
    events: evSnap.docs
      .map((d) => mapEventDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)),
    jalur: jSnap.docs
      .map((d) => mapJalurDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) =>
        b.totalPoints !== a.totalPoints
          ? b.totalPoints - a.totalPoints
          : b.totalWins !== a.totalWins
          ? b.totalWins - a.totalWins
          : a.namaJalur.localeCompare(b.namaJalur, 'id')
      ),
    jalurPhotos: pSnap.docs
      .map((d) => mapPhotoDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)),
    announcements: annSnap.docs
      .map((d) => mapAnnouncementDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)),
    auditLogs: logSnap.docs
      .map((d) => mapAuditDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
      .slice(0, 100),
    suggestions: suggSnap
      ? suggSnap.docs
          .map((d) => mapSuggestionDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
      : [],
    articles: artSnap
      ? artSnap.docs
          .map((d) => mapArticleDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
      : [],
    landingConfig: landingCfg,
    pdfWatermarkConfig: wmCfg,
    sponsorConfig: sponsorCfg,
    themeConfig: themeCfg,
    portalSettings: normalizePortalSettingsConfig(portalCfg),
  };
}

export async function fsSaveAppSetting(
  settingKey: 'landing' | 'watermark' | 'sponsor' | 'theme' | 'portal',
  payload: Record<string, unknown>,
  auditAction: string,
  auditLabel: string,
  auditDetails: string
): Promise<void> {
  const path = `app_settings/${settingKey}`;
  try {
    await setDoc(doc(requireFirestoreDb(), 'app_settings', settingKey), {
      settingKey,
      payload,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
  await appendFsAuditLog(auditAction, 'app_settings', auditLabel, auditDetails);
}

export async function fsSetUserApproval(targetUid: string, approvalStatus: ApprovalStatus): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    const snap = await getDoc(doc(requireFirestoreDb(), 'users', targetUid));
    if (!snap.exists()) throw new Error('Pengguna tidak ditemukan.');
    const target = mapUserDoc(snap.id, snap.data() as Record<string, unknown>);
    await updateDoc(doc(requireFirestoreDb(), 'users', targetUid), {
      approvalStatus,
      updatedAt: serverTimestamp(),
    });
    const label =
      approvalStatus === 'approved'
        ? 'ACC Login Pengguna'
        : approvalStatus === 'rejected'
        ? 'Tolak Login Pengguna'
        : 'Reset Status ACC';
    await appendFsAuditLog(
      label,
      targetUid,
      target.displayName,
      `Status ACC untuk ${target.email} diubah menjadi ${approvalStatus}.`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsToggleUserRole(targetUid: string, role: UserRole): Promise<void> {
  const actor = requireCurrentFirebaseUid();
  if (targetUid === actor.uid) {
    throw new Error('Tidak dapat mengubah peran akun sendiri.');
  }
  const path = `users/${targetUid}`;
  try {
    const snap = await getDoc(doc(requireFirestoreDb(), 'users', targetUid));
    if (!snap.exists()) throw new Error('Pengguna tidak ditemukan.');
    const target = mapUserDoc(snap.id, snap.data() as Record<string, unknown>);
    if (target.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
      throw new Error('Tidak dapat mengubah peran Administrator utama.');
    }
    const batch = writeBatch(requireFirestoreDb());
    if (role === 'admin') {
      batch.set(doc(requireFirestoreDb(), 'admins', targetUid), {
        uid: targetUid,
        email: target.email.toLowerCase(),
        grantedBy: actor.uid,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(requireFirestoreDb(), 'users', targetUid), {
        role: 'admin',
        approvalStatus: 'approved',
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.delete(doc(requireFirestoreDb(), 'admins', targetUid));
      batch.update(doc(requireFirestoreDb(), 'users', targetUid), {
        role: 'user',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await appendFsAuditLog(
      role === 'admin' ? 'Promosi ke Admin' : 'Cabut Akses Admin',
      targetUid,
      target.displayName,
      `Peran akun ${target.email} diubah menjadi ${role}.`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fsToggleUserStatus(targetUid: string, status: AccountStatus): Promise<void> {
  const actor = requireCurrentFirebaseUid();
  if (targetUid === actor.uid) {
    throw new Error('Tidak dapat menangguhkan akun sendiri.');
  }
  const path = `users/${targetUid}`;
  try {
    const snap = await getDoc(doc(requireFirestoreDb(), 'users', targetUid));
    if (!snap.exists()) throw new Error('Pengguna tidak ditemukan.');
    const target = mapUserDoc(snap.id, snap.data() as Record<string, unknown>);
    if (target.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
      throw new Error('Tidak dapat menangguhkan Administrator utama.');
    }
    await updateDoc(doc(requireFirestoreDb(), 'users', targetUid), {
      status,
      updatedAt: serverTimestamp(),
    });
    await appendFsAuditLog(
      status === 'suspended' ? 'Tangguhkan Akun' : 'Aktifkan Akun',
      targetUid,
      target.displayName,
      `Status akun ${target.email} diubah menjadi ${status}.`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsUpdateUserDepartment(targetUid: string, department: string): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    const snap = await getDoc(doc(requireFirestoreDb(), 'users', targetUid));
    if (!snap.exists()) throw new Error('Pengguna tidak ditemukan.');
    const target = mapUserDoc(snap.id, snap.data() as Record<string, unknown>);
    await updateDoc(doc(requireFirestoreDb(), 'users', targetUid), {
      department: sanitizeString(department, SCHEMA_LIMITS.DEPARTMENT_MAX),
      updatedAt: serverTimestamp(),
    });
    await appendFsAuditLog(
      'Perbarui Asal / Divisi',
      targetUid,
      target.displayName,
      `Asal/unit untuk ${target.email} ditetapkan ke "${department || 'Belum ditentukan'}".`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsUpdateUserPhoto(targetUid: string, photoURL: string): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    const snap = await getDoc(doc(requireFirestoreDb(), 'users', targetUid));
    if (!snap.exists()) throw new Error('Pengguna tidak ditemukan.');
    const target = mapUserDoc(snap.id, snap.data() as Record<string, unknown>);
    const cleaned = sanitizeString(photoURL, SCHEMA_LIMITS.IMAGE_URL_MAX);
    await updateDoc(doc(requireFirestoreDb(), 'users', targetUid), {
      photoURL: cleaned,
      updatedAt: serverTimestamp(),
    });
    await appendFsAuditLog(
      cleaned ? 'Atur Foto Profil Pengguna' : 'Kosongkan Foto Profil Pengguna',
      targetUid,
      target.displayName,
      `Foto profil ${target.email} diperbarui oleh Admin.`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsDeleteUser(targetUid: string): Promise<void> {
  const actor = requireCurrentFirebaseUid();
  if (targetUid === actor.uid) {
    throw new Error('Tidak dapat menghapus akun sendiri.');
  }
  const path = `users/${targetUid}`;
  try {
    const snap = await getDoc(doc(requireFirestoreDb(), 'users', targetUid));
    if (!snap.exists()) throw new Error('Pengguna tidak ditemukan.');
    const target = mapUserDoc(snap.id, snap.data() as Record<string, unknown>);
    if (target.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
      throw new Error('Tidak dapat menghapus Administrator utama.');
    }
    const batch = writeBatch(requireFirestoreDb());
    batch.delete(doc(requireFirestoreDb(), 'admins', targetUid));
    batch.delete(doc(requireFirestoreDb(), 'users', targetUid));
    await batch.commit();
    await appendFsAuditLog(
      'Hapus Akun Pengguna',
      targetUid,
      target.displayName,
      `Akun ${target.email} dihapus permanen oleh Admin.`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fsRecalculateAllJalurPoints(): Promise<void> {
  const [jSnap, evSnap, mSnap] = await Promise.all([
    getDocs(query(collection(requireFirestoreDb(), 'jalur'), limit(250))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'jalur')
    ),
    getDocs(query(collection(requireFirestoreDb(), 'events'), limit(100))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'events')
    ),
    getDocs(query(collection(requireFirestoreDb(), 'matches'), limit(500))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'matches')
    ),
  ]);

  const evPoints = new Map<string, number>();
  const evParticipation = new Map<string, Set<string>>();
  for (const d of evSnap.docs) {
    const ev = mapEventDoc(d.id, d.data() as Record<string, unknown>);
    evPoints.set(ev.id, ev.winPoints || 0);
    for (const pid of ev.participantIds) {
      if (!evParticipation.has(pid)) evParticipation.set(pid, new Set());
      evParticipation.get(pid)!.add(ev.id);
    }
  }

  const stats = new Map<string, { points: number; wins: number }>();
  for (const d of mSnap.docs) {
    const m = mapMatchDoc(d.id, d.data() as Record<string, unknown>);
    if (m.jalurKiriId) {
      if (!evParticipation.has(m.jalurKiriId)) evParticipation.set(m.jalurKiriId, new Set());
      evParticipation.get(m.jalurKiriId)!.add(m.eventId);
    }
    if (m.jalurKananId) {
      if (!evParticipation.has(m.jalurKananId)) evParticipation.set(m.jalurKananId, new Set());
      evParticipation.get(m.jalurKananId)!.add(m.eventId);
    }
    if (
      !m.isBay &&
      m.matchType !== 'perebutan_juara_3_4_cabut_undi' &&
      (m.winnerSide === 'kiri' || m.winnerSide === 'kanan') &&
      m.winnerJalurId
    ) {
      const prev = stats.get(m.winnerJalurId) || { points: 0, wins: 0 };
      prev.points += evPoints.get(m.eventId) || 0;
      prev.wins += 1;
      stats.set(m.winnerJalurId, prev);
    }
  }

  const batch = writeBatch(requireFirestoreDb());
  for (const d of jSnap.docs) {
    const st = stats.get(d.id) || { points: 0, wins: 0 };
    const evCount = evParticipation.get(d.id)?.size || 0;
    batch.update(doc(requireFirestoreDb(), 'jalur', d.id), {
      totalPoints: st.points,
      totalWins: st.wins,
      totalEvents: evCount,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'jalur');
  }
}

export async function fsCreateJalur(input: {
  namaJalur: string;
  desaAsal: string;
  kecamatanAsal: string;
  kabupatenAsal: string;
  alamatSingkat?: string;
  fotoUrl?: string;
  daftarTukang?: TukangMember[];
}): Promise<string> {
  const actor = requireCurrentFirebaseUid();
  const id = newClientId('jlr');
  const path = `jalur/${id}`;
  try {
    await setDoc(doc(requireFirestoreDb(), 'jalur', id), {
      namaJalur: sanitizeString(input.namaJalur, SCHEMA_LIMITS.JALUR_NAME_MAX),
      desaAsal: sanitizeString(input.desaAsal, SCHEMA_LIMITS.DESA_MAX),
      kecamatanAsal: sanitizeString(input.kecamatanAsal, SCHEMA_LIMITS.KECAMATAN_MAX),
      kabupatenAsal: sanitizeString(input.kabupatenAsal, SCHEMA_LIMITS.KABUPATEN_MAX),
      alamatSingkat: sanitizeString(input.alamatSingkat || '', SCHEMA_LIMITS.ALAMAT_SINGKAT_MAX),
      fotoUrl: sanitizeString(input.fotoUrl || '', SCHEMA_LIMITS.IMAGE_URL_MAX),
      daftarTukang: parseTukangArray(input.daftarTukang),
      totalPoints: 0,
      totalWins: 0,
      totalEvents: 0,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await appendFsAuditLog('Tambah Jalur', id, input.namaJalur, `Jalur "${input.namaJalur}" ditambahkan.`);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsBulkImportJalur(
  items: Array<{
    namaJalur: string;
    desaAsal: string;
    kecamatanAsal: string;
    kabupatenAsal: string;
    alamatSingkat?: string;
    fotoUrl?: string;
    daftarTukang?: TukangMember[];
  }>
): Promise<number> {
  const actor = requireCurrentFirebaseUid();
  const batch = writeBatch(requireFirestoreDb());
  for (const item of items.slice(0, 200)) {
    const id = newClientId('jlr');
    batch.set(doc(requireFirestoreDb(), 'jalur', id), {
      namaJalur: sanitizeString(item.namaJalur, SCHEMA_LIMITS.JALUR_NAME_MAX),
      desaAsal: sanitizeString(item.desaAsal, SCHEMA_LIMITS.DESA_MAX),
      kecamatanAsal: sanitizeString(item.kecamatanAsal, SCHEMA_LIMITS.KECAMATAN_MAX),
      kabupatenAsal: sanitizeString(item.kabupatenAsal, SCHEMA_LIMITS.KABUPATEN_MAX),
      alamatSingkat: sanitizeString(item.alamatSingkat || '', SCHEMA_LIMITS.ALAMAT_SINGKAT_MAX),
      fotoUrl: sanitizeString(item.fotoUrl || '', SCHEMA_LIMITS.IMAGE_URL_MAX),
      daftarTukang: parseTukangArray(item.daftarTukang),
      totalPoints: 0,
      totalWins: 0,
      totalEvents: 0,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
    await appendFsAuditLog('Import Massal Jalur', 'bulk_import', `${items.length} Jalur`, `Mengimpor ${items.length} jalur.`);
    return items.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'jalur');
  }
}

export async function fsUpdateJalur(
  jalurId: string,
  input: {
    namaJalur: string;
    desaAsal: string;
    kecamatanAsal: string;
    kabupatenAsal: string;
    alamatSingkat?: string;
    fotoUrl?: string;
    daftarTukang?: TukangMember[];
  }
): Promise<void> {
  const path = `jalur/${jalurId}`;
  try {
    const patch: Record<string, unknown> = {
      namaJalur: sanitizeString(input.namaJalur, SCHEMA_LIMITS.JALUR_NAME_MAX),
      desaAsal: sanitizeString(input.desaAsal, SCHEMA_LIMITS.DESA_MAX),
      kecamatanAsal: sanitizeString(input.kecamatanAsal, SCHEMA_LIMITS.KECAMATAN_MAX),
      kabupatenAsal: sanitizeString(input.kabupatenAsal, SCHEMA_LIMITS.KABUPATEN_MAX),
      alamatSingkat: sanitizeString(input.alamatSingkat || '', SCHEMA_LIMITS.ALAMAT_SINGKAT_MAX),
      fotoUrl: sanitizeString(input.fotoUrl || '', SCHEMA_LIMITS.IMAGE_URL_MAX),
      updatedAt: serverTimestamp(),
    };
    if (input.daftarTukang !== undefined) {
      patch.daftarTukang = parseTukangArray(input.daftarTukang);
    }
    await updateDoc(doc(requireFirestoreDb(), 'jalur', jalurId), patch);
    await appendFsAuditLog('Perbarui Profil Jalur', jalurId, input.namaJalur, `Data jalur "${input.namaJalur}" diperbarui.`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsUpdateJalurTukang(jalurId: string, daftarTukang: TukangMember[]): Promise<void> {
  const path = `jalur/${jalurId}`;
  try {
    const snap = await getDoc(doc(requireFirestoreDb(), 'jalur', jalurId));
    if (!snap.exists()) throw new Error('Jalur tidak ditemukan.');
    const target = mapJalurDoc(snap.id, snap.data() as Record<string, unknown>);
    const cleaned = parseTukangArray(daftarTukang);
    await updateDoc(doc(requireFirestoreDb(), 'jalur', jalurId), {
      daftarTukang: cleaned,
      updatedAt: serverTimestamp(),
    });
    await appendFsAuditLog(
      'Perbarui Daftar Nama Tukang',
      jalurId,
      target.namaJalur,
      `Daftar tukang (${cleaned.length} orang) diperbarui.`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsDeleteJalur(jalurId: string): Promise<void> {
  const path = `jalur/${jalurId}`;
  try {
    await deleteDoc(doc(requireFirestoreDb(), 'jalur', jalurId));
    await appendFsAuditLog('Hapus Jalur', jalurId, jalurId, `Jalur ${jalurId} dihapus.`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fsAddJalurPhoto(
  input: {
    jalurId: string;
    imageUrl: string;
    caption: string;
  },
  isAdminActor = true
): Promise<{ id: string; approvalStatus: ApprovalStatus }> {
  const actor = requireCurrentFirebaseUid();
  const id = newClientId('pho');
  const path = `jalur_photos/${id}`;
  const approvalStatus: ApprovalStatus = isAdminActor ? 'approved' : 'pending';
  try {
    await setDoc(doc(requireFirestoreDb(), 'jalur_photos', id), {
      jalurId: input.jalurId,
      imageUrl: sanitizeString(input.imageUrl, SCHEMA_LIMITS.IMAGE_URL_MAX),
      caption: sanitizeString(input.caption || '', SCHEMA_LIMITS.CAPTION_MAX),
      uploadedBy: actor.uid,
      uploadedByName: actor.displayName,
      approvalStatus,
      createdAt: serverTimestamp(),
    });
    return { id, approvalStatus };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsSetJalurPhotoApproval(
  photoId: string,
  approvalStatus: ApprovalStatus
): Promise<void> {
  const path = `jalur_photos/${photoId}`;
  try {
    await updateDoc(doc(requireFirestoreDb(), 'jalur_photos', photoId), {
      approvalStatus,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsDeleteJalurPhoto(photoId: string): Promise<void> {
  const path = `jalur_photos/${photoId}`;
  try {
    await deleteDoc(doc(requireFirestoreDb(), 'jalur_photos', photoId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fsCreatePacuEvent(input: {
  namaIven: string;
  lokasi: string;
  tanggalMulai: string;
  tanggalSelesai?: string;
  fotoUrl?: string;
  description?: string;
  streamUrl?: string;
  estimatedJalurCount?: number;
  winPoints: number;
  status: EventStatus;
  predictionsClosed?: boolean;
  predictionsCloseAt?: number | null;
}): Promise<string> {
  const actor = requireCurrentFirebaseUid();
  const id = newClientId('evt');
  const roundId = newClientId('rnd');
  try {
    const estimated = Math.max(0, Math.min(500, Math.round(Number(input.estimatedJalurCount) || 0)));
    await setDoc(doc(requireFirestoreDb(), 'events', id), {
      namaIven: sanitizeString(input.namaIven, SCHEMA_LIMITS.EVENT_NAME_MAX),
      lokasi: sanitizeString(input.lokasi, SCHEMA_LIMITS.LOKASI_MAX),
      tanggalMulai: sanitizeString(input.tanggalMulai, SCHEMA_LIMITS.DATE_MAX),
      tanggalSelesai: sanitizeString(input.tanggalSelesai || input.tanggalMulai, SCHEMA_LIMITS.DATE_MAX),
      fotoUrl: sanitizeString(input.fotoUrl || '', SCHEMA_LIMITS.IMAGE_URL_MAX),
      description: sanitizeString(input.description || '', SCHEMA_LIMITS.EVENT_DESC_MAX),
      streamUrl: sanitizeString(input.streamUrl || '', 1500),
      estimatedJalurCount: estimated,
      bookingSlots: [],
      eventGallery: [],
      champions: [],
      winPoints: Math.round(input.winPoints),
      status: input.status,
      currentRound: 1,
      participantIds: [],
      championJalurId: '',
      championJalurName: '',
      predictionsClosed: Boolean(input.predictionsClosed),
      predictionsCloseAt:
        typeof input.predictionsCloseAt === 'number' && Number.isFinite(input.predictionsCloseAt) && input.predictionsCloseAt > 0
          ? Math.round(input.predictionsCloseAt)
          : null,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(requireFirestoreDb(), 'rounds', roundId), {
      eventId: id,
      dayNumber: 1,
      roundNumber: 1,
      roundName: 'Putaran 1',
      targetJalurCount: estimated,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (estimated > 0) {
      const batch = writeBatch(requireFirestoreDb());
      const totalHilir = Math.ceil(estimated / 2);
      const hasOdd = estimated % 2 === 1;
      for (let order = 1; order <= totalHilir; order += 1) {
        const isLastBay = hasOdd && order === totalHilir;
        batch.set(doc(requireFirestoreDb(), 'matches', newClientId('mch')), {
          eventId: id,
          roundId,
          roundNumber: 1,
          matchOrder: order,
          jalurKiriId: '',
          jalurKiriName: '',
          jalurKiriAsal: '',
          jalurKananId: '',
          jalurKananName: isLastBay ? 'BAY' : '',
          jalurKananAsal: '',
          isBay: isLastBay,
          isRacing: false,
          matchType: 'regular',
          winnerSide: isLastBay ? 'bay' : 'none',
          winnerJalurId: '',
          winnerJalurName: '',
          keterangan: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    await appendFsAuditLog('Buat Iven Pacu', id, input.namaIven, `Iven "${input.namaIven}" dibuat.`);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `events/${id}`);
  }
}

export async function fsUpdatePacuEvent(
  eventId: string,
  input: {
    namaIven: string;
    lokasi: string;
    tanggalMulai: string;
    tanggalSelesai?: string;
    fotoUrl?: string;
    description?: string;
    streamUrl?: string;
    estimatedJalurCount?: number;
    winPoints: number;
    status: EventStatus;
    predictionsClosed?: boolean;
    predictionsCloseAt?: number | null;
  }
): Promise<void> {
  const path = `events/${eventId}`;
  try {
    const patch: Record<string, unknown> = {
      namaIven: sanitizeString(input.namaIven, SCHEMA_LIMITS.EVENT_NAME_MAX),
      lokasi: sanitizeString(input.lokasi, SCHEMA_LIMITS.LOKASI_MAX),
      tanggalMulai: sanitizeString(input.tanggalMulai, SCHEMA_LIMITS.DATE_MAX),
      tanggalSelesai: sanitizeString(input.tanggalSelesai || input.tanggalMulai, SCHEMA_LIMITS.DATE_MAX),
      fotoUrl: sanitizeString(input.fotoUrl || '', SCHEMA_LIMITS.IMAGE_URL_MAX),
      winPoints: Math.round(input.winPoints),
      status: input.status,
      updatedAt: serverTimestamp(),
    };
    if (input.description !== undefined) {
      patch.description = sanitizeString(input.description, SCHEMA_LIMITS.EVENT_DESC_MAX);
    }
    if (input.streamUrl !== undefined) {
      patch.streamUrl = sanitizeString(input.streamUrl, 1500);
    }
    if (input.estimatedJalurCount !== undefined) {
      patch.estimatedJalurCount = Math.max(0, Math.min(500, Math.round(Number(input.estimatedJalurCount) || 0)));
    }
    if (input.predictionsClosed !== undefined) {
      patch.predictionsClosed = Boolean(input.predictionsClosed);
    }
    if (input.predictionsCloseAt !== undefined) {
      patch.predictionsCloseAt =
        typeof input.predictionsCloseAt === 'number' && Number.isFinite(input.predictionsCloseAt) && input.predictionsCloseAt > 0
          ? Math.round(input.predictionsCloseAt)
          : null;
    }
    await updateDoc(doc(requireFirestoreDb(), 'events', eventId), patch);
    await appendFsAuditLog('Perbarui Iven Pacu', eventId, input.namaIven, `Iven "${input.namaIven}" diperbarui.`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsUpdateEventDetails(
  eventId: string,
  input: {
    description?: string;
    streamUrl?: string;
    estimatedJalurCount?: number;
    bookingSlots?: EventBookingSlot[];
    eventGallery?: EventGalleryItem[];
    predictionsClosed?: boolean;
    predictionsCloseAt?: number | null;
  }
): Promise<void> {
  const path = `events/${eventId}`;
  try {
    const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (input.description !== undefined) {
      patch.description = sanitizeString(input.description, SCHEMA_LIMITS.EVENT_DESC_MAX);
    }
    if (input.streamUrl !== undefined) {
      patch.streamUrl = sanitizeString(input.streamUrl, 1500);
    }
    if (input.estimatedJalurCount !== undefined) {
      patch.estimatedJalurCount = Math.max(0, Math.min(500, Math.round(Number(input.estimatedJalurCount) || 0)));
    }
    if (input.bookingSlots !== undefined) {
      patch.bookingSlots = input.bookingSlots.slice(0, 150);
    }
    if (input.eventGallery !== undefined) {
      patch.eventGallery = input.eventGallery.filter((g) => isSafeImageUrl(g.imageUrl)).slice(0, 30);
    }
    if (input.predictionsClosed !== undefined) {
      patch.predictionsClosed = Boolean(input.predictionsClosed);
    }
    if (input.predictionsCloseAt !== undefined) {
      patch.predictionsCloseAt =
        typeof input.predictionsCloseAt === 'number' && Number.isFinite(input.predictionsCloseAt) && input.predictionsCloseAt > 0
          ? Math.round(input.predictionsCloseAt)
          : null;
    }
    await updateDoc(doc(requireFirestoreDb(), 'events', eventId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsUpdateEventChampions(
  eventId: string,
  champions: EventChampionEntry[],
  markFinished = false
): Promise<void> {
  const path = `events/${eventId}`;
  try {
    const snap = await getDoc(doc(requireFirestoreDb(), 'events', eventId));
    if (!snap.exists()) throw new Error('Iven tidak ditemukan.');
    const ev = mapEventDoc(snap.id, snap.data() as Record<string, unknown>);
    const cleaned = [...champions].sort((a, b) => a.rank - b.rank).slice(0, 20);
    const firstPlace = cleaned.find((c) => c.rank === 1) || cleaned[0];
    await updateDoc(doc(requireFirestoreDb(), 'events', eventId), {
      champions: cleaned,
      championJalurId: firstPlace?.jalurId || '',
      championJalurName: firstPlace?.jalurName || '',
      status: markFinished && firstPlace ? 'Selesai' : ev.status,
      updatedAt: serverTimestamp(),
    });
    await appendFsAuditLog(
      'Kelola Peringkat Juara Iven',
      eventId,
      ev.namaIven,
      `Daftar juara (${cleaned.length} peringkat) diperbarui.`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsDeletePacuEvent(eventId: string): Promise<void> {
  const path = `events/${eventId}`;
  try {
    const [rSnap, mSnap] = await Promise.all([
      getDocs(query(collection(requireFirestoreDb(), 'rounds'), where('eventId', '==', eventId), limit(60))),
      getDocs(query(collection(requireFirestoreDb(), 'matches'), where('eventId', '==', eventId), limit(400))),
    ]);
    const batch = writeBatch(requireFirestoreDb());
    mSnap.docs.forEach((d) => batch.delete(doc(requireFirestoreDb(), 'matches', d.id)));
    rSnap.docs.forEach((d) => batch.delete(doc(requireFirestoreDb(), 'rounds', d.id)));
    batch.delete(doc(requireFirestoreDb(), 'events', eventId));
    await batch.commit();
    await fsRecalculateAllJalurPoints();
    await appendFsAuditLog('Hapus Iven Pacu', eventId, eventId, `Iven ${eventId} dihapus.`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fsUpdateEventParticipants(eventId: string, participantIds: string[]): Promise<void> {
  const path = `events/${eventId}`;
  try {
    await updateDoc(doc(requireFirestoreDb(), 'events', eventId), {
      participantIds: participantIds.slice(0, 200),
      updatedAt: serverTimestamp(),
    });
    await fsRecalculateAllJalurPoints();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsCreateNextRound(
  eventId: string,
  roundNumber: number,
  roundName: string,
  dayNumber = 1
): Promise<string> {
  const id = newClientId('rnd');
  const path = `rounds/${id}`;
  try {
    await setDoc(doc(requireFirestoreDb(), 'rounds', id), {
      eventId,
      dayNumber: Math.max(1, Math.min(30, Math.round(dayNumber))),
      roundNumber: Math.max(1, Math.min(50, Math.round(roundNumber))),
      roundName: sanitizeString(roundName, SCHEMA_LIMITS.ROUND_NAME_MAX) || `Putaran ke-${roundNumber}`,
      targetJalurCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(requireFirestoreDb(), 'events', eventId), {
      currentRound: roundNumber,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsRenamePacuRound(
  roundId: string,
  roundName: string,
  dayNumber?: number,
  roundNumber?: number
): Promise<void> {
  const path = `rounds/${roundId}`;
  try {
    const patch: Record<string, unknown> = {
      roundName: sanitizeString(roundName, SCHEMA_LIMITS.ROUND_NAME_MAX),
      updatedAt: serverTimestamp(),
    };
    if (dayNumber !== undefined) patch.dayNumber = dayNumber;
    if (roundNumber !== undefined) patch.roundNumber = roundNumber;
    await updateDoc(doc(requireFirestoreDb(), 'rounds', roundId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsUpdateRoundJalurSlots(
  roundId: string,
  jumlahJalur: number
): Promise<{
  ok: boolean;
  jumlahJalur: number;
  totalHilir: number;
  hasOddBay: boolean;
  version: number;
}> {
  const path = `rounds/${roundId}`;
  try {
    const rSnap = await getDoc(doc(requireFirestoreDb(), 'rounds', roundId));
    if (!rSnap.exists()) throw new Error('Putaran tidak ditemukan.');
    const round = mapRoundDoc(rSnap.id, rSnap.data() as Record<string, unknown>);
    const targetHilirCount = Math.ceil(jumlahJalur / 2);
    const hasOddBay = jumlahJalur % 2 === 1;

    // Requirement #5: Single-field filter (`eventId`) + client-side `roundNumber` filter avoids compound index failure
    const mSnap = await getDocs(
      query(collection(requireFirestoreDb(), 'matches'), where('eventId', '==', round.eventId), limit(400))
    );
    const roundMatches = mSnap.docs
      .map((d) => mapMatchDoc(d.id, d.data() as Record<string, unknown>))
      .filter((m) => m.roundNumber === round.roundNumber);

    const isGenericName = /^Putaran(\s+ke-?)?\s*\d+$/i.test(round.roundName.trim());
    const autoRoundName =
      jumlahJalur === 3 && isGenericName
        ? 'Final Segitiga'
        : jumlahJalur === 4 && isGenericName
        ? 'Semifinal'
        : round.roundName;

    const batch = writeBatch(requireFirestoreDb());
    batch.update(doc(requireFirestoreDb(), 'rounds', roundId), {
      targetJalurCount: jumlahJalur,
      ...(autoRoundName !== round.roundName ? { roundName: autoRoundName } : {}),
      updatedAt: serverTimestamp(),
    });

    const existingOrderMap = new Map<number, PacuMatch>();
    for (const m of roundMatches) {
      if (
        m.matchOrder > targetHilirCount &&
        !m.jalurKiriId &&
        !m.jalurKananId &&
        m.winnerSide !== 'kiri' &&
        m.winnerSide !== 'kanan'
      ) {
        batch.delete(doc(requireFirestoreDb(), 'matches', m.id));
      } else {
        existingOrderMap.set(m.matchOrder, m);
      }
    }

    const isFinalSegitiga = jumlahJalur === 3;
    const matchType: MatchType = isFinalSegitiga ? 'final_segitiga' : 'regular';

    for (let order = 1; order <= targetHilirCount; order += 1) {
      if (!existingOrderMap.has(order)) {
        const isLastOddBaySlot = hasOddBay && order === targetHilirCount;
        const mId = newClientId('mch');
        batch.set(doc(requireFirestoreDb(), 'matches', mId), {
          eventId: round.eventId,
          roundId: round.id,
          roundNumber: round.roundNumber,
          matchOrder: order,
          jalurKiriId: '',
          jalurKiriName: '',
          jalurKiriAsal: '',
          jalurKananId: '',
          jalurKananName: isLastOddBaySlot ? 'BAY' : '',
          jalurKananAsal: '',
          isBay: isLastOddBaySlot,
          isRacing: false,
          matchType,
          winnerSide: isLastOddBaySlot ? 'bay' : 'none',
          winnerJalurId: '',
          winnerJalurName: '',
          keterangan: isFinalSegitiga
            ? isLastOddBaySlot
              ? 'Final Segitiga — Jalur BAY langsung menunggu di Final'
              : 'Final Segitiga — Laga Semifinal'
            : '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
    return { ok: true, jumlahJalur, totalHilir: targetHilirCount, hasOddBay, version: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fsImportEventDraw(
  eventId: string,
  roundId: string,
  rows: Array<{
    matchOrder?: number;
    kiriId?: string;
    kiriName?: string;
    kananId?: string;
    kananName?: string;
    isBay?: boolean;
    matchType?: MatchType;
    winnerSide?: WinnerSide;
    keterangan?: string;
  }>
): Promise<number> {
  const path = `events/${eventId}/matches`;
  try {
    const [rSnap, jSnap, mSnap] = await Promise.all([
      getDoc(doc(requireFirestoreDb(), 'rounds', roundId)),
      getDocs(query(collection(requireFirestoreDb(), 'jalur'), limit(250))),
      getDocs(query(collection(requireFirestoreDb(), 'matches'), where('eventId', '==', eventId), limit(400))),
    ]);
    if (!rSnap.exists()) throw new Error('Putaran tidak ditemukan.');
    const round = mapRoundDoc(rSnap.id, rSnap.data() as Record<string, unknown>);
    const jMap = new Map(jSnap.docs.map((d) => [d.id, mapJalurDoc(d.id, d.data() as Record<string, unknown>)]));
    const existingByOrder = new Map<number, PacuMatch>();
    for (const d of mSnap.docs) {
      const m = mapMatchDoc(d.id, d.data() as Record<string, unknown>);
      if (m.roundNumber === round.roundNumber) {
        existingByOrder.set(m.matchOrder, m);
      }
    }

    const batch = writeBatch(requireFirestoreDb());
    let count = 0;
    for (let i = 0; i < Math.min(200, rows.length); i += 1) {
      const r = rows[i];
      const matchOrder = Math.max(1, Math.min(200, Math.round(Number(r.matchOrder) || i + 1)));
      const kiri = r.kiriId ? jMap.get(r.kiriId) : undefined;
      const kanan = r.kananId ? jMap.get(r.kananId) : undefined;
      const isBay = Boolean(r.isBay) && !kanan;
      const winnerSide: WinnerSide = isBay
        ? 'bay'
        : r.winnerSide === 'kiri' && kiri
        ? 'kiri'
        : r.winnerSide === 'kanan' && kanan
        ? 'kanan'
        : 'none';
      const winnerJalurId =
        winnerSide === 'kiri' ? kiri?.id || '' : winnerSide === 'kanan' ? kanan?.id || '' : isBay && kiri ? kiri.id : '';
      const winnerJalurName =
        winnerSide === 'kiri'
          ? kiri?.namaJalur || ''
          : winnerSide === 'kanan'
          ? kanan?.namaJalur || ''
          : isBay && kiri
          ? kiri.namaJalur
          : '';

      const existing = existingByOrder.get(matchOrder);
      const docId = existing ? existing.id : newClientId('mch');
      const payload = {
        eventId,
        roundId,
        roundNumber: round.roundNumber,
        matchOrder,
        jalurKiriId: kiri ? kiri.id : '',
        jalurKiriName: kiri ? kiri.namaJalur : sanitizeString(r.kiriName || '', 80),
        jalurKiriAsal: kiri ? formatJalurAsal(kiri) : '',
        jalurKananId: kanan ? kanan.id : '',
        jalurKananName: isBay ? 'BAY' : kanan ? kanan.namaJalur : sanitizeString(r.kananName || '', 80),
        jalurKananAsal: kanan ? formatJalurAsal(kanan) : '',
        isBay,
        isRacing: false,
        matchType: r.matchType || 'regular',
        winnerSide,
        winnerJalurId,
        winnerJalurName,
        keterangan: sanitizeString(r.keterangan || '', SCHEMA_LIMITS.MATCH_NOTE_MAX),
        updatedAt: serverTimestamp(),
      };
      if (existing) {
        batch.update(doc(requireFirestoreDb(), 'matches', docId), payload);
      } else {
        batch.set(doc(requireFirestoreDb(), 'matches', docId), { ...payload, createdAt: serverTimestamp() });
      }
      count += 1;
    }
    await batch.commit();
    await fsRecalculateAllJalurPoints();
    await fsSyncEventAutoPodium(eventId);
    return count;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fsCreateManualMatch(input: {
  eventId: string;
  roundId: string;
  roundNumber: number;
  matchOrder: number;
  kiriId?: string;
  kananId?: string;
  isBay?: boolean;
  matchType?: MatchType;
  keterangan?: string;
}): Promise<void> {
  const id = newClientId('mch');
  const path = `matches/${id}`;
  try {
    const [kiriSnap, kananSnap] = await Promise.all([
      input.kiriId ? getDoc(doc(requireFirestoreDb(), 'jalur', input.kiriId)) : Promise.resolve(null),
      input.kananId ? getDoc(doc(requireFirestoreDb(), 'jalur', input.kananId)) : Promise.resolve(null),
    ]);
    const kiri = kiriSnap?.exists() ? mapJalurDoc(kiriSnap.id, kiriSnap.data() as Record<string, unknown>) : null;
    const kanan = kananSnap?.exists() ? mapJalurDoc(kananSnap.id, kananSnap.data() as Record<string, unknown>) : null;
    const isBay = !kanan && Boolean(input.isBay);
    await setDoc(doc(requireFirestoreDb(), 'matches', id), {
      eventId: input.eventId,
      roundId: input.roundId,
      roundNumber: input.roundNumber,
      matchOrder: input.matchOrder,
      jalurKiriId: kiri ? kiri.id : '',
      jalurKiriName: kiri ? kiri.namaJalur : '',
      jalurKiriAsal: kiri ? formatJalurAsal(kiri) : '',
      jalurKananId: kanan ? kanan.id : '',
      jalurKananName: kanan ? kanan.namaJalur : isBay ? 'BAY' : '',
      jalurKananAsal: kanan ? formatJalurAsal(kanan) : '',
      isBay,
      isRacing: false,
      matchType: input.matchType || 'regular',
      winnerSide: isBay ? 'bay' : 'none',
      winnerJalurId: isBay && kiri ? kiri.id : '',
      winnerJalurName: isBay && kiri ? kiri.namaJalur : '',
      keterangan: sanitizeString(input.keterangan || '', SCHEMA_LIMITS.MATCH_NOTE_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsUpdateMatchLanes(
  matchId: string,
  input: { kiriId?: string; kananId?: string; isBay?: boolean; matchOrder?: number }
): Promise<void> {
  const path = `matches/${matchId}`;
  try {
    const [mSnap, kiriSnap, kananSnap] = await Promise.all([
      getDoc(doc(requireFirestoreDb(), 'matches', matchId)),
      input.kiriId ? getDoc(doc(requireFirestoreDb(), 'jalur', input.kiriId)) : Promise.resolve(null),
      input.kananId ? getDoc(doc(requireFirestoreDb(), 'jalur', input.kananId)) : Promise.resolve(null),
    ]);
    if (!mSnap.exists()) throw new Error('Hilir tidak ditemukan.');
    const kiri = kiriSnap?.exists() ? mapJalurDoc(kiriSnap.id, kiriSnap.data() as Record<string, unknown>) : null;
    const kanan = kananSnap?.exists() ? mapJalurDoc(kananSnap.id, kananSnap.data() as Record<string, unknown>) : null;
    const isBay = !kanan && Boolean(input.isBay);
    await updateDoc(doc(requireFirestoreDb(), 'matches', matchId), {
      matchOrder: input.matchOrder ?? (mSnap.data() as Record<string, unknown>).matchOrder,
      jalurKiriId: kiri ? kiri.id : '',
      jalurKiriName: kiri ? kiri.namaJalur : '',
      jalurKiriAsal: kiri ? formatJalurAsal(kiri) : '',
      jalurKananId: kanan ? kanan.id : '',
      jalurKananName: kanan ? kanan.namaJalur : isBay ? 'BAY' : '',
      jalurKananAsal: kanan ? formatJalurAsal(kanan) : '',
      isBay,
      isRacing: false,
      winnerSide: isBay ? 'bay' : 'none',
      winnerJalurId: isBay && kiri ? kiri.id : '',
      winnerJalurName: isBay && kiri ? kiri.namaJalur : '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsAssignMatchOpponent(
  matchId: string,
  input: { kananId?: string; isBay?: boolean }
): Promise<void> {
  const path = `matches/${matchId}`;
  try {
    const mSnap = await getDoc(doc(requireFirestoreDb(), 'matches', matchId));
    if (!mSnap.exists()) throw new Error('Hilir tidak ditemukan.');
    const m = mapMatchDoc(mSnap.id, mSnap.data() as Record<string, unknown>);
    if (input.isBay) {
      await updateDoc(doc(requireFirestoreDb(), 'matches', matchId), {
        jalurKananId: '',
        jalurKananName: 'BAY',
        jalurKananAsal: '',
        isBay: true,
        isRacing: false,
        winnerSide: 'bay',
        winnerJalurId: m.jalurKiriId || '',
        winnerJalurName: m.jalurKiriName || '',
        updatedAt: serverTimestamp(),
      });
      return;
    }
    if (!input.kananId) {
      await updateDoc(doc(requireFirestoreDb(), 'matches', matchId), {
        jalurKananId: '',
        jalurKananName: '',
        jalurKananAsal: '',
        isBay: false,
        isRacing: false,
        winnerSide: 'none',
        winnerJalurId: '',
        winnerJalurName: '',
        updatedAt: serverTimestamp(),
      });
      return;
    }
    const kSnap = await getDoc(doc(requireFirestoreDb(), 'jalur', input.kananId));
    if (!kSnap.exists()) throw new Error('Jalur lawan tidak ditemukan.');
    const kanan = mapJalurDoc(kSnap.id, kSnap.data() as Record<string, unknown>);
    await updateDoc(doc(requireFirestoreDb(), 'matches', matchId), {
      jalurKananId: kanan.id,
      jalurKananName: kanan.namaJalur,
      jalurKananAsal: formatJalurAsal(kanan),
      isBay: false,
      winnerSide: 'none',
      winnerJalurId: '',
      winnerJalurName: '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsUpdateMatchNote(matchId: string, keterangan: string): Promise<void> {
  const path = `matches/${matchId}`;
  try {
    await updateDoc(doc(requireFirestoreDb(), 'matches', matchId), {
      keterangan: sanitizeString(keterangan, SCHEMA_LIMITS.MATCH_NOTE_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsSwapMatchSides(matchId: string): Promise<void> {
  const path = `matches/${matchId}`;
  try {
    const snap = await getDoc(doc(requireFirestoreDb(), 'matches', matchId));
    if (!snap.exists()) throw new Error('Hilir tidak ditemukan.');
    const m = mapMatchDoc(snap.id, snap.data() as Record<string, unknown>);
    await updateDoc(doc(requireFirestoreDb(), 'matches', matchId), {
      jalurKiriId: m.jalurKananId,
      jalurKiriName: m.jalurKananName,
      jalurKiriAsal: m.jalurKananAsal,
      jalurKananId: m.jalurKiriId,
      jalurKananName: m.jalurKiriName,
      jalurKananAsal: m.jalurKiriAsal,
      winnerSide: m.winnerSide === 'kiri' ? 'kanan' : m.winnerSide === 'kanan' ? 'kiri' : m.winnerSide,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsSyncEventAutoPodium(
  eventId: string,
  resetPrevWinnerId?: string
): Promise<void> {
  const path = `events/${eventId}`;
  try {
    const [evSnap, mSnap] = await Promise.all([
      getDoc(doc(requireFirestoreDb(), 'events', eventId)),
      getDocs(query(collection(requireFirestoreDb(), 'matches'), where('eventId', '==', eventId), limit(400))),
    ]);
    if (!evSnap.exists()) return;
    const ev = mapEventDoc(evSnap.id, evSnap.data() as Record<string, unknown>);
    const evMatches = mSnap.docs.map((d) => mapMatchDoc(d.id, d.data() as Record<string, unknown>));
    const existingChamps = ev.champions || [];
    const auto = computeAutoPodiumFromMatches(evMatches, existingChamps);

    if (auto.isFinalConcluded && auto.podium.length > 0) {
      const autoIds = new Set(auto.podium.map((c) => c.jalurId));
      const maxAutoRank = Math.max(...auto.podium.map((c) => c.rank));
      const extraManual = existingChamps.filter(
        (c) => c.rank > maxAutoRank && c.jalurId && !autoIds.has(c.jalurId)
      );
      const merged = [...auto.podium, ...extraManual].sort((a, b) => a.rank - b.rank).slice(0, 20);
      const firstPlace = merged.find((c) => c.rank === 1) || merged[0];
      await updateDoc(doc(requireFirestoreDb(), 'events', eventId), {
        champions: merged,
        championJalurId: firstPlace?.jalurId || '',
        championJalurName: firstPlace?.jalurName || '',
        updatedAt: serverTimestamp(),
      });
      return;
    }

    if (
      resetPrevWinnerId &&
      !auto.isFinalConcluded &&
      ev.championJalurId === resetPrevWinnerId
    ) {
      await updateDoc(doc(requireFirestoreDb(), 'events', eventId), {
        champions: [],
        championJalurId: '',
        championJalurName: '',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

function isFsSpecialPlayoff(m: PacuMatch): boolean {
  return (
    m.matchType === 'perebutan_juara_2' ||
    m.matchType === 'perebutan_juara_3_4' ||
    m.matchType === 'perebutan_juara_3_4_cabut_undi'
  );
}

async function fsSyncSemifinalFollowupMatches(eventId: string, roundNumber: number): Promise<void> {
  const [evSnap, rSnap, mSnap] = await Promise.all([
    getDoc(doc(requireFirestoreDb(), 'events', eventId)),
    getDocs(query(collection(requireFirestoreDb(), 'rounds'), where('eventId', '==', eventId), limit(60))),
    getDocs(query(collection(requireFirestoreDb(), 'matches'), where('eventId', '==', eventId), limit(400))),
  ]);
  if (!evSnap.exists()) return;
  const ev = mapEventDoc(evSnap.id, evSnap.data() as Record<string, unknown>);
  const evRounds = rSnap.docs
    .map((d) => mapRoundDoc(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => a.roundNumber - b.roundNumber);
  const evMatches = mSnap.docs.map((d) => mapMatchDoc(d.id, d.data() as Record<string, unknown>));

  const currRound = evRounds.find((r) => r.roundNumber === roundNumber);
  const currMatches = evMatches
    .filter((m) => m.roundNumber === roundNumber)
    .sort((a, b) => a.matchOrder - b.matchOrder);
  const mainCurr = currMatches.filter((m) => !isFsSpecialPlayoff(m));
  const hasThirdInCurr = currMatches.some(
    (m) => m.matchType === 'perebutan_juara_3_4' || m.matchType === 'perebutan_juara_3_4_cabut_undi'
  );

  const isSemifinalRound =
    mainCurr.length === 2 &&
    !hasThirdInCurr &&
    currMatches.every((m) => !m.isBay && Boolean(m.jalurKiriId) && Boolean(m.jalurKananId)) &&
    (!currRound?.targetJalurCount || currRound.targetJalurCount === 4);

  if (!isSemifinalRound) return;

  const bothDecided = mainCurr.every((m) => m.winnerSide === 'kiri' || m.winnerSide === 'kanan');
  const nextRoundNum = roundNumber + 1;
  let nextRound = evRounds.find((r) => r.roundNumber === nextRoundNum);
  const nextMatches = evMatches
    .filter((m) => m.roundNumber === nextRoundNum)
    .sort((a, b) => a.matchOrder - b.matchOrder);

  if (!bothDecided) {
    // Clear losers/winners from undecided auto-created matches in next round if Semifinal was reset
    const activeSemiJalur = new Set<string>();
    for (const sm of mainCurr) {
      if (sm.winnerSide !== 'none') {
        const wId = sm.winnerSide === 'kiri' ? sm.jalurKiriId : sm.jalurKananId;
        const lId = sm.winnerSide === 'kiri' ? sm.jalurKananId : sm.jalurKiriId;
        if (wId) activeSemiJalur.add(wId);
        if (lId) activeSemiJalur.add(lId);
      }
    }
    for (const nm of nextMatches) {
      if (
        (nm.matchType === 'perebutan_juara_3_4' || nm.matchType === 'perebutan_juara_3_4_cabut_undi') &&
        nm.winnerSide === 'none'
      ) {
        const keepKiri = nm.jalurKiriId && activeSemiJalur.has(nm.jalurKiriId);
        const keepKanan = nm.jalurKananId && activeSemiJalur.has(nm.jalurKananId);
        if (!keepKiri || !keepKanan) {
          await updateDoc(doc(requireFirestoreDb(), 'matches', nm.id), {
            ...(keepKiri ? {} : { jalurKiriId: '', jalurKiriName: '', jalurKiriAsal: '' }),
            ...(keepKanan ? {} : { jalurKananId: '', jalurKananName: '', jalurKananAsal: '' }),
            updatedAt: serverTimestamp(),
          });
        }
      }
    }
    return;
  }

  const pick = (m: PacuMatch, winner: boolean) => {
    const side = winner ? m.winnerSide : m.winnerSide === 'kiri' ? 'kanan' : 'kiri';
    return side === 'kiri'
      ? { id: m.jalurKiriId, name: m.jalurKiriName, asal: m.jalurKiriAsal }
      : { id: m.jalurKananId, name: m.jalurKananName, asal: m.jalurKananAsal };
  };

  const w1 = pick(mainCurr[0], true);
  const l1 = pick(mainCurr[0], false);
  const w2 = pick(mainCurr[1], true);
  const l2 = pick(mainCurr[1], false);

  if (!nextRound) {
    const newRndId = newClientId('rnd');
    const roundBatch = writeBatch(requireFirestoreDb());
    roundBatch.set(doc(requireFirestoreDb(), 'rounds', newRndId), {
      eventId,
      dayNumber: currRound?.dayNumber || 1,
      roundNumber: nextRoundNum,
      roundName: 'Final & Juara 3-4',
      targetJalurCount: 4,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    roundBatch.update(doc(requireFirestoreDb(), 'events', eventId), {
      currentRound: Math.max(ev.currentRound, nextRoundNum),
      updatedAt: serverTimestamp(),
    });
    await roundBatch.commit();
    nextRound = {
      id: newRndId,
      eventId,
      dayNumber: currRound?.dayNumber || 1,
      roundNumber: nextRoundNum,
      roundName: 'Final & Juara 3-4',
      targetJalurCount: 4,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
  }

  const batch = writeBatch(requireFirestoreDb());

  const existingThird = nextMatches.find(
    (m) => m.matchType === 'perebutan_juara_3_4' || m.matchType === 'perebutan_juara_3_4_cabut_undi'
  );
  const existingFinal = nextMatches.find((m) => !isFsSpecialPlayoff(m));

  const usedOrders = new Set(nextMatches.map((m) => m.matchOrder));
  const nextFreeOrder = () => {
    let o = 1;
    while (usedOrders.has(o)) o += 1;
    usedOrders.add(o);
    return o;
  };

  if (!existingThird) {
    const thirdOrder = nextFreeOrder();
    batch.set(doc(requireFirestoreDb(), 'matches', newClientId('mch')), {
      eventId,
      roundId: nextRound.id,
      roundNumber: nextRoundNum,
      matchOrder: thirdOrder,
      jalurKiriId: l1.id,
      jalurKiriName: l1.name,
      jalurKiriAsal: l1.asal,
      jalurKananId: l2.id,
      jalurKananName: l2.name,
      jalurKananAsal: l2.asal,
      isBay: false,
      isRacing: false,
      matchType: 'perebutan_juara_3_4',
      winnerSide: 'none',
      winnerJalurId: '',
      winnerJalurName: '',
      keterangan: 'Perebutan Juara 3 & 4 (Kalah Semifinal)',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else if (existingThird.winnerSide === 'none') {
    batch.update(doc(requireFirestoreDb(), 'matches', existingThird.id), {
      jalurKiriId: l1.id,
      jalurKiriName: l1.name,
      jalurKiriAsal: l1.asal,
      jalurKananId: l2.id,
      jalurKananName: l2.name,
      jalurKananAsal: l2.asal,
      isBay: false,
      updatedAt: serverTimestamp(),
    });
  }

  if (!existingFinal) {
    const finalOrder = nextFreeOrder();
    batch.set(doc(requireFirestoreDb(), 'matches', newClientId('mch')), {
      eventId,
      roundId: nextRound.id,
      roundNumber: nextRoundNum,
      matchOrder: finalOrder,
      jalurKiriId: w1.id,
      jalurKiriName: w1.name,
      jalurKiriAsal: w1.asal,
      jalurKananId: w2.id,
      jalurKananName: w2.name,
      jalurKananAsal: w2.asal,
      isBay: false,
      isRacing: false,
      matchType: 'regular',
      winnerSide: 'none',
      winnerJalurId: '',
      winnerJalurName: '',
      keterangan: 'Final (Perebutan Juara 1 & 2)',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else if (existingFinal.winnerSide === 'none' && !existingFinal.isBay) {
    batch.update(doc(requireFirestoreDb(), 'matches', existingFinal.id), {
      jalurKiriId: w1.id,
      jalurKiriName: w1.name,
      jalurKiriAsal: w1.asal,
      jalurKananId: w2.id,
      jalurKananName: w2.name,
      jalurKananAsal: w2.asal,
      isBay: false,
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
}

export async function fsUpdateMatchType(matchId: string, matchType: MatchType): Promise<void> {
  const path = `matches/${matchId}`;
  try {
    const snap = await getDoc(doc(requireFirestoreDb(), 'matches', matchId));
    if (!snap.exists()) throw new Error('Hilir tidak ditemukan.');
    const m = mapMatchDoc(snap.id, snap.data() as Record<string, unknown>);
    let nextNote = m.keterangan || '';
    if (matchType === 'perebutan_juara_3_4_cabut_undi') {
      if (!nextNote || nextNote.startsWith('Perebutan Juara 3 & 4')) {
        nextNote = 'Perebutan Juara 3 & 4 · Tidak Hilir (Hanya Cabut Undi)';
      }
    } else if (matchType === 'perebutan_juara_3_4') {
      if (!nextNote || nextNote.startsWith('Perebutan Juara 3 & 4')) {
        nextNote = 'Perebutan Juara 3 & 4 (Kalah Semifinal)';
      }
    }
    await updateDoc(doc(requireFirestoreDb(), 'matches', matchId), {
      matchType,
      isRacing: matchType === 'perebutan_juara_3_4_cabut_undi' ? false : m.isRacing,
      keterangan: nextNote,
      updatedAt: serverTimestamp(),
    });
    await fsRecalculateAllJalurPoints();
    await fsSyncEventAutoPodium(m.eventId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsSetMatchWinner(
  matchId: string,
  winnerSide: 'kiri' | 'kanan' | 'none'
): Promise<void> {
  const path = `matches/${matchId}`;
  try {
    const snap = await getDoc(doc(requireFirestoreDb(), 'matches', matchId));
    if (!snap.exists()) throw new Error('Hilir tidak ditemukan.');
    const m = mapMatchDoc(snap.id, snap.data() as Record<string, unknown>);
    const winnerJalurId =
      winnerSide === 'kiri' ? m.jalurKiriId : winnerSide === 'kanan' ? m.jalurKananId : '';
    const winnerJalurName =
      winnerSide === 'kiri' ? m.jalurKiriName : winnerSide === 'kanan' ? m.jalurKananName : '';
    await updateDoc(doc(requireFirestoreDb(), 'matches', matchId), {
      winnerSide,
      winnerJalurId,
      winnerJalurName,
      isRacing: winnerSide !== 'none' ? false : Boolean(m.isRacing),
      updatedAt: serverTimestamp(),
    });
    await fsSyncSemifinalFollowupMatches(m.eventId, m.roundNumber);
    await fsRecalculateAllJalurPoints();
    await fsSyncEventAutoPodium(m.eventId, winnerSide === 'none' ? m.winnerJalurId : undefined);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsSetMatchRacing(matchId: string, isRacing: boolean): Promise<void> {
  const path = `matches/${matchId}`;
  try {
    await updateDoc(doc(requireFirestoreDb(), 'matches', matchId), {
      isRacing,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsDeletePacuMatch(matchId: string): Promise<void> {
  const path = `matches/${matchId}`;
  try {
    await deleteDoc(doc(requireFirestoreDb(), 'matches', matchId));
    await fsRecalculateAllJalurPoints();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fsCrownEventChampion(
  eventId: string,
  championId: string,
  championName: string
): Promise<void> {
  const path = `events/${eventId}`;
  try {
    const [snap, mSnap] = await Promise.all([
      getDoc(doc(requireFirestoreDb(), 'events', eventId)),
      getDocs(query(collection(requireFirestoreDb(), 'matches'), where('eventId', '==', eventId), limit(400))),
    ]);
    const existing = snap.exists() ? mapEventDoc(snap.id, snap.data() as Record<string, unknown>) : null;
    const prevChamps = existing?.champions || [];
    const evMatches = mSnap.docs.map((d) => mapMatchDoc(d.id, d.data() as Record<string, unknown>));
    const auto = computeAutoPodiumFromMatches(evMatches, prevChamps);
    let nextChamps: EventChampionEntry[] =
      auto.isFinalConcluded && auto.podium.length > 0 ? [...auto.podium] : [...prevChamps];
    const rank1Hadiah = prevChamps.find((c) => c.rank === 1)?.hadiah || '';

    if (nextChamps.some((c) => c.rank === 1)) {
      nextChamps = nextChamps.map((c) =>
        c.rank === 1
          ? { ...c, jalurId: championId, jalurName: championName, hadiah: c.hadiah || rank1Hadiah }
          : c
      );
    } else {
      nextChamps = [{ rank: 1, jalurId: championId, jalurName: championName, hadiah: rank1Hadiah }, ...nextChamps];
    }
    const usedIds = new Set(nextChamps.map((c) => c.jalurId));
    const maxRank = nextChamps.length > 0 ? Math.max(...nextChamps.map((c) => c.rank)) : 1;
    for (const ec of prevChamps) {
      if (ec.rank > maxRank && ec.jalurId && !usedIds.has(ec.jalurId)) {
        nextChamps.push(ec);
        usedIds.add(ec.jalurId);
      }
    }
    nextChamps = nextChamps.sort((a, b) => a.rank - b.rank).slice(0, 20);

    await updateDoc(doc(requireFirestoreDb(), 'events', eventId), {
      status: 'Selesai',
      championJalurId: championId,
      championJalurName: sanitizeString(championName, SCHEMA_LIMITS.JALUR_NAME_MAX),
      champions: nextChamps,
      updatedAt: serverTimestamp(),
    });
    await appendFsAuditLog('Tetapkan Juara Iven', eventId, championName, `Juara ditetapkan: ${championName}.`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsCreateAnnouncement(input: {
  title: string;
  content: string;
  category: AnnouncementCategory;
  published: boolean;
}): Promise<string> {
  const actor = requireCurrentFirebaseUid();
  const id = newClientId('ann');
  const path = `announcements/${id}`;
  try {
    await setDoc(doc(requireFirestoreDb(), 'announcements', id), {
      title: sanitizeString(input.title, SCHEMA_LIMITS.ANNOUNCEMENT_TITLE_MAX),
      content: sanitizeString(input.content, SCHEMA_LIMITS.ANNOUNCEMENT_CONTENT_MAX),
      category: input.category,
      authorId: actor.uid,
      authorName: actor.displayName,
      published: Boolean(input.published),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsToggleAnnouncementPublish(id: string, published: boolean): Promise<void> {
  const path = `announcements/${id}`;
  try {
    await updateDoc(doc(requireFirestoreDb(), 'announcements', id), {
      published: Boolean(published),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsDeleteAnnouncement(id: string): Promise<void> {
  const path = `announcements/${id}`;
  try {
    await deleteDoc(doc(requireFirestoreDb(), 'announcements', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Suggestions ---

export async function fsFetchMySuggestions(): Promise<Suggestion[]> {
  const actor = requireCurrentFirebaseUid();
  try {
    const snap = await getDocs(
      query(collection(requireFirestoreDb(), 'suggestions'), where('userId', '==', actor.uid), limit(60))
    );
    return snap.docs
      .map((d) => mapSuggestionDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'suggestions');
  }
}

export async function fsSubmitSuggestion(subject: string, message: string): Promise<string> {
  const actor = requireCurrentFirebaseUid();
  const id = newClientId('sug');
  const path = `suggestions/${id}`;
  try {
    await setDoc(doc(requireFirestoreDb(), 'suggestions', id), {
      userId: actor.uid,
      userName: actor.displayName,
      userEmail: actor.email,
      subject: sanitizeString(subject, SCHEMA_LIMITS.SUGGESTION_SUBJECT_MAX),
      message: sanitizeString(message, SCHEMA_LIMITS.SUGGESTION_MESSAGE_MAX),
      status: 'Baru',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsFetchAdminSuggestions(): Promise<Suggestion[]> {
  try {
    const snap = await getDocs(query(collection(requireFirestoreDb(), 'suggestions'), limit(200)));
    return snap.docs
      .map((d) => mapSuggestionDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'suggestions');
  }
}

export async function fsUpdateSuggestionStatus(id: string, status: SuggestionStatus): Promise<void> {
  const path = `suggestions/${id}`;
  try {
    await updateDoc(doc(requireFirestoreDb(), 'suggestions', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsDeleteSuggestion(id: string): Promise<void> {
  const path = `suggestions/${id}`;
  try {
    await deleteDoc(doc(requireFirestoreDb(), 'suggestions', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Articles ---

export async function fsCreateArticle(input: {
  title: string;
  category: ArticleCategory;
  summary: string;
  content: string;
  imageUrl?: string;
  published: boolean;
}): Promise<string> {
  const actor = requireCurrentFirebaseUid();
  const id = newClientId('art');
  const path = `articles/${id}`;
  const cat = sanitizeString(input.category || '', SCHEMA_LIMITS.ARTICLE_CATEGORY_MAX);
  try {
    await setDoc(doc(requireFirestoreDb(), 'articles', id), {
      title: sanitizeString(input.title, SCHEMA_LIMITS.ARTICLE_TITLE_MAX),
      category: cat.length >= SCHEMA_LIMITS.ARTICLE_CATEGORY_MIN ? cat : 'Berita',
      summary: sanitizeString(input.summary || input.content.slice(0, 180), SCHEMA_LIMITS.ARTICLE_SUMMARY_MAX),
      content: sanitizeString(input.content, SCHEMA_LIMITS.ARTICLE_CONTENT_MAX),
      imageUrl: sanitizeString(input.imageUrl || '', SCHEMA_LIMITS.IMAGE_URL_MAX),
      authorId: actor.uid,
      authorName: actor.displayName,
      published: Boolean(input.published),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fsUpdateArticle(
  id: string,
  input: Partial<{
    title: string;
    category: ArticleCategory;
    summary: string;
    content: string;
    imageUrl: string;
    published: boolean;
  }>
): Promise<void> {
  const path = `articles/${id}`;
  try {
    const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (input.title !== undefined) patch.title = sanitizeString(input.title, SCHEMA_LIMITS.ARTICLE_TITLE_MAX);
    if (input.category !== undefined) {
      const cat = sanitizeString(input.category, SCHEMA_LIMITS.ARTICLE_CATEGORY_MAX);
      if (cat.length >= SCHEMA_LIMITS.ARTICLE_CATEGORY_MIN) patch.category = cat;
    }
    if (input.summary !== undefined) patch.summary = sanitizeString(input.summary, SCHEMA_LIMITS.ARTICLE_SUMMARY_MAX);
    if (input.content !== undefined) patch.content = sanitizeString(input.content, SCHEMA_LIMITS.ARTICLE_CONTENT_MAX);
    if (input.imageUrl !== undefined) patch.imageUrl = sanitizeString(input.imageUrl, SCHEMA_LIMITS.IMAGE_URL_MAX);
    if (input.published !== undefined) patch.published = Boolean(input.published);
    await updateDoc(doc(requireFirestoreDb(), 'articles', id), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fsDeleteArticle(id: string): Promise<void> {
  const path = `articles/${id}`;
  try {
    await deleteDoc(doc(requireFirestoreDb(), 'articles', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Predictions & Rewards ---

export async function fsFetchMyPredictions(): Promise<Prediction[]> {
  const actor = requireCurrentFirebaseUid();
  try {
    const snap = await getDocs(
      query(collection(requireFirestoreDb(), 'predictions'), where('userId', '==', actor.uid), limit(100))
    );
    return snap.docs
      .map((d) => mapPredictionDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'predictions');
  }
}

export async function fsSubmitPrediction(
  _eventId: string,
  matchId: string,
  predictedJalurId: string
): Promise<string> {
  const actor = requireCurrentFirebaseUid();
  try {
    const mSnap = await getDoc(doc(requireFirestoreDb(), 'matches', matchId));
    if (!mSnap.exists()) throw new Error('Hilir tidak ditemukan.');
    const m = mapMatchDoc(mSnap.id, mSnap.data() as Record<string, unknown>);
    if (m.isBay || m.winnerSide !== 'none' || !m.jalurKiriId || !m.jalurKananId) {
      throw new Error('Hilir sudah selesai, belum memiliki lawan, atau tidak valid untuk ditebak.');
    }
    const evSnap = await getDoc(doc(requireFirestoreDb(), 'events', m.eventId));
    if (!evSnap.exists()) throw new Error('Iven pacu tidak ditemukan.');
    const ev = mapEventDoc(evSnap.id, evSnap.data() as Record<string, unknown>);
    const predStatus = getEventPredictionStatus(ev);
    if (!predStatus.isOpen) {
      throw new Error(predStatus.label || 'Tebak pemenang untuk iven ini sudah ditutup.');
    }
    const predictedJalurName =
      predictedJalurId === m.jalurKiriId
        ? m.jalurKiriName
        : predictedJalurId === m.jalurKananId
        ? m.jalurKananName
        : '';
    if (!predictedJalurName) {
      throw new Error('Jalur pilihan tidak bertanding pada hilir ini.');
    }
    const existing = await getDocs(
      query(collection(requireFirestoreDb(), 'predictions'), where('userId', '==', actor.uid), limit(250))
    );
    const matchPred = existing.docs.find(
      (d) => (d.data() as Record<string, unknown>).matchId === matchId
    );
    if (matchPred) {
      await updateDoc(doc(requireFirestoreDb(), 'predictions', matchPred.id), {
        predictedJalurId,
        predictedJalurName,
        updatedAt: serverTimestamp(),
      });
      return matchPred.id;
    }
    const id = newClientId('prd');
    await setDoc(doc(requireFirestoreDb(), 'predictions', id), {
      userId: actor.uid,
      userName: actor.displayName,
      eventId: m.eventId,
      matchId,
      predictedJalurId,
      predictedJalurName,
      status: 'pending',
      pointsAwarded: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'predictions');
  }
}

export async function fsFetchMyRewardRedemptions(): Promise<RewardRedemption[]> {
  const actor = requireCurrentFirebaseUid();
  try {
    const snap = await getDocs(
      query(collection(requireFirestoreDb(), 'reward_redemptions'), where('userId', '==', actor.uid), limit(50))
    );
    return snap.docs
      .map((d) => mapRedemptionDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'reward_redemptions');
  }
}

export async function fsRedeemReward(rewardId: string): Promise<{ id: string; remainingPoints: number }> {
  const actor = requireCurrentFirebaseUid();
  const reward = DEFAULT_REWARD_CATALOG.find((r) => r.id === rewardId);
  if (!reward) throw new Error('Item hadiah tidak ditemukan.');
  try {
    const uSnap = await getDoc(doc(requireFirestoreDb(), 'users', actor.uid));
    if (!uSnap.exists()) throw new Error('Profil pengguna tidak ditemukan.');
    const profile = mapUserDoc(uSnap.id, uSnap.data() as Record<string, unknown>);
    if ((profile.points || 0) < reward.costPoints) {
      throw new Error(`Poin Anda belum mencukupi (${reward.costPoints} poin diperlukan).`);
    }
    const remainingPoints = (profile.points || 0) - reward.costPoints;
    const id = newClientId('rdm');
    const batch = writeBatch(requireFirestoreDb());
    batch.update(doc(requireFirestoreDb(), 'users', actor.uid), {
      points: remainingPoints,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(requireFirestoreDb(), 'reward_redemptions', id), {
      userId: actor.uid,
      userName: actor.displayName,
      rewardId: reward.id,
      rewardTitle: reward.title,
      costPoints: reward.costPoints,
      status: 'Diproses Panitia',
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return { id, remainingPoints };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'reward_redemptions');
  }
}
