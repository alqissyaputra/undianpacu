import crypto from 'node:crypto';
import { asc, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  DEFAULT_CUSTOM_THEME_COLORS,
  DEFAULT_LANDING_CONFIG,
  DEFAULT_PDF_WATERMARK_CONFIG,
  DEFAULT_PORTAL_SETTINGS,
  DEFAULT_REWARD_CATALOG,
  DEFAULT_SPONSOR_CONFIG,
  DEFAULT_THEME_CONFIG,
  THEME_PRESET_IDS,
  type AccountStatus,
  type Announcement,
  type AnnouncementCategory,
  type ApprovalStatus,
  type Article,
  type ArticleCategory,
  type AuditLog,
  type CustomThemeColors,
  type DatabaseQuotaReport,
  type DatabaseRestoreResult,
  type DatabaseTableStat,
  type EventBookingSlot,
  type EventChampionEntry,
  type EventGalleryItem,
  type EventStatus,
  type Jalur,
  type JalurPhoto,
  type LandingConfig,
  type LargeDocumentWarning,
  type MatchType,
  type PacuEvent,
  type PacuMatch,
  type PacuRound,
  type PdfWatermarkColor,
  type PdfWatermarkConfig,
  type PdfWatermarkLayout,
  type PortalSettingsConfig,
  type Prediction,
  type PredictionStatus,
  type RewardRedemption,
  type SponsorConfig,
  type SponsorItem,
  type Suggestion,
  type SuggestionStatus,
  type ThemeConfig,
  type ThemePresetId,
  type TukangMember,
  type UserProfile,
  type UserRole,
  type WinnerSide,
  normalizePortalSettingsConfig,
} from '../types/models.ts';
import { buildSeedArticles, buildSeedEventsAndDraws, buildSeedJalur } from '../lib/seedData.ts';
import { ensureDatabaseSchemaDb } from './bootstrap.ts';
import { db } from './index.ts';
import {
  announcements,
  appSettings,
  articles,
  auditLogs,
  events,
  jalur,
  jalurPhotos,
  matches,
  predictions,
  rewardRedemptions,
  rounds,
  suggestions,
  users,
} from './schema.ts';
import type { DbUserRecord } from './users.ts';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let postMutationSyncHook: (() => void) | null = null;
let emptyDbHydrateHook: (() => Promise<boolean>) | null = null;

export function registerPostMutationSyncHook(fn: (() => void) | null): void {
  postMutationSyncHook = fn;
}

export function registerEmptyDbHydrateHook(fn: (() => Promise<boolean>) | null): void {
  emptyDbHydrateHook = fn;
}

export const LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  EMAIL_PATTERN: /^[^@\s]+@[^@\s]+\.[^@\s]+$/,
  DISPLAY_NAME_MIN: 1,
  DISPLAY_NAME_MAX: 80,
  EMAIL_MAX: 120,
  DEPARTMENT_MAX: 60,
  PHONE_MAX: 24,
  JALUR_NAME_MIN: 2,
  JALUR_NAME_MAX: 80,
  DESA_MIN: 2,
  DESA_MAX: 80,
  KECAMATAN_MIN: 2,
  KECAMATAN_MAX: 80,
  KABUPATEN_MIN: 2,
  KABUPATEN_MAX: 80,
  ALAMAT_SINGKAT_MAX: 60,
  EVENT_NAME_MIN: 3,
  EVENT_NAME_MAX: 120,
  EVENT_DESC_MAX: 2000,
  LOKASI_MIN: 2,
  LOKASI_MAX: 120,
  DATE_MIN: 4,
  DATE_MAX: 30,
  WIN_POINTS_MIN: 1,
  WIN_POINTS_MAX: 10000,
  ROUND_NAME_MIN: 2,
  ROUND_NAME_MAX: 80,
  DAY_NUMBER_MAX: 30,
  MATCH_NOTE_MAX: 300,
  ANNOUNCEMENT_TITLE_MIN: 3,
  ANNOUNCEMENT_TITLE_MAX: 120,
  ANNOUNCEMENT_CONTENT_MIN: 5,
  ANNOUNCEMENT_CONTENT_MAX: 2000,
  SUGGESTION_SUBJECT_MIN: 3,
  SUGGESTION_SUBJECT_MAX: 120,
  SUGGESTION_MESSAGE_MIN: 5,
  SUGGESTION_MESSAGE_MAX: 2000,
  ARTICLE_TITLE_MIN: 3,
  ARTICLE_TITLE_MAX: 140,
  ARTICLE_CATEGORY_MIN: 2,
  ARTICLE_CATEGORY_MAX: 60,
  ARTICLE_SUMMARY_MAX: 400,
  ARTICLE_CONTENT_MIN: 10,
  ARTICLE_CONTENT_MAX: 8000,
  IMAGE_URL_MAX: 180000,
  CAPTION_MAX: 160,
  AUDIT_ACTION_MAX: 80,
  AUDIT_TARGET_LABEL_MAX: 120,
  AUDIT_DETAILS_MAX: 500,
  LANDING_BRAND_MAX: 60,
  LANDING_KICKER_MAX: 140,
  LANDING_TITLE_MAX: 140,
  LANDING_DESC_MAX: 500,
  LANDING_NOTICE_MAX: 240,
  LANDING_ALT_MAX: 140,
  LANDING_CARD_TITLE_MAX: 90,
  LANDING_CARD_DESC_MAX: 320,
  LANDING_FOOTER_MAX: 120,
  WATERMARK_TEXT_MAX: 80,
  WATERMARK_SUBTEXT_MAX: 100,
  WATERMARK_OPACITY_MIN: 0.05,
  WATERMARK_OPACITY_MAX: 0.45,
  WATERMARK_ANGLE_MIN: -60,
  WATERMARK_ANGLE_MAX: 60,
  WATERMARK_FONT_MIN: 20,
  WATERMARK_FONT_MAX: 72,
  KOP_HEADER_MAX: 120,
  KOP_TITLE_MAX: 140,
  KOP_SUBLINE_MAX: 160,
} as const;

export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function isValidIdParam(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && LIMITS.ID_PATTERN.test(id);
}

export function isSafeImageUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return true;
  if (trimmed.length > LIMITS.IMAGE_URL_MAX) return false;
  if (/^https?:\/\/\S+$/i.test(trimmed)) return trimmed.length <= 1500;
  if (/^\/src\/assets\/[a-zA-Z0-9_./-]+$/.test(trimmed)) return trimmed.length <= 500;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return true;
  return false;
}

export function newId(prefix = 'id'): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function normalizeHexColor(val: unknown, fallback: string): string {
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
    brandTitle: strOrDefault(src.brandTitle, DEFAULT_LANDING_CONFIG.brandTitle, LIMITS.LANDING_BRAND_MAX),
    heroKicker:
      src.heroKicker === ''
        ? ''
        : strOrDefault(src.heroKicker, DEFAULT_LANDING_CONFIG.heroKicker, LIMITS.LANDING_KICKER_MAX),
    heroTitle: strOrDefault(src.heroTitle, DEFAULT_LANDING_CONFIG.heroTitle, LIMITS.LANDING_TITLE_MAX),
    heroDescription: strOrDefault(
      src.heroDescription,
      DEFAULT_LANDING_CONFIG.heroDescription,
      LIMITS.LANDING_DESC_MAX
    ),
    noticeText: strOrEmpty(src.noticeText, LIMITS.LANDING_NOTICE_MAX),
    heroImageUrl:
      typeof src.heroImageUrl === 'string' && isSafeImageUrl(src.heroImageUrl)
        ? src.heroImageUrl.trim().slice(0, LIMITS.IMAGE_URL_MAX)
        : '',
    heroImageAlt: strOrDefault(src.heroImageAlt, DEFAULT_LANDING_CONFIG.heroImageAlt, LIMITS.LANDING_ALT_MAX),
    showPhotoOverlay:
      typeof src.showPhotoOverlay === 'boolean' ? src.showPhotoOverlay : DEFAULT_LANDING_CONFIG.showPhotoOverlay,
    heroOverlayKicker:
      src.heroOverlayKicker === ''
        ? ''
        : strOrDefault(src.heroOverlayKicker, DEFAULT_LANDING_CONFIG.heroOverlayKicker, LIMITS.LANDING_KICKER_MAX),
    heroOverlayText:
      src.heroOverlayText === ''
        ? ''
        : strOrDefault(src.heroOverlayText, DEFAULT_LANDING_CONFIG.heroOverlayText, LIMITS.LANDING_DESC_MAX),
    showFeatureCards:
      typeof src.showFeatureCards === 'boolean' ? src.showFeatureCards : DEFAULT_LANDING_CONFIG.showFeatureCards,
    card1Title: strOrDefault(src.card1Title, DEFAULT_LANDING_CONFIG.card1Title, LIMITS.LANDING_CARD_TITLE_MAX),
    card1Description: strOrDefault(
      src.card1Description,
      DEFAULT_LANDING_CONFIG.card1Description,
      LIMITS.LANDING_CARD_DESC_MAX
    ),
    card2Title: strOrDefault(src.card2Title, DEFAULT_LANDING_CONFIG.card2Title, LIMITS.LANDING_CARD_TITLE_MAX),
    card2Description: strOrDefault(
      src.card2Description,
      DEFAULT_LANDING_CONFIG.card2Description,
      LIMITS.LANDING_CARD_DESC_MAX
    ),
    card3Title: strOrDefault(src.card3Title, DEFAULT_LANDING_CONFIG.card3Title, LIMITS.LANDING_CARD_TITLE_MAX),
    card3Description: strOrDefault(
      src.card3Description,
      DEFAULT_LANDING_CONFIG.card3Description,
      LIMITS.LANDING_CARD_DESC_MAX
    ),
    footerLeftText: strOrDefault(src.footerLeftText, DEFAULT_LANDING_CONFIG.footerLeftText, LIMITS.LANDING_FOOTER_MAX),
    footerRightText: strOrDefault(
      src.footerRightText,
      DEFAULT_LANDING_CONFIG.footerRightText,
      LIMITS.LANDING_FOOTER_MAX
    ),
    updatedAt: typeof src.updatedAt === 'number' ? src.updatedAt : null,
  };
}

export function normalizePdfWatermarkConfig(raw?: Partial<PdfWatermarkConfig> | null): PdfWatermarkConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const enabled = typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_PDF_WATERMARK_CONFIG.enabled;
  const textRaw = typeof src.text === 'string' ? src.text.trim().slice(0, LIMITS.WATERMARK_TEXT_MAX) : '';
  const text = textRaw || (src.text === '' && !enabled ? '' : DEFAULT_PDF_WATERMARK_CONFIG.text);
  const subtext =
    typeof src.subtext === 'string'
      ? src.subtext.trim().slice(0, LIMITS.WATERMARK_SUBTEXT_MAX)
      : DEFAULT_PDF_WATERMARK_CONFIG.subtext;
  const color: PdfWatermarkColor =
    src.color === 'red' || src.color === 'amber' || src.color === 'slate' || src.color === 'black'
      ? src.color
      : DEFAULT_PDF_WATERMARK_CONFIG.color;
  const layout: PdfWatermarkLayout =
    src.layout === 'diagonal' || src.layout === 'tiled' ? src.layout : DEFAULT_PDF_WATERMARK_CONFIG.layout;
  const opacityNum =
    typeof src.opacity === 'number' && Number.isFinite(src.opacity)
      ? src.opacity
      : DEFAULT_PDF_WATERMARK_CONFIG.opacity;
  const opacity = Math.min(
    LIMITS.WATERMARK_OPACITY_MAX,
    Math.max(LIMITS.WATERMARK_OPACITY_MIN, Number(opacityNum.toFixed(2)))
  );
  const angleNum =
    typeof src.angle === 'number' && Number.isFinite(src.angle)
      ? Math.round(src.angle)
      : DEFAULT_PDF_WATERMARK_CONFIG.angle;
  const angle = Math.min(LIMITS.WATERMARK_ANGLE_MAX, Math.max(LIMITS.WATERMARK_ANGLE_MIN, angleNum));
  const fontNum =
    typeof src.fontSize === 'number' && Number.isFinite(src.fontSize)
      ? Math.round(src.fontSize)
      : DEFAULT_PDF_WATERMARK_CONFIG.fontSize;
  const fontSize = Math.min(LIMITS.WATERMARK_FONT_MAX, Math.max(LIMITS.WATERMARK_FONT_MIN, fontNum));

  return {
    enabled,
    text,
    subtext,
    color,
    opacity,
    angle,
    fontSize,
    layout,
    kopHeaderLine:
      typeof src.kopHeaderLine === 'string'
        ? src.kopHeaderLine.trim().slice(0, LIMITS.KOP_HEADER_MAX)
        : DEFAULT_PDF_WATERMARK_CONFIG.kopHeaderLine,
    kopTitle:
      typeof src.kopTitle === 'string'
        ? src.kopTitle.trim().slice(0, LIMITS.KOP_TITLE_MAX)
        : DEFAULT_PDF_WATERMARK_CONFIG.kopTitle,
    kopSubLine:
      typeof src.kopSubLine === 'string'
        ? src.kopSubLine.trim().slice(0, LIMITS.KOP_SUBLINE_MAX)
        : DEFAULT_PDF_WATERMARK_CONFIG.kopSubLine,
    exportPrimaryColor: normalizeHexColor(src.exportPrimaryColor, DEFAULT_PDF_WATERMARK_CONFIG.exportPrimaryColor),
    exportAccentColor: normalizeHexColor(src.exportAccentColor, DEFAULT_PDF_WATERMARK_CONFIG.exportAccentColor),
    updatedAt: typeof src.updatedAt === 'number' ? src.updatedAt : null,
  };
}

export function normalizeSponsorConfig(raw?: Partial<SponsorConfig> | null): SponsorConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawList = Array.isArray(src.sponsors) ? src.sponsors : DEFAULT_SPONSOR_CONFIG.sponsors;
  const sponsors: SponsorItem[] = rawList
    .filter((s): s is SponsorItem => Boolean(s && typeof s === 'object'))
    .slice(0, 12)
    .map((s, idx) => ({
      id: cleanStr(s.id, 60) || `sp_${idx + 1}`,
      name: cleanStr(s.name, 80) || 'Mitra Sponsor',
      tier: s.tier === 'utama' ? 'utama' : 'pendukung',
      tagline: cleanStr(s.tagline, 140),
      imageUrl: isSafeImageUrl(s.imageUrl) ? s.imageUrl.trim() : '',
      linkUrl: typeof s.linkUrl === 'string' && /^https?:\/\//i.test(s.linkUrl.trim()) ? s.linkUrl.trim().slice(0, 500) : '',
    }));

  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : DEFAULT_SPONSOR_CONFIG.enabled,
    bannerTitle: cleanStr(src.bannerTitle, 140) || DEFAULT_SPONSOR_CONFIG.bannerTitle,
    bannerSubtitle: cleanStr(src.bannerSubtitle, 200) || DEFAULT_SPONSOR_CONFIG.bannerSubtitle,
    sponsors,
    updatedAt: typeof src.updatedAt === 'number' ? src.updatedAt : null,
  };
}

function normalizeHexThemeValue(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && /^#[0-9A-Fa-f]{6}$/.test(raw.trim())) {
    return raw.trim().toUpperCase();
  }
  return fallback.toUpperCase();
}

export function normalizeThemeConfig(raw?: Partial<ThemeConfig> | null): ThemeConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const isValid =
    typeof src.presetId === 'string' &&
    (THEME_PRESET_IDS as readonly string[]).includes(src.presetId);
  const rawCustom =
    src.customColors && typeof src.customColors === 'object'
      ? (src.customColors as Partial<CustomThemeColors>)
      : {};
  return {
    presetId: isValid ? (src.presetId as ThemePresetId) : DEFAULT_THEME_CONFIG.presetId,
    customColors: {
      primary: normalizeHexThemeValue(rawCustom.primary, DEFAULT_CUSTOM_THEME_COLORS.primary),
      accent: normalizeHexThemeValue(rawCustom.accent, DEFAULT_CUSTOM_THEME_COLORS.accent),
      pageBg: normalizeHexThemeValue(
        rawCustom.pageBg,
        DEFAULT_CUSTOM_THEME_COLORS.pageBg || '#F8FAFC'
      ),
      darkPageBg: normalizeHexThemeValue(
        rawCustom.darkPageBg,
        DEFAULT_CUSTOM_THEME_COLORS.darkPageBg || '#070D19'
      ),
    },
    updatedAt: typeof src.updatedAt === 'number' ? src.updatedAt : null,
  };
}

export function normalizePortalSettings(raw?: Partial<PortalSettingsConfig> | null): PortalSettingsConfig {
  return normalizePortalSettingsConfig(raw);
}

export function mapDbUserToProfile(u: DbUserRecord): UserProfile {
  return {
    uid: u.uid,
    displayName: u.displayName,
    email: u.email,
    photoURL: u.photoUrl || '',
    department: u.department || '',
    phone: u.phone || '',
    role: u.role === 'admin' ? 'admin' : 'user',
    status: u.status === 'suspended' ? 'suspended' : 'active',
    approvalStatus:
      u.approvalStatus === 'approved' || u.approvalStatus === 'rejected'
        ? u.approvalStatus
        : 'pending',
    points: typeof u.points === 'number' ? u.points : 0,
    badges: Array.isArray(u.badges) ? u.badges.filter((b): b is string => typeof b === 'string') : [],
    passwordResetRequestedAt: u.passwordResetRequestedAt ?? null,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

function mapJalurRow(r: typeof jalur.$inferSelect): Jalur {
  const rawTukang = Array.isArray(r.daftarTukang) ? r.daftarTukang : [];
  const daftarTukang: TukangMember[] = rawTukang
    .filter((t): t is TukangMember => Boolean(t && typeof t === 'object' && typeof t.nama === 'string'))
    .map((t) => ({ nama: cleanStr(t.nama, 80), peran: cleanStr(t.peran || 'Anggota', 60) }));

  return {
    id: r.id,
    namaJalur: r.namaJalur,
    desaAsal: r.desaAsal,
    kecamatanAsal: r.kecamatanAsal,
    kabupatenAsal: r.kabupatenAsal || '',
    alamatSingkat: r.alamatSingkat || '',
    fotoUrl: r.fotoUrl || '',
    daftarTukang,
    totalPoints: r.totalPoints,
    totalWins: r.totalWins,
    totalEvents: r.totalEvents,
    createdBy: r.createdBy,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function mapPhotoRow(r: typeof jalurPhotos.$inferSelect): JalurPhoto {
  return {
    id: r.id,
    jalurId: r.jalurId,
    imageUrl: r.imageUrl,
    caption: r.caption,
    uploadedBy: r.uploadedBy,
    uploadedByName: r.uploadedByName || '',
    approvalStatus:
      r.approvalStatus === 'pending' || r.approvalStatus === 'rejected' ? r.approvalStatus : 'approved',
    createdAt: r.createdAt,
  };
}

function mapEventRow(r: typeof events.$inferSelect): PacuEvent {
  return {
    id: r.id,
    namaIven: r.namaIven,
    lokasi: r.lokasi,
    tanggalMulai: r.tanggalMulai,
    tanggalSelesai: r.tanggalSelesai || r.tanggalMulai,
    fotoUrl: r.fotoUrl || '',
    description: r.description || '',
    estimatedJalurCount: typeof r.estimatedJalurCount === 'number' ? r.estimatedJalurCount : 0,
    bookingSlots: Array.isArray(r.bookingSlots) ? (r.bookingSlots as EventBookingSlot[]) : [],
    eventGallery: Array.isArray(r.eventGallery) ? (r.eventGallery as EventGalleryItem[]) : [],
    champions: Array.isArray(r.champions) ? (r.champions as EventChampionEntry[]) : [],
    streamUrl: r.streamUrl || '',
    winPoints: r.winPoints,
    status:
      r.status === 'Berlangsung' || r.status === 'Selesai' ? r.status : 'Akan Datang',
    currentRound: r.currentRound,
    participantIds: Array.isArray(r.participantIds) ? r.participantIds : [],
    championJalurId: r.championJalurId || '',
    championJalurName: r.championJalurName || '',
    predictionsClosed: Boolean(r.predictionsClosed),
    predictionsCloseAt:
      typeof r.predictionsCloseAt === 'number' && Number.isFinite(r.predictionsCloseAt)
        ? r.predictionsCloseAt
        : null,
    createdBy: r.createdBy,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function mapRoundRow(r: typeof rounds.$inferSelect): PacuRound {
  return {
    id: r.id,
    eventId: r.eventId,
    dayNumber: r.dayNumber,
    roundNumber: r.roundNumber,
    roundName: r.roundName,
    targetJalurCount: r.targetJalurCount || undefined,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function mapMatchRow(r: typeof matches.$inferSelect): PacuMatch {
  return {
    id: r.id,
    eventId: r.eventId,
    roundId: r.roundId,
    roundNumber: r.roundNumber,
    matchOrder: r.matchOrder,
    jalurKiriId: r.jalurKiriId,
    jalurKiriName: r.jalurKiriName,
    jalurKiriAsal: r.jalurKiriAsal,
    jalurKananId: r.jalurKananId,
    jalurKananName: r.jalurKananName,
    jalurKananAsal: r.jalurKananAsal,
    isBay: r.isBay,
    isRacing: r.isRacing,
    matchType:
      r.matchType === 'final_segitiga' ||
      r.matchType === 'perebutan_juara_2' ||
      r.matchType === 'perebutan_juara_3_4' ||
      r.matchType === 'perebutan_juara_3_4_cabut_undi'
        ? (r.matchType as MatchType)
        : 'regular',
    winnerSide:
      r.winnerSide === 'kiri' || r.winnerSide === 'kanan' || r.winnerSide === 'bay'
        ? (r.winnerSide as WinnerSide)
        : 'none',
    winnerJalurId: r.winnerJalurId,
    winnerJalurName: r.winnerJalurName,
    keterangan: r.keterangan || '',
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function mapAnnouncementRow(r: typeof announcements.$inferSelect): Announcement {
  return {
    id: r.id,
    title: r.title,
    content: r.content,
    category:
      r.category === 'Keamanan' || r.category === 'Pemeliharaan' || r.category === 'Kebijakan'
        ? (r.category as AnnouncementCategory)
        : 'Umum',
    authorId: r.authorId,
    authorName: r.authorName,
    published: r.published,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function mapAuditRow(r: typeof auditLogs.$inferSelect): AuditLog {
  return {
    id: r.id,
    actorId: r.actorId,
    actorName: r.actorName,
    action: r.action,
    targetId: r.targetId,
    targetLabel: r.targetLabel,
    details: r.details,
    createdAt: r.createdAt,
  };
}

function mapSuggestionRow(r: typeof suggestions.$inferSelect): Suggestion {
  return {
    id: r.id,
    userId: r.userId,
    userName: r.userName,
    userEmail: r.userEmail,
    subject: r.subject,
    message: r.message,
    status: r.status === 'Dibaca' || r.status === 'Selesai' ? (r.status as SuggestionStatus) : 'Baru',
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function mapArticleRow(r: typeof articles.$inferSelect): Article {
  const cat = (r.category || '').trim().slice(0, 60);
  return {
    id: r.id,
    title: r.title,
    category: cat.length >= 2 ? cat : 'Berita',
    summary: r.summary,
    content: r.content,
    imageUrl: r.imageUrl,
    authorId: r.authorId,
    authorName: r.authorName,
    published: r.published,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function mapPredictionRow(r: typeof predictions.$inferSelect): Prediction {
  return {
    id: r.id,
    userId: r.userId,
    userName: r.userName,
    eventId: r.eventId,
    matchId: r.matchId,
    predictedJalurId: r.predictedJalurId,
    predictedJalurName: r.predictedJalurName,
    status:
      r.status === 'won' || r.status === 'lost' ? (r.status as PredictionStatus) : 'pending',
    pointsAwarded: r.pointsAwarded,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function mapRedemptionRow(r: typeof rewardRedemptions.$inferSelect): RewardRedemption {
  return {
    id: r.id,
    userId: r.userId,
    userName: r.userName,
    rewardId: r.rewardId,
    rewardTitle: r.rewardTitle,
    costPoints: r.costPoints,
    status: r.status,
    createdAt: r.createdAt,
  };
}

function formatJalurAsal(j: Pick<Jalur, 'desaAsal' | 'kecamatanAsal' | 'kabupatenAsal'>): string {
  return [j.desaAsal, j.kecamatanAsal, j.kabupatenAsal].filter(Boolean).join(', ');
}

export async function seedInitialDataIfEmptyDb(): Promise<void> {
  try {
    await ensureDatabaseSchemaDb();
    let [existingJalur, existingEvents, existingArticles] = await Promise.all([
      db.select({ id: jalur.id }).from(jalur).limit(1),
      db.select({ id: events.id }).from(events).limit(1),
      db.select({ id: articles.id }).from(articles).limit(1),
    ]);

    if (existingJalur.length === 0 && existingEvents.length === 0 && emptyDbHydrateHook) {
      const hydrated = await emptyDbHydrateHook().catch(() => false);
      if (hydrated) {
        [existingJalur, existingEvents, existingArticles] = await Promise.all([
          db.select({ id: jalur.id }).from(jalur).limit(1),
          db.select({ id: events.id }).from(events).limit(1),
          db.select({ id: articles.id }).from(articles).limit(1),
        ]);
      }
    }

    const now = Date.now();
    if (existingJalur.length === 0) {
      const seedJalurList = buildSeedJalur(now);
      await db.insert(jalur).values(
        seedJalurList.map((j) => ({
          ...j,
          alamatSingkat: j.alamatSingkat || '',
          fotoUrl: j.fotoUrl || '',
          daftarTukang: j.daftarTukang || [],
          createdBy: 'system_seed',
          createdAt: now,
          updatedAt: now,
        }))
      );
    }

    if (existingEvents.length === 0) {
      const { events: seedEvents, rounds: seedRounds, matches: seedMatches } =
        buildSeedEventsAndDraws(now);
      for (const ev of seedEvents) {
        await db.insert(events).values({
          id: ev.id,
          namaIven: ev.namaIven,
          lokasi: ev.lokasi,
          tanggalMulai: ev.tanggalMulai,
          tanggalSelesai: ev.tanggalSelesai || ev.tanggalMulai,
          fotoUrl: ev.fotoUrl || '',
          description: ev.description || '',
          estimatedJalurCount: ev.estimatedJalurCount || 0,
          bookingSlots: ev.bookingSlots || [],
          eventGallery: ev.eventGallery || [],
          champions: ev.champions || [],
          streamUrl: ev.streamUrl || '',
          winPoints: ev.winPoints,
          status: ev.status,
          currentRound: ev.currentRound,
          participantIds: ev.participantIds,
          championJalurId: ev.championJalurId,
          championJalurName: ev.championJalurName,
          createdBy: 'system_seed',
          createdAt: ev.createdAt || now,
          updatedAt: ev.updatedAt || now,
        });
      }
      for (const rnd of seedRounds) {
        await db.insert(rounds).values({
          id: rnd.id,
          eventId: rnd.eventId,
          dayNumber: rnd.dayNumber,
          roundNumber: rnd.roundNumber,
          roundName: rnd.roundName,
          targetJalurCount: rnd.targetJalurCount || 0,
          createdAt: rnd.createdAt || now,
          updatedAt: rnd.updatedAt || now,
        });
      }
      for (const m of seedMatches) {
        await db.insert(matches).values({
          id: m.id,
          eventId: m.eventId,
          roundId: m.roundId,
          roundNumber: m.roundNumber,
          matchOrder: m.matchOrder,
          jalurKiriId: m.jalurKiriId,
          jalurKiriName: m.jalurKiriName,
          jalurKiriAsal: m.jalurKiriAsal,
          jalurKananId: m.jalurKananId,
          jalurKananName: m.jalurKananName,
          jalurKananAsal: m.jalurKananAsal,
          isBay: m.isBay,
          isRacing: Boolean(m.isRacing),
          matchType: m.matchType || 'regular',
          winnerSide: m.winnerSide,
          winnerJalurId: m.winnerJalurId,
          winnerJalurName: m.winnerJalurName,
          keterangan: m.keterangan,
          createdAt: m.createdAt || now,
          updatedAt: m.updatedAt || now,
        });
      }
      await recalculateAllJalurPointsDb();
    }

    if (existingArticles.length === 0) {
      const seedArticles = buildSeedArticles(now);
      await db.insert(articles).values(
        seedArticles.map((a) => ({
          ...a,
          createdAt: a.createdAt || now,
          updatedAt: a.updatedAt || now,
        }))
      );
    }
  } catch (error) {
    console.warn('Seed initialization skipped or partial:', error);
  }
}

export async function getDataVersion(): Promise<number> {
  try {
    const rows = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.settingKey, 'meta'))
      .limit(1);
    return rows[0]?.version || 1;
  } catch (error) {
    console.error('Failed to read app version:', error);
    return 1;
  }
}

export async function bumpDataVersion(): Promise<number> {
  const now = Date.now();
  try {
    const result = await db
      .insert(appSettings)
      .values({
        settingKey: 'meta',
        payload: {},
        version: 2,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: appSettings.settingKey,
        set: {
          version: sql`${appSettings.version} + 1`,
          updatedAt: now,
        },
      })
      .returning();
    const nextVer = result[0]?.version || 1;
    try {
      postMutationSyncHook?.();
    } catch {
      // Never block DB mutation return on async sync scheduling
    }
    return nextVer;
  } catch (error) {
    console.error('Failed to bump app version:', error);
    return 1;
  }
}

export async function appendAuditLogDb(
  actorId: string,
  actorName: string,
  action: string,
  targetId: string,
  targetLabel: string,
  details: string
): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      id: newId('log'),
      actorId,
      actorName: cleanStr(actorName, LIMITS.DISPLAY_NAME_MAX) || 'Administrator',
      action: cleanStr(action, LIMITS.AUDIT_ACTION_MAX),
      targetId: cleanStr(targetId, 128) || 'system',
      targetLabel: cleanStr(targetLabel, LIMITS.AUDIT_TARGET_LABEL_MAX) || targetId,
      details: cleanStr(details, LIMITS.AUDIT_DETAILS_MAX),
      createdAt: Date.now(),
    });
  } catch (error) {
    console.warn('Audit log write skipped:', error);
  }
}

export async function getLandingConfigDb(): Promise<{ version: number; landingConfig: LandingConfig }> {
  try {
    const [ver, rows] = await Promise.all([
      getDataVersion(),
      db.select().from(appSettings).where(eq(appSettings.settingKey, 'landing')).limit(1),
    ]);
    const row = rows[0];
    if (!row) {
      return { version: ver, landingConfig: DEFAULT_LANDING_CONFIG };
    }
    return {
      version: ver,
      landingConfig: normalizeLandingConfig({
        ...(row.payload as Partial<LandingConfig>),
        updatedAt: row.updatedAt,
      }),
    };
  } catch (error) {
    console.error('Failed to fetch landing config:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getWatermarkConfigDb(): Promise<{ version: number; pdfWatermarkConfig: PdfWatermarkConfig }> {
  try {
    const [ver, rows] = await Promise.all([
      getDataVersion(),
      db.select().from(appSettings).where(eq(appSettings.settingKey, 'watermark')).limit(1),
    ]);
    const row = rows[0];
    if (!row) {
      return { version: ver, pdfWatermarkConfig: DEFAULT_PDF_WATERMARK_CONFIG };
    }
    return {
      version: ver,
      pdfWatermarkConfig: normalizePdfWatermarkConfig({
        ...(row.payload as Partial<PdfWatermarkConfig>),
        updatedAt: row.updatedAt,
      }),
    };
  } catch (error) {
    console.error('Failed to fetch watermark config:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getSponsorConfigDb(): Promise<SponsorConfig> {
  const rows = await db.select().from(appSettings).where(eq(appSettings.settingKey, 'sponsor')).limit(1);
  if (!rows[0]) return DEFAULT_SPONSOR_CONFIG;
  return normalizeSponsorConfig({
    ...(rows[0].payload as Partial<SponsorConfig>),
    updatedAt: rows[0].updatedAt,
  });
}

export async function getThemeConfigDb(): Promise<ThemeConfig> {
  const rows = await db.select().from(appSettings).where(eq(appSettings.settingKey, 'theme')).limit(1);
  if (!rows[0]) return DEFAULT_THEME_CONFIG;
  return normalizeThemeConfig({
    ...(rows[0].payload as Partial<ThemeConfig>),
    updatedAt: rows[0].updatedAt,
  });
}

export async function getPortalSettingsDb(): Promise<PortalSettingsConfig> {
  const rows = await db.select().from(appSettings).where(eq(appSettings.settingKey, 'portal')).limit(1);
  if (!rows[0]) return DEFAULT_PORTAL_SETTINGS;
  return normalizePortalSettings({
    ...(rows[0].payload as Partial<PortalSettingsConfig>),
    updatedAt: rows[0].updatedAt,
  });
}

async function saveAppSettingGeneric(key: string, payload: Record<string, unknown>): Promise<number> {
  const now = Date.now();
  await db
    .insert(appSettings)
    .values({
      settingKey: key,
      payload,
      version: 1,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: appSettings.settingKey,
      set: {
        payload,
        updatedAt: now,
      },
    });
  return await bumpDataVersion();
}

export async function saveLandingConfigDb(config: LandingConfig): Promise<number> {
  const { updatedAt: _u, ...payload } = config;
  return saveAppSettingGeneric('landing', payload);
}

export async function saveWatermarkConfigDb(config: PdfWatermarkConfig): Promise<number> {
  const { updatedAt: _u, ...payload } = config;
  return saveAppSettingGeneric('watermark', payload);
}

export async function saveSponsorConfigDb(config: SponsorConfig): Promise<number> {
  const { updatedAt: _u, ...payload } = config;
  return saveAppSettingGeneric('sponsor', payload);
}

export async function saveThemeConfigDb(config: ThemeConfig): Promise<number> {
  const { updatedAt: _u, ...payload } = config;
  return saveAppSettingGeneric('theme', payload);
}

export async function savePortalSettingsDb(config: PortalSettingsConfig): Promise<number> {
  const { updatedAt: _u, ...payload } = config;
  return saveAppSettingGeneric('portal', payload);
}

export async function updateUserProfileDb(
  uid: string,
  displayName: string,
  department: string,
  phone: string
): Promise<{ user: UserProfile; version: number }> {
  try {
    const updated = await db
      .update(users)
      .set({
        displayName,
        department,
        phone,
        updatedAt: Date.now(),
      })
      .where(eq(users.uid, uid))
      .returning();

    if (!updated[0]) {
      throw new ApiError(404, 'Profil pengguna tidak ditemukan.');
    }
    const version = await bumpDataVersion();
    return { user: mapDbUserToProfile(updated[0]), version };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error('Failed to update user profile:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getPublicPortalDataDb(canAccessEvents: boolean) {
  const [
    ver,
    landingRes,
    sponsorConfig,
    themeConfig,
    portalSettings,
    evRows,
    jRows,
    mRows,
    photoRows,
    userRows,
    annRows,
    artRows,
    predRows,
  ] = await Promise.all([
    getDataVersion(),
    getLandingConfigDb(),
    getSponsorConfigDb(),
    getThemeConfigDb(),
    getPortalSettingsDb(),
    db.select().from(events).orderBy(desc(events.createdAt)),
    db.select().from(jalur),
    db.select().from(matches),
    db.select().from(jalurPhotos).orderBy(desc(jalurPhotos.createdAt)),
    db.select().from(users),
    db.select().from(announcements).where(eq(announcements.published, true)).orderBy(desc(announcements.createdAt)),
    db.select().from(articles).where(eq(articles.published, true)).orderBy(desc(articles.createdAt)),
    db.select().from(predictions).orderBy(desc(predictions.createdAt)),
  ]);

  const includeEvents = canAccessEvents || portalSettings.publicEventsEnabled;

  const sortedJalur = jRows.map(mapJalurRow).sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.totalWins !== a.totalWins) return b.totalWins - a.totalWins;
    return a.namaJalur.localeCompare(b.namaJalur, 'id');
  });

  const approvedPhotos = photoRows
    .map(mapPhotoRow)
    .filter((p) => p.approvalStatus === 'approved');

  const leaderboard = userRows
    .map(mapDbUserToProfile)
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

  const stats = {
    totalEvents: evRows.length,
    totalJalur: jRows.length,
    totalMatches: mRows.length,
    totalUsers: userRows.length,
  };

  return {
    version: ver,
    landingConfig: landingRes.landingConfig,
    sponsorConfig,
    themeConfig,
    portalSettings,
    stats,
    leaderboard,
    events: includeEvents ? evRows.map(mapEventRow) : evRows.map(mapEventRow).slice(0, 6),
    jalur: includeEvents ? sortedJalur : [],
    jalurPhotos: includeEvents ? approvedPhotos : [],
    allMatches: includeEvents ? mRows.map(mapMatchRow) : [],
    announcements: annRows.map(mapAnnouncementRow),
    articles: artRows.map(mapArticleRow),
    predictions: predRows.map(mapPredictionRow),
    rewardCatalog: DEFAULT_REWARD_CATALOG,
  };
}

export async function getPortalDataDb(isAdmin: boolean) {
  try {
    const [
      ver,
      evRows,
      jRows,
      mRows,
      photoRows,
      annRows,
      artRows,
      predRows,
      userRows,
      sponsorConfig,
      themeConfig,
      portalSettings,
    ] = await Promise.all([
      getDataVersion(),
      db.select().from(events).orderBy(desc(events.createdAt)),
      db.select().from(jalur),
      db.select().from(matches),
      db.select().from(jalurPhotos).orderBy(desc(jalurPhotos.createdAt)),
      isAdmin
        ? db.select().from(announcements).orderBy(desc(announcements.createdAt))
        : db.select().from(announcements).where(eq(announcements.published, true)).orderBy(desc(announcements.createdAt)),
      isAdmin
        ? db.select().from(articles).orderBy(desc(articles.createdAt))
        : db.select().from(articles).where(eq(articles.published, true)).orderBy(desc(articles.createdAt)),
      db.select().from(predictions).orderBy(desc(predictions.createdAt)),
      db.select().from(users),
      getSponsorConfigDb(),
      getThemeConfigDb(),
      getPortalSettingsDb(),
    ]);

    const sortedJalur = jRows.map(mapJalurRow).sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      if (b.totalWins !== a.totalWins) return b.totalWins - a.totalWins;
      return a.namaJalur.localeCompare(b.namaJalur, 'id');
    });

    const filteredPhotos = photoRows
      .map(mapPhotoRow)
      .filter((p) => isAdmin || p.approvalStatus === 'approved');

    const leaderboard = userRows
      .map(mapDbUserToProfile)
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
      version: ver,
      events: evRows.map(mapEventRow),
      jalur: sortedJalur,
      allMatches: mRows.map(mapMatchRow),
      jalurPhotos: filteredPhotos,
      announcements: annRows.map(mapAnnouncementRow),
      articles: artRows.map(mapArticleRow),
      predictions: predRows.map(mapPredictionRow),
      leaderboard,
      stats: {
        totalEvents: evRows.length,
        totalJalur: jRows.length,
        totalMatches: mRows.length,
        totalUsers: userRows.length,
      },
      sponsorConfig,
      themeConfig,
      portalSettings,
      rewardCatalog: DEFAULT_REWARD_CATALOG,
    };
  } catch (error) {
    console.error('Failed to load portal data:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getEventDrawDb(eventId: string) {
  try {
    const [ver, roundRows, matchRows, wmRes] = await Promise.all([
      getDataVersion(),
      db.select().from(rounds).where(eq(rounds.eventId, eventId)).orderBy(asc(rounds.roundNumber)),
      db
        .select()
        .from(matches)
        .where(eq(matches.eventId, eventId))
        .orderBy(asc(matches.roundNumber), asc(matches.matchOrder)),
      getWatermarkConfigDb(),
    ]);

    return {
      version: ver,
      rounds: roundRows.map(mapRoundRow),
      matches: matchRows.map(mapMatchRow),
      pdfWatermarkConfig: wmRes.pdfWatermarkConfig,
    };
  } catch (error) {
    console.error('Failed to load event draw:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getJalurMatchesDb(jalurId: string) {
  try {
    const [ver, allRows] = await Promise.all([
      getDataVersion(),
      db
        .select()
        .from(matches)
        .where(sql`${matches.jalurKiriId} = ${jalurId} OR ${matches.jalurKananId} = ${jalurId}`)
        .orderBy(desc(matches.roundNumber)),
    ]);

    return {
      version: ver,
      matches: allRows.map(mapMatchRow),
    };
  } catch (error) {
    console.error('Failed to load jalur matches:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getHeadToHeadDb(jalurAId: string, jalurBId: string) {
  try {
    const [ver, jARows, jBRows, matchRows, evRows, roundRows] = await Promise.all([
      getDataVersion(),
      db.select().from(jalur).where(eq(jalur.id, jalurAId)).limit(1),
      db.select().from(jalur).where(eq(jalur.id, jalurBId)).limit(1),
      db
        .select()
        .from(matches)
        .where(
          sql`(${matches.jalurKiriId} = ${jalurAId} AND ${matches.jalurKananId} = ${jalurBId}) OR (${matches.jalurKiriId} = ${jalurBId} AND ${matches.jalurKananId} = ${jalurAId})`
        )
        .orderBy(desc(matches.createdAt)),
      db.select().from(events),
      db.select().from(rounds),
    ]);

    if (!jARows[0] || !jBRows[0]) {
      throw new ApiError(404, 'Salah satu jalur tidak ditemukan.');
    }

    const eventMap = new Map(evRows.map((e) => [e.id, mapEventRow(e)]));
    const roundMap = new Map(roundRows.map((r) => [r.id, mapRoundRow(r)]));

    const h2hMatches = matchRows.map((row) => {
      const m = mapMatchRow(row);
      const ev = eventMap.get(m.eventId);
      const rnd = roundMap.get(m.roundId);
      return {
        ...m,
        eventName: ev?.namaIven || 'Iven Pacu',
        eventStatus: ev?.status || ('Berlangsung' as EventStatus),
        eventLokasi: ev?.lokasi || '',
        eventTanggal:
          ev?.tanggalSelesai && ev.tanggalSelesai !== ev.tanggalMulai
            ? `${ev.tanggalMulai} s/d ${ev.tanggalSelesai}`
            : ev?.tanggalMulai || '',
        winPoints: ev?.winPoints || 0,
        dayNumber: rnd?.dayNumber || 1,
        roundName: rnd?.roundName || `Putaran ${m.roundNumber}`,
      };
    });

    let aWins = 0;
    let bWins = 0;
    let pendingCount = 0;
    for (const m of h2hMatches) {
      if (m.winnerJalurId === jalurAId) aWins += 1;
      else if (m.winnerJalurId === jalurBId) bWins += 1;
      else pendingCount += 1;
    }

    return {
      version: ver,
      jalurA: mapJalurRow(jARows[0]),
      jalurB: mapJalurRow(jBRows[0]),
      summary: {
        totalMeetings: h2hMatches.length,
        aWins,
        bWins,
        pendingCount,
      },
      matches: h2hMatches,
    };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error('Failed to load head-to-head:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getAdminOverviewDb() {
  try {
    const [
      ver,
      userRows,
      evRows,
      jRows,
      photoRows,
      annRows,
      logRows,
      suggRows,
      artRows,
      landingRes,
      wmRes,
      sponsorConfig,
      themeConfig,
      portalSettings,
    ] = await Promise.all([
      getDataVersion(),
      db.select().from(users).orderBy(desc(users.createdAt)),
      db.select().from(events).orderBy(desc(events.createdAt)),
      db.select().from(jalur),
      db.select().from(jalurPhotos).orderBy(desc(jalurPhotos.createdAt)),
      db.select().from(announcements).orderBy(desc(announcements.createdAt)),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(100),
      db.select().from(suggestions).orderBy(desc(suggestions.createdAt)),
      db.select().from(articles).orderBy(desc(articles.createdAt)),
      getLandingConfigDb(),
      getWatermarkConfigDb(),
      getSponsorConfigDb(),
      getThemeConfigDb(),
      getPortalSettingsDb(),
    ]);

    const sortedJalur = jRows.map(mapJalurRow).sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      if (b.totalWins !== a.totalWins) return b.totalWins - a.totalWins;
      return a.namaJalur.localeCompare(b.namaJalur, 'id');
    });

    return {
      version: ver,
      users: userRows.map(mapDbUserToProfile),
      events: evRows.map(mapEventRow),
      jalur: sortedJalur,
      jalurPhotos: photoRows.map(mapPhotoRow),
      announcements: annRows.map(mapAnnouncementRow),
      auditLogs: logRows.map(mapAuditRow),
      suggestions: suggRows.map(mapSuggestionRow),
      articles: artRows.map(mapArticleRow),
      landingConfig: landingRes.landingConfig,
      pdfWatermarkConfig: wmRes.pdfWatermarkConfig,
      sponsorConfig,
      themeConfig,
      portalSettings,
    };
  } catch (error) {
    console.error('Failed to load admin overview:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getFirebaseExportPayloadDb() {
  try {
    const [
      ver,
      userRows,
      jRows,
      photoRows,
      evRows,
      roundRows,
      matchRows,
      annRows,
      suggRows,
      artRows,
      predRows,
      redempRows,
      logRows,
      landingRes,
      wmRes,
      sponsorConfig,
      themeConfig,
      portalSettings,
    ] = await Promise.all([
      getDataVersion(),
      db.select().from(users).orderBy(asc(users.createdAt)),
      db.select().from(jalur).orderBy(asc(jalur.createdAt)),
      db.select().from(jalurPhotos).orderBy(asc(jalurPhotos.createdAt)),
      db.select().from(events).orderBy(asc(events.createdAt)),
      db.select().from(rounds).orderBy(asc(rounds.roundNumber)),
      db.select().from(matches).orderBy(asc(matches.roundNumber), asc(matches.matchOrder)),
      db.select().from(announcements).orderBy(asc(announcements.createdAt)),
      db.select().from(suggestions).orderBy(asc(suggestions.createdAt)),
      db.select().from(articles).orderBy(asc(articles.createdAt)),
      db.select().from(predictions).orderBy(asc(predictions.createdAt)),
      db.select().from(rewardRedemptions).orderBy(asc(rewardRedemptions.createdAt)),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(300),
      getLandingConfigDb(),
      getWatermarkConfigDb(),
      getSponsorConfigDb(),
      getThemeConfigDb(),
      getPortalSettingsDb(),
    ]);

    return {
      version: ver,
      users: userRows.map(mapDbUserToProfile),
      jalur: jRows.map(mapJalurRow),
      jalurPhotos: photoRows.map(mapPhotoRow),
      events: evRows.map(mapEventRow),
      rounds: roundRows.map(mapRoundRow),
      matches: matchRows.map(mapMatchRow),
      announcements: annRows.map(mapAnnouncementRow),
      suggestions: suggRows.map(mapSuggestionRow),
      articles: artRows.map(mapArticleRow),
      predictions: predRows.map(mapPredictionRow),
      rewardRedemptions: redempRows.map(mapRedemptionRow),
      auditLogs: logRows.map(mapAuditRow),
      appSettings: {
        landing: landingRes.landingConfig,
        watermark: wmRes.pdfWatermarkConfig,
        sponsor: sponsorConfig,
        theme: themeConfig,
        portal: portalSettings,
      },
    };
  } catch (error) {
    console.error('Failed to export data for Firebase sync:', error);
    throw new Error('Database export failed. Please try again later.', { cause: error });
  }
}

export async function recalculateAllJalurPointsDb(): Promise<void> {
  try {
    const [evRows, mRows, jRows] = await Promise.all([
      db.select().from(events),
      db.select().from(matches),
      db.select().from(jalur),
    ]);

    const eventPointsMap = new Map<string, number>();
    const participationEventsMap = new Map<string, Set<string>>();

    for (const ev of evRows) {
      eventPointsMap.set(ev.id, Number(ev.winPoints) || 0);
      const pids = Array.isArray(ev.participantIds) ? ev.participantIds : [];
      for (const jId of pids) {
        if (!participationEventsMap.has(jId)) participationEventsMap.set(jId, new Set());
        participationEventsMap.get(jId)!.add(ev.id);
      }
    }

    const winsMap = new Map<string, number>();
    const pointsMap = new Map<string, number>();

    for (const m of mRows) {
      if (m.jalurKiriId) {
        if (!participationEventsMap.has(m.jalurKiriId)) participationEventsMap.set(m.jalurKiriId, new Set());
        participationEventsMap.get(m.jalurKiriId)!.add(m.eventId);
      }
      if (m.jalurKananId) {
        if (!participationEventsMap.has(m.jalurKananId)) participationEventsMap.set(m.jalurKananId, new Set());
        participationEventsMap.get(m.jalurKananId)!.add(m.eventId);
      }
      if (
        !m.isBay &&
        m.matchType !== 'perebutan_juara_3_4_cabut_undi' &&
        (m.winnerSide === 'kiri' || m.winnerSide === 'kanan') &&
        m.winnerJalurId
      ) {
        const pts = eventPointsMap.get(m.eventId) || 0;
        winsMap.set(m.winnerJalurId, (winsMap.get(m.winnerJalurId) || 0) + 1);
        pointsMap.set(m.winnerJalurId, (pointsMap.get(m.winnerJalurId) || 0) + pts);
      }
    }

    const now = Date.now();
    for (const j of jRows) {
      const nextWins = winsMap.get(j.id) || 0;
      const nextPoints = pointsMap.get(j.id) || 0;
      const nextEvents = participationEventsMap.get(j.id)?.size || 0;
      if (j.totalWins !== nextWins || j.totalPoints !== nextPoints || j.totalEvents !== nextEvents) {
        await db
          .update(jalur)
          .set({
            totalWins: nextWins,
            totalPoints: nextPoints,
            totalEvents: nextEvents,
            updatedAt: now,
          })
          .where(eq(jalur.id, j.id));
      }
    }
  } catch (error) {
    console.error('Failed to recalculate jalur points:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function cleanupEmptyWaitingSlotsForJalurDb(
  eventId: string,
  roundNumber: number,
  jalurId: string,
  excludeMatchId?: string
): Promise<void> {
  if (!jalurId) return;
  const rows = await db
    .select()
    .from(matches)
    .where(sql`${matches.eventId} = ${eventId} AND ${matches.roundNumber} = ${roundNumber}`);
  const toDelete = rows
    .filter(
      (m) =>
        m.id !== excludeMatchId &&
        !m.isBay &&
        !m.jalurKananId &&
        m.jalurKiriId === jalurId
    )
    .map((m) => m.id);
  if (toDelete.length > 0) {
    await db.delete(matches).where(inArray(matches.id, toDelete));
  }
}

export async function removeJalurFromSubsequentRoundsDb(
  eventId: string,
  fromRoundNumber: number,
  jalurId: string
): Promise<void> {
  if (!jalurId) return;
  const affected = await db
    .select()
    .from(matches)
    .where(
      sql`${matches.eventId} = ${eventId} AND ${matches.roundNumber} > ${fromRoundNumber} AND (${matches.jalurKiriId} = ${jalurId} OR ${matches.jalurKananId} = ${jalurId})`
    )
    .orderBy(asc(matches.roundNumber));

  const now = Date.now();
  for (const m of affected) {
    if (m.winnerJalurId === jalurId) {
      await removeJalurFromSubsequentRoundsDb(eventId, m.roundNumber, jalurId);
    }

    if (!m.jalurKananId && m.jalurKiriId === jalurId) {
      await db.delete(matches).where(eq(matches.id, m.id));
      continue;
    }

    if (m.winnerSide === 'none') {
      if (m.jalurKananId === jalurId) {
        await db
          .update(matches)
          .set({
            jalurKananId: '',
            jalurKananName: '',
            jalurKananAsal: '',
            updatedAt: now,
          })
          .where(eq(matches.id, m.id));
      } else if (m.jalurKiriId === jalurId && m.jalurKananId) {
        await db
          .update(matches)
          .set({
            jalurKiriId: m.jalurKananId,
            jalurKiriName: m.jalurKananName,
            jalurKiriAsal: m.jalurKananAsal,
            jalurKananId: '',
            jalurKananName: '',
            jalurKananAsal: '',
            updatedAt: now,
          })
          .where(eq(matches.id, m.id));
      }
    }
  }
}

export async function resolveMatchPredictionsDb(matchId: string, winnerJalurId: string): Promise<void> {
  const preds = await db.select().from(predictions).where(eq(predictions.matchId, matchId));
  if (preds.length === 0) return;

  const now = Date.now();
  for (const p of preds) {
    const newStatus: PredictionStatus =
      !winnerJalurId ? 'pending' : p.predictedJalurId === winnerJalurId ? 'won' : 'lost';
    const nextPoints = newStatus === 'won' ? 25 : 0;
    const delta = nextPoints - p.pointsAwarded;

    if (p.status !== newStatus || delta !== 0) {
      await db
        .update(predictions)
        .set({ status: newStatus, pointsAwarded: nextPoints, updatedAt: now })
        .where(eq(predictions.id, p.id));

      if (delta !== 0) {
        const uRows = await db.select().from(users).where(eq(users.uid, p.userId)).limit(1);
        if (uRows[0]) {
          const updatedPts = Math.max(0, (uRows[0].points || 0) + delta);
          const badges = new Set(Array.isArray(uRows[0].badges) ? uRows[0].badges : []);
          if (newStatus === 'won') {
            badges.add('Pengamat Jitu');
            if (updatedPts >= 100) badges.add('Legenda Tebak Pacu');
          }
          await db
            .update(users)
            .set({ points: updatedPts, badges: Array.from(badges), updatedAt: now })
            .where(eq(users.uid, p.userId));
        }
      }
    }
  }
}

export async function getUserByUidDb(targetUid: string): Promise<DbUserRecord | null> {
  const rows = await db.select().from(users).where(eq(users.uid, targetUid)).limit(1);
  return rows[0] || null;
}

export async function updateUserApprovalDb(targetUid: string, approvalStatus: ApprovalStatus): Promise<number> {
  await db
    .update(users)
    .set({ approvalStatus, updatedAt: Date.now() })
    .where(eq(users.uid, targetUid));
  return await bumpDataVersion();
}

export async function updateUserRoleDb(
  targetUid: string,
  role: UserRole,
  approvalStatus?: ApprovalStatus
): Promise<number> {
  await db
    .update(users)
    .set(
      approvalStatus
        ? { role, approvalStatus, updatedAt: Date.now() }
        : { role, updatedAt: Date.now() }
    )
    .where(eq(users.uid, targetUid));
  return await bumpDataVersion();
}

export async function updateUserStatusDb(targetUid: string, status: AccountStatus): Promise<number> {
  await db
    .update(users)
    .set({ status, updatedAt: Date.now() })
    .where(eq(users.uid, targetUid));
  return await bumpDataVersion();
}

export async function updateUserDepartmentDb(targetUid: string, department: string): Promise<number> {
  await db
    .update(users)
    .set({ department, updatedAt: Date.now() })
    .where(eq(users.uid, targetUid));
  return await bumpDataVersion();
}

export async function updateUserPhotoDb(targetUid: string, photoUrl: string): Promise<number> {
  await db
    .update(users)
    .set({ photoUrl, updatedAt: Date.now() })
    .where(eq(users.uid, targetUid));
  return await bumpDataVersion();
}

export async function deleteUserDb(targetUid: string): Promise<number> {
  await db.delete(users).where(eq(users.uid, targetUid));
  return await bumpDataVersion();
}

export async function updateUserPasswordHashDb(
  targetUid: string,
  passwordHash: string
): Promise<number> {
  await db
    .update(users)
    .set({
      passwordHash,
      passwordResetRequestedAt: null,
      updatedAt: Date.now(),
    })
    .where(eq(users.uid, targetUid));
  return await bumpDataVersion();
}

export async function requestUserPasswordResetDb(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!normalized || normalized === (process.env.ADMIN_EMAIL || 'alkissaputra@gmail.com').trim().toLowerCase()) {
    return false;
  }
  const rows = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${normalized}`)
    .limit(1);
  const target = rows[0];
  if (!target || target.status !== 'active') {
    return false;
  }
  await db
    .update(users)
    .set({
      passwordResetRequestedAt: Date.now(),
      updatedAt: Date.now(),
    })
    .where(eq(users.uid, target.uid));
  await bumpDataVersion();
  return true;
}

export async function getDatabaseStatsDb(): Promise<DatabaseQuotaReport> {
  try {
    const [
      dbMetaRes,
      tableSizeRes,
      cUsers,
      cJalur,
      cPhotos,
      cEvents,
      cRounds,
      cMatches,
      cAnn,
      cSugg,
      cArt,
      cPred,
      cRedemp,
      cLogs,
      cSettings,
      exportPayload,
    ] = await Promise.all([
      db
        .execute(sql`SELECT current_database() AS db_name, pg_database_size(current_database())::bigint AS total_bytes`)
        .catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
      db
        .execute(sql`SELECT relname AS table_name, COALESCE(pg_total_relation_size(relid), 0)::bigint AS size_bytes FROM pg_stat_user_tables`)
        .catch(() => ({ rows: [] as Array<Record<string, unknown>> })),
      db.select({ c: sql<number>`count(*)::int` }).from(users),
      db.select({ c: sql<number>`count(*)::int` }).from(jalur),
      db.select({ c: sql<number>`count(*)::int` }).from(jalurPhotos),
      db.select({ c: sql<number>`count(*)::int` }).from(events),
      db.select({ c: sql<number>`count(*)::int` }).from(rounds),
      db.select({ c: sql<number>`count(*)::int` }).from(matches),
      db.select({ c: sql<number>`count(*)::int` }).from(announcements),
      db.select({ c: sql<number>`count(*)::int` }).from(suggestions),
      db.select({ c: sql<number>`count(*)::int` }).from(articles),
      db.select({ c: sql<number>`count(*)::int` }).from(predictions),
      db.select({ c: sql<number>`count(*)::int` }).from(rewardRedemptions),
      db.select({ c: sql<number>`count(*)::int` }).from(auditLogs),
      db.select({ c: sql<number>`count(*)::int` }).from(appSettings),
      getFirebaseExportPayloadDb(),
    ]);

    const metaRow = (dbMetaRes.rows?.[0] || {}) as Record<string, unknown>;
    const databaseName = String(metaRow.db_name || 'postgres');
    const totalBytes = Number(metaRow.total_bytes || 0);

    const sizeMap = new Map<string, number>();
    for (const r of (tableSizeRes.rows || []) as Array<Record<string, unknown>>) {
      sizeMap.set(String(r.table_name || ''), Number(r.size_bytes || 0));
    }

    const tableDefs: Array<{ table: string; label: string; rowCount: number }> = [
      { table: 'users', label: 'Akun Pengguna', rowCount: cUsers[0]?.c ?? 0 },
      { table: 'jalur', label: 'Master Jalur & Tukang', rowCount: cJalur[0]?.c ?? 0 },
      { table: 'jalur_photos', label: 'Galeri Foto Jalur', rowCount: cPhotos[0]?.c ?? 0 },
      { table: 'events', label: 'Data Iven & Juara', rowCount: cEvents[0]?.c ?? 0 },
      { table: 'rounds', label: 'Putaran Undian', rowCount: cRounds[0]?.c ?? 0 },
      { table: 'matches', label: 'Bagan Hilir Pacu', rowCount: cMatches[0]?.c ?? 0 },
      { table: 'articles', label: 'Artikel Media', rowCount: cArt[0]?.c ?? 0 },
      { table: 'announcements', label: 'Pengumuman Panitia', rowCount: cAnn[0]?.c ?? 0 },
      { table: 'suggestions', label: 'Saran Masuk', rowCount: cSugg[0]?.c ?? 0 },
      { table: 'predictions', label: 'Prediksi Komunitas', rowCount: cPred[0]?.c ?? 0 },
      { table: 'reward_redemptions', label: 'Penukaran Reward', rowCount: cRedemp[0]?.c ?? 0 },
      { table: 'audit_logs', label: 'Log Aktivitas Admin', rowCount: cLogs[0]?.c ?? 0 },
      { table: 'app_settings', label: 'Pengaturan Portal & Tema', rowCount: cSettings[0]?.c ?? 0 },
    ];

    const tables: DatabaseTableStat[] = tableDefs.map((t) => ({
      table: t.table,
      label: t.label,
      rowCount: t.rowCount,
      sizeBytes: sizeMap.get(t.table) ?? 0,
    }));

    const totalRows = tables.reduce((sum, t) => sum + t.rowCount, 0);
    const userTablesBytes = tables.reduce((sum, t) => sum + t.sizeBytes, 0);
    const estimatedBackupBytes = Buffer.byteLength(JSON.stringify(exportPayload), 'utf8');

    const largeDocs: LargeDocumentWarning[] = [];
    let largestDoc: LargeDocumentWarning | null = null;
    const inspectRecord = (col: string, id: string, label: string, rec: unknown) => {
      const sz = Buffer.byteLength(JSON.stringify(rec), 'utf8');
      if (!largestDoc || sz > largestDoc.sizeBytes) {
        largestDoc = { collection: col, id, label, sizeBytes: sz };
      }
      if (sz >= 150000) {
        largeDocs.push({ collection: col, id, label, sizeBytes: sz });
      }
    };
    for (const j of exportPayload.jalur) inspectRecord('jalur', j.id, j.namaJalur, j);
    for (const p of exportPayload.jalurPhotos) inspectRecord('jalur_photos', p.id, p.caption || p.jalurId, p);
    for (const e of exportPayload.events) inspectRecord('events', e.id, e.namaIven, e);
    for (const r of exportPayload.rounds) inspectRecord('rounds', r.id, r.roundName || r.id, r);
    for (const m of exportPayload.matches) inspectRecord('matches', m.id, `${m.jalurKiriName} vs ${m.jalurKananName}`, m);
    for (const a of exportPayload.articles) inspectRecord('articles', a.id, a.title, a);
    for (const an of exportPayload.announcements) inspectRecord('announcements', an.id, an.title, an);
    for (const s of exportPayload.suggestions) inspectRecord('suggestions', s.id, s.subject, s);
    for (const u of exportPayload.users) inspectRecord('users', u.uid, u.displayName, u);
    inspectRecord('app_settings', 'landing', 'Konfigurasi Beranda', exportPayload.appSettings.landing);
    inspectRecord('app_settings', 'sponsor', 'Konfigurasi Sponsor', exportPayload.appSettings.sponsor);
    inspectRecord('app_settings', 'watermark', 'Konfigurasi Watermark', exportPayload.appSettings.watermark);
    inspectRecord('app_settings', 'portal', 'Konfigurasi Portal', exportPayload.appSettings.portal);
    inspectRecord('app_settings', 'theme', 'Konfigurasi Tema', exportPayload.appSettings.theme);

    largeDocs.sort((a, b) => b.sizeBytes - a.sizeBytes);

    return {
      engine: 'PostgreSQL (Cloud SQL)',
      databaseName,
      totalBytes,
      userTablesBytes,
      totalRows,
      estimatedBackupBytes,
      largestDoc,
      largeDocsCount: largeDocs.length,
      largeDocs: largeDocs.slice(0, 15),
      tables,
      checkedAt: Date.now(),
    };
  } catch (error) {
    console.error('Failed to collect database stats:', error);
    throw new Error('Gagal memeriksa statistik database.', { cause: error });
  }
}

export async function restoreDatabaseBackupDb(
  rawBody: unknown,
  actor: { uid: string; displayName: string }
): Promise<DatabaseRestoreResult> {
  if (!rawBody || typeof rawBody !== 'object') {
    throw new ApiError(400, 'File backup JSON tidak valid.');
  }
  const envelope = rawBody as Record<string, unknown>;
  const root =
    envelope.data && typeof envelope.data === 'object' && !Array.isArray(envelope.data)
      ? (envelope.data as Record<string, unknown>)
      : envelope;

  const hasAnySection =
    Array.isArray(root.jalur) ||
    Array.isArray(root.events) ||
    Array.isArray(root.users) ||
    Array.isArray(root.articles) ||
    Array.isArray(root.announcements) ||
    Array.isArray(root.suggestions) ||
    (root.appSettings && typeof root.appSettings === 'object');

  if (!hasAnySection) {
    throw new ApiError(400, 'Struktur file backup JSON tidak berisi data Undian Pacu yang dikenali.');
  }

  const now = Date.now();
  const bootEmail = (process.env.ADMIN_EMAIL || 'alkissaputra@gmail.com').trim().toLowerCase();

  const counts = {
    appSettings: 0,
    users: 0,
    jalur: 0,
    jalurPhotos: 0,
    events: 0,
    rounds: 0,
    matches: 0,
    announcements: 0,
    articles: 0,
    suggestions: 0,
    predictions: 0,
    rewardRedemptions: 0,
  };

  await db.transaction(async (tx) => {
    if (root.appSettings && typeof root.appSettings === 'object') {
      const cfg = root.appSettings as Record<string, unknown>;
      const upsertSetting = async (key: string, payload: Record<string, unknown>) => {
        await tx
          .insert(appSettings)
          .values({ settingKey: key, payload, version: 1, updatedAt: now })
          .onConflictDoUpdate({
            target: appSettings.settingKey,
            set: { payload, updatedAt: now },
          });
        counts.appSettings += 1;
      };

      if (cfg.landing && typeof cfg.landing === 'object') {
        const { updatedAt: _u, ...payload } = normalizeLandingConfig(cfg.landing as Partial<LandingConfig>);
        await upsertSetting('landing', payload);
      }
      if (cfg.watermark && typeof cfg.watermark === 'object') {
        const { updatedAt: _u, ...payload } = normalizePdfWatermarkConfig(cfg.watermark as Partial<PdfWatermarkConfig>);
        await upsertSetting('watermark', payload);
      }
      if (cfg.sponsor && typeof cfg.sponsor === 'object') {
        const { updatedAt: _u, ...payload } = normalizeSponsorConfig(cfg.sponsor as Partial<SponsorConfig>);
        await upsertSetting('sponsor', payload);
      }
      if (cfg.theme && typeof cfg.theme === 'object') {
        const { updatedAt: _u, ...payload } = normalizeThemeConfig(cfg.theme as Partial<ThemeConfig>);
        await upsertSetting('theme', payload);
      }
      if (cfg.portal && typeof cfg.portal === 'object') {
        const { updatedAt: _u, ...payload } = normalizePortalSettingsConfig(cfg.portal as Partial<PortalSettingsConfig>);
        await upsertSetting('portal', payload);
      }
    }

    if (Array.isArray(root.users)) {
      for (const rawU of root.users) {
        if (!rawU || typeof rawU !== 'object') continue;
        const u = rawU as Record<string, unknown>;
        const uid = cleanStr(u.uid, 128);
        if (!uid || !LIMITS.ID_PATTERN.test(uid)) continue;
        const email = cleanStr(u.email, LIMITS.EMAIL_MAX).toLowerCase() || `${uid}@portal.local`;
        const isSelfOrBoot = uid === actor.uid || email === bootEmail;
        const displayName = cleanStr(u.displayName, LIMITS.DISPLAY_NAME_MAX) || 'Pengguna';
        const department = cleanStr(u.department, LIMITS.DEPARTMENT_MAX);
        const phone = cleanStr(u.phone, LIMITS.PHONE_MAX);
        const photoUrl = isSafeImageUrl(u.photoURL) ? cleanStr(u.photoURL, LIMITS.IMAGE_URL_MAX) : '';
        const role: UserRole = isSelfOrBoot ? 'admin' : u.role === 'admin' ? 'admin' : 'user';
        const status: AccountStatus = isSelfOrBoot ? 'active' : u.status === 'suspended' ? 'suspended' : 'active';
        const approvalStatus: ApprovalStatus = isSelfOrBoot
          ? 'approved'
          : u.approvalStatus === 'approved' || u.approvalStatus === 'rejected'
          ? u.approvalStatus
          : 'pending';
        const points = Math.max(0, Math.min(10000000, Math.round(Number(u.points) || 0)));
        const badges = Array.isArray(u.badges)
          ? u.badges.filter((b): b is string => typeof b === 'string').slice(0, 50)
          : [];
        const createdAt = typeof u.createdAt === 'number' && u.createdAt > 0 ? Math.round(u.createdAt) : now;
        const updatedAt = typeof u.updatedAt === 'number' && u.updatedAt > 0 ? Math.round(u.updatedAt) : now;

        await tx
          .insert(users)
          .values({
            uid,
            displayName,
            email,
            photoUrl,
            department,
            phone,
            role,
            status,
            approvalStatus,
            points,
            badges,
            passwordHash: '',
            createdAt,
            updatedAt,
          })
          .onConflictDoUpdate({
            target: users.uid,
            set: {
              displayName,
              email,
              photoUrl,
              department,
              phone,
              role,
              status,
              approvalStatus,
              points,
              badges,
              updatedAt,
            },
          });
        counts.users += 1;
      }
    }

    const existingJalurRows = await tx.select({ id: jalur.id }).from(jalur);
    const validJalurIds = new Set(existingJalurRows.map((r) => r.id));

    if (Array.isArray(root.jalur)) {
      for (const rawJ of root.jalur) {
        if (!rawJ || typeof rawJ !== 'object') continue;
        const j = rawJ as Record<string, unknown>;
        const id = cleanStr(j.id, 128);
        const namaJalur = cleanStr(j.namaJalur, LIMITS.JALUR_NAME_MAX);
        if (!id || !LIMITS.ID_PATTERN.test(id) || namaJalur.length < LIMITS.JALUR_NAME_MIN) continue;
        const desaAsal = cleanStr(j.desaAsal, LIMITS.DESA_MAX) || '-';
        const kecamatanAsal = cleanStr(j.kecamatanAsal, LIMITS.KECAMATAN_MAX) || '-';
        const kabupatenAsal = cleanStr(j.kabupatenAsal, LIMITS.KABUPATEN_MAX) || '-';
        const alamatSingkat = cleanStr(j.alamatSingkat, LIMITS.ALAMAT_SINGKAT_MAX);
        const fotoUrl = isSafeImageUrl(j.fotoUrl) ? cleanStr(j.fotoUrl, LIMITS.IMAGE_URL_MAX) : '';
        const daftarTukang: TukangMember[] = Array.isArray(j.daftarTukang)
          ? j.daftarTukang
              .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
              .slice(0, 80)
              .map((t) => ({
                nama: cleanStr(t.nama, 80),
                peran: cleanStr(t.peran || 'Anggota', 60) || 'Anggota',
              }))
              .filter((t) => t.nama.length > 0)
          : [];
        const totalPoints = Math.max(0, Math.round(Number(j.totalPoints) || 0));
        const totalWins = Math.max(0, Math.round(Number(j.totalWins) || 0));
        const totalEvents = Math.max(0, Math.round(Number(j.totalEvents) || 0));
        const createdBy = cleanStr(j.createdBy, 128) || actor.uid;
        const createdAt = typeof j.createdAt === 'number' && j.createdAt > 0 ? Math.round(j.createdAt) : now;
        const updatedAt = typeof j.updatedAt === 'number' && j.updatedAt > 0 ? Math.round(j.updatedAt) : now;

        await tx
          .insert(jalur)
          .values({
            id,
            namaJalur,
            desaAsal,
            kecamatanAsal,
            kabupatenAsal,
            alamatSingkat,
            fotoUrl,
            daftarTukang,
            totalPoints,
            totalWins,
            totalEvents,
            createdBy,
            createdAt,
            updatedAt,
          })
          .onConflictDoUpdate({
            target: jalur.id,
            set: {
              namaJalur,
              desaAsal,
              kecamatanAsal,
              kabupatenAsal,
              alamatSingkat,
              fotoUrl,
              daftarTukang,
              totalPoints,
              totalWins,
              totalEvents,
              updatedAt,
            },
          });
        validJalurIds.add(id);
        counts.jalur += 1;
      }
    }

    if (Array.isArray(root.jalurPhotos)) {
      for (const rawP of root.jalurPhotos) {
        if (!rawP || typeof rawP !== 'object') continue;
        const p = rawP as Record<string, unknown>;
        const id = cleanStr(p.id, 128);
        const jalurId = cleanStr(p.jalurId, 128);
        if (!id || !LIMITS.ID_PATTERN.test(id) || !validJalurIds.has(jalurId)) continue;
        const imageUrl = isSafeImageUrl(p.imageUrl) ? cleanStr(p.imageUrl, LIMITS.IMAGE_URL_MAX) : '';
        if (!imageUrl) continue;
        const caption = cleanStr(p.caption, 160);
        const uploadedBy = cleanStr(p.uploadedBy, 128) || actor.uid;
        const uploadedByName = cleanStr(p.uploadedByName, LIMITS.DISPLAY_NAME_MAX) || 'Panitia';
        const approvalStatus =
          p.approvalStatus === 'pending' || p.approvalStatus === 'rejected' ? p.approvalStatus : 'approved';
        const createdAt = typeof p.createdAt === 'number' && p.createdAt > 0 ? Math.round(p.createdAt) : now;

        await tx
          .insert(jalurPhotos)
          .values({
            id,
            jalurId,
            imageUrl,
            caption,
            uploadedBy,
            uploadedByName,
            approvalStatus,
            createdAt,
          })
          .onConflictDoUpdate({
            target: jalurPhotos.id,
            set: { imageUrl, caption, approvalStatus },
          });
        counts.jalurPhotos += 1;
      }
    }

    const existingEventRows = await tx.select({ id: events.id }).from(events);
    const validEventIds = new Set(existingEventRows.map((r) => r.id));

    if (Array.isArray(root.events)) {
      for (const rawEv of root.events) {
        if (!rawEv || typeof rawEv !== 'object') continue;
        const e = rawEv as Record<string, unknown>;
        const id = cleanStr(e.id, 128);
        const namaIven = cleanStr(e.namaIven, LIMITS.EVENT_NAME_MAX);
        if (!id || !LIMITS.ID_PATTERN.test(id) || namaIven.length < LIMITS.EVENT_NAME_MIN) continue;
        const lokasi = cleanStr(e.lokasi, LIMITS.LOKASI_MAX) || 'Tepian Narosa';
        const tanggalMulai = cleanStr(e.tanggalMulai, LIMITS.DATE_MAX) || '2026-08-20';
        const tanggalSelesai = cleanStr(e.tanggalSelesai, LIMITS.DATE_MAX) || tanggalMulai;
        const fotoUrl = isSafeImageUrl(e.fotoUrl) ? cleanStr(e.fotoUrl, LIMITS.IMAGE_URL_MAX) : '';
        const description = cleanStr(e.description, LIMITS.EVENT_DESC_MAX);
        const estimatedJalurCount = Math.max(0, Math.min(500, Math.round(Number(e.estimatedJalurCount) || 0)));
        const bookingSlots = Array.isArray(e.bookingSlots) ? (e.bookingSlots as EventBookingSlot[]).slice(0, 200) : [];
        const eventGallery = Array.isArray(e.eventGallery) ? (e.eventGallery as EventGalleryItem[]).slice(0, 60) : [];
        const champions = Array.isArray(e.champions) ? (e.champions as EventChampionEntry[]).slice(0, 20) : [];
        const streamUrl =
          typeof e.streamUrl === 'string' && /^https?:\/\/\S+$/i.test(e.streamUrl.trim())
            ? e.streamUrl.trim().slice(0, 1500)
            : '';
        const winPoints = Math.max(
          LIMITS.WIN_POINTS_MIN,
          Math.min(LIMITS.WIN_POINTS_MAX, Math.round(Number(e.winPoints) || 10))
        );
        const status: EventStatus =
          e.status === 'Berlangsung' || e.status === 'Selesai' ? e.status : 'Akan Datang';
        const currentRound = Math.max(1, Math.min(30, Math.round(Number(e.currentRound) || 1)));
        const participantIds = Array.isArray(e.participantIds)
          ? e.participantIds.filter((pid): pid is string => typeof pid === 'string' && pid.length > 0).slice(0, 300)
          : [];
        const championJalurId = cleanStr(e.championJalurId, 128);
        const championJalurName = cleanStr(e.championJalurName, LIMITS.JALUR_NAME_MAX);
        const predictionsClosed = Boolean(e.predictionsClosed);
        const rawCloseAt = Number(e.predictionsCloseAt);
        const predictionsCloseAt =
          e.predictionsCloseAt !== null &&
          e.predictionsCloseAt !== undefined &&
          Number.isFinite(rawCloseAt) &&
          rawCloseAt > 0
            ? Math.round(rawCloseAt)
            : null;
        const createdBy = cleanStr(e.createdBy, 128) || actor.uid;
        const createdAt = typeof e.createdAt === 'number' && e.createdAt > 0 ? Math.round(e.createdAt) : now;
        const updatedAt = typeof e.updatedAt === 'number' && e.updatedAt > 0 ? Math.round(e.updatedAt) : now;

        await tx
          .insert(events)
          .values({
            id,
            namaIven,
            lokasi,
            tanggalMulai,
            tanggalSelesai,
            fotoUrl,
            description,
            estimatedJalurCount,
            bookingSlots,
            eventGallery,
            champions,
            streamUrl,
            winPoints,
            status,
            currentRound,
            participantIds,
            championJalurId,
            championJalurName,
            predictionsClosed,
            predictionsCloseAt,
            createdBy,
            createdAt,
            updatedAt,
          })
          .onConflictDoUpdate({
            target: events.id,
            set: {
              namaIven,
              lokasi,
              tanggalMulai,
              tanggalSelesai,
              fotoUrl,
              description,
              estimatedJalurCount,
              bookingSlots,
              eventGallery,
              champions,
              streamUrl,
              winPoints,
              status,
              currentRound,
              participantIds,
              championJalurId,
              championJalurName,
              predictionsClosed,
              predictionsCloseAt,
              updatedAt,
            },
          });
        validEventIds.add(id);
        counts.events += 1;
      }
    }

    const existingRoundRows = await tx.select({ id: rounds.id }).from(rounds);
    const validRoundIds = new Set(existingRoundRows.map((r) => r.id));

    if (Array.isArray(root.rounds)) {
      for (const rawR of root.rounds) {
        if (!rawR || typeof rawR !== 'object') continue;
        const r = rawR as Record<string, unknown>;
        const id = cleanStr(r.id, 128);
        const eventId = cleanStr(r.eventId, 128);
        if (!id || !LIMITS.ID_PATTERN.test(id) || !validEventIds.has(eventId)) continue;
        const dayNumber = Math.max(1, Math.min(LIMITS.DAY_NUMBER_MAX, Math.round(Number(r.dayNumber) || 1)));
        const roundNumber = Math.max(1, Math.min(50, Math.round(Number(r.roundNumber) || 1)));
        const roundName = cleanStr(r.roundName, LIMITS.ROUND_NAME_MAX) || `Putaran ${roundNumber}`;
        const targetJalurCount = Math.max(0, Math.min(500, Math.round(Number(r.targetJalurCount) || 0)));
        const createdAt = typeof r.createdAt === 'number' && r.createdAt > 0 ? Math.round(r.createdAt) : now;
        const updatedAt = typeof r.updatedAt === 'number' && r.updatedAt > 0 ? Math.round(r.updatedAt) : now;

        await tx
          .insert(rounds)
          .values({ id, eventId, dayNumber, roundNumber, roundName, targetJalurCount, createdAt, updatedAt })
          .onConflictDoUpdate({
            target: rounds.id,
            set: { dayNumber, roundNumber, roundName, targetJalurCount, updatedAt },
          });
        validRoundIds.add(id);
        counts.rounds += 1;
      }
    }

    if (Array.isArray(root.matches)) {
      for (const rawM of root.matches) {
        if (!rawM || typeof rawM !== 'object') continue;
        const m = rawM as Record<string, unknown>;
        const id = cleanStr(m.id, 128);
        const eventId = cleanStr(m.eventId, 128);
        const roundId = cleanStr(m.roundId, 128);
        if (!id || !LIMITS.ID_PATTERN.test(id) || !validEventIds.has(eventId) || !validRoundIds.has(roundId)) continue;
        const roundNumber = Math.max(1, Math.min(50, Math.round(Number(m.roundNumber) || 1)));
        const matchOrder = Math.max(1, Math.min(500, Math.round(Number(m.matchOrder) || 1)));
        const matchType: MatchType =
          m.matchType === 'final_segitiga' ||
          m.matchType === 'perebutan_juara_2' ||
          m.matchType === 'perebutan_juara_3_4' ||
          m.matchType === 'perebutan_juara_3_4_cabut_undi'
            ? m.matchType
            : 'regular';
        const winnerSide: WinnerSide =
          m.winnerSide === 'kiri' || m.winnerSide === 'kanan' || m.winnerSide === 'bay'
            ? m.winnerSide
            : 'none';
        const createdAt = typeof m.createdAt === 'number' && m.createdAt > 0 ? Math.round(m.createdAt) : now;
        const updatedAt = typeof m.updatedAt === 'number' && m.updatedAt > 0 ? Math.round(m.updatedAt) : now;

        await tx
          .insert(matches)
          .values({
            id,
            eventId,
            roundId,
            roundNumber,
            matchOrder,
            jalurKiriId: cleanStr(m.jalurKiriId, 128),
            jalurKiriName: cleanStr(m.jalurKiriName, LIMITS.JALUR_NAME_MAX),
            jalurKiriAsal: cleanStr(m.jalurKiriAsal, 200),
            jalurKananId: cleanStr(m.jalurKananId, 128),
            jalurKananName: cleanStr(m.jalurKananName, LIMITS.JALUR_NAME_MAX),
            jalurKananAsal: cleanStr(m.jalurKananAsal, 200),
            isBay: Boolean(m.isBay),
            isRacing: Boolean(m.isRacing),
            matchType,
            winnerSide,
            winnerJalurId: cleanStr(m.winnerJalurId, 128),
            winnerJalurName: cleanStr(m.winnerJalurName, LIMITS.JALUR_NAME_MAX),
            keterangan: cleanStr(m.keterangan, LIMITS.MATCH_NOTE_MAX),
            createdAt,
            updatedAt,
          })
          .onConflictDoUpdate({
            target: matches.id,
            set: {
              roundNumber,
              matchOrder,
              jalurKiriId: cleanStr(m.jalurKiriId, 128),
              jalurKiriName: cleanStr(m.jalurKiriName, LIMITS.JALUR_NAME_MAX),
              jalurKiriAsal: cleanStr(m.jalurKiriAsal, 200),
              jalurKananId: cleanStr(m.jalurKananId, 128),
              jalurKananName: cleanStr(m.jalurKananName, LIMITS.JALUR_NAME_MAX),
              jalurKananAsal: cleanStr(m.jalurKananAsal, 200),
              isBay: Boolean(m.isBay),
              isRacing: Boolean(m.isRacing),
              matchType,
              winnerSide,
              winnerJalurId: cleanStr(m.winnerJalurId, 128),
              winnerJalurName: cleanStr(m.winnerJalurName, LIMITS.JALUR_NAME_MAX),
              keterangan: cleanStr(m.keterangan, LIMITS.MATCH_NOTE_MAX),
              updatedAt,
            },
          });
        counts.matches += 1;
      }
    }

    if (Array.isArray(root.announcements)) {
      for (const rawA of root.announcements) {
        if (!rawA || typeof rawA !== 'object') continue;
        const a = rawA as Record<string, unknown>;
        const id = cleanStr(a.id, 128);
        const title = cleanStr(a.title, LIMITS.ANNOUNCEMENT_TITLE_MAX);
        const content = cleanStr(a.content, LIMITS.ANNOUNCEMENT_CONTENT_MAX);
        if (!id || !LIMITS.ID_PATTERN.test(id) || title.length < LIMITS.ANNOUNCEMENT_TITLE_MIN) continue;
        const category: AnnouncementCategory =
          a.category === 'Keamanan' || a.category === 'Pemeliharaan' || a.category === 'Kebijakan'
            ? a.category
            : 'Umum';
        const authorId = cleanStr(a.authorId, 128) || actor.uid;
        const authorName = cleanStr(a.authorName, LIMITS.DISPLAY_NAME_MAX) || actor.displayName;
        const published = a.published === undefined ? true : Boolean(a.published);
        const createdAt = typeof a.createdAt === 'number' && a.createdAt > 0 ? Math.round(a.createdAt) : now;
        const updatedAt = typeof a.updatedAt === 'number' && a.updatedAt > 0 ? Math.round(a.updatedAt) : now;

        await tx
          .insert(announcements)
          .values({ id, title, content: content || title, category, authorId, authorName, published, createdAt, updatedAt })
          .onConflictDoUpdate({
            target: announcements.id,
            set: { title, content: content || title, category, published, updatedAt },
          });
        counts.announcements += 1;
      }
    }

    if (Array.isArray(root.articles)) {
      for (const rawArt of root.articles) {
        if (!rawArt || typeof rawArt !== 'object') continue;
        const art = rawArt as Record<string, unknown>;
        const id = cleanStr(art.id, 128);
        const title = cleanStr(art.title, LIMITS.ARTICLE_TITLE_MAX);
        const content = cleanStr(art.content, LIMITS.ARTICLE_CONTENT_MAX);
        if (!id || !LIMITS.ID_PATTERN.test(id) || title.length < LIMITS.ARTICLE_TITLE_MIN) continue;
        const rawCat = cleanStr(art.category, LIMITS.ARTICLE_CATEGORY_MAX);
        const category = rawCat.length >= LIMITS.ARTICLE_CATEGORY_MIN ? rawCat : 'Berita';
        const summary = cleanStr(art.summary, LIMITS.ARTICLE_SUMMARY_MAX);
        const imageUrl = isSafeImageUrl(art.imageUrl) ? cleanStr(art.imageUrl, LIMITS.IMAGE_URL_MAX) : '';
        const authorId = cleanStr(art.authorId, 128) || actor.uid;
        const authorName = cleanStr(art.authorName, LIMITS.DISPLAY_NAME_MAX) || actor.displayName;
        const published = art.published === undefined ? true : Boolean(art.published);
        const createdAt = typeof art.createdAt === 'number' && art.createdAt > 0 ? Math.round(art.createdAt) : now;
        const updatedAt = typeof art.updatedAt === 'number' && art.updatedAt > 0 ? Math.round(art.updatedAt) : now;

        await tx
          .insert(articles)
          .values({
            id,
            title,
            category,
            summary,
            content: content || title,
            imageUrl,
            authorId,
            authorName,
            published,
            createdAt,
            updatedAt,
          })
          .onConflictDoUpdate({
            target: articles.id,
            set: { title, category, summary, content: content || title, imageUrl, published, updatedAt },
          });
        counts.articles += 1;
      }
    }

    if (Array.isArray(root.suggestions)) {
      for (const rawS of root.suggestions) {
        if (!rawS || typeof rawS !== 'object') continue;
        const s = rawS as Record<string, unknown>;
        const id = cleanStr(s.id, 128);
        const subject = cleanStr(s.subject, LIMITS.SUGGESTION_SUBJECT_MAX);
        const message = cleanStr(s.message, LIMITS.SUGGESTION_MESSAGE_MAX);
        if (!id || !LIMITS.ID_PATTERN.test(id) || !subject) continue;
        const status: SuggestionStatus =
          s.status === 'Dibaca' || s.status === 'Selesai' ? s.status : 'Baru';
        const createdAt = typeof s.createdAt === 'number' && s.createdAt > 0 ? Math.round(s.createdAt) : now;
        const updatedAt = typeof s.updatedAt === 'number' && s.updatedAt > 0 ? Math.round(s.updatedAt) : now;

        await tx
          .insert(suggestions)
          .values({
            id,
            userId: cleanStr(s.userId, 128),
            userName: cleanStr(s.userName, LIMITS.DISPLAY_NAME_MAX) || 'Pengguna',
            userEmail: cleanStr(s.userEmail, LIMITS.EMAIL_MAX),
            subject,
            message: message || subject,
            status,
            createdAt,
            updatedAt,
          })
          .onConflictDoUpdate({
            target: suggestions.id,
            set: { subject, message: message || subject, status, updatedAt },
          });
        counts.suggestions += 1;
      }
    }

    if (Array.isArray(root.predictions)) {
      for (const rawPr of root.predictions) {
        if (!rawPr || typeof rawPr !== 'object') continue;
        const pr = rawPr as Record<string, unknown>;
        const id = cleanStr(pr.id, 128);
        const userId = cleanStr(pr.userId, 128);
        const eventId = cleanStr(pr.eventId, 128);
        const matchId = cleanStr(pr.matchId, 128);
        const predictedJalurId = cleanStr(pr.predictedJalurId, 128);
        if (!id || !LIMITS.ID_PATTERN.test(id) || !userId || !eventId || !matchId || !predictedJalurId) continue;
        const status: PredictionStatus =
          pr.status === 'won' || pr.status === 'lost' ? pr.status : 'pending';
        const pointsAwarded = Math.max(0, Math.min(1000, Math.round(Number(pr.pointsAwarded) || 0)));
        const createdAt = typeof pr.createdAt === 'number' && pr.createdAt > 0 ? Math.round(pr.createdAt) : now;
        const updatedAt = typeof pr.updatedAt === 'number' && pr.updatedAt > 0 ? Math.round(pr.updatedAt) : now;

        await tx
          .insert(predictions)
          .values({
            id,
            userId,
            userName: cleanStr(pr.userName, LIMITS.DISPLAY_NAME_MAX) || 'Pengguna',
            eventId,
            matchId,
            predictedJalurId,
            predictedJalurName: cleanStr(pr.predictedJalurName, LIMITS.JALUR_NAME_MAX) || 'Jalur',
            status,
            pointsAwarded,
            createdAt,
            updatedAt,
          })
          .onConflictDoUpdate({
            target: predictions.id,
            set: { predictedJalurId, predictedJalurName: cleanStr(pr.predictedJalurName, LIMITS.JALUR_NAME_MAX) || 'Jalur', status, pointsAwarded, updatedAt },
          });
        counts.predictions += 1;
      }
    }

    if (Array.isArray(root.rewardRedemptions)) {
      for (const rawRr of root.rewardRedemptions) {
        if (!rawRr || typeof rawRr !== 'object') continue;
        const rr = rawRr as Record<string, unknown>;
        const id = cleanStr(rr.id, 128);
        const userId = cleanStr(rr.userId, 128);
        const rewardId = cleanStr(rr.rewardId, 80);
        if (!id || !LIMITS.ID_PATTERN.test(id) || !userId || !rewardId) continue;
        const createdAt = typeof rr.createdAt === 'number' && rr.createdAt > 0 ? Math.round(rr.createdAt) : now;

        await tx
          .insert(rewardRedemptions)
          .values({
            id,
            userId,
            userName: cleanStr(rr.userName, LIMITS.DISPLAY_NAME_MAX) || 'Pengguna',
            rewardId,
            rewardTitle: cleanStr(rr.rewardTitle, 120) || 'Hadiah Komunitas',
            costPoints: Math.max(1, Math.min(100000, Math.round(Number(rr.costPoints) || 10))),
            status: cleanStr(rr.status, 40) || 'Diproses',
            createdAt,
          })
          .onConflictDoUpdate({
            target: rewardRedemptions.id,
            set: { status: cleanStr(rr.status, 40) || 'Diproses' },
          });
        counts.rewardRedemptions += 1;
      }
    }
  });

  await appendAuditLogDb(
    actor.uid,
    actor.displayName,
    'RESTORE_DATABASE_BACKUP',
    'database',
    'Backup JSON',
    `Pulihkan backup JSON: ${counts.jalur} jalur, ${counts.events} iven, ${counts.matches} hilir, ${counts.articles} artikel, ${counts.users} pengguna.`
  );
  await bumpDataVersion();

  return {
    restoredAt: Date.now(),
    counts,
  };
}

export {
  announcements,
  appSettings,
  articles,
  auditLogs,
  db,
  events,
  formatJalurAsal,
  jalur,
  jalurPhotos,
  mapArticleRow,
  mapEventRow,
  mapJalurRow,
  mapMatchRow,
  mapPhotoRow,
  mapPredictionRow,
  mapRedemptionRow,
  mapRoundRow,
  mapSuggestionRow,
  matches,
  predictions,
  rewardRedemptions,
  rounds,
  suggestions,
  users,
};
