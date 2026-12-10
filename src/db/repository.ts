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
  type EventBookingSlot,
  type EventChampionEntry,
  type EventGalleryItem,
  type EventStatus,
  type Jalur,
  type JalurPhoto,
  type LandingConfig,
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
  return {
    id: r.id,
    title: r.title,
    category:
      r.category === 'Opini' || r.category === 'Sejarah/Budaya'
        ? (r.category as ArticleCategory)
        : 'Berita',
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
    const [existingJalur, existingEvents, existingArticles] = await Promise.all([
      db.select({ id: jalur.id }).from(jalur).limit(1),
      db.select({ id: events.id }).from(events).limit(1),
      db.select({ id: articles.id }).from(articles).limit(1),
    ]);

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
    return result[0]?.version || 1;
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
