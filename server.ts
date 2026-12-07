import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';

dotenv.config();

let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum tersedia pada Settings > Secrets.');
  }
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return geminiClient;
}

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'alkissaputra@gmail.com').trim().toLowerCase();
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'undian-pacu-db.json');

const LIMITS = {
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

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

type UserRole = 'admin' | 'user';
type AccountStatus = 'active' | 'suspended';
type ApprovalStatus = 'pending' | 'approved' | 'rejected';
type EventStatus = 'Akan Datang' | 'Berlangsung' | 'Selesai';
type WinnerSide = 'kiri' | 'kanan' | 'bay' | 'none';
type AnnouncementCategory = 'Umum' | 'Keamanan' | 'Pemeliharaan' | 'Kebijakan';
type PdfWatermarkColor = 'red' | 'amber' | 'slate' | 'black';
type PdfWatermarkLayout = 'diagonal' | 'tiled';

interface StoredUser {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  department: string;
  phone: string;
  role: UserRole;
  status: AccountStatus;
  approvalStatus: ApprovalStatus;
  passwordHash: string;
  passwordSalt: string;
  tokenVersion?: number;
  passwordResetRequestedAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

interface StoredJalur {
  id: string;
  namaJalur: string;
  desaAsal: string;
  kecamatanAsal: string;
  kabupatenAsal: string;
  alamatSingkat?: string;
  fotoUrl: string;
  totalPoints: number;
  totalWins: number;
  totalEvents: number;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

interface StoredJalurPhoto {
  id: string;
  jalurId: string;
  imageUrl: string;
  caption: string;
  uploadedBy: string;
  createdAt: number;
}

interface StoredEvent {
  id: string;
  namaIven: string;
  lokasi: string;
  tanggalMulai: string;
  tanggalSelesai?: string;
  fotoUrl: string;
  winPoints: number;
  status: EventStatus;
  currentRound: number;
  participantIds: string[];
  championJalurId: string;
  championJalurName: string;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

interface StoredRound {
  id: string;
  eventId: string;
  dayNumber: number;
  roundNumber: number;
  roundName: string;
  targetJalurCount?: number;
  createdAt: number;
  updatedAt: number;
}

interface StoredMatch {
  id: string;
  eventId: string;
  roundId: string;
  roundNumber: number;
  matchOrder: number;
  jalurKiriId: string;
  jalurKiriName: string;
  jalurKiriAsal: string;
  jalurKananId: string;
  jalurKananName: string;
  jalurKananAsal: string;
  isBay: boolean;
  isRacing?: boolean;
  winnerSide: WinnerSide;
  winnerJalurId: string;
  winnerJalurName: string;
  keterangan: string;
  createdAt: number;
  updatedAt: number;
}

interface StoredAnnouncement {
  id: string;
  title: string;
  content: string;
  category: AnnouncementCategory;
  authorId: string;
  authorName: string;
  published: boolean;
  createdAt: number;
  updatedAt: number;
}

interface StoredAuditLog {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  targetId: string;
  targetLabel: string;
  details: string;
  createdAt: number;
}

interface StoredLandingConfig {
  brandTitle: string;
  heroKicker: string;
  heroTitle: string;
  heroDescription: string;
  noticeText: string;
  heroImageUrl: string;
  heroImageAlt: string;
  showPhotoOverlay: boolean;
  heroOverlayKicker: string;
  heroOverlayText: string;
  showFeatureCards: boolean;
  card1Title: string;
  card1Description: string;
  card2Title: string;
  card2Description: string;
  card3Title: string;
  card3Description: string;
  footerLeftText: string;
  footerRightText: string;
  updatedAt: number | null;
}

const DEFAULT_LANDING_CONFIG: StoredLandingConfig = {
  brandTitle: 'Undian Pacu',
  heroKicker: 'Sistem Undian Pacu Jalur · Bagan Gugur Real-Time · Klasemen Poin',
  heroTitle: 'Undian Pacu — Portal Resmi Iven & Jalur',
  heroDescription:
    'Pantau jadwal pertandingan Jalan Kiri dan Jalan Kanan secara real-time dengan sistem gugur, klasemen poin kemenangan lintas iven, serta profil lengkap desa, kecamatan, dan kabupaten setiap jalur.',
  noticeText: '',
  heroImageUrl: '',
  heroImageAlt: 'Perlombaan tradisional Pacu Jalur',
  showPhotoOverlay: true,
  heroOverlayKicker: 'Jalan Kiri vs Jalan Kanan · Sistem Gugur & Bay · Ranking Poin Jalur',
  heroOverlayText:
    'Pantau pasangan hilir tiap putaran, pemenang real-time, dan klasemen poin seluruh jalur dalam satu tempat.',
  showFeatureCards: true,
  card1Title: '01. Iven & Bagan Sistem Gugur',
  card1Description:
    'Menampilkan pasangan Jalan Kiri vs Jalan Kanan (atau Bay jika tanpa lawan), nama tiap putaran, serta hasil pemenang pertandingan secara real-time.',
  card2Title: '02. Profil Jalur & Ranking Poin',
  card2Description:
    'Menampilkan profil lengkap tiap jalur mulai dari nama jalur, desa, kecamatan, kabupaten asal, galeri foto, hingga peringkat poin akumulatif lintas iven.',
  card3Title: '03. Login Wajib Verifikasi ACC',
  card3Description:
    'Setiap akun baru wajib mendapat persetujuan ACC terlebih dahulu sebelum dapat mengakses data iven. Pengguna dapat mengatur profil, ubah nama, serta meminta reset kata sandi.',
  footerLeftText: 'Undian Pacu · Sistem Iven & Klasemen Jalur',
  footerRightText: 'Autentikasi Terverifikasi & Pembaruan Real-Time',
  updatedAt: null,
};

function normalizeLandingConfig(raw?: Partial<StoredLandingConfig> | null): StoredLandingConfig {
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
    heroKicker: strOrEmpty(src.heroKicker, LIMITS.LANDING_KICKER_MAX) || (src.heroKicker === '' ? '' : DEFAULT_LANDING_CONFIG.heroKicker),
    heroTitle: strOrDefault(src.heroTitle, DEFAULT_LANDING_CONFIG.heroTitle, LIMITS.LANDING_TITLE_MAX),
    heroDescription: strOrDefault(src.heroDescription, DEFAULT_LANDING_CONFIG.heroDescription, LIMITS.LANDING_DESC_MAX),
    noticeText: strOrEmpty(src.noticeText, LIMITS.LANDING_NOTICE_MAX),
    heroImageUrl:
      typeof src.heroImageUrl === 'string' && isSafeImageUrl(src.heroImageUrl)
        ? src.heroImageUrl.trim().slice(0, LIMITS.IMAGE_URL_MAX)
        : '',
    heroImageAlt: strOrDefault(src.heroImageAlt, DEFAULT_LANDING_CONFIG.heroImageAlt, LIMITS.LANDING_ALT_MAX),
    showPhotoOverlay: typeof src.showPhotoOverlay === 'boolean' ? src.showPhotoOverlay : DEFAULT_LANDING_CONFIG.showPhotoOverlay,
    heroOverlayKicker:
      src.heroOverlayKicker === ''
        ? ''
        : strOrDefault(src.heroOverlayKicker, DEFAULT_LANDING_CONFIG.heroOverlayKicker, LIMITS.LANDING_KICKER_MAX),
    heroOverlayText:
      src.heroOverlayText === ''
        ? ''
        : strOrDefault(src.heroOverlayText, DEFAULT_LANDING_CONFIG.heroOverlayText, LIMITS.LANDING_DESC_MAX),
    showFeatureCards: typeof src.showFeatureCards === 'boolean' ? src.showFeatureCards : DEFAULT_LANDING_CONFIG.showFeatureCards,
    card1Title: strOrDefault(src.card1Title, DEFAULT_LANDING_CONFIG.card1Title, LIMITS.LANDING_CARD_TITLE_MAX),
    card1Description: strOrDefault(src.card1Description, DEFAULT_LANDING_CONFIG.card1Description, LIMITS.LANDING_CARD_DESC_MAX),
    card2Title: strOrDefault(src.card2Title, DEFAULT_LANDING_CONFIG.card2Title, LIMITS.LANDING_CARD_TITLE_MAX),
    card2Description: strOrDefault(src.card2Description, DEFAULT_LANDING_CONFIG.card2Description, LIMITS.LANDING_CARD_DESC_MAX),
    card3Title: strOrDefault(src.card3Title, DEFAULT_LANDING_CONFIG.card3Title, LIMITS.LANDING_CARD_TITLE_MAX),
    card3Description: strOrDefault(src.card3Description, DEFAULT_LANDING_CONFIG.card3Description, LIMITS.LANDING_CARD_DESC_MAX),
    footerLeftText: strOrDefault(src.footerLeftText, DEFAULT_LANDING_CONFIG.footerLeftText, LIMITS.LANDING_FOOTER_MAX),
    footerRightText: strOrDefault(src.footerRightText, DEFAULT_LANDING_CONFIG.footerRightText, LIMITS.LANDING_FOOTER_MAX),
    updatedAt: typeof src.updatedAt === 'number' ? src.updatedAt : null,
  };
}

interface StoredPdfWatermarkConfig {
  enabled: boolean;
  text: string;
  subtext: string;
  color: PdfWatermarkColor;
  opacity: number;
  angle: number;
  fontSize: number;
  layout: PdfWatermarkLayout;
  kopHeaderLine: string;
  kopTitle: string;
  kopSubLine: string;
  exportPrimaryColor: string;
  exportAccentColor: string;
  updatedAt: number | null;
}

const DEFAULT_PDF_WATERMARK_CONFIG: StoredPdfWatermarkConfig = {
  enabled: true,
  text: 'UNDIAN PACU RESMI',
  subtext: 'Dokumen Jadwal & Hasil Aduan Pacu',
  color: 'red',
  opacity: 0.14,
  angle: -32,
  fontSize: 42,
  layout: 'diagonal',
  kopHeaderLine: 'PANITIA PELAKSANA FESTIVAL PACU JALUR',
  kopTitle: '',
  kopSubLine: '',
  exportPrimaryColor: '#991B1B',
  exportAccentColor: '#F59E0B',
  updatedAt: null,
};

function normalizeHexColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.trim().toUpperCase();
  return HEX_COLOR_PATTERN.test(cleaned) ? cleaned : fallback;
}

function normalizePdfWatermarkConfig(raw?: Partial<StoredPdfWatermarkConfig> | null): StoredPdfWatermarkConfig {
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
  const opacityNum = typeof src.opacity === 'number' && Number.isFinite(src.opacity) ? src.opacity : DEFAULT_PDF_WATERMARK_CONFIG.opacity;
  const opacity = Math.min(LIMITS.WATERMARK_OPACITY_MAX, Math.max(LIMITS.WATERMARK_OPACITY_MIN, Number(opacityNum.toFixed(2))));
  const angleNum = typeof src.angle === 'number' && Number.isFinite(src.angle) ? Math.round(src.angle) : DEFAULT_PDF_WATERMARK_CONFIG.angle;
  const angle = Math.min(LIMITS.WATERMARK_ANGLE_MAX, Math.max(LIMITS.WATERMARK_ANGLE_MIN, angleNum));
  const fontNum = typeof src.fontSize === 'number' && Number.isFinite(src.fontSize) ? Math.round(src.fontSize) : DEFAULT_PDF_WATERMARK_CONFIG.fontSize;
  const fontSize = Math.min(LIMITS.WATERMARK_FONT_MAX, Math.max(LIMITS.WATERMARK_FONT_MIN, fontNum));

  const kopHeaderLine =
    typeof src.kopHeaderLine === 'string'
      ? src.kopHeaderLine.trim().slice(0, LIMITS.KOP_HEADER_MAX)
      : DEFAULT_PDF_WATERMARK_CONFIG.kopHeaderLine;
  const kopTitle =
    typeof src.kopTitle === 'string'
      ? src.kopTitle.trim().slice(0, LIMITS.KOP_TITLE_MAX)
      : DEFAULT_PDF_WATERMARK_CONFIG.kopTitle;
  const kopSubLine =
    typeof src.kopSubLine === 'string'
      ? src.kopSubLine.trim().slice(0, LIMITS.KOP_SUBLINE_MAX)
      : DEFAULT_PDF_WATERMARK_CONFIG.kopSubLine;
  const exportPrimaryColor = normalizeHexColor(
    src.exportPrimaryColor,
    DEFAULT_PDF_WATERMARK_CONFIG.exportPrimaryColor
  );
  const exportAccentColor = normalizeHexColor(
    src.exportAccentColor,
    DEFAULT_PDF_WATERMARK_CONFIG.exportAccentColor
  );

  return {
    enabled,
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
    exportPrimaryColor,
    exportAccentColor,
    updatedAt: typeof src.updatedAt === 'number' ? src.updatedAt : null,
  };
}

interface AppDatabase {
  version: number;
  adminCredentialHash: string;
  adminCredentialSalt: string;
  landingConfig: StoredLandingConfig;
  pdfWatermarkConfig: StoredPdfWatermarkConfig;
  users: StoredUser[];
  jalur: StoredJalur[];
  jalurPhotos: StoredJalurPhoto[];
  events: StoredEvent[];
  rounds: StoredRound[];
  matches: StoredMatch[];
  announcements: StoredAnnouncement[];
  auditLogs: StoredAuditLog[];
}

function createEmptyDb(): AppDatabase {
  return {
    version: 1,
    adminCredentialHash: '',
    adminCredentialSalt: '',
    landingConfig: { ...DEFAULT_LANDING_CONFIG },
    pdfWatermarkConfig: { ...DEFAULT_PDF_WATERMARK_CONFIG },
    users: [],
    jalur: [],
    jalurPhotos: [],
    events: [],
    rounds: [],
    matches: [],
    announcements: [],
    auditLogs: [],
  };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadDb(): AppDatabase {
  ensureDataDir();
  if (!fs.existsSync(DB_PATH)) {
    const initial = createEmptyDb();
    saveDb(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AppDatabase>;
    return {
      version: typeof parsed.version === 'number' ? parsed.version : 1,
      adminCredentialHash: typeof parsed.adminCredentialHash === 'string' ? parsed.adminCredentialHash : '',
      adminCredentialSalt: typeof parsed.adminCredentialSalt === 'string' ? parsed.adminCredentialSalt : '',
      landingConfig: normalizeLandingConfig(parsed.landingConfig),
      pdfWatermarkConfig: normalizePdfWatermarkConfig(parsed.pdfWatermarkConfig),
      users: Array.isArray(parsed.users)
        ? parsed.users.map((u) => ({
            ...u,
            tokenVersion: typeof u.tokenVersion === 'number' ? u.tokenVersion : 1,
            passwordResetRequestedAt:
              typeof u.passwordResetRequestedAt === 'number' ? u.passwordResetRequestedAt : null,
          }))
        : [],
      jalur: Array.isArray(parsed.jalur)
        ? parsed.jalur.map((j) => ({
            ...j,
            kabupatenAsal: typeof j.kabupatenAsal === 'string' ? j.kabupatenAsal : '',
            alamatSingkat: typeof j.alamatSingkat === 'string' ? j.alamatSingkat : '',
          }))
        : [],
      jalurPhotos: Array.isArray(parsed.jalurPhotos) ? parsed.jalurPhotos : [],
      events: Array.isArray(parsed.events)
        ? parsed.events.map((ev) => ({
            ...ev,
            tanggalSelesai: typeof ev.tanggalSelesai === 'string' ? ev.tanggalSelesai : ev.tanggalMulai || '',
          }))
        : [],
      rounds: Array.isArray(parsed.rounds)
        ? parsed.rounds.map((r) => ({
            ...r,
            dayNumber: typeof r.dayNumber === 'number' && r.dayNumber >= 1 ? r.dayNumber : 1,
          }))
        : [],
      matches: Array.isArray(parsed.matches)
        ? parsed.matches.map((m) => ({
            ...m,
            isRacing: Boolean(m.isRacing) && m.winnerSide === 'none' && !m.isBay,
            keterangan: typeof m.keterangan === 'string' ? m.keterangan : '',
          }))
        : [],
      announcements: Array.isArray(parsed.announcements) ? parsed.announcements : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    };
  } catch {
    return createEmptyDb();
  }
}

function saveDb(db: AppDatabase): void {
  ensureDataDir();
  const tmpPath = `${DB_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

let store: AppDatabase = loadDb();

function commitDb(): void {
  store.version += 1;
  saveDb(store);
}

// --- Security & Validation Helpers ---

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isValidIdParam(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && LIMITS.ID_PATTERN.test(id);
}

function isSafeImageUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return true;
  if (trimmed.length > LIMITS.IMAGE_URL_MAX) return false;
  if (/^https?:\/\/\S+$/i.test(trimmed)) return trimmed.length <= 1500;
  if (/^\/src\/assets\/[a-zA-Z0-9_./-]+$/.test(trimmed)) return trimmed.length <= 500;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return true;
  return false;
}

function newId(prefix = 'id'): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, usedSalt, 64).toString('hex');
  return { hash: derived, salt: usedSalt };
}

function verifyPasswordHash(password: string, storedHash: string, storedSalt: string): boolean {
  if (!storedHash || !storedSalt) return false;
  const derived = crypto.scryptSync(password, storedSalt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function verifyEnvPassword(password: string, envPassword: string): boolean {
  const a = crypto.createHash('sha256').update(password).digest();
  const b = crypto.createHash('sha256').update(envPassword).digest();
  return crypto.timingSafeEqual(a, b);
}

function signSessionToken(uid: string, tokenVersion = 1): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid,
      tv: tokenVersion,
      exp: Date.now() + SESSION_TTL_MS,
      nonce: crypto.randomBytes(8).toString('hex'),
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): { uid: string; tv: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      tv?: number;
      exp?: number;
    };
    if (!parsed.uid || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return {
      uid: parsed.uid,
      tv: typeof parsed.tv === 'number' ? parsed.tv : 1,
    };
  } catch {
    return null;
  }
}

function sanitizeUser(u: StoredUser) {
  return {
    uid: u.uid,
    displayName: u.displayName,
    email: u.email,
    photoURL: u.photoURL,
    department: u.department,
    phone: u.phone,
    role: u.role,
    status: u.status,
    approvalStatus: u.approvalStatus,
    passwordResetRequestedAt: u.passwordResetRequestedAt || null,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

function isBootstrappedAdminEmail(email: string): boolean {
  return email.trim().toLowerCase() === ADMIN_EMAIL;
}

function isUserAdmin(u: StoredUser): boolean {
  return isBootstrappedAdminEmail(u.email) || u.role === 'admin';
}

function isUserApproved(u: StoredUser): boolean {
  return u.status === 'active' && (isUserAdmin(u) || u.approvalStatus === 'approved');
}

function getEnvAdminPassword(): string {
  return (process.env.ADMIN_PASSWORD || '').trim();
}

function needsAdminBootstrap(): boolean {
  return !getEnvAdminPassword() && !store.adminCredentialHash;
}

function appendAuditLog(
  actorId: string,
  actorName: string,
  action: string,
  targetId: string,
  targetLabel: string,
  details: string
): void {
  store.auditLogs.unshift({
    id: newId('log'),
    actorId,
    actorName: cleanStr(actorName, LIMITS.DISPLAY_NAME_MAX) || 'Administrator',
    action: cleanStr(action, LIMITS.AUDIT_ACTION_MAX),
    targetId,
    targetLabel: cleanStr(targetLabel, LIMITS.AUDIT_TARGET_LABEL_MAX) || targetId,
    details: cleanStr(details, LIMITS.AUDIT_DETAILS_MAX),
    createdAt: Date.now(),
  });
  if (store.auditLogs.length > 300) {
    store.auditLogs = store.auditLogs.slice(0, 300);
  }
}

function recalculateAllJalurPointsInStore(): void {
  const eventPointsMap = new Map<string, number>();
  const eventParticipationCount = new Map<string, number>();

  for (const ev of store.events) {
    eventPointsMap.set(ev.id, Number(ev.winPoints) || 0);
    for (const jId of ev.participantIds || []) {
      eventParticipationCount.set(jId, (eventParticipationCount.get(jId) || 0) + 1);
    }
  }

  const winsMap = new Map<string, number>();
  const pointsMap = new Map<string, number>();

  for (const m of store.matches) {
    if ((m.winnerSide === 'kiri' || m.winnerSide === 'kanan') && m.winnerJalurId) {
      const pts = eventPointsMap.get(m.eventId) || 0;
      winsMap.set(m.winnerJalurId, (winsMap.get(m.winnerJalurId) || 0) + 1);
      pointsMap.set(m.winnerJalurId, (pointsMap.get(m.winnerJalurId) || 0) + pts);
    }
  }

  const now = Date.now();
  for (const j of store.jalur) {
    const nextWins = winsMap.get(j.id) || 0;
    const nextPoints = pointsMap.get(j.id) || 0;
    const nextEvents = eventParticipationCount.get(j.id) || 0;
    if (j.totalWins !== nextWins || j.totalPoints !== nextPoints || j.totalEvents !== nextEvents) {
      j.totalWins = nextWins;
      j.totalPoints = nextPoints;
      j.totalEvents = nextEvents;
      j.updatedAt = now;
    }
  }
}

function formatJalurAsal(j: StoredJalur): string {
  return [j.desaAsal, j.kecamatanAsal, j.kabupatenAsal].filter(Boolean).join(', ');
}

function cleanupEmptyWaitingSlotsForJalur(
  eventId: string,
  roundNumber: number,
  jalurId: string,
  excludeMatchId?: string
): void {
  if (!jalurId) return;
  store.matches = store.matches.filter((m) => {
    if (m.id === excludeMatchId) return true;
    if (m.eventId !== eventId || m.roundNumber !== roundNumber) return true;
    const isWaitingSolo = !m.isBay && !m.jalurKananId && m.jalurKiriId === jalurId;
    return !isWaitingSolo;
  });
}

function removeJalurFromSubsequentRounds(
  eventId: string,
  fromRoundNumber: number,
  jalurId: string
): void {
  if (!jalurId) return;
  const affectedMatches = store.matches
    .filter(
      (m) =>
        m.eventId === eventId &&
        m.roundNumber > fromRoundNumber &&
        (m.jalurKiriId === jalurId || m.jalurKananId === jalurId)
    )
    .sort((a, b) => a.roundNumber - b.roundNumber);

  for (const m of affectedMatches) {
    if (m.winnerJalurId === jalurId) {
      removeJalurFromSubsequentRounds(eventId, m.roundNumber, jalurId);
    }

    if (!m.jalurKananId && m.jalurKiriId === jalurId) {
      store.matches = store.matches.filter((item) => item.id !== m.id);
      continue;
    }

    if (m.winnerSide === 'none') {
      if (m.jalurKananId === jalurId) {
        m.jalurKananId = '';
        m.jalurKananName = '';
        m.jalurKananAsal = '';
        m.updatedAt = Date.now();
      } else if (m.jalurKiriId === jalurId && m.jalurKananId) {
        m.jalurKiriId = m.jalurKananId;
        m.jalurKiriName = m.jalurKananName;
        m.jalurKiriAsal = m.jalurKananAsal;
        m.jalurKananId = '';
        m.jalurKananName = '';
        m.jalurKananAsal = '';
        m.updatedAt = Date.now();
      }
    }
  }
}

function ensureBootstrappedAdminUserRecord(hash = '', salt = ''): StoredUser {
  const existing = store.users.find((u) => u.email.toLowerCase() === ADMIN_EMAIL);
  const now = Date.now();
  if (existing) {
    existing.role = 'admin';
    existing.approvalStatus = 'approved';
    existing.status = 'active';
    if (hash && salt) {
      existing.passwordHash = hash;
      existing.passwordSalt = salt;
    }
    existing.updatedAt = now;
    return existing;
  }

  const created: StoredUser = {
    uid: newId('usr'),
    displayName: 'Administrator',
    email: ADMIN_EMAIL,
    photoURL: '',
    department: 'Panitia Undian Pacu',
    phone: '',
    role: 'admin',
    status: 'active',
    approvalStatus: 'approved',
    passwordHash: hash,
    passwordSalt: salt,
    tokenVersion: 1,
    passwordResetRequestedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  store.users.unshift(created);
  return created;
}

// --- Express Middleware ---

interface AuthedRequest extends Request {
  authUser?: StoredUser;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi login diperlukan.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const verified = verifySessionToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Sesi login tidak valid atau sudah berakhir.' });
    return;
  }
  const user = store.users.find((u) => u.uid === verified.uid);
  if (!user || (user.tokenVersion || 1) !== verified.tv) {
    res.status(401).json({ error: 'Sesi login sudah berakhir atau sandi telah diperbarui.' });
    return;
  }
  req.authUser = user;
  next();
}

function requireApproved(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    const u = req.authUser!;
    if (!isUserApproved(u)) {
      res.status(403).json({ error: 'Akun Anda belum mendapatkan persetujuan ACC Administrator atau sedang ditangguhkan.' });
      return;
    }
    next();
  });
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    const u = req.authUser!;
    if (u.status !== 'active' || !isUserAdmin(u)) {
      res.status(403).json({ error: 'Akses ditolak. Diperlukan hak akses Administrator.' });
      return;
    }
    next();
  });
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // --- Public Pre-Login Config Route ---

  app.get('/api/public/landing', (_req, res) => {
    res.json({
      version: store.version,
      landingConfig: store.landingConfig,
    });
  });

  // --- Auth Routes ---

  app.get('/api/auth/admin-status', (_req, res) => {
    res.json({
      adminEmail: ADMIN_EMAIL,
      needsBootstrap: needsAdminBootstrap(),
      envOverrideActive: Boolean(getEnvAdminPassword()),
    });
  });

  app.post('/api/auth/admin-bootstrap', (req, res) => {
    if (!needsAdminBootstrap()) {
      res.status(409).json({ error: 'Kata sandi Administrator sudah diaktifkan sebelumnya.' });
      return;
    }

    const email = cleanStr(req.body?.email, LIMITS.EMAIL_MAX).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (email !== ADMIN_EMAIL) {
      res.status(400).json({ error: `Email Administrator awal harus ${ADMIN_EMAIL}.` });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Kata sandi Administrator minimal 6 karakter.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    store.adminCredentialHash = hash;
    store.adminCredentialSalt = salt;
    const adminUser = ensureBootstrappedAdminUserRecord(hash, salt);
    appendAuditLog(
      adminUser.uid,
      adminUser.displayName,
      'Aktivasi Admin Pertama',
      adminUser.uid,
      adminUser.email,
      'Kredensial Administrator lokal diaktifkan untuk pertama kali.'
    );
    commitDb();

    const token = signSessionToken(adminUser.uid, adminUser.tokenVersion || 1);
    res.json({ token, user: sanitizeUser(adminUser), version: store.version });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = cleanStr(req.body?.email, LIMITS.EMAIL_MAX).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !LIMITS.EMAIL_PATTERN.test(email) || !password) {
      res.status(400).json({ error: 'Masukkan alamat email dan kata sandi yang valid.' });
      return;
    }

    const envAdminPass = getEnvAdminPassword();

    if (isBootstrappedAdminEmail(email)) {
      if (envAdminPass) {
        if (!verifyEnvPassword(password, envAdminPass)) {
          res.status(401).json({ error: 'Email atau kata sandi tidak sesuai.' });
          return;
        }
        const adminUser = ensureBootstrappedAdminUserRecord();
        commitDb();
        const token = signSessionToken(adminUser.uid, adminUser.tokenVersion || 1);
        res.json({ token, user: sanitizeUser(adminUser), version: store.version });
        return;
      }

      if (!store.adminCredentialHash || !store.adminCredentialSalt) {
        res.status(401).json({
          error: 'Akun Administrator belum diaktifkan. Silakan atur kata sandi admin pertama kali di formulir /admin1.',
        });
        return;
      }

      if (!verifyPasswordHash(password, store.adminCredentialHash, store.adminCredentialSalt)) {
        res.status(401).json({ error: 'Email atau kata sandi tidak sesuai.' });
        return;
      }

      const adminUser = ensureBootstrappedAdminUserRecord();
      commitDb();
      const token = signSessionToken(adminUser.uid, adminUser.tokenVersion || 1);
      res.json({ token, user: sanitizeUser(adminUser), version: store.version });
      return;
    }

    const found = store.users.find((u) => u.email.toLowerCase() === email);
    if (!found || !verifyPasswordHash(password, found.passwordHash, found.passwordSalt)) {
      res.status(401).json({ error: 'Email atau kata sandi tidak sesuai.' });
      return;
    }

    const token = signSessionToken(found.uid, found.tokenVersion || 1);
    res.json({ token, user: sanitizeUser(found), version: store.version });
  });

  app.post('/api/auth/register', (req, res) => {
    const displayName = cleanStr(req.body?.displayName, LIMITS.DISPLAY_NAME_MAX);
    const email = cleanStr(req.body?.email, LIMITS.EMAIL_MAX).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (displayName.length < LIMITS.DISPLAY_NAME_MIN) {
      res.status(400).json({ error: 'Nama lengkap wajib diisi.' });
      return;
    }
    if (!email || !LIMITS.EMAIL_PATTERN.test(email)) {
      res.status(400).json({ error: 'Format alamat email tidak valid.' });
      return;
    }
    if (isBootstrappedAdminEmail(email)) {
      res.status(400).json({ error: 'Alamat email ini tidak dapat didaftarkan melalui formulir pengguna.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Kata sandi minimal 6 karakter.' });
      return;
    }
    if (store.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'Alamat email ini sudah terdaftar. Silakan masuk menggunakan akun tersebut.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const now = Date.now();
    const newUser: StoredUser = {
      uid: newId('usr'),
      displayName,
      email,
      photoURL: '',
      department: '',
      phone: '',
      role: 'user',
      status: 'active',
      approvalStatus: 'pending',
      passwordHash: hash,
      passwordSalt: salt,
      tokenVersion: 1,
      passwordResetRequestedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    store.users.unshift(newUser);
    commitDb();

    const token = signSessionToken(newUser.uid, newUser.tokenVersion || 1);
    res.status(201).json({ token, user: sanitizeUser(newUser), version: store.version });
  });

  app.post('/api/auth/request-password-reset', (req, res) => {
    const email = cleanStr(req.body?.email, LIMITS.EMAIL_MAX).toLowerCase();
    if (!email || !LIMITS.EMAIL_PATTERN.test(email)) {
      res.status(400).json({ error: 'Masukkan alamat email yang valid.' });
      return;
    }

    const found = store.users.find(
      (u) => u.email.toLowerCase() === email && !isBootstrappedAdminEmail(u.email) && u.status === 'active'
    );
    if (found) {
      found.passwordResetRequestedAt = Date.now();
      found.updatedAt = Date.now();
      commitDb();
    }

    res.json({
      ok: true,
      message:
        'Jika alamat email terdaftar dan aktif, permintaan reset sandi telah dikirim ke Administrator untuk diproses.',
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: sanitizeUser(req.authUser!), version: store.version });
  });

  app.get('/api/sync', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: sanitizeUser(req.authUser!), version: store.version });
  });

  app.patch('/api/profile', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.status !== 'active') {
      res.status(403).json({ error: 'Akun sedang ditangguhkan.' });
      return;
    }
    const displayName = cleanStr(req.body?.displayName, LIMITS.DISPLAY_NAME_MAX);
    const department = cleanStr(req.body?.department, LIMITS.DEPARTMENT_MAX);
    const phone = cleanStr(req.body?.phone, LIMITS.PHONE_MAX);

    if (displayName.length < LIMITS.DISPLAY_NAME_MIN) {
      res.status(400).json({ error: 'Nama lengkap wajib diisi.' });
      return;
    }

    user.displayName = displayName;
    user.department = department;
    user.phone = phone;
    user.updatedAt = Date.now();
    commitDb();

    res.json({ user: sanitizeUser(user), version: store.version });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (user.status !== 'active') {
      res.status(403).json({ error: 'Akun sedang ditangguhkan.' });
      return;
    }

    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'Kata sandi baru minimal 6 karakter.' });
      return;
    }

    if (isBootstrappedAdminEmail(user.email) && getEnvAdminPassword()) {
      res.status(400).json({
        error: 'Kata sandi Administrator sedang dikelola melalui variabel lingkungan ADMIN_PASSWORD.',
      });
      return;
    }

    const currentValid =
      isBootstrappedAdminEmail(user.email) && store.adminCredentialHash
        ? verifyPasswordHash(currentPassword, store.adminCredentialHash, store.adminCredentialSalt)
        : verifyPasswordHash(currentPassword, user.passwordHash, user.passwordSalt);

    if (!currentValid) {
      res.status(401).json({ error: 'Kata sandi saat ini tidak sesuai.' });
      return;
    }

    const { hash, salt } = hashPassword(newPassword);
    user.passwordHash = hash;
    user.passwordSalt = salt;
    user.tokenVersion = (user.tokenVersion || 1) + 1;
    user.passwordResetRequestedAt = null;
    user.updatedAt = Date.now();
    if (isBootstrappedAdminEmail(user.email)) {
      store.adminCredentialHash = hash;
      store.adminCredentialSalt = salt;
    }
    commitDb();

    const refreshedToken = signSessionToken(user.uid, user.tokenVersion);
    res.json({ ok: true, token: refreshedToken, version: store.version });
  });

  // --- Approved User Portal Read Routes ---

  app.get('/api/portal-data', requireApproved, (req: AuthedRequest, res) => {
    const admin = isUserAdmin(req.authUser!);
    const events = [...store.events].sort((a, b) => b.createdAt - a.createdAt);
    const jalur = [...store.jalur].sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      if (b.totalWins !== a.totalWins) return b.totalWins - a.totalWins;
      return a.namaJalur.localeCompare(b.namaJalur, 'id');
    });
    const jalurPhotos = [...store.jalurPhotos].sort((a, b) => b.createdAt - a.createdAt);
    const announcements = store.announcements
      .filter((a) => admin || a.published)
      .sort((a, b) => b.createdAt - a.createdAt);

    res.json({ version: store.version, events, jalur, jalurPhotos, announcements });
  });

  app.get('/api/events/:eventId/draw', requireApproved, (req, res) => {
    const { eventId } = req.params;
    if (!isValidIdParam(eventId)) {
      res.status(400).json({ error: 'ID iven tidak valid.' });
      return;
    }
    const rounds = store.rounds
      .filter((r) => r.eventId === eventId)
      .sort((a, b) => a.roundNumber - b.roundNumber);
    const matches = store.matches
      .filter((m) => m.eventId === eventId)
      .sort((a, b) =>
        a.roundNumber !== b.roundNumber ? a.roundNumber - b.roundNumber : a.matchOrder - b.matchOrder
      );

    res.json({
      version: store.version,
      rounds,
      matches,
      pdfWatermarkConfig: store.pdfWatermarkConfig,
    });
  });

  app.get('/api/watermark', requireApproved, (_req, res) => {
    res.json({ version: store.version, pdfWatermarkConfig: store.pdfWatermarkConfig });
  });

  app.get('/api/jalur/:jalurId/matches', requireApproved, (req, res) => {
    const { jalurId } = req.params;
    if (!isValidIdParam(jalurId)) {
      res.status(400).json({ error: 'ID jalur tidak valid.' });
      return;
    }
    const matches = store.matches
      .filter((m) => m.jalurKiriId === jalurId || m.jalurKananId === jalurId)
      .sort((a, b) => b.roundNumber - a.roundNumber);
    res.json({ version: store.version, matches });
  });

  app.get('/api/head-to-head', requireApproved, (req, res) => {
    const jalurAId = typeof req.query.jalurA === 'string' ? req.query.jalurA.trim() : '';
    const jalurBId = typeof req.query.jalurB === 'string' ? req.query.jalurB.trim() : '';

    if (!isValidIdParam(jalurAId) || !isValidIdParam(jalurBId)) {
      res.status(400).json({ error: 'Pilih dua jalur yang valid untuk perbandingan Head to Head.' });
      return;
    }
    if (jalurAId === jalurBId) {
      res.status(400).json({ error: 'Jalur pertama dan kedua tidak boleh sama.' });
      return;
    }

    const jalurA = store.jalur.find((j) => j.id === jalurAId);
    const jalurB = store.jalur.find((j) => j.id === jalurBId);
    if (!jalurA || !jalurB) {
      res.status(404).json({ error: 'Salah satu jalur tidak ditemukan.' });
      return;
    }

    const eventMap = new Map(store.events.map((e) => [e.id, e]));
    const roundMap = new Map(store.rounds.map((r) => [r.id, r]));

    const h2hMatches = store.matches
      .filter(
        (m) =>
          (m.jalurKiriId === jalurAId && m.jalurKananId === jalurBId) ||
          (m.jalurKiriId === jalurBId && m.jalurKananId === jalurAId)
      )
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((m) => {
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

    res.json({
      version: store.version,
      jalurA,
      jalurB,
      summary: {
        totalMeetings: h2hMatches.length,
        aWins,
        bWins,
        pendingCount,
      },
      matches: h2hMatches,
    });
  });

  // --- Admin Routes ---

  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const users = [...store.users]
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(sanitizeUser);
    const events = [...store.events].sort((a, b) => b.createdAt - a.createdAt);
    const jalur = [...store.jalur].sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      if (b.totalWins !== a.totalWins) return b.totalWins - a.totalWins;
      return a.namaJalur.localeCompare(b.namaJalur, 'id');
    });
    const jalurPhotos = [...store.jalurPhotos].sort((a, b) => b.createdAt - a.createdAt);
    const announcements = [...store.announcements].sort((a, b) => b.createdAt - a.createdAt);
    const auditLogs = store.auditLogs.slice(0, 100);

    res.json({
      version: store.version,
      users,
      events,
      jalur,
      jalurPhotos,
      announcements,
      auditLogs,
      landingConfig: store.landingConfig,
      pdfWatermarkConfig: store.pdfWatermarkConfig,
    });
  });

  // --- Pre-Login Landing Config Admin Routes ---

  app.put('/api/admin/landing', requireAdmin, (req: AuthedRequest, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const brandTitle = cleanStr(body.brandTitle, LIMITS.LANDING_BRAND_MAX);
    const heroKicker = cleanStr(body.heroKicker ?? '', LIMITS.LANDING_KICKER_MAX);
    const heroTitle = cleanStr(body.heroTitle, LIMITS.LANDING_TITLE_MAX);
    const heroDescription = cleanStr(body.heroDescription, LIMITS.LANDING_DESC_MAX);
    const noticeText = cleanStr(body.noticeText ?? '', LIMITS.LANDING_NOTICE_MAX);
    const heroImageUrl = cleanStr(body.heroImageUrl ?? '', LIMITS.IMAGE_URL_MAX);
    const heroImageAlt =
      cleanStr(body.heroImageAlt ?? '', LIMITS.LANDING_ALT_MAX) || DEFAULT_LANDING_CONFIG.heroImageAlt;
    const showPhotoOverlay = body.showPhotoOverlay === undefined ? true : Boolean(body.showPhotoOverlay);
    const heroOverlayKicker = cleanStr(body.heroOverlayKicker ?? '', LIMITS.LANDING_KICKER_MAX);
    const heroOverlayText = cleanStr(body.heroOverlayText ?? '', LIMITS.LANDING_DESC_MAX);
    const showFeatureCards = body.showFeatureCards === undefined ? true : Boolean(body.showFeatureCards);
    const card1Title =
      cleanStr(body.card1Title ?? '', LIMITS.LANDING_CARD_TITLE_MAX) || DEFAULT_LANDING_CONFIG.card1Title;
    const card1Description =
      cleanStr(body.card1Description ?? '', LIMITS.LANDING_CARD_DESC_MAX) ||
      DEFAULT_LANDING_CONFIG.card1Description;
    const card2Title =
      cleanStr(body.card2Title ?? '', LIMITS.LANDING_CARD_TITLE_MAX) || DEFAULT_LANDING_CONFIG.card2Title;
    const card2Description =
      cleanStr(body.card2Description ?? '', LIMITS.LANDING_CARD_DESC_MAX) ||
      DEFAULT_LANDING_CONFIG.card2Description;
    const card3Title =
      cleanStr(body.card3Title ?? '', LIMITS.LANDING_CARD_TITLE_MAX) || DEFAULT_LANDING_CONFIG.card3Title;
    const card3Description =
      cleanStr(body.card3Description ?? '', LIMITS.LANDING_CARD_DESC_MAX) ||
      DEFAULT_LANDING_CONFIG.card3Description;
    const footerLeftText =
      cleanStr(body.footerLeftText ?? '', LIMITS.LANDING_FOOTER_MAX) || DEFAULT_LANDING_CONFIG.footerLeftText;
    const footerRightText =
      cleanStr(body.footerRightText ?? '', LIMITS.LANDING_FOOTER_MAX) ||
      DEFAULT_LANDING_CONFIG.footerRightText;

    if (brandTitle.length < 2 || heroTitle.length < 3 || heroDescription.length < 5) {
      res.status(400).json({
        error: 'Nama portal (min 2 karakter), judul utama (min 3 karakter), dan deskripsi (min 5 karakter) wajib diisi.',
      });
      return;
    }
    if (!isSafeImageUrl(heroImageUrl)) {
      res.status(400).json({ error: 'Format foto tampilan depan tidak valid.' });
      return;
    }

    const updated: StoredLandingConfig = {
      brandTitle,
      heroKicker,
      heroTitle,
      heroDescription,
      noticeText,
      heroImageUrl,
      heroImageAlt,
      showPhotoOverlay,
      heroOverlayKicker,
      heroOverlayText,
      showFeatureCards,
      card1Title,
      card1Description,
      card2Title,
      card2Description,
      card3Title,
      card3Description,
      footerLeftText,
      footerRightText,
      updatedAt: Date.now(),
    };

    store.landingConfig = updated;
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Ubah Tampilan Sebelum Login',
      'landing_config',
      brandTitle,
      `Tampilan & foto halaman sebelum login diperbarui oleh ${req.authUser!.displayName}.`
    );
    commitDb();
    res.json({ ok: true, landingConfig: store.landingConfig, version: store.version });
  });

  app.post('/api/admin/landing/reset', requireAdmin, (req: AuthedRequest, res) => {
    store.landingConfig = {
      ...DEFAULT_LANDING_CONFIG,
      updatedAt: Date.now(),
    };
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Reset Tampilan Sebelum Login',
      'landing_config',
      DEFAULT_LANDING_CONFIG.brandTitle,
      'Tampilan & foto halaman sebelum login dikembalikan ke pengaturan bawaan.'
    );
    commitDb();
    res.json({ ok: true, landingConfig: store.landingConfig, version: store.version });
  });

  // --- PDF Watermark Admin Routes ---

  app.put('/api/admin/watermark', requireAdmin, (req: AuthedRequest, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const enabled = body.enabled === undefined ? true : Boolean(body.enabled);
    const text = cleanStr(body.text ?? '', LIMITS.WATERMARK_TEXT_MAX);
    const subtext = cleanStr(body.subtext ?? '', LIMITS.WATERMARK_SUBTEXT_MAX);
    const colorRaw = body.color;
    const layoutRaw = body.layout;
    const opacityNum = Number(body.opacity);
    const angleNum = Number(body.angle);
    const fontSizeNum = Number(body.fontSize);

    const kopHeaderLine =
      body.kopHeaderLine === undefined
        ? store.pdfWatermarkConfig.kopHeaderLine
        : cleanStr(body.kopHeaderLine, LIMITS.KOP_HEADER_MAX);
    const kopTitle =
      body.kopTitle === undefined
        ? store.pdfWatermarkConfig.kopTitle
        : cleanStr(body.kopTitle, LIMITS.KOP_TITLE_MAX);
    const kopSubLine =
      body.kopSubLine === undefined
        ? store.pdfWatermarkConfig.kopSubLine
        : cleanStr(body.kopSubLine, LIMITS.KOP_SUBLINE_MAX);

    const primaryRaw =
      body.exportPrimaryColor === undefined
        ? store.pdfWatermarkConfig.exportPrimaryColor
        : String(body.exportPrimaryColor).trim().toUpperCase();
    const accentRaw =
      body.exportAccentColor === undefined
        ? store.pdfWatermarkConfig.exportAccentColor
        : String(body.exportAccentColor).trim().toUpperCase();

    if (enabled && text.length < 2) {
      res.status(400).json({ error: 'Teks watermark minimal 2 karakter saat watermark diaktifkan.' });
      return;
    }
    if (!['red', 'amber', 'slate', 'black'].includes(String(colorRaw))) {
      res.status(400).json({ error: 'Warna watermark tidak valid.' });
      return;
    }
    if (!['diagonal', 'tiled'].includes(String(layoutRaw))) {
      res.status(400).json({ error: 'Tata letak watermark tidak valid.' });
      return;
    }
    if (!HEX_COLOR_PATTERN.test(primaryRaw)) {
      res.status(400).json({ error: 'Warna utama ekspor PDF harus berformat hex (mis. #991B1B).' });
      return;
    }
    if (!HEX_COLOR_PATTERN.test(accentRaw)) {
      res.status(400).json({ error: 'Warna aksen ekspor PDF harus berformat hex (mis. #F59E0B).' });
      return;
    }
    if (
      !Number.isFinite(opacityNum) ||
      opacityNum < LIMITS.WATERMARK_OPACITY_MIN ||
      opacityNum > LIMITS.WATERMARK_OPACITY_MAX
    ) {
      res.status(400).json({ error: 'Transparansi watermark harus antara 5% hingga 45%.' });
      return;
    }
    if (
      !Number.isFinite(angleNum) ||
      angleNum < LIMITS.WATERMARK_ANGLE_MIN ||
      angleNum > LIMITS.WATERMARK_ANGLE_MAX
    ) {
      res.status(400).json({ error: 'Sudut kemiringan watermark harus antara -60° hingga 60°.' });
      return;
    }
    if (
      !Number.isFinite(fontSizeNum) ||
      fontSizeNum < LIMITS.WATERMARK_FONT_MIN ||
      fontSizeNum > LIMITS.WATERMARK_FONT_MAX
    ) {
      res.status(400).json({ error: 'Ukuran font watermark harus antara 20 hingga 72 pt.' });
      return;
    }

    store.pdfWatermarkConfig = {
      enabled,
      text: text || DEFAULT_PDF_WATERMARK_CONFIG.text,
      subtext,
      color: colorRaw as PdfWatermarkColor,
      opacity: Number(opacityNum.toFixed(2)),
      angle: Math.round(angleNum),
      fontSize: Math.round(fontSizeNum),
      layout: layoutRaw as PdfWatermarkLayout,
      kopHeaderLine,
      kopTitle,
      kopSubLine,
      exportPrimaryColor: primaryRaw,
      exportAccentColor: accentRaw,
      updatedAt: Date.now(),
    };

    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Ubah Pengaturan Kop, Warna & Watermark PDF',
      'pdf_watermark',
      store.pdfWatermarkConfig.kopHeaderLine || (store.pdfWatermarkConfig.enabled ? store.pdfWatermarkConfig.text : 'Nonaktif'),
      `Kop/Warna (${primaryRaw}/${accentRaw}) & Watermark ${
        store.pdfWatermarkConfig.enabled
          ? `"${store.pdfWatermarkConfig.text}" (${store.pdfWatermarkConfig.layout}, ${Math.round(store.pdfWatermarkConfig.opacity * 100)}%)`
          : 'nonaktif'
      } disimpan.`
    );
    commitDb();
    res.json({ ok: true, pdfWatermarkConfig: store.pdfWatermarkConfig, version: store.version });
  });

  app.post('/api/admin/watermark/reset', requireAdmin, (req: AuthedRequest, res) => {
    store.pdfWatermarkConfig = {
      ...DEFAULT_PDF_WATERMARK_CONFIG,
      updatedAt: Date.now(),
    };
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Reset Pengaturan Kop, Warna & Watermark PDF',
      'pdf_watermark',
      DEFAULT_PDF_WATERMARK_CONFIG.text,
      'Pengaturan kop, warna ekspor, dan watermark PDF dikembalikan ke bawaan sistem.'
    );
    commitDb();
    res.json({ ok: true, pdfWatermarkConfig: store.pdfWatermarkConfig, version: store.version });
  });

  app.post('/api/admin/users/:uid/approval', requireAdmin, (req: AuthedRequest, res) => {
    const targetUid = req.params.uid;
    const approvalStatus = req.body?.approvalStatus as ApprovalStatus;
    if (!isValidIdParam(targetUid) || !['pending', 'approved', 'rejected'].includes(approvalStatus)) {
      res.status(400).json({ error: 'Parameter persetujuan tidak valid.' });
      return;
    }
    const target = store.users.find((u) => u.uid === targetUid);
    if (!target) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    target.approvalStatus = approvalStatus;
    target.updatedAt = Date.now();

    const label =
      approvalStatus === 'approved'
        ? 'ACC Login Pengguna'
        : approvalStatus === 'rejected'
        ? 'Tolak Login Pengguna'
        : 'Reset Status ACC';
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      label,
      target.uid,
      target.displayName,
      `Status ACC untuk ${target.email} diubah menjadi ${approvalStatus}.`
    );
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  app.post('/api/admin/users/:uid/role', requireAdmin, (req: AuthedRequest, res) => {
    const targetUid = req.params.uid;
    const newRole = req.body?.role as UserRole;
    if (!isValidIdParam(targetUid) || !['admin', 'user'].includes(newRole)) {
      res.status(400).json({ error: 'Peran tidak valid.' });
      return;
    }
    const target = store.users.find((u) => u.uid === targetUid);
    if (!target) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    if (target.uid === req.authUser!.uid || isBootstrappedAdminEmail(target.email)) {
      res.status(400).json({ error: 'Tidak dapat mengubah peran Administrator utama atau diri sendiri.' });
      return;
    }

    const oldRole = target.role;
    target.role = newRole;
    if (newRole === 'admin') {
      target.approvalStatus = 'approved';
    }
    target.updatedAt = Date.now();

    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      newRole === 'admin' ? 'Promosi ke Admin' : 'Cabut Akses Admin',
      target.uid,
      target.displayName,
      `Peran akun ${target.email} diubah dari ${oldRole} menjadi ${newRole}.`
    );
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  app.post('/api/admin/users/:uid/status', requireAdmin, (req: AuthedRequest, res) => {
    const targetUid = req.params.uid;
    const newStatus = req.body?.status as AccountStatus;
    if (!isValidIdParam(targetUid) || !['active', 'suspended'].includes(newStatus)) {
      res.status(400).json({ error: 'Status keaktifan tidak valid.' });
      return;
    }
    const target = store.users.find((u) => u.uid === targetUid);
    if (!target) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    if (target.uid === req.authUser!.uid || isBootstrappedAdminEmail(target.email)) {
      res.status(400).json({ error: 'Tidak dapat menangguhkan akun Administrator utama atau diri sendiri.' });
      return;
    }

    target.status = newStatus;
    target.updatedAt = Date.now();
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      newStatus === 'suspended' ? 'Tangguhkan Akun' : 'Aktifkan Akun',
      target.uid,
      target.displayName,
      `Status akun ${target.email} diubah menjadi ${newStatus === 'active' ? 'Aktif' : 'Ditangguhkan'}.`
    );
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  app.patch('/api/admin/users/:uid/department', requireAdmin, (req: AuthedRequest, res) => {
    const targetUid = req.params.uid;
    if (!isValidIdParam(targetUid)) {
      res.status(400).json({ error: 'ID pengguna tidak valid.' });
      return;
    }
    const target = store.users.find((u) => u.uid === targetUid);
    if (!target) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    const cleanDept = cleanStr(req.body?.department, LIMITS.DEPARTMENT_MAX);
    target.department = cleanDept;
    target.updatedAt = Date.now();
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Perbarui Asal / Divisi',
      target.uid,
      target.displayName,
      `Asal/unit untuk ${target.email} ditetapkan ke "${cleanDept || 'Belum ditentukan'}".`
    );
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  app.post('/api/admin/users/:uid/reset-password', requireAdmin, (req: AuthedRequest, res) => {
    const targetUid = req.params.uid;
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!isValidIdParam(targetUid)) {
      res.status(400).json({ error: 'ID pengguna tidak valid.' });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'Kata sandi baru minimal 6 karakter.' });
      return;
    }
    const target = store.users.find((u) => u.uid === targetUid);
    if (!target) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    if (isBootstrappedAdminEmail(target.email)) {
      res.status(400).json({ error: 'Gunakan menu Ubah Kata Sandi pribadi untuk akun Administrator utama.' });
      return;
    }

    const { hash, salt } = hashPassword(newPassword);
    target.passwordHash = hash;
    target.passwordSalt = salt;
    target.tokenVersion = (target.tokenVersion || 1) + 1;
    target.passwordResetRequestedAt = null;
    target.updatedAt = Date.now();

    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Reset Sandi Pengguna',
      target.uid,
      target.displayName,
      `Kata sandi akun ${target.email} direset oleh Administrator.`
    );
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  // --- Jalur & Photos Admin Routes ---

  app.post('/api/admin/jalur/recalculate', requireAdmin, (_req, res) => {
    recalculateAllJalurPointsInStore();
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  app.post('/api/admin/jalur/ai-parse', requireAdmin, async (req, res) => {
    const rawText = cleanStr(req.body?.rawText, 25000);
    const defaultKabupaten = cleanStr(req.body?.defaultKabupaten || '', LIMITS.KABUPATEN_MAX);
    if (rawText.length < 3) {
      res.status(400).json({ error: 'Tempelkan daftar teks jalur terlebih dahulu untuk dianalisis AI.' });
      return;
    }

    try {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Ekstrak seluruh data jalur dari teks berikut ini:\n\n${rawText}`,
        config: {
          systemInstruction:
            'Kamu adalah asisten panitia Pacu Jalur Indonesia yang ahli mengekstrak daftar jalur dari teks mentah (hasil salin-tempel WhatsApp, Excel, PDF, atau daftar bernomor). ' +
            'Untuk setiap jalur yang ditemukan, ekstrak: namaJalur, desaAsal, kecamatanAsal, kabupatenAsal, dan alamatSingkat. ' +
            'Aturan penting: ' +
            '1) Bersihkan nomor urut di depan nama jalur (mis. "1. ", "- "). ' +
            '2) Bersihkan prefiks label yang berulang seperti "Desa ", "Ds. ", "Kel. ", "Kec. ", "Kecamatan ", "Kab. ", "Kabupaten " sehingga hanya tersisa nama wilayahnya yang rapi dengan kapitalisasi wajar. ' +
            '3) Jika ada judul kelompok wilayah di atas daftar (misalnya "Kecamatan Pangean:" atau "Kabupaten Kuantan Singingi"), terapkan wilayah tersebut ke jalur-jalur di bawahnya selama tidak ditimpa baris berikutnya. ' +
            '4) Buat alamatSingkat yang ringkas untuk tabel undian (maks 30-40 karakter, misal "Pauh Angit, Pangean" atau "Sitorajo Kari, Kuanteng"). ' +
            '5) Jika suatu kolom wilayah benar-benar tidak tercantum di teks, kembalikan string kosong "" tanpa mengarang. ' +
            '6) Jangan menambahkan jalur fiktif yang tidak ada di teks.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                namaJalur: { type: Type.STRING, description: 'Nama perahu jalur.' },
                desaAsal: { type: Type.STRING, description: 'Nama desa atau kelurahan asal jalur.' },
                kecamatanAsal: { type: Type.STRING, description: 'Nama kecamatan asal jalur.' },
                kabupatenAsal: { type: Type.STRING, description: 'Nama kabupaten atau kota asal jalur.' },
                alamatSingkat: { type: Type.STRING, description: 'Singkatan alamat ringkas untuk ekspor PDF.' },
              },
              required: ['namaJalur', 'desaAsal', 'kecamatanAsal', 'kabupatenAsal'],
            },
          },
        },
      });

      const parsedRaw = JSON.parse((response.text ?? '[]').trim()) as Array<{
        namaJalur?: unknown;
        desaAsal?: unknown;
        kecamatanAsal?: unknown;
        kabupatenAsal?: unknown;
        alamatSingkat?: unknown;
      }>;

      const items = (Array.isArray(parsedRaw) ? parsedRaw : [])
        .map((row) => ({
          namaJalur: cleanStr(row?.namaJalur, LIMITS.JALUR_NAME_MAX),
          desaAsal: cleanStr(row?.desaAsal, LIMITS.DESA_MAX),
          kecamatanAsal: cleanStr(row?.kecamatanAsal, LIMITS.KECAMATAN_MAX),
          kabupatenAsal: cleanStr(row?.kabupatenAsal, LIMITS.KABUPATEN_MAX) || defaultKabupaten,
          alamatSingkat: cleanStr(row?.alamatSingkat || '', LIMITS.ALAMAT_SINGKAT_MAX),
        }))
        .filter((row) => row.namaJalur.length >= LIMITS.JALUR_NAME_MIN)
        .slice(0, 200);

      res.json({ items });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menganalisis teks dengan Gemini AI.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/admin/jalur/bulk', requireAdmin, (req: AuthedRequest, res) => {
    const rawItems: unknown[] = Array.isArray(req.body?.items) ? (req.body.items as unknown[]) : [];
    if (rawItems.length === 0 || rawItems.length > 200) {
      res.status(400).json({ error: 'Jumlah data jalur yang diimpor harus antara 1 hingga 200.' });
      return;
    }

    const validated: Array<{
      namaJalur: string;
      desaAsal: string;
      kecamatanAsal: string;
      kabupatenAsal: string;
      alamatSingkat: string;
    }> = [];

    for (let i = 0; i < rawItems.length; i += 1) {
      const item = rawItems[i] as Record<string, unknown>;
      const namaJalur = cleanStr(item?.namaJalur, LIMITS.JALUR_NAME_MAX);
      const desaAsal = cleanStr(item?.desaAsal, LIMITS.DESA_MAX);
      const kecamatanAsal = cleanStr(item?.kecamatanAsal, LIMITS.KECAMATAN_MAX);
      const kabupatenAsal = cleanStr(item?.kabupatenAsal, LIMITS.KABUPATEN_MAX);
      const alamatSingkat = cleanStr(item?.alamatSingkat || '', LIMITS.ALAMAT_SINGKAT_MAX);

      if (
        namaJalur.length < LIMITS.JALUR_NAME_MIN ||
        desaAsal.length < LIMITS.DESA_MIN ||
        kecamatanAsal.length < LIMITS.KECAMATAN_MIN ||
        kabupatenAsal.length < LIMITS.KABUPATEN_MIN
      ) {
        res.status(400).json({
          error: `Baris #${i + 1} (${namaJalur || 'Tanpa Nama'}): nama jalur, desa, kecamatan, dan kabupaten minimal 2 karakter.`,
        });
        return;
      }
      validated.push({ namaJalur, desaAsal, kecamatanAsal, kabupatenAsal, alamatSingkat });
    }

    const now = Date.now();
    for (const row of validated) {
      store.jalur.push({
        id: newId('jlr'),
        namaJalur: row.namaJalur,
        desaAsal: row.desaAsal,
        kecamatanAsal: row.kecamatanAsal,
        kabupatenAsal: row.kabupatenAsal,
        alamatSingkat: row.alamatSingkat,
        fotoUrl: '',
        totalPoints: 0,
        totalWins: 0,
        totalEvents: 0,
        createdBy: req.authUser!.uid,
        createdAt: now,
        updatedAt: now,
      });
    }

    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Import Massal Jalur (AI)',
      'bulk_import',
      `${validated.length} Jalur`,
      `Mengimpor ${validated.length} data jalur dari analisis teks AI.`
    );
    commitDb();
    res.status(201).json({ createdCount: validated.length, version: store.version });
  });

  app.post('/api/admin/jalur', requireAdmin, (req: AuthedRequest, res) => {
    const namaJalur = cleanStr(req.body?.namaJalur, LIMITS.JALUR_NAME_MAX);
    const desaAsal = cleanStr(req.body?.desaAsal, LIMITS.DESA_MAX);
    const kecamatanAsal = cleanStr(req.body?.kecamatanAsal, LIMITS.KECAMATAN_MAX);
    const kabupatenAsal = cleanStr(req.body?.kabupatenAsal, LIMITS.KABUPATEN_MAX);
    const alamatSingkat = cleanStr(req.body?.alamatSingkat || '', LIMITS.ALAMAT_SINGKAT_MAX);
    const fotoUrl = cleanStr(req.body?.fotoUrl || '', LIMITS.IMAGE_URL_MAX);

    if (
      namaJalur.length < LIMITS.JALUR_NAME_MIN ||
      desaAsal.length < LIMITS.DESA_MIN ||
      kecamatanAsal.length < LIMITS.KECAMATAN_MIN ||
      kabupatenAsal.length < LIMITS.KABUPATEN_MIN
    ) {
      res.status(400).json({
        error: 'Nama jalur, desa asal, kecamatan asal, dan kabupaten asal wajib diisi minimal 2 karakter.',
      });
      return;
    }
    if (!isSafeImageUrl(fotoUrl)) {
      res.status(400).json({ error: 'Format foto jalur tidak valid.' });
      return;
    }

    const now = Date.now();
    const id = newId('jlr');
    store.jalur.push({
      id,
      namaJalur,
      desaAsal,
      kecamatanAsal,
      kabupatenAsal,
      alamatSingkat,
      fotoUrl,
      totalPoints: 0,
      totalWins: 0,
      totalEvents: 0,
      createdBy: req.authUser!.uid,
      createdAt: now,
      updatedAt: now,
    });
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Tambah Jalur',
      id,
      namaJalur,
      `Jalur "${namaJalur}" (${desaAsal}, ${kecamatanAsal}, ${kabupatenAsal}) ditambahkan.`
    );
    commitDb();
    res.status(201).json({ id, version: store.version });
  });

  app.patch('/api/admin/jalur/:jalurId', requireAdmin, (req: AuthedRequest, res) => {
    const { jalurId } = req.params;
    if (!isValidIdParam(jalurId)) {
      res.status(400).json({ error: 'ID jalur tidak valid.' });
      return;
    }
    const jalur = store.jalur.find((j) => j.id === jalurId);
    if (!jalur) {
      res.status(404).json({ error: 'Jalur tidak ditemukan.' });
      return;
    }

    const namaJalur = cleanStr(req.body?.namaJalur, LIMITS.JALUR_NAME_MAX);
    const desaAsal = cleanStr(req.body?.desaAsal, LIMITS.DESA_MAX);
    const kecamatanAsal = cleanStr(req.body?.kecamatanAsal, LIMITS.KECAMATAN_MAX);
    const kabupatenAsal = cleanStr(req.body?.kabupatenAsal, LIMITS.KABUPATEN_MAX);
    const alamatSingkat = cleanStr(req.body?.alamatSingkat || '', LIMITS.ALAMAT_SINGKAT_MAX);
    const fotoUrl = cleanStr(req.body?.fotoUrl || '', LIMITS.IMAGE_URL_MAX);

    if (
      namaJalur.length < LIMITS.JALUR_NAME_MIN ||
      desaAsal.length < LIMITS.DESA_MIN ||
      kecamatanAsal.length < LIMITS.KECAMATAN_MIN ||
      kabupatenAsal.length < LIMITS.KABUPATEN_MIN
    ) {
      res.status(400).json({
        error: 'Nama jalur, desa asal, kecamatan asal, dan kabupaten asal minimal 2 karakter.',
      });
      return;
    }
    if (!isSafeImageUrl(fotoUrl)) {
      res.status(400).json({ error: 'Format foto jalur tidak valid.' });
      return;
    }

    jalur.namaJalur = namaJalur;
    jalur.desaAsal = desaAsal;
    jalur.kecamatanAsal = kecamatanAsal;
    jalur.kabupatenAsal = kabupatenAsal;
    jalur.alamatSingkat = alamatSingkat;
    jalur.fotoUrl = fotoUrl;
    jalur.updatedAt = Date.now();

    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Perbarui Profil Jalur',
      jalurId,
      namaJalur,
      `Data jalur diperbarui: ${namaJalur} (${desaAsal}, ${kecamatanAsal}, ${kabupatenAsal}).`
    );
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  app.delete('/api/admin/jalur/:jalurId', requireAdmin, (req: AuthedRequest, res) => {
    const { jalurId } = req.params;
    if (!isValidIdParam(jalurId)) {
      res.status(400).json({ error: 'ID jalur tidak valid.' });
      return;
    }
    const idx = store.jalur.findIndex((j) => j.id === jalurId);
    if (idx === -1) {
      res.status(404).json({ error: 'Jalur tidak ditemukan.' });
      return;
    }
    const removed = store.jalur[idx];
    store.jalur.splice(idx, 1);
    store.jalurPhotos = store.jalurPhotos.filter((p) => p.jalurId !== jalurId);
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Hapus Jalur',
      jalurId,
      removed.namaJalur,
      `Jalur "${removed.namaJalur}" dihapus dari master data.`
    );
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  app.post('/api/admin/jalur/:jalurId/photos', requireAdmin, (req: AuthedRequest, res) => {
    const { jalurId } = req.params;
    if (!isValidIdParam(jalurId)) {
      res.status(400).json({ error: 'ID jalur tidak valid.' });
      return;
    }
    const jalur = store.jalur.find((j) => j.id === jalurId);
    if (!jalur) {
      res.status(404).json({ error: 'Jalur tidak ditemukan.' });
      return;
    }

    const imageUrl = cleanStr(req.body?.imageUrl, LIMITS.IMAGE_URL_MAX);
    const caption = cleanStr(req.body?.caption || '', LIMITS.CAPTION_MAX);
    if (!imageUrl || imageUrl.length < 5 || !isSafeImageUrl(imageUrl)) {
      res.status(400).json({ error: 'Foto galeri tidak valid.' });
      return;
    }

    const id = newId('pho');
    store.jalurPhotos.unshift({
      id,
      jalurId,
      imageUrl,
      caption,
      uploadedBy: req.authUser!.uid,
      createdAt: Date.now(),
    });
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Tambah Foto Galeri Jalur',
      jalurId,
      jalur.namaJalur,
      `Foto ditambahkan ke galeri jalur "${jalur.namaJalur}".`
    );
    commitDb();
    res.status(201).json({ id, version: store.version });
  });

  app.delete('/api/admin/jalur-photos/:photoId', requireAdmin, (req: AuthedRequest, res) => {
    const { photoId } = req.params;
    if (!isValidIdParam(photoId)) {
      res.status(400).json({ error: 'ID foto tidak valid.' });
      return;
    }
    const idx = store.jalurPhotos.findIndex((p) => p.id === photoId);
    if (idx === -1) {
      res.status(404).json({ error: 'Foto tidak ditemukan.' });
      return;
    }
    const photo = store.jalurPhotos[idx];
    const jalur = store.jalur.find((j) => j.id === photo.jalurId);
    store.jalurPhotos.splice(idx, 1);
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Hapus Foto Galeri Jalur',
      photoId,
      jalur?.namaJalur || photo.jalurId,
      `Foto pada galeri jalur "${jalur?.namaJalur || photo.jalurId}" dihapus.`
    );
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  // --- Events, Rounds, Matches Admin Routes ---

  app.post('/api/admin/events', requireAdmin, (req: AuthedRequest, res) => {
    const namaIven = cleanStr(req.body?.namaIven, LIMITS.EVENT_NAME_MAX);
    const lokasi = cleanStr(req.body?.lokasi, LIMITS.LOKASI_MAX);
    const tanggalMulai = cleanStr(req.body?.tanggalMulai, LIMITS.DATE_MAX);
    const tanggalSelesaiRaw = cleanStr(req.body?.tanggalSelesai ?? '', LIMITS.DATE_MAX);
    const tanggalSelesai = tanggalSelesaiRaw || tanggalMulai;
    const fotoUrl = cleanStr(req.body?.fotoUrl || '', LIMITS.IMAGE_URL_MAX);
    const winPointsRaw = Number(req.body?.winPoints);
    const status = req.body?.status as EventStatus;

    if (
      namaIven.length < LIMITS.EVENT_NAME_MIN ||
      lokasi.length < LIMITS.LOKASI_MIN ||
      tanggalMulai.length < LIMITS.DATE_MIN
    ) {
      res.status(400).json({ error: 'Nama iven, lokasi tepian, dan tanggal mulai wajib diisi.' });
      return;
    }
    if (tanggalSelesai.length < LIMITS.DATE_MIN) {
      res.status(400).json({ error: 'Tanggal selesai iven tidak valid.' });
      return;
    }
    if (
      /^\d{4}-\d{2}-\d{2}$/.test(tanggalMulai) &&
      /^\d{4}-\d{2}-\d{2}$/.test(tanggalSelesai) &&
      tanggalSelesai < tanggalMulai
    ) {
      res.status(400).json({ error: 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.' });
      return;
    }
    if (!Number.isFinite(winPointsRaw) || winPointsRaw < LIMITS.WIN_POINTS_MIN || winPointsRaw > LIMITS.WIN_POINTS_MAX) {
      res.status(400).json({ error: 'Poin kemenangan tidak valid.' });
      return;
    }
    if (!['Akan Datang', 'Berlangsung', 'Selesai'].includes(status)) {
      res.status(400).json({ error: 'Status iven tidak valid.' });
      return;
    }
    if (!isSafeImageUrl(fotoUrl)) {
      res.status(400).json({ error: 'Format foto iven tidak valid.' });
      return;
    }

    const winPoints = Math.round(winPointsRaw);
    const now = Date.now();
    const eventId = newId('evt');
    const roundId = newId('rnd');

    store.events.unshift({
      id: eventId,
      namaIven,
      lokasi,
      tanggalMulai,
      tanggalSelesai,
      fotoUrl,
      winPoints,
      status,
      currentRound: 1,
      participantIds: [],
      championJalurId: '',
      championJalurName: '',
      createdBy: req.authUser!.uid,
      createdAt: now,
      updatedAt: now,
    });
    store.rounds.push({
      id: roundId,
      eventId,
      dayNumber: 1,
      roundNumber: 1,
      roundName: 'Putaran 1',
      createdAt: now,
      updatedAt: now,
    });
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Buat Iven Pacu',
      eventId,
      namaIven,
      `Iven "${namaIven}" di ${lokasi} (${tanggalMulai}${tanggalSelesai !== tanggalMulai ? ` s/d ${tanggalSelesai}` : ''}) dibuat dengan ${winPoints} poin/menang.`
    );
    commitDb();
    res.status(201).json({ id: eventId, version: store.version });
  });

  app.patch('/api/admin/events/:eventId', requireAdmin, (req: AuthedRequest, res) => {
    const { eventId } = req.params;
    if (!isValidIdParam(eventId)) {
      res.status(400).json({ error: 'ID iven tidak valid.' });
      return;
    }
    const ev = store.events.find((e) => e.id === eventId);
    if (!ev) {
      res.status(404).json({ error: 'Iven tidak ditemukan.' });
      return;
    }

    const namaIven = cleanStr(req.body?.namaIven, LIMITS.EVENT_NAME_MAX);
    const lokasi = cleanStr(req.body?.lokasi, LIMITS.LOKASI_MAX);
    const tanggalMulai = cleanStr(req.body?.tanggalMulai, LIMITS.DATE_MAX);
    const tanggalSelesaiRaw = cleanStr(req.body?.tanggalSelesai ?? '', LIMITS.DATE_MAX);
    const tanggalSelesai = tanggalSelesaiRaw || tanggalMulai;
    const fotoUrl = cleanStr(req.body?.fotoUrl || '', LIMITS.IMAGE_URL_MAX);
    const winPointsRaw = Number(req.body?.winPoints);
    const status = req.body?.status as EventStatus;

    if (
      namaIven.length < LIMITS.EVENT_NAME_MIN ||
      lokasi.length < LIMITS.LOKASI_MIN ||
      tanggalMulai.length < LIMITS.DATE_MIN ||
      tanggalSelesai.length < LIMITS.DATE_MIN ||
      !Number.isFinite(winPointsRaw) ||
      winPointsRaw < LIMITS.WIN_POINTS_MIN ||
      winPointsRaw > LIMITS.WIN_POINTS_MAX ||
      !['Akan Datang', 'Berlangsung', 'Selesai'].includes(status) ||
      !isSafeImageUrl(fotoUrl)
    ) {
      res.status(400).json({ error: 'Data pembaruan iven tidak valid.' });
      return;
    }
    if (
      /^\d{4}-\d{2}-\d{2}$/.test(tanggalMulai) &&
      /^\d{4}-\d{2}-\d{2}$/.test(tanggalSelesai) &&
      tanggalSelesai < tanggalMulai
    ) {
      res.status(400).json({ error: 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.' });
      return;
    }

    const cleanPoints = Math.round(winPointsRaw);
    ev.namaIven = namaIven;
    ev.lokasi = lokasi;
    ev.tanggalMulai = tanggalMulai;
    ev.tanggalSelesai = tanggalSelesai;
    ev.fotoUrl = fotoUrl;
    ev.winPoints = cleanPoints;
    ev.status = status;
    ev.updatedAt = Date.now();

    recalculateAllJalurPointsInStore();
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Perbarui Iven Pacu',
      eventId,
      namaIven,
      `Iven "${namaIven}" diperbarui (${tanggalMulai}${tanggalSelesai !== tanggalMulai ? ` s/d ${tanggalSelesai}` : ''}, Status: ${status}, Poin Menang: ${cleanPoints}).`
    );
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  app.delete('/api/admin/events/:eventId', requireAdmin, (req: AuthedRequest, res) => {
    const { eventId } = req.params;
    if (!isValidIdParam(eventId)) {
      res.status(400).json({ error: 'ID iven tidak valid.' });
      return;
    }
    const idx = store.events.findIndex((e) => e.id === eventId);
    if (idx === -1) {
      res.status(404).json({ error: 'Iven tidak ditemukan.' });
      return;
    }
    const removed = store.events[idx];
    store.events.splice(idx, 1);
    store.rounds = store.rounds.filter((r) => r.eventId !== eventId);
    store.matches = store.matches.filter((m) => m.eventId !== eventId);

    recalculateAllJalurPointsInStore();
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Hapus Iven Pacu',
      eventId,
      removed.namaIven,
      `Iven "${removed.namaIven}" beserta seluruh putaran & hilirnya dihapus.`
    );
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  app.put('/api/admin/events/:eventId/participants', requireAdmin, (req: AuthedRequest, res) => {
    const { eventId } = req.params;
    if (!isValidIdParam(eventId)) {
      res.status(400).json({ error: 'ID iven tidak valid.' });
      return;
    }
    const ev = store.events.find((e) => e.id === eventId);
    if (!ev) {
      res.status(404).json({ error: 'Iven tidak ditemukan.' });
      return;
    }

    const rawIds: unknown[] = Array.isArray(req.body?.participantIds)
      ? (req.body.participantIds as unknown[])
      : [];
    const validJalurSet = new Set(store.jalur.map((j) => j.id));
    const uniqueIds: string[] = Array.from(
      new Set(rawIds.filter((id): id is string => typeof id === 'string' && validJalurSet.has(id)))
    ).slice(0, 128);

    ev.participantIds = uniqueIds;
    ev.updatedAt = Date.now();
    recalculateAllJalurPointsInStore();
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Atur Peserta Iven',
      eventId,
      ev.namaIven,
      `Jumlah jalur peserta pada iven "${ev.namaIven}" ditetapkan sebanyak ${uniqueIds.length} jalur.`
    );
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  app.post('/api/admin/events/:eventId/rounds', requireAdmin, (req: AuthedRequest, res) => {
    const { eventId } = req.params;
    if (!isValidIdParam(eventId)) {
      res.status(400).json({ error: 'ID iven tidak valid.' });
      return;
    }
    const ev = store.events.find((e) => e.id === eventId);
    if (!ev) {
      res.status(404).json({ error: 'Iven tidak ditemukan.' });
      return;
    }
    const roundNumber = Number(req.body?.roundNumber);
    const dayNumberRaw = req.body?.dayNumber === undefined ? 1 : Number(req.body.dayNumber);
    const roundName = cleanStr(req.body?.roundName, LIMITS.ROUND_NAME_MAX);
    if (
      !Number.isInteger(roundNumber) ||
      roundNumber < 1 ||
      roundNumber > 20 ||
      !Number.isInteger(dayNumberRaw) ||
      dayNumberRaw < 1 ||
      dayNumberRaw > LIMITS.DAY_NUMBER_MAX ||
      roundName.length < LIMITS.ROUND_NAME_MIN
    ) {
      res.status(400).json({ error: 'Hari ke-, nomor putaran, atau nama putaran tidak valid.' });
      return;
    }

    const existing = store.rounds.find((r) => r.eventId === eventId && r.roundNumber === roundNumber);
    if (existing) {
      res.json({ id: existing.id, version: store.version });
      return;
    }

    const now = Date.now();
    const id = newId('rnd');
    store.rounds.push({
      id,
      eventId,
      dayNumber: dayNumberRaw,
      roundNumber,
      roundName,
      createdAt: now,
      updatedAt: now,
    });
    ev.currentRound = roundNumber;
    if (ev.status === 'Akan Datang') {
      ev.status = 'Berlangsung';
    }
    ev.updatedAt = now;

    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      `Buat ${roundName}`,
      eventId,
      ev.namaIven,
      `Hari ke-${dayNumberRaw} · Putaran ke-${roundNumber} "${roundName}" ditambahkan pada iven "${ev.namaIven}".`
    );
    commitDb();
    res.status(201).json({ id, version: store.version });
  });

  app.patch('/api/admin/rounds/:roundId', requireAdmin, (req, res) => {
    const { roundId } = req.params;
    if (!isValidIdParam(roundId)) {
      res.status(400).json({ error: 'ID putaran tidak valid.' });
      return;
    }
    const round = store.rounds.find((r) => r.id === roundId);
    if (!round) {
      res.status(404).json({ error: 'Putaran tidak ditemukan.' });
      return;
    }
    const roundName = cleanStr(req.body?.roundName, LIMITS.ROUND_NAME_MAX);
    if (roundName.length < LIMITS.ROUND_NAME_MIN) {
      res.status(400).json({ error: 'Nama putaran minimal 2 karakter.' });
      return;
    }

    if (req.body?.dayNumber !== undefined) {
      const dayNumber = Number(req.body.dayNumber);
      if (!Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > LIMITS.DAY_NUMBER_MAX) {
        res.status(400).json({ error: `Hari ke- harus antara 1 hingga ${LIMITS.DAY_NUMBER_MAX}.` });
        return;
      }
      round.dayNumber = dayNumber;
    }

    if (req.body?.roundNumber !== undefined) {
      const nextRoundNumber = Number(req.body.roundNumber);
      if (!Number.isInteger(nextRoundNumber) || nextRoundNumber < 1 || nextRoundNumber > 20) {
        res.status(400).json({ error: 'Putaran ke- harus antara 1 hingga 20.' });
        return;
      }
      const conflict = store.rounds.find(
        (r) => r.eventId === round.eventId && r.id !== round.id && r.roundNumber === nextRoundNumber
      );
      if (conflict) {
        res.status(409).json({ error: `Putaran ke-${nextRoundNumber} sudah ada pada iven ini.` });
        return;
      }
      if (round.roundNumber !== nextRoundNumber) {
        const oldRoundNumber = round.roundNumber;
        round.roundNumber = nextRoundNumber;
        for (const m of store.matches) {
          if (m.roundId === round.id) {
            m.roundNumber = nextRoundNumber;
            m.updatedAt = Date.now();
          }
        }
        const ev = store.events.find((e) => e.id === round.eventId);
        if (ev && ev.currentRound === oldRoundNumber) {
          ev.currentRound = nextRoundNumber;
          ev.updatedAt = Date.now();
        }
      }
    }

    round.roundName = roundName;
    round.updatedAt = Date.now();
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  app.put('/api/admin/rounds/:roundId/slots', requireAdmin, (req: AuthedRequest, res) => {
    const { roundId } = req.params;
    if (!isValidIdParam(roundId)) {
      res.status(400).json({ error: 'ID putaran tidak valid.' });
      return;
    }
    const round = store.rounds.find((r) => r.id === roundId);
    if (!round) {
      res.status(404).json({ error: 'Putaran tidak ditemukan.' });
      return;
    }
    const ev = store.events.find((e) => e.id === round.eventId);
    if (!ev) {
      res.status(404).json({ error: 'Iven tidak ditemukan.' });
      return;
    }

    const jumlahJalur = Number(req.body?.jumlahJalur);
    if (!Number.isInteger(jumlahJalur) || jumlahJalur < 1 || jumlahJalur > 200) {
      res.status(400).json({ error: 'Jumlah jalur harus berupa bilangan bulat antara 1 hingga 200.' });
      return;
    }

    const targetHilirCount = Math.ceil(jumlahJalur / 2);
    const hasOddBay = jumlahJalur % 2 === 1;
    const now = Date.now();

    round.targetJalurCount = jumlahJalur;
    round.updatedAt = now;

    // Trim completely empty trailing slots above targetHilirCount
    store.matches = store.matches.filter((m) => {
      if (m.eventId !== round.eventId || m.roundNumber !== round.roundNumber) return true;
      if (m.matchOrder <= targetHilirCount) return true;
      const isCompletelyEmpty = !m.jalurKiriId && !m.jalurKananId && m.winnerSide !== 'kiri' && m.winnerSide !== 'kanan';
      return !isCompletelyEmpty;
    });

    const existingOrderMap = new Map<number, StoredMatch>();
    for (const m of store.matches) {
      if (m.eventId === round.eventId && m.roundNumber === round.roundNumber) {
        existingOrderMap.set(m.matchOrder, m);
      }
    }

    // Create any missing slots from 1..targetHilirCount for non-sequential cabut undi
    for (let order = 1; order <= targetHilirCount; order += 1) {
      if (!existingOrderMap.has(order)) {
        const isLastOddBaySlot = hasOddBay && order === targetHilirCount;
        const created: StoredMatch = {
          id: newId('mch'),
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
          createdAt: now,
          updatedAt: now,
        };
        store.matches.push(created);
        existingOrderMap.set(order, created);
      }
    }

    const roundMatchesAfter = store.matches.filter(
      (m) => m.eventId === round.eventId && m.roundNumber === round.roundNumber
    );
    const anyBayAlready = roundMatchesAfter.some((m) => m.isBay);
    const lastSlot = existingOrderMap.get(targetHilirCount);

    if (hasOddBay && !anyBayAlready && lastSlot && !lastSlot.jalurKananId && lastSlot.winnerSide === 'none') {
      lastSlot.isBay = true;
      lastSlot.jalurKananName = 'BAY';
      lastSlot.jalurKananAsal = '';
      lastSlot.winnerSide = 'bay';
      lastSlot.winnerJalurId = lastSlot.jalurKiriId || '';
      lastSlot.winnerJalurName = lastSlot.jalurKiriName || '';
      lastSlot.updatedAt = now;
    } else if (!hasOddBay && lastSlot && lastSlot.isBay && !lastSlot.jalurKiriId && !lastSlot.jalurKananId) {
      lastSlot.isBay = false;
      lastSlot.jalurKananName = '';
      lastSlot.winnerSide = 'none';
      lastSlot.winnerJalurId = '';
      lastSlot.winnerJalurName = '';
      lastSlot.updatedAt = now;
    }

    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Atur Jumlah Jalur Putaran',
      round.id,
      `${ev.namaIven} · Putaran ke-${round.roundNumber}`,
      `Jumlah jalur diatur menjadi ${jumlahJalur} jalur -> ${targetHilirCount} hilir${hasOddBay ? ' (termasuk 1 BAY)' : ''}.`
    );
    commitDb();
    res.json({
      ok: true,
      jumlahJalur,
      totalHilir: targetHilirCount,
      hasOddBay,
      version: store.version,
    });
  });

  app.post('/api/admin/events/:eventId/matches', requireAdmin, (req, res) => {
    const { eventId } = req.params;
    if (!isValidIdParam(eventId)) {
      res.status(400).json({ error: 'ID iven tidak valid.' });
      return;
    }
    const ev = store.events.find((e) => e.id === eventId);
    if (!ev) {
      res.status(404).json({ error: 'Iven tidak ditemukan.' });
      return;
    }

    const roundId = req.body?.roundId;
    const roundNumber = Number(req.body?.roundNumber);
    const matchOrder = Number(req.body?.matchOrder);
    const kiriId = typeof req.body?.kiriId === 'string' ? req.body.kiriId.trim() : '';
    const kananId = typeof req.body?.kananId === 'string' ? req.body.kananId.trim() : '';
    const isBayFlag = Boolean(req.body?.isBay);
    const keterangan = cleanStr(req.body?.keterangan || '', LIMITS.MATCH_NOTE_MAX);

    if (!isValidIdParam(roundId)) {
      res.status(400).json({ error: 'Parameter putaran tidak valid.' });
      return;
    }
    if (kiriId && !isValidIdParam(kiriId)) {
      res.status(400).json({ error: 'ID Jalan Kiri tidak valid.' });
      return;
    }
    if (kananId && !isValidIdParam(kananId)) {
      res.status(400).json({ error: 'ID Jalan Kanan tidak valid.' });
      return;
    }

    const round = store.rounds.find((r) => r.id === roundId && r.eventId === eventId);
    const kiri = kiriId ? store.jalur.find((j) => j.id === kiriId) || null : null;
    const kanan = kananId ? store.jalur.find((j) => j.id === kananId) || null : null;

    if (!round) {
      res.status(404).json({ error: 'Putaran tidak ditemukan.' });
      return;
    }
    if (kiriId && !kiri) {
      res.status(404).json({ error: 'Jalur pada Jalan Kiri tidak ditemukan.' });
      return;
    }
    if (kananId && !kanan) {
      res.status(404).json({ error: 'Jalur pada Jalan Kanan tidak ditemukan.' });
      return;
    }
    if (kiri && kanan && kanan.id === kiri.id) {
      res.status(400).json({ error: 'Jalan Kiri dan Jalan Kanan tidak boleh sama.' });
      return;
    }

    const effectiveRoundNum = Number.isInteger(roundNumber) ? roundNumber : round.roundNumber;
    const isBay = !kanan && isBayFlag;

    if (kiri) {
      cleanupEmptyWaitingSlotsForJalur(eventId, effectiveRoundNum, kiri.id);
    }
    if (kanan) {
      cleanupEmptyWaitingSlotsForJalur(eventId, effectiveRoundNum, kanan.id);
    }

    const roundMatches = store.matches.filter(
      (m) => m.eventId === eventId && m.roundNumber === effectiveRoundNum
    );
    const computedOrder =
      Number.isInteger(matchOrder) && matchOrder >= 1
        ? matchOrder
        : roundMatches.length > 0
        ? Math.max(...roundMatches.map((m) => m.matchOrder)) + 1
        : 1;

    // If an empty unassigned placeholder already exists at computedOrder, fill it instead of duplicating
    const existingPlaceholder = roundMatches.find(
      (m) => m.matchOrder === computedOrder && !m.jalurKiriId && !m.jalurKananId
    );
    const now = Date.now();

    let effectiveKiri = kiri;
    let effectiveKanan = kanan;
    if (isBay && !effectiveKiri && effectiveKanan) {
      effectiveKiri = effectiveKanan;
      effectiveKanan = null;
    }

    if (existingPlaceholder) {
      existingPlaceholder.jalurKiriId = effectiveKiri ? effectiveKiri.id : '';
      existingPlaceholder.jalurKiriName = effectiveKiri ? effectiveKiri.namaJalur : '';
      existingPlaceholder.jalurKiriAsal = effectiveKiri ? formatJalurAsal(effectiveKiri) : '';
      existingPlaceholder.jalurKananId = effectiveKanan ? effectiveKanan.id : '';
      existingPlaceholder.jalurKananName = effectiveKanan ? effectiveKanan.namaJalur : isBay ? 'BAY' : '';
      existingPlaceholder.jalurKananAsal = effectiveKanan ? formatJalurAsal(effectiveKanan) : '';
      existingPlaceholder.isBay = isBay;
      if (isBay || !effectiveKiri || !effectiveKanan) {
        existingPlaceholder.isRacing = false;
      }
      existingPlaceholder.winnerSide = isBay ? 'bay' : 'none';
      existingPlaceholder.winnerJalurId = isBay && effectiveKiri ? effectiveKiri.id : '';
      existingPlaceholder.winnerJalurName = isBay && effectiveKiri ? effectiveKiri.namaJalur : '';
      if (keterangan) {
        existingPlaceholder.keterangan = keterangan;
      }
      existingPlaceholder.updatedAt = now;

      if (ev.status === 'Akan Datang') {
        ev.status = 'Berlangsung';
        ev.currentRound = round.roundNumber;
        ev.updatedAt = now;
      }
      commitDb();
      res.status(201).json({ id: existingPlaceholder.id, version: store.version });
      return;
    }

    const id = newId('mch');
    const createdMatch: StoredMatch = {
      id,
      eventId,
      roundId,
      roundNumber: effectiveRoundNum,
      matchOrder: computedOrder,
      jalurKiriId: effectiveKiri ? effectiveKiri.id : '',
      jalurKiriName: effectiveKiri ? effectiveKiri.namaJalur : '',
      jalurKiriAsal: effectiveKiri ? formatJalurAsal(effectiveKiri) : '',
      jalurKananId: effectiveKanan ? effectiveKanan.id : '',
      jalurKananName: effectiveKanan ? effectiveKanan.namaJalur : isBay ? 'BAY' : '',
      jalurKananAsal: effectiveKanan ? formatJalurAsal(effectiveKanan) : '',
      isBay,
      isRacing: false,
      winnerSide: isBay ? 'bay' : 'none',
      winnerJalurId: isBay && effectiveKiri ? effectiveKiri.id : '',
      winnerJalurName: isBay && effectiveKiri ? effectiveKiri.namaJalur : '',
      keterangan,
      createdAt: now,
      updatedAt: now,
    };
    store.matches.push(createdMatch);

    if (ev.status === 'Akan Datang') {
      ev.status = 'Berlangsung';
      ev.currentRound = round.roundNumber;
      ev.updatedAt = now;
    }

    commitDb();
    res.status(201).json({ id, version: store.version });
  });

  app.put('/api/admin/matches/:matchId/lanes', requireAdmin, (req: AuthedRequest, res) => {
    const { matchId } = req.params;
    if (!isValidIdParam(matchId)) {
      res.status(400).json({ error: 'ID hilir tidak valid.' });
      return;
    }
    const match = store.matches.find((m) => m.id === matchId);
    if (!match) {
      res.status(404).json({ error: 'Hilir tidak ditemukan.' });
      return;
    }
    if (match.winnerSide === 'kiri' || match.winnerSide === 'kanan') {
      res.status(400).json({ error: 'Reset hasil pemenang terlebih dahulu sebelum mengubah jalur atau nomor hilir.' });
      return;
    }
    const ev = store.events.find((e) => e.id === match.eventId);
    if (!ev) {
      res.status(404).json({ error: 'Iven tidak ditemukan.' });
      return;
    }

    const kiriId = typeof req.body?.kiriId === 'string' ? req.body.kiriId.trim() : '';
    const kananId = typeof req.body?.kananId === 'string' ? req.body.kananId.trim() : '';
    const isBayFlag = Boolean(req.body?.isBay);
    const nextOrderRaw = req.body?.matchOrder !== undefined ? Number(req.body.matchOrder) : match.matchOrder;

    if (!Number.isInteger(nextOrderRaw) || nextOrderRaw < 1 || nextOrderRaw > 200) {
      res.status(400).json({ error: 'Nomor hilir harus antara 1 hingga 200.' });
      return;
    }
    if (kiriId && !isValidIdParam(kiriId)) {
      res.status(400).json({ error: 'ID Jalan Kiri tidak valid.' });
      return;
    }
    if (kananId && !isValidIdParam(kananId)) {
      res.status(400).json({ error: 'ID Jalan Kanan tidak valid.' });
      return;
    }

    let kiri = kiriId ? store.jalur.find((j) => j.id === kiriId) || null : null;
    let kanan = kananId ? store.jalur.find((j) => j.id === kananId) || null : null;
    if (kiriId && !kiri) {
      res.status(404).json({ error: 'Jalur pada Jalan Kiri tidak ditemukan.' });
      return;
    }
    if (kananId && !kanan) {
      res.status(404).json({ error: 'Jalur pada Jalan Kanan tidak ditemukan.' });
      return;
    }
    if (kiri && kanan && kiri.id === kanan.id) {
      res.status(400).json({ error: 'Jalan Kiri dan Jalan Kanan tidak boleh sama.' });
      return;
    }

    const isBay = !kanan && isBayFlag;
    if (isBay && !kiri && kanan) {
      kiri = kanan;
      kanan = null;
    }

    if (nextOrderRaw !== match.matchOrder) {
      const targetConflict = store.matches.find(
        (m) =>
          m.id !== match.id &&
          m.eventId === match.eventId &&
          m.roundNumber === match.roundNumber &&
          m.matchOrder === nextOrderRaw
      );
      if (targetConflict) {
        if (!targetConflict.jalurKiriId && !targetConflict.jalurKananId) {
          store.matches = store.matches.filter((m) => m.id !== targetConflict.id);
        } else {
          targetConflict.matchOrder = match.matchOrder;
          targetConflict.updatedAt = Date.now();
        }
      }
      match.matchOrder = nextOrderRaw;
    }

    if (kiri) {
      cleanupEmptyWaitingSlotsForJalur(match.eventId, match.roundNumber, kiri.id, match.id);
    }
    if (kanan) {
      cleanupEmptyWaitingSlotsForJalur(match.eventId, match.roundNumber, kanan.id, match.id);
    }

    match.jalurKiriId = kiri ? kiri.id : '';
    match.jalurKiriName = kiri ? kiri.namaJalur : '';
    match.jalurKiriAsal = kiri ? formatJalurAsal(kiri) : '';
    match.jalurKananId = kanan ? kanan.id : '';
    match.jalurKananName = kanan ? kanan.namaJalur : isBay ? 'BAY' : '';
    match.jalurKananAsal = kanan ? formatJalurAsal(kanan) : '';
    match.isBay = isBay;
    if (isBay || !kiri || !kanan) {
      match.isRacing = false;
    }
    match.winnerSide = isBay ? 'bay' : 'none';
    match.winnerJalurId = isBay && kiri ? kiri.id : '';
    match.winnerJalurName = isBay && kiri ? kiri.namaJalur : '';
    match.updatedAt = Date.now();

    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Atur Undian Hilir',
      match.id,
      `Hilir ke-${match.matchOrder} (${ev.namaIven})`,
      `${kiri ? kiri.namaJalur : 'Belum Undi'} vs ${kanan ? kanan.namaJalur : isBay ? 'BAY' : 'Belum Undi'} pada Putaran ke-${match.roundNumber}.`
    );
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  app.patch('/api/admin/matches/:matchId/opponent', requireAdmin, (req: AuthedRequest, res) => {
    const { matchId } = req.params;
    if (!isValidIdParam(matchId)) {
      res.status(400).json({ error: 'ID hilir tidak valid.' });
      return;
    }
    const match = store.matches.find((m) => m.id === matchId);
    if (!match) {
      res.status(404).json({ error: 'Hilir tidak ditemukan.' });
      return;
    }
    if (match.winnerSide === 'kiri' || match.winnerSide === 'kanan') {
      res.status(400).json({ error: 'Reset hasil pemenang terlebih dahulu sebelum mengubah lawan.' });
      return;
    }
    const ev = store.events.find((e) => e.id === match.eventId);
    if (!ev) {
      res.status(404).json({ error: 'Iven tidak ditemukan.' });
      return;
    }

    const isBay = Boolean(req.body?.isBay);
    const kananId = typeof req.body?.kananId === 'string' ? req.body.kananId.trim() : '';

    if (isBay) {
      const singleId = match.jalurKiriId || match.jalurKananId;
      const singleJalur = singleId ? store.jalur.find((j) => j.id === singleId) || null : null;
      if (singleJalur) {
        match.jalurKiriId = singleJalur.id;
        match.jalurKiriName = singleJalur.namaJalur;
        match.jalurKiriAsal = formatJalurAsal(singleJalur);
      }
      match.jalurKananId = '';
      match.jalurKananName = 'BAY';
      match.jalurKananAsal = '';
      match.isBay = true;
      match.isRacing = false;
      match.winnerSide = 'bay';
      match.winnerJalurId = singleJalur ? singleJalur.id : '';
      match.winnerJalurName = singleJalur ? singleJalur.namaJalur : '';
      match.updatedAt = Date.now();

      appendAuditLog(
        req.authUser!.uid,
        req.authUser!.displayName,
        'Tetapkan BAY Hilir',
        match.id,
        `${singleJalur ? singleJalur.namaJalur : 'Slot Kosong'} (BAY)`,
        `Hilir ke-${match.matchOrder} Putaran ke-${match.roundNumber} (${ev.namaIven}) ditetapkan sebagai BAY.`
      );
      commitDb();
      res.json({ ok: true, version: store.version });
      return;
    }

    if (!kananId) {
      if (match.isBay && match.winnerJalurId) {
        removeJalurFromSubsequentRounds(match.eventId, match.roundNumber, match.winnerJalurId);
      }
      match.jalurKananId = '';
      match.jalurKananName = '';
      match.jalurKananAsal = '';
      match.isBay = false;
      match.isRacing = false;
      match.winnerSide = 'none';
      match.winnerJalurId = '';
      match.winnerJalurName = '';
      match.updatedAt = Date.now();
      commitDb();
      res.json({ ok: true, version: store.version });
      return;
    }

    if (!isValidIdParam(kananId)) {
      res.status(400).json({ error: 'ID Jalan Kanan tidak valid.' });
      return;
    }
    if (match.jalurKiriId && kananId === match.jalurKiriId) {
      res.status(400).json({ error: 'Jalan Kanan tidak boleh sama dengan Jalan Kiri.' });
      return;
    }
    const kanan = store.jalur.find((j) => j.id === kananId);
    if (!kanan) {
      res.status(404).json({ error: 'Jalur pada Jalan Kanan tidak ditemukan.' });
      return;
    }

    if (match.isBay && match.winnerJalurId) {
      removeJalurFromSubsequentRounds(match.eventId, match.roundNumber, match.winnerJalurId);
    }

    // Merge away any standalone waiting slot for the selected opponent in the same round
    cleanupEmptyWaitingSlotsForJalur(match.eventId, match.roundNumber, kanan.id, match.id);

    match.jalurKananId = kanan.id;
    match.jalurKananName = kanan.namaJalur;
    match.jalurKananAsal = formatJalurAsal(kanan);
    match.isBay = false;
    match.winnerSide = 'none';
    match.winnerJalurId = '';
    match.winnerJalurName = '';
    match.updatedAt = Date.now();

    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Cabut Undi Lawan Hilir',
      match.id,
      `${match.jalurKiriName || 'Belum Undi'} vs ${kanan.namaJalur}`,
      `Lawan Hilir ke-${match.matchOrder} Putaran ke-${match.roundNumber} (${ev.namaIven}) ditetapkan: ${kanan.namaJalur}.`
    );
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  app.patch('/api/admin/matches/:matchId/note', requireAdmin, (req: AuthedRequest, res) => {
    const { matchId } = req.params;
    if (!isValidIdParam(matchId)) {
      res.status(400).json({ error: 'ID hilir tidak valid.' });
      return;
    }
    const match = store.matches.find((m) => m.id === matchId);
    if (!match) {
      res.status(404).json({ error: 'Hilir tidak ditemukan.' });
      return;
    }
    const keterangan = cleanStr(req.body?.keterangan || '', LIMITS.MATCH_NOTE_MAX);
    match.keterangan = keterangan;
    match.updatedAt = Date.now();

    const ev = store.events.find((e) => e.id === match.eventId);
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Ubah Keterangan Hilir',
      match.id,
      `Hilir ke-${match.matchOrder} (${ev?.namaIven || 'Iven'})`,
      keterangan ? `Keterangan: "${keterangan}"` : 'Keterangan tambahan hilir dikosongkan.'
    );
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  app.post('/api/admin/matches/:matchId/swap', requireAdmin, (req, res) => {
    const { matchId } = req.params;
    if (!isValidIdParam(matchId)) {
      res.status(400).json({ error: 'ID hilir tidak valid.' });
      return;
    }
    const match = store.matches.find((m) => m.id === matchId);
    if (!match || match.isBay || (!match.jalurKiriId && !match.jalurKananId)) {
      res.status(400).json({ error: 'Hilir belum memiliki jalur untuk ditukar posisinya.' });
      return;
    }

    const prevKiriId = match.jalurKiriId;
    const prevKiriName = match.jalurKiriName;
    const prevKiriAsal = match.jalurKiriAsal;

    match.jalurKiriId = match.jalurKananId;
    match.jalurKiriName = match.jalurKananName;
    match.jalurKiriAsal = match.jalurKananAsal;

    match.jalurKananId = prevKiriId;
    match.jalurKananName = prevKiriName;
    match.jalurKananAsal = prevKiriAsal;

    if (match.winnerSide === 'kiri') match.winnerSide = 'kanan';
    else if (match.winnerSide === 'kanan') match.winnerSide = 'kiri';
    match.updatedAt = Date.now();

    commitDb();
    res.json({ ok: true, version: store.version });
  });

  app.patch('/api/admin/matches/:matchId/racing', requireAdmin, (req: AuthedRequest, res) => {
    const { matchId } = req.params;
    const isRacing = Boolean(req.body?.isRacing);
    if (!isValidIdParam(matchId) || typeof req.body?.isRacing !== 'boolean') {
      res.status(400).json({ error: 'Parameter status sedang berpacu tidak valid.' });
      return;
    }
    const match = store.matches.find((m) => m.id === matchId);
    if (!match) {
      res.status(404).json({ error: 'Hilir tidak ditemukan.' });
      return;
    }
    if (isRacing) {
      if (match.isBay || !match.jalurKiriId || !match.jalurKananId) {
        res.status(400).json({
          error: 'Hilir harus memiliki pasangan Jalan Kiri dan Jalan Kanan sebelum ditandai sedang berpacu.',
        });
        return;
      }
      if (match.winnerSide !== 'none') {
        res.status(400).json({
          error: 'Hilir sudah memiliki pemenang. Reset hasil terlebih dahulu jika ingin menandai sedang berpacu.',
        });
        return;
      }
    }

    match.isRacing = isRacing;
    match.updatedAt = Date.now();

    const ev = store.events.find((e) => e.id === match.eventId);
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      isRacing ? 'Tandai Hilir Sedang Berpacu' : 'Matikan Status Sedang Berpacu',
      match.id,
      `Hilir ke-${match.matchOrder} (${ev?.namaIven || 'Iven'})`,
      isRacing
        ? `${match.jalurKiriName} vs ${match.jalurKananName} ditandai sedang berpacu.`
        : `Status sedang berpacu pada Hilir ke-${match.matchOrder} dimatikan.`
    );
    commitDb();
    res.json({ ok: true, isRacing: match.isRacing, version: store.version });
  });

  app.post('/api/admin/matches/:matchId/winner', requireAdmin, (req: AuthedRequest, res) => {
    const { matchId } = req.params;
    const winnerSide = req.body?.winnerSide as 'kiri' | 'kanan' | 'none';
    if (!isValidIdParam(matchId) || !['kiri', 'kanan', 'none'].includes(winnerSide)) {
      res.status(400).json({ error: 'Parameter pemenang tidak valid.' });
      return;
    }
    const match = store.matches.find((m) => m.id === matchId);
    if (!match || match.isBay || !match.jalurKananId) {
      res.status(400).json({
        error: 'Hilir tidak ditemukan, merupakan BAY, atau belum memiliki lawan cabut undi.',
      });
      return;
    }

    const ev = store.events.find((e) => e.id === match.eventId);
    const prevWinnerId = match.winnerJalurId;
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

    if (prevWinnerId && prevWinnerId !== winnerJalurId) {
      removeJalurFromSubsequentRounds(match.eventId, match.roundNumber, prevWinnerId);
    }

    match.winnerSide = winnerSide;
    match.winnerJalurId = winnerJalurId;
    match.winnerJalurName = winnerJalurName;
    if (winnerSide !== 'none') {
      match.isRacing = false;
    }
    match.updatedAt = Date.now();

    recalculateAllJalurPointsInStore();
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      winnerSide === 'none' ? 'Reset Hasil Hilir' : 'Tetapkan Pemenang Hilir',
      match.id,
      `${match.jalurKiriName} vs ${match.jalurKananName}`,
      winnerSide === 'none'
        ? `Hasil Hilir ke-${match.matchOrder} pada ${ev?.namaIven || 'Iven'} direset.`
        : `Pemenang Hilir ke-${match.matchOrder} (${ev?.namaIven || 'Iven'}): ${winnerJalurName} masuk daftar jalur lolos Putaran ke-${match.roundNumber + 1}.`
    );
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  app.delete('/api/admin/matches/:matchId', requireAdmin, (req, res) => {
    const { matchId } = req.params;
    if (!isValidIdParam(matchId)) {
      res.status(400).json({ error: 'ID hilir tidak valid.' });
      return;
    }
    const idx = store.matches.findIndex((m) => m.id === matchId);
    if (idx === -1) {
      res.status(404).json({ error: 'Hilir tidak ditemukan.' });
      return;
    }
    const removed = store.matches[idx];
    if (removed.winnerJalurId) {
      removeJalurFromSubsequentRounds(removed.eventId, removed.roundNumber, removed.winnerJalurId);
    }
    store.matches.splice(idx, 1);
    recalculateAllJalurPointsInStore();
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  app.post('/api/admin/events/:eventId/champion', requireAdmin, (req: AuthedRequest, res) => {
    const { eventId } = req.params;
    if (!isValidIdParam(eventId)) {
      res.status(400).json({ error: 'ID iven tidak valid.' });
      return;
    }
    const ev = store.events.find((e) => e.id === eventId);
    if (!ev) {
      res.status(404).json({ error: 'Iven tidak ditemukan.' });
      return;
    }
    const championId = cleanStr(req.body?.championId, 128);
    const championName = cleanStr(req.body?.championName, LIMITS.JALUR_NAME_MAX);
    if (!isValidIdParam(championId) || !championName) {
      res.status(400).json({ error: 'Data juara tidak valid.' });
      return;
    }

    // Remove auto-generated solo waiting slots for the champion in rounds above the final match
    const decidedMatches = store.matches.filter(
      (m) => m.eventId === eventId && m.winnerJalurId === championId && (m.winnerSide === 'kiri' || m.winnerSide === 'kanan')
    );
    const highestDecidedRound =
      decidedMatches.length > 0 ? Math.max(...decidedMatches.map((m) => m.roundNumber)) : ev.currentRound;

    store.matches = store.matches.filter((m) => {
      if (m.eventId !== eventId) return true;
      const isTrailingWaitingChampion =
        m.roundNumber > highestDecidedRound && !m.isBay && !m.jalurKananId && m.jalurKiriId === championId;
      return !isTrailingWaitingChampion;
    });
    store.rounds = store.rounds.filter((r) => {
      if (r.eventId !== eventId) return true;
      if (r.roundNumber <= highestDecidedRound) return true;
      return store.matches.some((m) => m.eventId === eventId && m.roundNumber === r.roundNumber);
    });
    if (ev.currentRound > highestDecidedRound) {
      ev.currentRound = highestDecidedRound;
    }

    ev.status = 'Selesai';
    ev.championJalurId = championId;
    ev.championJalurName = championName;
    ev.updatedAt = Date.now();

    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Tetapkan Juara Iven',
      eventId,
      ev.namaIven,
      `Iven "${ev.namaIven}" selesai. Juara: ${championName}.`
    );
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  // --- Announcements Admin Routes ---

  app.post('/api/admin/announcements', requireAdmin, (req: AuthedRequest, res) => {
    const title = cleanStr(req.body?.title, LIMITS.ANNOUNCEMENT_TITLE_MAX);
    const content = cleanStr(req.body?.content, LIMITS.ANNOUNCEMENT_CONTENT_MAX);
    const category = req.body?.category as AnnouncementCategory;
    const published = Boolean(req.body?.published);

    if (
      title.length < LIMITS.ANNOUNCEMENT_TITLE_MIN ||
      content.length < LIMITS.ANNOUNCEMENT_CONTENT_MIN ||
      !['Umum', 'Keamanan', 'Pemeliharaan', 'Kebijakan'].includes(category)
    ) {
      res.status(400).json({ error: 'Judul, kategori, atau isi pengumuman tidak valid.' });
      return;
    }

    const now = Date.now();
    const id = newId('ann');
    store.announcements.unshift({
      id,
      title,
      content,
      category,
      authorId: req.authUser!.uid,
      authorName: req.authUser!.displayName,
      published,
      createdAt: now,
      updatedAt: now,
    });
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Terbitkan Pengumuman',
      id,
      title,
      `Pengumuman kategori ${category} dibuat (${published ? 'Tayang' : 'Draf'}).`
    );
    commitDb();
    res.status(201).json({ id, version: store.version });
  });

  app.patch('/api/admin/announcements/:id', requireAdmin, (req: AuthedRequest, res) => {
    const { id } = req.params;
    if (!isValidIdParam(id)) {
      res.status(400).json({ error: 'ID pengumuman tidak valid.' });
      return;
    }
    const ann = store.announcements.find((a) => a.id === id);
    if (!ann) {
      res.status(404).json({ error: 'Pengumuman tidak ditemukan.' });
      return;
    }
    const published = Boolean(req.body?.published);
    ann.published = published;
    ann.updatedAt = Date.now();
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      published ? 'Publikasikan Pengumuman' : 'Arsipkan Pengumuman',
      id,
      ann.title,
      `Status publikasi pengumuman diubah menjadi ${published ? 'Tayang' : 'Draf'}.`
    );
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  app.delete('/api/admin/announcements/:id', requireAdmin, (req: AuthedRequest, res) => {
    const { id } = req.params;
    if (!isValidIdParam(id)) {
      res.status(400).json({ error: 'ID pengumuman tidak valid.' });
      return;
    }
    const idx = store.announcements.findIndex((a) => a.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Pengumuman tidak ditemukan.' });
      return;
    }
    const removed = store.announcements[idx];
    store.announcements.splice(idx, 1);
    appendAuditLog(
      req.authUser!.uid,
      req.authUser!.displayName,
      'Hapus Pengumuman',
      id,
      removed.title,
      `Pengumuman "${removed.title}" dihapus permanen.`
    );
    commitDb();
    res.json({ ok: true, version: store.version });
  });

  // --- Vite / Static SPA Middleware ---

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Undian Pacu server berjalan di http://0.0.0.0:${PORT}`);
  });
}

void startServer();
