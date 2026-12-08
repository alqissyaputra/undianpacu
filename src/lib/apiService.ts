import {
  EmailAuthProvider,
  linkWithCredential,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  updatePassword,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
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
  AuditLog,
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_LANDING_CONFIG,
  DEFAULT_PDF_WATERMARK_CONFIG,
  EventStatus,
  Jalur,
  JalurPhoto,
  LandingConfig,
  PacuEvent,
  PacuMatch,
  PacuRound,
  PdfWatermarkColor,
  PdfWatermarkConfig,
  PdfWatermarkLayout,
  UserProfile,
  UserRole,
} from '../types/models';
import { auth, db, handleFirestoreError, mapFirebaseAuthError, OperationType, toMillis } from './firebase';
import {
  isSafeImageUrl,
  SCHEMA_LIMITS,
  validateAnnouncementInput,
  validateEventInput,
  validateJalurInput,
  validateLandingInput,
  validateProfileInput,
} from './validation';

let localVersion = 1;
let onMutateHook: ((version?: number) => void) | null = null;

export function registerApiMutateHook(hook: ((version?: number) => void) | null): void {
  onMutateHook = hook;
}

export function notifyDataMutated(): void {
  localVersion += 1;
  if (onMutateHook) {
    onMutateHook(localVersion);
  }
}

function newDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

function normalizeHexColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.trim().toUpperCase();
  return HEX_COLOR_PATTERN.test(cleaned) ? cleaned : fallback;
}

export function normalizeLandingConfig(raw?: Partial<LandingConfig> | null): LandingConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const strOrDefault = (val: unknown, fallback: string, maxLen: number): string => {
    if (typeof val !== 'string') return fallback;
    const cleaned = val.trim().slice(0, maxLen);
    return cleaned || fallback;
  };
  const strOrEmpty = (val: unknown, maxLen: number): string => {
    if (typeof val !== 'string') return '';
    return val.trim().slice(0, maxLen);
  };

  return {
    brandTitle: strOrDefault(src.brandTitle, DEFAULT_LANDING_CONFIG.brandTitle, SCHEMA_LIMITS.LANDING_BRAND_MAX),
    heroKicker:
      src.heroKicker === ''
        ? ''
        : strOrDefault(src.heroKicker, DEFAULT_LANDING_CONFIG.heroKicker, SCHEMA_LIMITS.LANDING_KICKER_MAX),
    heroTitle: strOrDefault(src.heroTitle, DEFAULT_LANDING_CONFIG.heroTitle, SCHEMA_LIMITS.LANDING_TITLE_MAX),
    heroDescription: strOrDefault(
      src.heroDescription,
      DEFAULT_LANDING_CONFIG.heroDescription,
      SCHEMA_LIMITS.LANDING_DESC_MAX
    ),
    noticeText: strOrEmpty(src.noticeText, SCHEMA_LIMITS.LANDING_NOTICE_MAX),
    heroImageUrl:
      typeof src.heroImageUrl === 'string' && isSafeImageUrl(src.heroImageUrl)
        ? src.heroImageUrl.trim().slice(0, SCHEMA_LIMITS.IMAGE_URL_MAX)
        : '',
    heroImageAlt: strOrDefault(src.heroImageAlt, DEFAULT_LANDING_CONFIG.heroImageAlt, SCHEMA_LIMITS.LANDING_ALT_MAX),
    showPhotoOverlay:
      typeof src.showPhotoOverlay === 'boolean' ? src.showPhotoOverlay : DEFAULT_LANDING_CONFIG.showPhotoOverlay,
    heroOverlayKicker:
      src.heroOverlayKicker === ''
        ? ''
        : strOrDefault(
            src.heroOverlayKicker,
            DEFAULT_LANDING_CONFIG.heroOverlayKicker,
            SCHEMA_LIMITS.LANDING_KICKER_MAX
          ),
    heroOverlayText:
      src.heroOverlayText === ''
        ? ''
        : strOrDefault(
            src.heroOverlayText,
            DEFAULT_LANDING_CONFIG.heroOverlayText,
            SCHEMA_LIMITS.LANDING_DESC_MAX
          ),
    showFeatureCards:
      typeof src.showFeatureCards === 'boolean' ? src.showFeatureCards : DEFAULT_LANDING_CONFIG.showFeatureCards,
    card1Title: strOrDefault(src.card1Title, DEFAULT_LANDING_CONFIG.card1Title, SCHEMA_LIMITS.LANDING_CARD_TITLE_MAX),
    card1Description: strOrDefault(
      src.card1Description,
      DEFAULT_LANDING_CONFIG.card1Description,
      SCHEMA_LIMITS.LANDING_CARD_DESC_MAX
    ),
    card2Title: strOrDefault(src.card2Title, DEFAULT_LANDING_CONFIG.card2Title, SCHEMA_LIMITS.LANDING_CARD_TITLE_MAX),
    card2Description: strOrDefault(
      src.card2Description,
      DEFAULT_LANDING_CONFIG.card2Description,
      SCHEMA_LIMITS.LANDING_CARD_DESC_MAX
    ),
    card3Title: strOrDefault(src.card3Title, DEFAULT_LANDING_CONFIG.card3Title, SCHEMA_LIMITS.LANDING_CARD_TITLE_MAX),
    card3Description: strOrDefault(
      src.card3Description,
      DEFAULT_LANDING_CONFIG.card3Description,
      SCHEMA_LIMITS.LANDING_CARD_DESC_MAX
    ),
    footerLeftText: strOrDefault(
      src.footerLeftText,
      DEFAULT_LANDING_CONFIG.footerLeftText,
      SCHEMA_LIMITS.LANDING_FOOTER_MAX
    ),
    footerRightText: strOrDefault(
      src.footerRightText,
      DEFAULT_LANDING_CONFIG.footerRightText,
      SCHEMA_LIMITS.LANDING_FOOTER_MAX
    ),
    updatedAt: toMillis(src.updatedAt),
  };
}

export function normalizePdfWatermarkConfig(raw?: Partial<PdfWatermarkConfig> | null): PdfWatermarkConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const validColors: PdfWatermarkColor[] = ['red', 'amber', 'slate', 'black'];
  const validLayouts: PdfWatermarkLayout[] = ['diagonal', 'tiled'];

  const color = validColors.includes(src.color as PdfWatermarkColor)
    ? (src.color as PdfWatermarkColor)
    : DEFAULT_PDF_WATERMARK_CONFIG.color;
  const layout = validLayouts.includes(src.layout as PdfWatermarkLayout)
    ? (src.layout as PdfWatermarkLayout)
    : DEFAULT_PDF_WATERMARK_CONFIG.layout;

  const opacityRaw = Number(src.opacity);
  const opacity = Number.isFinite(opacityRaw)
    ? Math.min(SCHEMA_LIMITS.WATERMARK_OPACITY_MAX, Math.max(SCHEMA_LIMITS.WATERMARK_OPACITY_MIN, opacityRaw))
    : DEFAULT_PDF_WATERMARK_CONFIG.opacity;

  const angleRaw = Number(src.angle);
  const angle = Number.isFinite(angleRaw)
    ? Math.min(SCHEMA_LIMITS.WATERMARK_ANGLE_MAX, Math.max(SCHEMA_LIMITS.WATERMARK_ANGLE_MIN, Math.round(angleRaw)))
    : DEFAULT_PDF_WATERMARK_CONFIG.angle;

  const fontRaw = Number(src.fontSize);
  const fontSize = Number.isFinite(fontRaw)
    ? Math.min(SCHEMA_LIMITS.WATERMARK_FONT_MAX, Math.max(SCHEMA_LIMITS.WATERMARK_FONT_MIN, Math.round(fontRaw)))
    : DEFAULT_PDF_WATERMARK_CONFIG.fontSize;

  const text =
    typeof src.text === 'string' && src.text.trim()
      ? src.text.trim().slice(0, SCHEMA_LIMITS.WATERMARK_TEXT_MAX)
      : DEFAULT_PDF_WATERMARK_CONFIG.text;
  const subtext =
    typeof src.subtext === 'string'
      ? src.subtext.trim().slice(0, SCHEMA_LIMITS.WATERMARK_SUBTEXT_MAX)
      : DEFAULT_PDF_WATERMARK_CONFIG.subtext;

  const kopHeaderLine =
    typeof src.kopHeaderLine === 'string'
      ? src.kopHeaderLine.trim().slice(0, SCHEMA_LIMITS.KOP_HEADER_MAX)
      : DEFAULT_PDF_WATERMARK_CONFIG.kopHeaderLine;
  const kopTitle =
    typeof src.kopTitle === 'string'
      ? src.kopTitle.trim().slice(0, SCHEMA_LIMITS.KOP_TITLE_MAX)
      : DEFAULT_PDF_WATERMARK_CONFIG.kopTitle;
  const kopSubLine =
    typeof src.kopSubLine === 'string'
      ? src.kopSubLine.trim().slice(0, SCHEMA_LIMITS.KOP_SUBLINE_MAX)
      : DEFAULT_PDF_WATERMARK_CONFIG.kopSubLine;

  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_PDF_WATERMARK_CONFIG.enabled,
    text,
    subtext,
    color,
    opacity,
    angle,
    fontSize,
    layout,
    kopHeaderLine,
    kopTitle,
    kopSubLine,
    exportPrimaryColor: normalizeHexColor(
      src.exportPrimaryColor,
      DEFAULT_PDF_WATERMARK_CONFIG.exportPrimaryColor
    ),
    exportAccentColor: normalizeHexColor(
      src.exportAccentColor,
      DEFAULT_PDF_WATERMARK_CONFIG.exportAccentColor
    ),
    updatedAt: toMillis(src.updatedAt),
  };
}

function mapUserDoc(id: string, data: Record<string, unknown>): UserProfile {
  return {
    uid: typeof data.uid === 'string' ? data.uid : id,
    displayName: typeof data.displayName === 'string' ? data.displayName : 'Pengguna',
    email: typeof data.email === 'string' ? data.email : '',
    photoURL: typeof data.photoURL === 'string' ? data.photoURL : '',
    department: typeof data.department === 'string' ? data.department : '',
    phone: typeof data.phone === 'string' ? data.phone : '',
    role: data.role === 'admin' ? 'admin' : 'user',
    status: data.status === 'suspended' ? 'suspended' : 'active',
    approvalStatus:
      data.approvalStatus === 'approved' || data.approvalStatus === 'rejected'
        ? data.approvalStatus
        : 'pending',
    passwordResetRequestedAt:
      typeof data.passwordResetRequestedAt === 'number' ? data.passwordResetRequestedAt : null,
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

function mapJalurDoc(id: string, data: Record<string, unknown>): Jalur {
  return {
    id,
    namaJalur: typeof data.namaJalur === 'string' ? data.namaJalur : '',
    desaAsal: typeof data.desaAsal === 'string' ? data.desaAsal : '',
    kecamatanAsal: typeof data.kecamatanAsal === 'string' ? data.kecamatanAsal : '',
    kabupatenAsal: typeof data.kabupatenAsal === 'string' ? data.kabupatenAsal : '',
    alamatSingkat: typeof data.alamatSingkat === 'string' ? data.alamatSingkat : '',
    fotoUrl: typeof data.fotoUrl === 'string' ? data.fotoUrl : '',
    totalPoints: Number(data.totalPoints) || 0,
    totalWins: Number(data.totalWins) || 0,
    totalEvents: Number(data.totalEvents) || 0,
    createdBy: typeof data.createdBy === 'string' ? data.createdBy : '',
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

function mapJalurPhotoDoc(id: string, data: Record<string, unknown>): JalurPhoto {
  return {
    id,
    jalurId: typeof data.jalurId === 'string' ? data.jalurId : '',
    imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : '',
    caption: typeof data.caption === 'string' ? data.caption : '',
    uploadedBy: typeof data.uploadedBy === 'string' ? data.uploadedBy : '',
    createdAt: toMillis(data.createdAt),
  };
}

function mapEventDoc(id: string, data: Record<string, unknown>): PacuEvent {
  const tanggalMulai = typeof data.tanggalMulai === 'string' ? data.tanggalMulai : '';
  return {
    id,
    namaIven: typeof data.namaIven === 'string' ? data.namaIven : '',
    lokasi: typeof data.lokasi === 'string' ? data.lokasi : '',
    tanggalMulai,
    tanggalSelesai:
      typeof data.tanggalSelesai === 'string' ? data.tanggalSelesai : tanggalMulai,
    fotoUrl: typeof data.fotoUrl === 'string' ? data.fotoUrl : '',
    winPoints: Number(data.winPoints) || 10,
    status:
      data.status === 'Berlangsung' || data.status === 'Selesai'
        ? data.status
        : 'Akan Datang',
    currentRound: Number(data.currentRound) || 1,
    participantIds: Array.isArray(data.participantIds)
      ? data.participantIds.filter((item): item is string => typeof item === 'string')
      : [],
    championJalurId: typeof data.championJalurId === 'string' ? data.championJalurId : '',
    championJalurName: typeof data.championJalurName === 'string' ? data.championJalurName : '',
    createdBy: typeof data.createdBy === 'string' ? data.createdBy : '',
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

function mapRoundDoc(id: string, data: Record<string, unknown>): PacuRound {
  return {
    id,
    eventId: typeof data.eventId === 'string' ? data.eventId : '',
    dayNumber: Number(data.dayNumber) >= 1 ? Number(data.dayNumber) : 1,
    roundNumber: Number(data.roundNumber) || 1,
    roundName: typeof data.roundName === 'string' ? data.roundName : 'Putaran',
    targetJalurCount:
      typeof data.targetJalurCount === 'number' ? data.targetJalurCount : undefined,
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

function mapMatchDoc(id: string, data: Record<string, unknown>): PacuMatch {
  const winnerSide =
    data.winnerSide === 'kiri' ||
    data.winnerSide === 'kanan' ||
    data.winnerSide === 'bay'
      ? data.winnerSide
      : 'none';
  const isBay = Boolean(data.isBay);
  return {
    id,
    eventId: typeof data.eventId === 'string' ? data.eventId : '',
    roundId: typeof data.roundId === 'string' ? data.roundId : '',
    roundNumber: Number(data.roundNumber) || 1,
    matchOrder: Number(data.matchOrder) || 1,
    jalurKiriId: typeof data.jalurKiriId === 'string' ? data.jalurKiriId : '',
    jalurKiriName: typeof data.jalurKiriName === 'string' ? data.jalurKiriName : '',
    jalurKiriAsal: typeof data.jalurKiriAsal === 'string' ? data.jalurKiriAsal : '',
    jalurKananId: typeof data.jalurKananId === 'string' ? data.jalurKananId : '',
    jalurKananName: typeof data.jalurKananName === 'string' ? data.jalurKananName : '',
    jalurKananAsal: typeof data.jalurKananAsal === 'string' ? data.jalurKananAsal : '',
    isBay,
    isRacing: Boolean(data.isRacing) && winnerSide === 'none' && !isBay,
    winnerSide,
    winnerJalurId: typeof data.winnerJalurId === 'string' ? data.winnerJalurId : '',
    winnerJalurName: typeof data.winnerJalurName === 'string' ? data.winnerJalurName : '',
    keterangan: typeof data.keterangan === 'string' ? data.keterangan : '',
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

function mapAnnouncementDoc(id: string, data: Record<string, unknown>): Announcement {
  const validCats: AnnouncementCategory[] = ['Umum', 'Keamanan', 'Pemeliharaan', 'Kebijakan'];
  const cat = validCats.includes(data.category as AnnouncementCategory)
    ? (data.category as AnnouncementCategory)
    : 'Umum';
  return {
    id,
    title: typeof data.title === 'string' ? data.title : '',
    content: typeof data.content === 'string' ? data.content : '',
    category: cat,
    authorId: typeof data.authorId === 'string' ? data.authorId : '',
    authorName: typeof data.authorName === 'string' ? data.authorName : 'Administrator',
    published: Boolean(data.published),
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

function mapAuditLogDoc(id: string, data: Record<string, unknown>): AuditLog {
  return {
    id,
    actorId: typeof data.actorId === 'string' ? data.actorId : '',
    actorName: typeof data.actorName === 'string' ? data.actorName : 'Administrator',
    action: typeof data.action === 'string' ? data.action : '',
    targetId: typeof data.targetId === 'string' ? data.targetId : '',
    targetLabel: typeof data.targetLabel === 'string' ? data.targetLabel : '',
    details: typeof data.details === 'string' ? data.details : '',
    createdAt: toMillis(data.createdAt),
  };
}

function formatJalurAsal(j: Pick<Jalur, 'desaAsal' | 'kecamatanAsal' | 'kabupatenAsal'>): string {
  return [j.desaAsal, j.kecamatanAsal, j.kabupatenAsal].filter(Boolean).join(', ');
}

function requireCurrentUid(): string {
  const u = auth.currentUser;
  if (!u) {
    throw new Error('Sesi login diperlukan.');
  }
  return u.uid;
}

async function appendAuditLog(
  action: string,
  targetId: string,
  targetLabel: string,
  details: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const logId = newDocId('log');
  const actorName = cleanStr(user.displayName || user.email || 'Administrator', SCHEMA_LIMITS.DISPLAY_NAME_MAX) || 'Administrator';
  try {
    await setDoc(doc(db, 'audit_logs', logId), {
      actorId: user.uid,
      actorName,
      action: cleanStr(action, SCHEMA_LIMITS.AUDIT_ACTION_MAX) || 'Aktivitas Admin',
      targetId: cleanStr(targetId, 128) || logId,
      targetLabel: cleanStr(targetLabel, SCHEMA_LIMITS.AUDIT_TARGET_LABEL_MAX) || targetId,
      details: cleanStr(details, SCHEMA_LIMITS.AUDIT_DETAILS_MAX) || action,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Audit log write skipped:', err);
  }
}

// --- Public & Auth Helpers ---

export interface AdminStatusResponse {
  adminEmail: string;
  needsBootstrap: boolean;
  envOverrideActive: boolean;
}

export async function fetchPublicLandingConfig(): Promise<{
  version: number;
  landingConfig: LandingConfig;
}> {
  try {
    const snap = await getDoc(doc(db, 'app_settings', 'landing'));
    if (!snap.exists()) {
      return { version: localVersion, landingConfig: DEFAULT_LANDING_CONFIG };
    }
    const data = snap.data() as { payload?: Partial<LandingConfig>; updatedAt?: unknown };
    return {
      version: localVersion,
      landingConfig: normalizeLandingConfig({
        ...(data.payload || {}),
        updatedAt: toMillis(data.updatedAt),
      }),
    };
  } catch {
    return { version: localVersion, landingConfig: DEFAULT_LANDING_CONFIG };
  }
}

export async function fetchAdminAuthStatus(): Promise<AdminStatusResponse> {
  return {
    adminEmail: BOOTSTRAPPED_ADMIN_EMAIL,
    needsBootstrap: false,
    envOverrideActive: false,
  };
}

export async function updateOwnProfile(input: {
  displayName: string;
  department: string;
  phone: string;
}): Promise<{ user: UserProfile; version: number }> {
  const uid = requireCurrentUid();
  const validationErr = validateProfileInput(input);
  if (validationErr) {
    throw new Error(validationErr);
  }
  const ref = doc(db, 'users', uid);
  try {
    await updateDoc(ref, {
      displayName: cleanStr(input.displayName, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
      department: cleanStr(input.department, SCHEMA_LIMITS.DEPARTMENT_MAX),
      phone: cleanStr(input.phone, SCHEMA_LIMITS.PHONE_MAX),
      updatedAt: serverTimestamp(),
    });
    const updatedSnap = await getDoc(ref);
    if (!updatedSnap.exists()) {
      throw new Error('Profil pengguna tidak ditemukan.');
    }
    notifyDataMutated();
    return {
      user: mapUserDoc(updatedSnap.id, updatedSnap.data() as Record<string, unknown>),
      version: localVersion,
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes('Profil pengguna')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function changeOwnPassword(
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean; version: number }> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Sesi login diperlukan.');
  }
  if (!newPassword || newPassword.length < 6 || newPassword.length > 128) {
    throw new Error('Kata sandi baru minimal 6 karakter.');
  }

  const hasPassword = user.providerData.some((p) => p.providerId === 'password');
  try {
    if (hasPassword) {
      if (!currentPassword) {
        throw new Error('Masukkan kata sandi saat ini terlebih dahulu.');
      }
      const cred = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, cred);
      await updatePassword(user, newPassword);
    } else {
      const cred = EmailAuthProvider.credential(user.email, newPassword);
      await linkWithCredential(user, cred);
    }
    notifyDataMutated();
    return { ok: true, version: localVersion };
  } catch (err) {
    if (err instanceof Error && err.message.includes('Kata sandi')) throw err;
    throw new Error(mapFirebaseAuthError(err));
  }
}

export async function requestUserPasswordReset(
  email: string
): Promise<{ ok: boolean; message: string }> {
  const cleanEmail = cleanStr(email, SCHEMA_LIMITS.EMAIL_MAX).toLowerCase();
  if (!cleanEmail || !SCHEMA_LIMITS.EMAIL_PATTERN.test(cleanEmail)) {
    throw new Error('Masukkan alamat email yang valid.');
  }
  try {
    await sendPasswordResetEmail(auth, cleanEmail);
    return {
      ok: true,
      message:
        'Tautan reset kata sandi telah dikirim ke email Anda. Periksa kotak masuk atau folder Spam untuk mengatur ulang kata sandi.',
    };
  } catch (err) {
    throw new Error(mapFirebaseAuthError(err));
  }
}

// --- Portal Read Endpoints ---

export interface PortalDataResponse {
  version: number;
  events: PacuEvent[];
  jalur: Jalur[];
  jalurPhotos: JalurPhoto[];
  announcements: Announcement[];
}

export async function fetchPortalData(): Promise<PortalDataResponse> {
  requireCurrentUid();
  try {
    const [eventsSnap, jalurSnap, photosSnap, annSnap] = await Promise.all([
      getDocs(query(collection(db, 'events'), limit(300))),
      getDocs(query(collection(db, 'jalur'), limit(500))),
      getDocs(query(collection(db, 'jalur_photos'), limit(500))),
      getDocs(query(collection(db, 'announcements'), where('published', '==', true), limit(100))),
    ]);

    const events = eventsSnap.docs
      .map((d) => mapEventDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    const jalur = jalurSnap.docs
      .map((d) => mapJalurDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => {
        if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
        if (b.totalWins !== a.totalWins) return b.totalWins - a.totalWins;
        return a.namaJalur.localeCompare(b.namaJalur, 'id');
      });

    const jalurPhotos = photosSnap.docs
      .map((d) => mapJalurPhotoDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    const announcements = annSnap.docs
      .map((d) => mapAnnouncementDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    return {
      version: localVersion,
      events,
      jalur,
      jalurPhotos,
      announcements,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'portal-data');
  }
}

export async function fetchPdfWatermarkConfig(): Promise<{
  version: number;
  pdfWatermarkConfig: PdfWatermarkConfig;
}> {
  requireCurrentUid();
  try {
    const snap = await getDoc(doc(db, 'app_settings', 'watermark'));
    if (!snap.exists()) {
      return { version: localVersion, pdfWatermarkConfig: DEFAULT_PDF_WATERMARK_CONFIG };
    }
    const data = snap.data() as { payload?: Partial<PdfWatermarkConfig>; updatedAt?: unknown };
    return {
      version: localVersion,
      pdfWatermarkConfig: normalizePdfWatermarkConfig({
        ...(data.payload || {}),
        updatedAt: toMillis(data.updatedAt),
      }),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'app_settings/watermark');
  }
}

export async function fetchEventDraw(eventId: string): Promise<{
  version: number;
  rounds: PacuRound[];
  matches: PacuMatch[];
  pdfWatermarkConfig: PdfWatermarkConfig;
}> {
  requireCurrentUid();
  try {
    const [roundsSnap, matchesSnap, wmRes] = await Promise.all([
      getDocs(query(collection(db, 'rounds'), where('eventId', '==', eventId), limit(100))),
      getDocs(query(collection(db, 'matches'), where('eventId', '==', eventId), limit(500))),
      fetchPdfWatermarkConfig().catch(() => ({
        version: localVersion,
        pdfWatermarkConfig: DEFAULT_PDF_WATERMARK_CONFIG,
      })),
    ]);

    const rounds = roundsSnap.docs
      .map((d) => mapRoundDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => a.roundNumber - b.roundNumber);

    const matches = matchesSnap.docs
      .map((d) => mapMatchDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => {
        if (a.roundNumber !== b.roundNumber) return a.roundNumber - b.roundNumber;
        return a.matchOrder - b.matchOrder;
      });

    return {
      version: localVersion,
      rounds,
      matches,
      pdfWatermarkConfig: wmRes.pdfWatermarkConfig,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `events/${eventId}/draw`);
  }
}

export async function fetchJalurMatches(
  jalurId: string
): Promise<{ version: number; matches: PacuMatch[] }> {
  requireCurrentUid();
  try {
    const [kiriSnap, kananSnap] = await Promise.all([
      getDocs(query(collection(db, 'matches'), where('jalurKiriId', '==', jalurId), limit(300))),
      getDocs(query(collection(db, 'matches'), where('jalurKananId', '==', jalurId), limit(300))),
    ]);

    const merged = new Map<string, PacuMatch>();
    for (const d of [...kiriSnap.docs, ...kananSnap.docs]) {
      merged.set(d.id, mapMatchDoc(d.id, d.data() as Record<string, unknown>));
    }

    const matches = Array.from(merged.values()).sort(
      (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
    );
    return { version: localVersion, matches };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `matches?jalur=${jalurId}`);
  }
}

export interface HeadToHeadMatchRecord extends PacuMatch {
  eventName: string;
  eventStatus: EventStatus;
  eventLokasi: string;
  eventTanggal: string;
  winPoints: number;
  dayNumber: number;
  roundName: string;
}

export interface HeadToHeadResponse {
  version: number;
  jalurA: Jalur;
  jalurB: Jalur;
  summary: {
    totalMeetings: number;
    aWins: number;
    bWins: number;
    pendingCount: number;
  };
  matches: HeadToHeadMatchRecord[];
}

export async function fetchHeadToHead(
  jalurAId: string,
  jalurBId: string
): Promise<HeadToHeadResponse> {
  requireCurrentUid();
  if (!jalurAId || !jalurBId || jalurAId === jalurBId) {
    throw new Error('Pilih dua jalur yang berbeda untuk melihat Head to Head.');
  }

  try {
    const [jalurASnap, jalurBSnap, kiriSnap, kananSnap, eventsSnap, roundsSnap] = await Promise.all([
      getDoc(doc(db, 'jalur', jalurAId)),
      getDoc(doc(db, 'jalur', jalurBId)),
      getDocs(query(collection(db, 'matches'), where('jalurKiriId', '==', jalurAId), limit(300))),
      getDocs(query(collection(db, 'matches'), where('jalurKananId', '==', jalurAId), limit(300))),
      getDocs(query(collection(db, 'events'), limit(300))),
      getDocs(query(collection(db, 'rounds'), limit(500))),
    ]);

    if (!jalurASnap.exists() || !jalurBSnap.exists()) {
      throw new Error('Data jalur tidak ditemukan.');
    }

    const jalurA = mapJalurDoc(jalurASnap.id, jalurASnap.data() as Record<string, unknown>);
    const jalurB = mapJalurDoc(jalurBSnap.id, jalurBSnap.data() as Record<string, unknown>);

    const eventsMap = new Map<string, PacuEvent>();
    for (const d of eventsSnap.docs) {
      eventsMap.set(d.id, mapEventDoc(d.id, d.data() as Record<string, unknown>));
    }

    const roundsMap = new Map<string, PacuRound>();
    for (const d of roundsSnap.docs) {
      roundsMap.set(d.id, mapRoundDoc(d.id, d.data() as Record<string, unknown>));
    }

    const pairMap = new Map<string, PacuMatch>();
    for (const d of [...kiriSnap.docs, ...kananSnap.docs]) {
      const m = mapMatchDoc(d.id, d.data() as Record<string, unknown>);
      if (m.isBay) continue;
      const isPair =
        (m.jalurKiriId === jalurAId && m.jalurKananId === jalurBId) ||
        (m.jalurKiriId === jalurBId && m.jalurKananId === jalurAId);
      if (isPair) {
        pairMap.set(m.id, m);
      }
    }

    let aWins = 0;
    let bWins = 0;
    let pendingCount = 0;

    const records: HeadToHeadMatchRecord[] = Array.from(pairMap.values())
      .map((m) => {
        if (m.winnerJalurId === jalurAId) aWins += 1;
        else if (m.winnerJalurId === jalurBId) bWins += 1;
        else pendingCount += 1;

        const ev = eventsMap.get(m.eventId);
        const rnd = roundsMap.get(m.roundId);
        return {
          ...m,
          eventName: ev?.namaIven || 'Iven Pacu',
          eventStatus: ev?.status || 'Akan Datang',
          eventLokasi: ev?.lokasi || '',
          eventTanggal: ev?.tanggalMulai || '',
          winPoints: ev?.winPoints || 0,
          dayNumber: rnd?.dayNumber || 1,
          roundName: rnd?.roundName || `Putaran ke-${m.roundNumber}`,
        };
      })
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    return {
      version: localVersion,
      jalurA,
      jalurB,
      summary: {
        totalMeetings: records.length,
        aWins,
        bWins,
        pendingCount,
      },
      matches: records,
    };
  } catch (err) {
    if (err instanceof Error && (err.message.includes('Pilih dua jalur') || err.message.includes('Data jalur'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.LIST, 'head-to-head');
  }
}

// --- Admin Read & Management ---

export interface AdminOverviewResponse {
  version: number;
  users: UserProfile[];
  events: PacuEvent[];
  jalur: Jalur[];
  jalurPhotos: JalurPhoto[];
  announcements: Announcement[];
  auditLogs: AuditLog[];
  landingConfig: LandingConfig;
  pdfWatermarkConfig: PdfWatermarkConfig;
}

export async function fetchAdminOverview(): Promise<AdminOverviewResponse> {
  requireCurrentUid();
  try {
    const [
      usersSnap,
      eventsSnap,
      jalurSnap,
      photosSnap,
      annSnap,
      logsSnap,
      landingSnap,
      wmSnap,
    ] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(500))),
      getDocs(query(collection(db, 'events'), limit(300))),
      getDocs(query(collection(db, 'jalur'), limit(500))),
      getDocs(query(collection(db, 'jalur_photos'), limit(500))),
      getDocs(query(collection(db, 'announcements'), limit(200))),
      getDocs(query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(200))),
      getDoc(doc(db, 'app_settings', 'landing')),
      getDoc(doc(db, 'app_settings', 'watermark')),
    ]);

    const users = usersSnap.docs
      .map((d) => mapUserDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    const events = eventsSnap.docs
      .map((d) => mapEventDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    const jalur = jalurSnap.docs
      .map((d) => mapJalurDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => {
        if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
        if (b.totalWins !== a.totalWins) return b.totalWins - a.totalWins;
        return a.namaJalur.localeCompare(b.namaJalur, 'id');
      });

    const jalurPhotos = photosSnap.docs
      .map((d) => mapJalurPhotoDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    const announcements = annSnap.docs
      .map((d) => mapAnnouncementDoc(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    const auditLogs = logsSnap.docs.map((d) =>
      mapAuditLogDoc(d.id, d.data() as Record<string, unknown>)
    );

    const landingData = landingSnap.exists()
      ? (landingSnap.data() as { payload?: Partial<LandingConfig>; updatedAt?: unknown })
      : null;
    const wmData = wmSnap.exists()
      ? (wmSnap.data() as { payload?: Partial<PdfWatermarkConfig>; updatedAt?: unknown })
      : null;

    return {
      version: localVersion,
      users,
      events,
      jalur,
      jalurPhotos,
      announcements,
      auditLogs,
      landingConfig: landingData
        ? normalizeLandingConfig({
            ...(landingData.payload || {}),
            updatedAt: toMillis(landingData.updatedAt),
          })
        : DEFAULT_LANDING_CONFIG,
      pdfWatermarkConfig: wmData
        ? normalizePdfWatermarkConfig({
            ...(wmData.payload || {}),
            updatedAt: toMillis(wmData.updatedAt),
          })
        : DEFAULT_PDF_WATERMARK_CONFIG,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admin-overview');
  }
}

export async function updateAdminPdfWatermarkConfig(
  input: Omit<PdfWatermarkConfig, 'updatedAt'>
): Promise<{ ok: boolean; pdfWatermarkConfig: PdfWatermarkConfig; version: number }> {
  requireCurrentUid();
  const normalized = normalizePdfWatermarkConfig({ ...input, updatedAt: Date.now() });
  const { updatedAt: _u, ...payload } = normalized;
  try {
    await setDoc(doc(db, 'app_settings', 'watermark'), {
      settingKey: 'watermark',
      payload,
      updatedAt: serverTimestamp(),
    });
    await appendAuditLog(
      'Perbarui Pengaturan Export & Watermark PDF',
      'watermark',
      normalized.text || 'Watermark & Kop PDF',
      `Kop, tema (${normalized.exportPrimaryColor}), dan watermark ${normalized.enabled ? 'Aktif' : 'Nonaktif'} disimpan.`
    );
    notifyDataMutated();
    return { ok: true, pdfWatermarkConfig: normalized, version: localVersion };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'app_settings/watermark');
  }
}

export async function resetAdminPdfWatermarkConfig(): Promise<{
  ok: boolean;
  pdfWatermarkConfig: PdfWatermarkConfig;
  version: number;
}> {
  requireCurrentUid();
  const { updatedAt: _u, ...payload } = DEFAULT_PDF_WATERMARK_CONFIG;
  try {
    await setDoc(doc(db, 'app_settings', 'watermark'), {
      settingKey: 'watermark',
      payload,
      updatedAt: serverTimestamp(),
    });
    await appendAuditLog(
      'Reset Watermark & Kop PDF',
      'watermark',
      'Watermark & Kop PDF Default',
      'Pengaturan export PDF dikembalikan ke standar.'
    );
    notifyDataMutated();
    return {
      ok: true,
      pdfWatermarkConfig: { ...DEFAULT_PDF_WATERMARK_CONFIG, updatedAt: Date.now() },
      version: localVersion,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'app_settings/watermark');
  }
}

export async function updateAdminLandingConfig(
  input: Omit<LandingConfig, 'updatedAt'>
): Promise<{ ok: boolean; landingConfig: LandingConfig; version: number }> {
  requireCurrentUid();
  const errMsg = validateLandingInput(input);
  if (errMsg) throw new Error(errMsg);
  const normalized = normalizeLandingConfig({ ...input, updatedAt: Date.now() });
  const { updatedAt: _u, ...payload } = normalized;
  try {
    await setDoc(doc(db, 'app_settings', 'landing'), {
      settingKey: 'landing',
      payload,
      updatedAt: serverTimestamp(),
    });
    await appendAuditLog(
      'Perbarui Tampilan Halaman Login',
      'landing',
      normalized.brandTitle,
      `Teks, foto sampul, atau kartu informasi portal depan diperbarui.`
    );
    notifyDataMutated();
    return { ok: true, landingConfig: normalized, version: localVersion };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'app_settings/landing');
  }
}

export async function resetAdminLandingConfig(): Promise<{
  ok: boolean;
  landingConfig: LandingConfig;
  version: number;
}> {
  requireCurrentUid();
  const { updatedAt: _u, ...payload } = DEFAULT_LANDING_CONFIG;
  try {
    await setDoc(doc(db, 'app_settings', 'landing'), {
      settingKey: 'landing',
      payload,
      updatedAt: serverTimestamp(),
    });
    await appendAuditLog(
      'Reset Tampilan Halaman Login',
      'landing',
      'Tampilan Default',
      'Tampilan halaman login dikembalikan ke pengaturan awal.'
    );
    notifyDataMutated();
    return {
      ok: true,
      landingConfig: { ...DEFAULT_LANDING_CONFIG, updatedAt: Date.now() },
      version: localVersion,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'app_settings/landing');
  }
}

export async function adminSetUserApproval(
  targetUid: string,
  approvalStatus: ApprovalStatus
): Promise<void> {
  requireCurrentUid();
  try {
    const userRef = doc(db, 'users', targetUid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) throw new Error('Pengguna tidak ditemukan.');
    const target = mapUserDoc(snap.id, snap.data() as Record<string, unknown>);
    await updateDoc(userRef, {
      approvalStatus,
      updatedAt: serverTimestamp(),
    });
    await appendAuditLog(
      approvalStatus === 'approved' ? 'ACC Login Pengguna' : 'Tolak Login Pengguna',
      targetUid,
      target.email,
      `Status ACC diubah menjadi ${approvalStatus}.`
    );
    notifyDataMutated();
  } catch (err) {
    if (err instanceof Error && err.message.includes('Pengguna tidak')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminToggleUserRole(targetUid: string, role: UserRole): Promise<void> {
  const actorUid = requireCurrentUid();
  if (targetUid === actorUid) {
    throw new Error('Anda tidak dapat mengubah peran akun Anda sendiri.');
  }
  try {
    const userRef = doc(db, 'users', targetUid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) throw new Error('Pengguna tidak ditemukan.');
    const target = mapUserDoc(snap.id, snap.data() as Record<string, unknown>);
    if (target.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
      throw new Error('Akun Administrator utama tidak dapat diturunkan.');
    }

    const batch = writeBatch(db);
    batch.update(userRef, {
      role,
      ...(role === 'admin' ? { approvalStatus: 'approved', status: 'active' } : {}),
      updatedAt: serverTimestamp(),
    });

    const adminRef = doc(db, 'admins', targetUid);
    if (role === 'admin') {
      batch.set(adminRef, {
        uid: targetUid,
        email: target.email,
        grantedBy: actorUid,
        createdAt: serverTimestamp(),
      });
    } else {
      batch.delete(adminRef);
    }

    await batch.commit();
    await appendAuditLog(
      role === 'admin' ? 'Promosikan Admin' : 'Turunkan ke Pengguna',
      targetUid,
      target.email,
      `Peran akun diubah menjadi ${role}.`
    );
    notifyDataMutated();
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('tidak dapat') || err.message.includes('tidak ditemukan'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `users/${targetUid}`);
  }
}

export async function adminToggleUserStatus(
  targetUid: string,
  status: AccountStatus
): Promise<void> {
  const actorUid = requireCurrentUid();
  if (targetUid === actorUid) {
    throw new Error('Anda tidak dapat menangguhkan akun Anda sendiri.');
  }
  try {
    const userRef = doc(db, 'users', targetUid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) throw new Error('Pengguna tidak ditemukan.');
    const target = mapUserDoc(snap.id, snap.data() as Record<string, unknown>);
    await updateDoc(userRef, {
      status,
      updatedAt: serverTimestamp(),
    });
    await appendAuditLog(
      status === 'suspended' ? 'Tangguhkan Akun' : 'Aktifkan Akun',
      targetUid,
      target.email,
      `Status akun diubah menjadi ${status}.`
    );
    notifyDataMutated();
  } catch (err) {
    if (err instanceof Error && err.message.includes('tidak')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminUpdateUserDepartment(
  targetUid: string,
  department: string
): Promise<void> {
  requireCurrentUid();
  const cleaned = cleanStr(department, SCHEMA_LIMITS.DEPARTMENT_MAX);
  try {
    const userRef = doc(db, 'users', targetUid);
    await updateDoc(userRef, {
      department: cleaned,
      updatedAt: serverTimestamp(),
    });
    notifyDataMutated();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminResetUserPassword(
  targetUid: string,
  _newPassword: string
): Promise<void> {
  requireCurrentUid();
  try {
    const userRef = doc(db, 'users', targetUid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) throw new Error('Pengguna tidak ditemukan.');
    const target = mapUserDoc(snap.id, snap.data() as Record<string, unknown>);
    await sendPasswordResetEmail(auth, target.email);
    await updateDoc(userRef, {
      passwordResetRequestedAt: null,
      updatedAt: serverTimestamp(),
    });
    await appendAuditLog(
      'Kirim Tautan Reset Sandi',
      targetUid,
      target.email,
      `Tautan reset kata sandi dikirim ke email ${target.email}.`
    );
    notifyDataMutated();
  } catch (err) {
    if (err instanceof Error && err.message.includes('Pengguna')) throw err;
    throw new Error(mapFirebaseAuthError(err));
  }
}

// --- Jalur & Photos ---

export interface ParsedJalurDraft {
  namaJalur: string;
  desaAsal: string;
  kecamatanAsal: string;
  kabupatenAsal: string;
  alamatSingkat?: string;
}

function parseJalurTextDeterministic(
  rawText: string,
  defaultKabupaten = ''
): ParsedJalurDraft[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\d+[.)\-\s]+/, '').trim())
    .filter((line) => line.length >= 3);

  const fallbackKab = cleanStr(defaultKabupaten, SCHEMA_LIMITS.KABUPATEN_MAX) || 'Kuantan Singingi';
  const items: ParsedJalurDraft[] = [];

  for (const line of lines.slice(0, 120)) {
    const dashSplit = line.split(/\s+[-–—]\s+/);
    const namaRaw = dashSplit[0]?.trim() || '';
    const rest = dashSplit.slice(1).join(', ').trim();
    const commaParts = (rest || line)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const namaJalur = cleanStr(
      dashSplit.length > 1 ? namaRaw : commaParts[0] || line,
      SCHEMA_LIMITS.JALUR_NAME_MAX
    );
    const areaParts = dashSplit.length > 1 ? commaParts : commaParts.slice(1);

    const cleanPrefix = (val: string, re: RegExp) => val.replace(re, '').trim();

    let desa = cleanPrefix(areaParts[0] || '', /^(desa|kel\.?|kelurahan)\s+/i);
    let kec = cleanPrefix(areaParts[1] || '', /^(kec\.?|kecamatan)\s+/i);
    let kab = cleanPrefix(areaParts[2] || '', /^(kab\.?|kabupaten)\s+/i);

    if (!desa) desa = '-';
    if (!kec) kec = '-';
    if (!kab) kab = fallbackKab;

    if (namaJalur.length >= 2) {
      items.push({
        namaJalur,
        desaAsal: cleanStr(desa.length >= 2 ? desa : `${desa} `, SCHEMA_LIMITS.DESA_MAX) || 'Desa',
        kecamatanAsal:
          cleanStr(kec.length >= 2 ? kec : `${kec} `, SCHEMA_LIMITS.KECAMATAN_MAX) || 'Kecamatan',
        kabupatenAsal: cleanStr(kab, SCHEMA_LIMITS.KABUPATEN_MAX) || fallbackKab,
        alamatSingkat: cleanStr(
          [desa, kec].filter((x) => x && x !== '-').join(', '),
          SCHEMA_LIMITS.ALAMAT_SINGKAT_MAX
        ),
      });
    }
  }
  return items;
}

export async function aiParseJalurText(
  rawText: string,
  defaultKabupaten?: string
): Promise<{ items: ParsedJalurDraft[] }> {
  const canTryServerApi =
    typeof window !== 'undefined' &&
    !window.location.hostname.endsWith('.github.io') &&
    window.location.protocol !== 'file:';

  if (canTryServerApi) {
    try {
      const res = await fetch('/api/admin/jalur/ai-parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText, defaultKabupaten: defaultKabupaten || '' }),
      });
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as { items?: ParsedJalurDraft[] } | null;
        if (data && Array.isArray(data.items) && data.items.length > 0) {
          return { items: data.items };
        }
      }
    } catch {
      // Fall back cleanly to deterministic parser
    }
  }

  return { items: parseJalurTextDeterministic(rawText, defaultKabupaten) };
}

export async function recalculateAllJalurPoints(): Promise<void> {
  requireCurrentUid();
  try {
    const [jalurSnap, eventsSnap, matchesSnap] = await Promise.all([
      getDocs(query(collection(db, 'jalur'), limit(500))),
      getDocs(query(collection(db, 'events'), limit(300))),
      getDocs(query(collection(db, 'matches'), limit(2000))),
    ]);

    const eventPointsMap = new Map<string, number>();
    const participationCount = new Map<string, number>();

    for (const d of eventsSnap.docs) {
      const ev = mapEventDoc(d.id, d.data() as Record<string, unknown>);
      eventPointsMap.set(ev.id, Number(ev.winPoints) || 0);
      for (const jId of ev.participantIds) {
        participationCount.set(jId, (participationCount.get(jId) || 0) + 1);
      }
    }

    const winsMap = new Map<string, number>();
    const pointsMap = new Map<string, number>();

    for (const d of matchesSnap.docs) {
      const m = mapMatchDoc(d.id, d.data() as Record<string, unknown>);
      if ((m.winnerSide === 'kiri' || m.winnerSide === 'kanan') && m.winnerJalurId) {
        const pts = eventPointsMap.get(m.eventId) || 0;
        winsMap.set(m.winnerJalurId, (winsMap.get(m.winnerJalurId) || 0) + 1);
        pointsMap.set(m.winnerJalurId, (pointsMap.get(m.winnerJalurId) || 0) + pts);
      }
    }

    const batch = writeBatch(db);
    let changed = 0;

    for (const d of jalurSnap.docs) {
      const j = mapJalurDoc(d.id, d.data() as Record<string, unknown>);
      const nextWins = winsMap.get(j.id) || 0;
      const nextPoints = pointsMap.get(j.id) || 0;
      const nextEvents = participationCount.get(j.id) || 0;
      if (j.totalWins !== nextWins || j.totalPoints !== nextPoints || j.totalEvents !== nextEvents) {
        batch.update(doc(db, 'jalur', j.id), {
          totalWins: nextWins,
          totalPoints: nextPoints,
          totalEvents: nextEvents,
          updatedAt: serverTimestamp(),
        });
        changed += 1;
      }
    }

    if (changed > 0) {
      await batch.commit();
    }
    notifyDataMutated();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'jalur');
  }
}

export async function bulkImportJalur(
  items: ParsedJalurDraft[]
): Promise<{ createdCount: number; version: number }> {
  const uid = requireCurrentUid();
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Tidak ada data jalur untuk diimpor.');
  }
  const batch = writeBatch(db);
  let count = 0;
  for (const item of items.slice(0, 200)) {
    const err = validateJalurInput(item);
    if (err) throw new Error(err);
    const id = newDocId('jlr');
    batch.set(doc(db, 'jalur', id), {
      namaJalur: cleanStr(item.namaJalur, SCHEMA_LIMITS.JALUR_NAME_MAX),
      desaAsal: cleanStr(item.desaAsal, SCHEMA_LIMITS.DESA_MAX),
      kecamatanAsal: cleanStr(item.kecamatanAsal, SCHEMA_LIMITS.KECAMATAN_MAX),
      kabupatenAsal: cleanStr(item.kabupatenAsal, SCHEMA_LIMITS.KABUPATEN_MAX),
      alamatSingkat: cleanStr(item.alamatSingkat || '', SCHEMA_LIMITS.ALAMAT_SINGKAT_MAX),
      fotoUrl: '',
      totalPoints: 0,
      totalWins: 0,
      totalEvents: 0,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count += 1;
  }
  try {
    await batch.commit();
    await appendAuditLog(
      'Import Massal Jalur',
      'bulk_jalur',
      `${count} Jalur`,
      `Mengimpor ${count} profil jalur baru ke Master Jalur.`
    );
    notifyDataMutated();
    return { createdCount: count, version: localVersion };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'jalur');
  }
}

export async function createJalur(input: {
  namaJalur: string;
  desaAsal: string;
  kecamatanAsal: string;
  kabupatenAsal: string;
  alamatSingkat?: string;
  fotoUrl?: string;
}): Promise<string> {
  const uid = requireCurrentUid();
  const err = validateJalurInput(input);
  if (err) throw new Error(err);
  const id = newDocId('jlr');
  try {
    await setDoc(doc(db, 'jalur', id), {
      namaJalur: cleanStr(input.namaJalur, SCHEMA_LIMITS.JALUR_NAME_MAX),
      desaAsal: cleanStr(input.desaAsal, SCHEMA_LIMITS.DESA_MAX),
      kecamatanAsal: cleanStr(input.kecamatanAsal, SCHEMA_LIMITS.KECAMATAN_MAX),
      kabupatenAsal: cleanStr(input.kabupatenAsal, SCHEMA_LIMITS.KABUPATEN_MAX),
      alamatSingkat: cleanStr(input.alamatSingkat || '', SCHEMA_LIMITS.ALAMAT_SINGKAT_MAX),
      fotoUrl: cleanStr(input.fotoUrl || '', SCHEMA_LIMITS.IMAGE_URL_MAX),
      totalPoints: 0,
      totalWins: 0,
      totalEvents: 0,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await appendAuditLog(
      'Tambah Jalur',
      id,
      input.namaJalur,
      `Jalur "${input.namaJalur}" (${input.desaAsal}, ${input.kecamatanAsal}, ${input.kabupatenAsal}) ditambahkan.`
    );
    notifyDataMutated();
    return id;
  } catch (e) {
    handleFirestoreError(e, OperationType.CREATE, `jalur/${id}`);
  }
}

export async function updateJalur(
  jalurId: string,
  input: {
    namaJalur: string;
    desaAsal: string;
    kecamatanAsal: string;
    kabupatenAsal: string;
    alamatSingkat?: string;
    fotoUrl?: string;
  }
): Promise<void> {
  requireCurrentUid();
  const err = validateJalurInput(input);
  if (err) throw new Error(err);
  try {
    await updateDoc(doc(db, 'jalur', jalurId), {
      namaJalur: cleanStr(input.namaJalur, SCHEMA_LIMITS.JALUR_NAME_MAX),
      desaAsal: cleanStr(input.desaAsal, SCHEMA_LIMITS.DESA_MAX),
      kecamatanAsal: cleanStr(input.kecamatanAsal, SCHEMA_LIMITS.KECAMATAN_MAX),
      kabupatenAsal: cleanStr(input.kabupatenAsal, SCHEMA_LIMITS.KABUPATEN_MAX),
      alamatSingkat: cleanStr(input.alamatSingkat || '', SCHEMA_LIMITS.ALAMAT_SINGKAT_MAX),
      fotoUrl: cleanStr(input.fotoUrl || '', SCHEMA_LIMITS.IMAGE_URL_MAX),
      updatedAt: serverTimestamp(),
    });
    await appendAuditLog('Ubah Jalur', jalurId, input.namaJalur, `Profil jalur "${input.namaJalur}" diperbarui.`);
    notifyDataMutated();
  } catch (e) {
    handleFirestoreError(e, OperationType.UPDATE, `jalur/${jalurId}`);
  }
}

export async function deleteJalur(jalurId: string): Promise<void> {
  requireCurrentUid();
  try {
    const snap = await getDoc(doc(db, 'jalur', jalurId));
    const label = snap.exists() ? String((snap.data() as { namaJalur?: string }).namaJalur || jalurId) : jalurId;
    await deleteDoc(doc(db, 'jalur', jalurId));
    await appendAuditLog('Hapus Jalur', jalurId, label, `Jalur "${label}" dihapus dari Master Jalur.`);
    notifyDataMutated();
  } catch (e) {
    handleFirestoreError(e, OperationType.DELETE, `jalur/${jalurId}`);
  }
}

export async function addJalurPhoto(input: {
  jalurId: string;
  imageUrl: string;
  caption: string;
}): Promise<string> {
  const uid = requireCurrentUid();
  if (!isSafeImageUrl(input.imageUrl) || input.imageUrl.trim().length < 5) {
    throw new Error('URL atau unggahan gambar tidak valid.');
  }
  const id = newDocId('jph');
  try {
    await setDoc(doc(db, 'jalur_photos', id), {
      jalurId: input.jalurId,
      imageUrl: input.imageUrl.trim().slice(0, SCHEMA_LIMITS.IMAGE_URL_MAX),
      caption: cleanStr(input.caption || '', SCHEMA_LIMITS.CAPTION_MAX),
      uploadedBy: uid,
      createdAt: serverTimestamp(),
    });
    notifyDataMutated();
    return id;
  } catch (e) {
    handleFirestoreError(e, OperationType.CREATE, `jalur_photos/${id}`);
  }
}

export async function deleteJalurPhoto(photoId: string): Promise<void> {
  requireCurrentUid();
  try {
    await deleteDoc(doc(db, 'jalur_photos', photoId));
    notifyDataMutated();
  } catch (e) {
    handleFirestoreError(e, OperationType.DELETE, `jalur_photos/${photoId}`);
  }
}

// --- Events, Rounds & Matches ---

export async function createPacuEvent(input: {
  namaIven: string;
  lokasi: string;
  tanggalMulai: string;
  tanggalSelesai?: string;
  fotoUrl?: string;
  winPoints: number;
  status: EventStatus;
}): Promise<string> {
  const uid = requireCurrentUid();
  const err = validateEventInput(input);
  if (err) throw new Error(err);

  const eventId = newDocId('evt');
  const round1Id = newDocId('rnd');
  const tanggalMulai = cleanStr(input.tanggalMulai, SCHEMA_LIMITS.DATE_MAX);
  const tanggalSelesai =
    cleanStr(input.tanggalSelesai || '', SCHEMA_LIMITS.DATE_MAX) || tanggalMulai;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'events', eventId), {
      namaIven: cleanStr(input.namaIven, SCHEMA_LIMITS.EVENT_NAME_MAX),
      lokasi: cleanStr(input.lokasi, SCHEMA_LIMITS.LOKASI_MAX),
      tanggalMulai,
      tanggalSelesai,
      fotoUrl: cleanStr(input.fotoUrl || '', SCHEMA_LIMITS.IMAGE_URL_MAX),
      winPoints: Number(input.winPoints) || 10,
      status: input.status,
      currentRound: 1,
      participantIds: [],
      championJalurId: '',
      championJalurName: '',
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'rounds', round1Id), {
      eventId,
      dayNumber: 1,
      roundNumber: 1,
      roundName: 'Putaran ke-1',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await appendAuditLog(
      'Buat Iven Baru',
      eventId,
      input.namaIven,
      `Iven "${input.namaIven}" di ${input.lokasi} dibuat.`
    );
    notifyDataMutated();
    return eventId;
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, `events/${eventId}`);
  }
}

export async function updatePacuEvent(
  eventId: string,
  input: {
    namaIven: string;
    lokasi: string;
    tanggalMulai: string;
    tanggalSelesai?: string;
    fotoUrl?: string;
    winPoints: number;
    status: EventStatus;
  }
): Promise<void> {
  requireCurrentUid();
  const err = validateEventInput(input);
  if (err) throw new Error(err);
  const tanggalMulai = cleanStr(input.tanggalMulai, SCHEMA_LIMITS.DATE_MAX);
  const tanggalSelesai =
    cleanStr(input.tanggalSelesai || '', SCHEMA_LIMITS.DATE_MAX) || tanggalMulai;
  try {
    await updateDoc(doc(db, 'events', eventId), {
      namaIven: cleanStr(input.namaIven, SCHEMA_LIMITS.EVENT_NAME_MAX),
      lokasi: cleanStr(input.lokasi, SCHEMA_LIMITS.LOKASI_MAX),
      tanggalMulai,
      tanggalSelesai,
      fotoUrl: cleanStr(input.fotoUrl || '', SCHEMA_LIMITS.IMAGE_URL_MAX),
      winPoints: Number(input.winPoints) || 10,
      status: input.status,
      updatedAt: serverTimestamp(),
    });
    await recalculateAllJalurPoints();
    await appendAuditLog(
      'Ubah Data Iven',
      eventId,
      input.namaIven,
      `Jadwal & informasi iven "${input.namaIven}" diperbarui.`
    );
    notifyDataMutated();
  } catch (e) {
    handleFirestoreError(e, OperationType.UPDATE, `events/${eventId}`);
  }
}

export async function deletePacuEvent(eventId: string): Promise<void> {
  requireCurrentUid();
  try {
    const [evSnap, roundsSnap, matchesSnap] = await Promise.all([
      getDoc(doc(db, 'events', eventId)),
      getDocs(query(collection(db, 'rounds'), where('eventId', '==', eventId), limit(100))),
      getDocs(query(collection(db, 'matches'), where('eventId', '==', eventId), limit(500))),
    ]);
    const label = evSnap.exists()
      ? String((evSnap.data() as { namaIven?: string }).namaIven || eventId)
      : eventId;

    const batch = writeBatch(db);
    for (const m of matchesSnap.docs) batch.delete(m.ref);
    for (const r of roundsSnap.docs) batch.delete(r.ref);
    batch.delete(doc(db, 'events', eventId));
    await batch.commit();

    await recalculateAllJalurPoints();
    await appendAuditLog('Hapus Iven', eventId, label, `Iven "${label}" dihapus permanen.`);
    notifyDataMutated();
  } catch (e) {
    handleFirestoreError(e, OperationType.DELETE, `events/${eventId}`);
  }
}

export async function updateEventParticipants(
  eventId: string,
  participantIds: string[]
): Promise<void> {
  requireCurrentUid();
  const cleanIds = Array.from(new Set(participantIds.filter((x) => typeof x === 'string' && x.trim())));
  try {
    await updateDoc(doc(db, 'events', eventId), {
      participantIds: cleanIds,
      updatedAt: serverTimestamp(),
    });
    await recalculateAllJalurPoints();
    notifyDataMutated();
  } catch (e) {
    handleFirestoreError(e, OperationType.UPDATE, `events/${eventId}`);
  }
}

export async function createNextRound(
  eventId: string,
  roundNumber: number,
  roundName: string,
  dayNumber = 1
): Promise<string> {
  requireCurrentUid();
  const cleanedName = cleanStr(roundName, SCHEMA_LIMITS.ROUND_NAME_MAX) || `Putaran ke-${roundNumber}`;
  const validDay = Math.max(1, Math.min(30, Math.round(Number(dayNumber) || 1)));
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'rounds'), where('eventId', '==', eventId), limit(100))
    );
    const dup = existingSnap.docs.find(
      (d) => Number((d.data() as { roundNumber?: number }).roundNumber) === roundNumber
    );
    if (dup) return dup.id;

    const roundId = newDocId('rnd');
    const batch = writeBatch(db);
    batch.set(doc(db, 'rounds', roundId), {
      eventId,
      dayNumber: validDay,
      roundNumber,
      roundName: cleanedName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'events', eventId), {
      currentRound: roundNumber,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    notifyDataMutated();
    return roundId;
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, `rounds`);
  }
}

export async function renamePacuRound(
  roundId: string,
  roundName: string,
  dayNumber?: number,
  roundNumber?: number
): Promise<void> {
  requireCurrentUid();
  const cleanedName = cleanStr(roundName, SCHEMA_LIMITS.ROUND_NAME_MAX);
  if (cleanedName.length < SCHEMA_LIMITS.ROUND_NAME_MIN) {
    throw new Error('Nama putaran minimal 2 karakter.');
  }
  try {
    const patch: Record<string, unknown> = {
      roundName: cleanedName,
      updatedAt: serverTimestamp(),
    };
    if (typeof dayNumber === 'number' && Number.isInteger(dayNumber) && dayNumber >= 1 && dayNumber <= 30) {
      patch.dayNumber = dayNumber;
    }
    if (typeof roundNumber === 'number' && Number.isInteger(roundNumber) && roundNumber >= 1 && roundNumber <= 30) {
      patch.roundNumber = roundNumber;
    }
    await updateDoc(doc(db, 'rounds', roundId), patch);
    notifyDataMutated();
  } catch (e) {
    handleFirestoreError(e, OperationType.UPDATE, `rounds/${roundId}`);
  }
}

export async function updateRoundJalurSlots(
  roundId: string,
  jumlahJalur: number
): Promise<{
  ok: boolean;
  jumlahJalur: number;
  totalHilir: number;
  hasOddBay: boolean;
  version: number;
}> {
  requireCurrentUid();
  if (!Number.isInteger(jumlahJalur) || jumlahJalur < 1 || jumlahJalur > 200) {
    throw new Error('Jumlah jalur harus berupa bilangan bulat antara 1 hingga 200.');
  }
  try {
    const roundSnap = await getDoc(doc(db, 'rounds', roundId));
    if (!roundSnap.exists()) throw new Error('Putaran tidak ditemukan.');
    const round = mapRoundDoc(roundSnap.id, roundSnap.data() as Record<string, unknown>);

    const matchesSnap = await getDocs(
      query(collection(db, 'matches'), where('eventId', '==', round.eventId), limit(500))
    );
    const roundMatches = matchesSnap.docs
      .map((d) => mapMatchDoc(d.id, d.data() as Record<string, unknown>))
      .filter((m) => m.roundNumber === round.roundNumber);

    const targetHilirCount = Math.ceil(jumlahJalur / 2);
    const hasOddBay = jumlahJalur % 2 === 1;

    const batch = writeBatch(db);
    batch.update(doc(db, 'rounds', roundId), {
      targetJalurCount: jumlahJalur,
      updatedAt: serverTimestamp(),
    });

    const existingOrderMap = new Map<number, PacuMatch>();
    for (const m of roundMatches) {
      if (m.matchOrder > targetHilirCount) {
        const isCompletelyEmpty =
          !m.jalurKiriId && !m.jalurKananId && m.winnerSide !== 'kiri' && m.winnerSide !== 'kanan';
        if (isCompletelyEmpty) {
          batch.delete(doc(db, 'matches', m.id));
          continue;
        }
      }
      existingOrderMap.set(m.matchOrder, m);
    }

    for (let order = 1; order <= targetHilirCount; order += 1) {
      if (!existingOrderMap.has(order)) {
        const isLastOddBaySlot = hasOddBay && order === targetHilirCount;
        const mId = newDocId('mch');
        batch.set(doc(db, 'matches', mId), {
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
          winnerSide: isLastOddBaySlot ? 'bay' : 'none',
          winnerJalurId: '',
          winnerJalurName: '',
          keterangan: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    const anyBayAlready = roundMatches.some((m) => m.isBay);
    const lastSlot = existingOrderMap.get(targetHilirCount);
    if (hasOddBay && !anyBayAlready && lastSlot && !lastSlot.jalurKananId && lastSlot.winnerSide === 'none') {
      batch.update(doc(db, 'matches', lastSlot.id), {
        isBay: true,
        isRacing: false,
        jalurKananName: 'BAY',
        jalurKananAsal: '',
        winnerSide: 'bay',
        winnerJalurId: lastSlot.jalurKiriId || '',
        winnerJalurName: lastSlot.jalurKiriName || '',
        updatedAt: serverTimestamp(),
      });
    } else if (!hasOddBay && lastSlot && lastSlot.isBay && !lastSlot.jalurKiriId && !lastSlot.jalurKananId) {
      batch.update(doc(db, 'matches', lastSlot.id), {
        isBay: false,
        jalurKananName: '',
        winnerSide: 'none',
        winnerJalurId: '',
        winnerJalurName: '',
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    notifyDataMutated();
    return {
      ok: true,
      jumlahJalur,
      totalHilir: targetHilirCount,
      hasOddBay,
      version: localVersion,
    };
  } catch (err) {
    if (err instanceof Error && (err.message.includes('Jumlah jalur') || err.message.includes('Putaran'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `rounds/${roundId}/slots`);
  }
}

export async function createManualMatch(input: {
  eventId: string;
  roundId: string;
  roundNumber: number;
  matchOrder: number;
  kiriId?: string;
  kananId?: string;
  isBay?: boolean;
  keterangan?: string;
}): Promise<void> {
  requireCurrentUid();
  const kiriId = (input.kiriId || '').trim();
  const kananId = (input.kananId || '').trim();
  if (kiriId && kananId && kiriId === kananId) {
    throw new Error('Jalan Kiri dan Jalan Kanan tidak boleh sama.');
  }

  try {
    const [evSnap, roundSnap, matchesSnap, kiriSnap, kananSnap] = await Promise.all([
      getDoc(doc(db, 'events', input.eventId)),
      getDoc(doc(db, 'rounds', input.roundId)),
      getDocs(query(collection(db, 'matches'), where('eventId', '==', input.eventId), limit(500))),
      kiriId ? getDoc(doc(db, 'jalur', kiriId)) : Promise.resolve(null),
      kananId ? getDoc(doc(db, 'jalur', kananId)) : Promise.resolve(null),
    ]);

    if (!evSnap.exists()) throw new Error('Iven tidak ditemukan.');
    if (!roundSnap.exists()) throw new Error('Putaran tidak ditemukan.');
    const ev = mapEventDoc(evSnap.id, evSnap.data() as Record<string, unknown>);
    const round = mapRoundDoc(roundSnap.id, roundSnap.data() as Record<string, unknown>);

    let kiri = kiriSnap && kiriSnap.exists() ? mapJalurDoc(kiriSnap.id, kiriSnap.data() as Record<string, unknown>) : null;
    let kanan = kananSnap && kananSnap.exists() ? mapJalurDoc(kananSnap.id, kananSnap.data() as Record<string, unknown>) : null;
    if (kiriId && !kiri) throw new Error('Jalur pada Jalan Kiri tidak ditemukan.');
    if (kananId && !kanan) throw new Error('Jalur pada Jalan Kanan tidak ditemukan.');

    const effectiveRoundNum = Number.isInteger(input.roundNumber) ? input.roundNumber : round.roundNumber;
    const isBay = !kanan && Boolean(input.isBay);
    if (isBay && !kiri && kanan) {
      kiri = kanan;
      kanan = null;
    }

    const roundMatches = matchesSnap.docs
      .map((d) => mapMatchDoc(d.id, d.data() as Record<string, unknown>))
      .filter((m) => m.roundNumber === effectiveRoundNum);

    const computedOrder =
      Number.isInteger(input.matchOrder) && input.matchOrder >= 1
        ? input.matchOrder
        : roundMatches.length > 0
        ? Math.max(...roundMatches.map((m) => m.matchOrder)) + 1
        : 1;

    const batch = writeBatch(db);
    for (const m of roundMatches) {
      const isWaitingForSelected =
        !m.isBay &&
        !m.jalurKananId &&
        ((kiri && m.jalurKiriId === kiri.id) || (kanan && m.jalurKiriId === kanan.id));
      if (isWaitingForSelected) {
        batch.delete(doc(db, 'matches', m.id));
      }
    }

    const placeholder = roundMatches.find(
      (m) => m.matchOrder === computedOrder && !m.jalurKiriId && !m.jalurKananId
    );
    const keterangan = cleanStr(input.keterangan || '', SCHEMA_LIMITS.MATCH_NOTE_MAX);

    if (placeholder) {
      batch.update(doc(db, 'matches', placeholder.id), {
        jalurKiriId: kiri ? kiri.id : '',
        jalurKiriName: kiri ? kiri.namaJalur : '',
        jalurKiriAsal: kiri ? formatJalurAsal(kiri) : '',
        jalurKananId: kanan ? kanan.id : '',
        jalurKananName: kanan ? kanan.namaJalur : isBay ? 'BAY' : '',
        jalurKananAsal: kanan ? formatJalurAsal(kanan) : '',
        isBay,
        ...(isBay || !kiri || !kanan ? { isRacing: false } : {}),
        winnerSide: isBay ? 'bay' : 'none',
        winnerJalurId: isBay && kiri ? kiri.id : '',
        winnerJalurName: isBay && kiri ? kiri.namaJalur : '',
        ...(keterangan ? { keterangan } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      const mId = newDocId('mch');
      batch.set(doc(db, 'matches', mId), {
        eventId: input.eventId,
        roundId: input.roundId,
        roundNumber: effectiveRoundNum,
        matchOrder: computedOrder,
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
        keterangan,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (ev.status === 'Akan Datang') {
      batch.update(doc(db, 'events', ev.id), {
        status: 'Berlangsung',
        currentRound: round.roundNumber,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    notifyDataMutated();
  } catch (err) {
    if (err instanceof Error && (err.message.includes('tidak') || err.message.includes('boleh sama'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, 'matches');
  }
}

export async function updateMatchLanes(
  matchId: string,
  input: { kiriId?: string; kananId?: string; isBay?: boolean; matchOrder?: number }
): Promise<void> {
  requireCurrentUid();
  try {
    const matchSnap = await getDoc(doc(db, 'matches', matchId));
    if (!matchSnap.exists()) throw new Error('Hilir tidak ditemukan.');
    const match = mapMatchDoc(matchSnap.id, matchSnap.data() as Record<string, unknown>);
    if (match.winnerSide === 'kiri' || match.winnerSide === 'kanan') {
      throw new Error('Reset hasil pemenang terlebih dahulu sebelum mengubah jalur atau nomor hilir.');
    }

    const kiriId = (input.kiriId || '').trim();
    const kananId = (input.kananId || '').trim();
    if (kiriId && kananId && kiriId === kananId) {
      throw new Error('Jalan Kiri dan Jalan Kanan tidak boleh sama.');
    }

    const [matchesSnap, kiriSnap, kananSnap] = await Promise.all([
      getDocs(query(collection(db, 'matches'), where('eventId', '==', match.eventId), limit(500))),
      kiriId ? getDoc(doc(db, 'jalur', kiriId)) : Promise.resolve(null),
      kananId ? getDoc(doc(db, 'jalur', kananId)) : Promise.resolve(null),
    ]);

    let kiri = kiriSnap && kiriSnap.exists() ? mapJalurDoc(kiriSnap.id, kiriSnap.data() as Record<string, unknown>) : null;
    let kanan = kananSnap && kananSnap.exists() ? mapJalurDoc(kananSnap.id, kananSnap.data() as Record<string, unknown>) : null;
    if (kiriId && !kiri) throw new Error('Jalur pada Jalan Kiri tidak ditemukan.');
    if (kananId && !kanan) throw new Error('Jalur pada Jalan Kanan tidak ditemukan.');

    const isBay = !kanan && Boolean(input.isBay);
    if (isBay && !kiri && kanan) {
      kiri = kanan;
      kanan = null;
    }

    const nextOrder =
      input.matchOrder !== undefined ? Number(input.matchOrder) : match.matchOrder;
    if (!Number.isInteger(nextOrder) || nextOrder < 1 || nextOrder > 200) {
      throw new Error('Nomor hilir harus antara 1 hingga 200.');
    }

    const roundMatches = matchesSnap.docs
      .map((d) => mapMatchDoc(d.id, d.data() as Record<string, unknown>))
      .filter((m) => m.roundNumber === match.roundNumber);

    const batch = writeBatch(db);
    if (nextOrder !== match.matchOrder) {
      const conflict = roundMatches.find((m) => m.id !== match.id && m.matchOrder === nextOrder);
      if (conflict) {
        if (!conflict.jalurKiriId && !conflict.jalurKananId) {
          batch.delete(doc(db, 'matches', conflict.id));
        } else {
          batch.update(doc(db, 'matches', conflict.id), {
            matchOrder: match.matchOrder,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    for (const m of roundMatches) {
      if (m.id === match.id) continue;
      const isWaiting =
        !m.isBay &&
        !m.jalurKananId &&
        ((kiri && m.jalurKiriId === kiri.id) || (kanan && m.jalurKiriId === kanan.id));
      if (isWaiting) {
        batch.delete(doc(db, 'matches', m.id));
      }
    }

    batch.update(doc(db, 'matches', match.id), {
      matchOrder: nextOrder,
      jalurKiriId: kiri ? kiri.id : '',
      jalurKiriName: kiri ? kiri.namaJalur : '',
      jalurKiriAsal: kiri ? formatJalurAsal(kiri) : '',
      jalurKananId: kanan ? kanan.id : '',
      jalurKananName: kanan ? kanan.namaJalur : isBay ? 'BAY' : '',
      jalurKananAsal: kanan ? formatJalurAsal(kanan) : '',
      isBay,
      ...(isBay || !kiri || !kanan ? { isRacing: false } : {}),
      winnerSide: isBay ? 'bay' : 'none',
      winnerJalurId: isBay && kiri ? kiri.id : '',
      winnerJalurName: isBay && kiri ? kiri.namaJalur : '',
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    notifyDataMutated();
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Hilir') ||
        err.message.includes('Reset') ||
        err.message.includes('tidak') ||
        err.message.includes('Nomor'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `matches/${matchId}`);
  }
}

export async function assignMatchOpponent(
  matchId: string,
  input: { kananId?: string; isBay?: boolean }
): Promise<void> {
  requireCurrentUid();
  try {
    const matchSnap = await getDoc(doc(db, 'matches', matchId));
    if (!matchSnap.exists()) throw new Error('Hilir tidak ditemukan.');
    const match = mapMatchDoc(matchSnap.id, matchSnap.data() as Record<string, unknown>);
    if (match.winnerSide === 'kiri' || match.winnerSide === 'kanan') {
      throw new Error('Reset hasil pemenang terlebih dahulu sebelum mengubah lawan.');
    }

    const isBay = Boolean(input.isBay);
    const kananId = (input.kananId || '').trim();
    const batch = writeBatch(db);

    if (isBay) {
      const singleId = match.jalurKiriId || match.jalurKananId;
      let singleJalur: Jalur | null = null;
      if (singleId) {
        const sSnap = await getDoc(doc(db, 'jalur', singleId));
        if (sSnap.exists()) singleJalur = mapJalurDoc(sSnap.id, sSnap.data() as Record<string, unknown>);
      }
      batch.update(doc(db, 'matches', match.id), {
        jalurKiriId: singleJalur ? singleJalur.id : match.jalurKiriId,
        jalurKiriName: singleJalur ? singleJalur.namaJalur : match.jalurKiriName,
        jalurKiriAsal: singleJalur ? formatJalurAsal(singleJalur) : match.jalurKiriAsal,
        jalurKananId: '',
        jalurKananName: 'BAY',
        jalurKananAsal: '',
        isBay: true,
        isRacing: false,
        winnerSide: 'bay',
        winnerJalurId: singleJalur ? singleJalur.id : '',
        winnerJalurName: singleJalur ? singleJalur.namaJalur : '',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      notifyDataMutated();
      return;
    }

    if (!kananId) {
      batch.update(doc(db, 'matches', match.id), {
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
      await batch.commit();
      notifyDataMutated();
      return;
    }

    if (match.jalurKiriId && kananId === match.jalurKiriId) {
      throw new Error('Jalan Kanan tidak boleh sama dengan Jalan Kiri.');
    }
    const [kananSnap, matchesSnap] = await Promise.all([
      getDoc(doc(db, 'jalur', kananId)),
      getDocs(query(collection(db, 'matches'), where('eventId', '==', match.eventId), limit(500))),
    ]);
    if (!kananSnap.exists()) throw new Error('Jalur pada Jalan Kanan tidak ditemukan.');
    const kanan = mapJalurDoc(kananSnap.id, kananSnap.data() as Record<string, unknown>);

    for (const d of matchesSnap.docs) {
      const m = mapMatchDoc(d.id, d.data() as Record<string, unknown>);
      if (
        m.id !== match.id &&
        m.roundNumber === match.roundNumber &&
        !m.isBay &&
        !m.jalurKananId &&
        m.jalurKiriId === kanan.id
      ) {
        batch.delete(d.ref);
      }
    }

    batch.update(doc(db, 'matches', match.id), {
      jalurKananId: kanan.id,
      jalurKananName: kanan.namaJalur,
      jalurKananAsal: formatJalurAsal(kanan),
      isBay: false,
      winnerSide: 'none',
      winnerJalurId: '',
      winnerJalurName: '',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    notifyDataMutated();
  } catch (err) {
    if (err instanceof Error && (err.message.includes('Hilir') || err.message.includes('Reset') || err.message.includes('tidak'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `matches/${matchId}/opponent`);
  }
}

export async function updateMatchNote(matchId: string, keterangan: string): Promise<void> {
  requireCurrentUid();
  try {
    await updateDoc(doc(db, 'matches', matchId), {
      keterangan: cleanStr(keterangan, SCHEMA_LIMITS.MATCH_NOTE_MAX),
      updatedAt: serverTimestamp(),
    });
    notifyDataMutated();
  } catch (e) {
    handleFirestoreError(e, OperationType.UPDATE, `matches/${matchId}`);
  }
}

export async function swapMatchSides(matchId: string): Promise<void> {
  requireCurrentUid();
  try {
    const snap = await getDoc(doc(db, 'matches', matchId));
    if (!snap.exists()) throw new Error('Hilir tidak ditemukan.');
    const match = mapMatchDoc(snap.id, snap.data() as Record<string, unknown>);
    if (match.isBay || (!match.jalurKiriId && !match.jalurKananId)) {
      throw new Error('Hilir belum memiliki jalur untuk ditukar posisinya.');
    }
    const nextWinnerSide =
      match.winnerSide === 'kiri' ? 'kanan' : match.winnerSide === 'kanan' ? 'kiri' : match.winnerSide;
    await updateDoc(doc(db, 'matches', matchId), {
      jalurKiriId: match.jalurKananId,
      jalurKiriName: match.jalurKananName,
      jalurKiriAsal: match.jalurKananAsal,
      jalurKananId: match.jalurKiriId,
      jalurKananName: match.jalurKiriName,
      jalurKananAsal: match.jalurKiriAsal,
      winnerSide: nextWinnerSide,
      updatedAt: serverTimestamp(),
    });
    notifyDataMutated();
  } catch (err) {
    if (err instanceof Error && err.message.includes('Hilir')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `matches/${matchId}`);
  }
}

export async function setMatchWinner(
  matchId: string,
  winnerSide: 'kiri' | 'kanan' | 'none'
): Promise<void> {
  requireCurrentUid();
  try {
    const matchSnap = await getDoc(doc(db, 'matches', matchId));
    if (!matchSnap.exists()) throw new Error('Hilir tidak ditemukan.');
    const match = mapMatchDoc(matchSnap.id, matchSnap.data() as Record<string, unknown>);
    if (match.isBay || !match.jalurKananId) {
      throw new Error('Hilir merupakan BAY atau belum memiliki lawan cabut undi.');
    }

    const winnerJalurId =
      winnerSide === 'kiri'
        ? match.jalurKiriId
        : winnerSide === 'kanan'
        ? match.jalurKananId
        : '';
    const winnerJalurName =
      winnerSide === 'kiri'
        ? match.jalurKiriName
        : winnerSide === 'kanan'
        ? match.jalurKananName
        : '';

    const updatePayload: Record<string, unknown> = {
      winnerSide,
      winnerJalurId,
      winnerJalurName,
      updatedAt: serverTimestamp(),
    };
    if (winnerSide !== 'none') {
      updatePayload.isRacing = false;
    }

    await updateDoc(doc(db, 'matches', matchId), updatePayload);
    await recalculateAllJalurPoints();
    await appendAuditLog(
      winnerSide === 'none' ? 'Reset Hasil Hilir' : 'Tetapkan Pemenang Hilir',
      matchId,
      `${match.jalurKiriName} vs ${match.jalurKananName}`,
      winnerSide === 'none'
        ? `Hasil Hilir ke-${match.matchOrder} direset.`
        : `Pemenang Hilir ke-${match.matchOrder}: ${winnerJalurName}.`
    );
    notifyDataMutated();
  } catch (err) {
    if (err instanceof Error && err.message.includes('Hilir')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `matches/${matchId}`);
  }
}

export async function setMatchRacing(
  matchId: string,
  isRacing: boolean
): Promise<{ ok: boolean; isRacing: boolean; version: number }> {
  requireCurrentUid();
  try {
    const snap = await getDoc(doc(db, 'matches', matchId));
    if (!snap.exists()) throw new Error('Hilir tidak ditemukan.');
    const match = mapMatchDoc(snap.id, snap.data() as Record<string, unknown>);
    if (isRacing) {
      if (match.isBay || !match.jalurKiriId || !match.jalurKananId) {
        throw new Error(
          'Hilir harus memiliki pasangan Jalan Kiri dan Jalan Kanan sebelum ditandai sedang berpacu.'
        );
      }
      if (match.winnerSide !== 'none') {
        throw new Error(
          'Hilir sudah memiliki pemenang. Reset hasil terlebih dahulu jika ingin menandai sedang berpacu.'
        );
      }
    }
    await updateDoc(doc(db, 'matches', matchId), {
      isRacing,
      updatedAt: serverTimestamp(),
    });
    notifyDataMutated();
    return { ok: true, isRacing, version: localVersion };
  } catch (err) {
    if (err instanceof Error && err.message.includes('Hilir')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `matches/${matchId}`);
  }
}

export async function deletePacuMatch(matchId: string): Promise<void> {
  requireCurrentUid();
  try {
    await deleteDoc(doc(db, 'matches', matchId));
    await recalculateAllJalurPoints();
    notifyDataMutated();
  } catch (e) {
    handleFirestoreError(e, OperationType.DELETE, `matches/${matchId}`);
  }
}

export async function crownEventChampion(
  eventId: string,
  championId: string,
  championName: string
): Promise<void> {
  requireCurrentUid();
  try {
    await updateDoc(doc(db, 'events', eventId), {
      championJalurId: championId,
      championJalurName: cleanStr(championName, SCHEMA_LIMITS.JALUR_NAME_MAX),
      status: 'Selesai',
      updatedAt: serverTimestamp(),
    });
    await appendAuditLog(
      'Tetapkan Juara Iven',
      eventId,
      championName,
      `${championName} ditetapkan sebagai Juara Iven.`
    );
    notifyDataMutated();
  } catch (e) {
    handleFirestoreError(e, OperationType.UPDATE, `events/${eventId}`);
  }
}

// --- Announcements ---

export async function adminCreateAnnouncement(input: {
  title: string;
  content: string;
  category: AnnouncementCategory;
  published: boolean;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sesi login diperlukan.');
  const err = validateAnnouncementInput(input);
  if (err) throw new Error(err);

  const id = newDocId('ann');
  try {
    await setDoc(doc(db, 'announcements', id), {
      title: cleanStr(input.title, SCHEMA_LIMITS.ANNOUNCEMENT_TITLE_MAX),
      content: cleanStr(input.content, SCHEMA_LIMITS.ANNOUNCEMENT_CONTENT_MAX),
      category: input.category,
      authorId: user.uid,
      authorName:
        cleanStr(user.displayName || user.email || 'Administrator', SCHEMA_LIMITS.DISPLAY_NAME_MAX) ||
        'Administrator',
      published: Boolean(input.published),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await appendAuditLog(
      'Buat Pengumuman',
      id,
      input.title,
      `Pengumuman "${input.title}" dibuat.`
    );
    notifyDataMutated();
    return id;
  } catch (e) {
    handleFirestoreError(e, OperationType.CREATE, `announcements/${id}`);
  }
}

export async function adminToggleAnnouncementPublish(
  id: string,
  published: boolean
): Promise<void> {
  requireCurrentUid();
  try {
    await updateDoc(doc(db, 'announcements', id), {
      published: Boolean(published),
      updatedAt: serverTimestamp(),
    });
    notifyDataMutated();
  } catch (e) {
    handleFirestoreError(e, OperationType.UPDATE, `announcements/${id}`);
  }
}

export async function adminDeleteAnnouncement(id: string): Promise<void> {
  requireCurrentUid();
  try {
    await deleteDoc(doc(db, 'announcements', id));
    notifyDataMutated();
  } catch (e) {
    handleFirestoreError(e, OperationType.DELETE, `announcements/${id}`);
  }
}
