import {
  DEFAULT_LANDING_CONFIG,
  DEFAULT_PDF_WATERMARK_CONFIG,
  DEFAULT_PORTAL_SETTINGS,
  DEFAULT_REWARD_CATALOG,
  DEFAULT_SPONSOR_CONFIG,
  DEFAULT_THEME_CONFIG,
  PacuMatch,
  PacuRound,
  UserProfile,
} from '../types/models';
import { buildSeedArticles, buildSeedEventsAndDraws, buildSeedJalur } from './seedData';

const OFFLINE_ACCOUNTS_KEY = 'undian_pacu_offline_accounts_v1';
const OFFLINE_ADMIN_KEY = 'undian_pacu_offline_admin_v1';
const LOCAL_TOKEN_PREFIX = 'local_pwd.';

interface OfflineAccountRecord {
  uid: string;
  displayName: string;
  phone: string;
  department: string;
  role: 'user' | 'admin';
  passwordHash: string;
  createdAt: number;
  updatedAt: number;
}

interface OfflineAdminConfig {
  claimed: boolean;
  adminName: string;
  passwordHash: string;
  claimedAt: number;
}

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomHex(byteCount = 16): string {
  const bytes = new Uint8Array(byteCount);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteCount; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return toHex(bytes);
}

async function digestSaltedPassword(salt: string, password: string): Promise<string> {
  const input = `${salt}:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const encoded = new TextEncoder().encode(input);
    const hashBuf = await crypto.subtle.digest('SHA-256', encoded);
    return toHex(new Uint8Array(hashBuf));
  }
  // Deterministic fallback for restricted non-secure origins
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

async function hashLocalPassword(password: string): Promise<string> {
  const salt = randomHex(16);
  const digest = await digestSaltedPassword(salt, password);
  return `${salt}:${digest}`;
}

async function verifyLocalPassword(password: string, storedHash: string): Promise<boolean> {
  if (!password || !storedHash || !storedHash.includes(':')) return false;
  const [salt, expected] = storedHash.split(':');
  if (!salt || !expected) return false;
  const actual = await digestSaltedPassword(salt, password);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) {
    diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

function readOfflineAccounts(): OfflineAccountRecord[] {
  try {
    const raw = window.localStorage.getItem(OFFLINE_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineAccountRecord[]) : [];
  } catch {
    return [];
  }
}

function writeOfflineAccounts(accounts: OfflineAccountRecord[]): void {
  try {
    window.localStorage.setItem(OFFLINE_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // Ignore storage quota issues
  }
}

function readOfflineAdmin(): OfflineAdminConfig | null {
  try {
    const raw = window.localStorage.getItem(OFFLINE_ADMIN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineAdminConfig>;
    if (!parsed || typeof parsed.passwordHash !== 'string' || !parsed.passwordHash) return null;
    return {
      claimed: true,
      adminName:
        typeof parsed.adminName === 'string' && parsed.adminName.trim()
          ? parsed.adminName.trim()
          : 'Administrator Utama',
      passwordHash: parsed.passwordHash,
      claimedAt: typeof parsed.claimedAt === 'number' ? parsed.claimedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

function writeOfflineAdmin(cfg: OfflineAdminConfig): void {
  try {
    window.localStorage.setItem(OFFLINE_ADMIN_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota issues
  }
}

function toUserProfile(acc: OfflineAccountRecord): UserProfile {
  return {
    uid: acc.uid,
    displayName: acc.displayName,
    email: acc.role === 'admin' ? 'admin@akun.pacu' : `user.${acc.uid}@akun.pacu`,
    photoURL: '',
    department: acc.department,
    phone: acc.phone,
    role: acc.role,
    status: 'active',
    approvalStatus: 'approved',
    points: 0,
    badges: [],
    passwordResetRequestedAt: null,
    createdAt: acc.createdAt,
    updatedAt: acc.updatedAt,
  };
}

export function isLocalFallbackToken(token: string | null | undefined): boolean {
  return Boolean(token && token.startsWith(LOCAL_TOKEN_PREFIX));
}

export function localGetAdminStatus(): {
  adminEmail: string;
  adminName: string;
  needsBootstrap: boolean;
  envOverrideActive: boolean;
  firebaseAuthEnabled: boolean;
} {
  const adminCfg = readOfflineAdmin();
  return {
    adminEmail: 'admin@akun.pacu',
    adminName: adminCfg?.adminName || 'Administrator Utama',
    needsBootstrap: !adminCfg?.claimed,
    envOverrideActive: false,
    firebaseAuthEnabled: false,
  };
}

export async function localRegisterUser(
  displayName: string,
  password: string,
  phone: string,
  localVersion: number
): Promise<{ token: string; user: UserProfile; version: number }> {
  const cleanName = displayName.trim().replace(/\s+/g, ' ').slice(0, 80);
  const cleanPhone = phone.trim().replace(/\s+/g, ' ').slice(0, 24);
  if (cleanName.length < 2) {
    throw new Error('Nama pengguna minimal 2 karakter.');
  }
  if (cleanPhone.replace(/\D/g, '').length < 8) {
    throw new Error('Nomor HP wajib diisi dengan benar (minimal 8 angka).');
  }
  if (password.length < 4 || password.length > 128) {
    throw new Error('Kata sandi harus antara 4 hingga 128 karakter.');
  }

  const normalized = normalizeName(cleanName);
  if (['admin', 'administrator', 'administrator utama'].includes(normalized)) {
    throw new Error('Nama tersebut dicadangkan untuk sistem. Silakan gunakan nama lain.');
  }

  const accounts = readOfflineAccounts();
  if (accounts.some((a) => normalizeName(a.displayName) === normalized)) {
    throw new Error(`Nama "${cleanName}" sudah terdaftar. Silakan pilih tab Masuk atau gunakan nama lain.`);
  }

  const now = Date.now();
  const record: OfflineAccountRecord = {
    uid: `local_${randomHex(8)}`,
    displayName: cleanName,
    phone: cleanPhone,
    department: '',
    role: 'user',
    passwordHash: await hashLocalPassword(password),
    createdAt: now,
    updatedAt: now,
  };
  accounts.push(record);
  writeOfflineAccounts(accounts);

  return {
    token: `${LOCAL_TOKEN_PREFIX}${record.uid}`,
    user: toUserProfile(record),
    version: localVersion,
  };
}

export async function localLoginUser(
  displayName: string,
  password: string,
  localVersion: number
): Promise<{ token: string; user: UserProfile; version: number }> {
  const cleanName = displayName.trim().replace(/\s+/g, ' ');
  if (!cleanName || !password) {
    throw new Error('Nama dan kata sandi wajib diisi.');
  }
  const normalized = normalizeName(cleanName);

  const adminCfg = readOfflineAdmin();
  if (
    adminCfg &&
    ['admin', 'administrator', 'administrator utama', normalizeName(adminCfg.adminName)].includes(normalized)
  ) {
    const ok = await verifyLocalPassword(password, adminCfg.passwordHash);
    if (ok) {
      const now = Date.now();
      return {
        token: `${LOCAL_TOKEN_PREFIX}admin`,
        user: {
          uid: 'local_admin',
          displayName: adminCfg.adminName,
          email: 'admin@akun.pacu',
          photoURL: '',
          department: 'Panitia Undian Pacu',
          phone: '',
          role: 'admin',
          status: 'active',
          approvalStatus: 'approved',
          points: 0,
          badges: [],
          passwordResetRequestedAt: null,
          createdAt: adminCfg.claimedAt,
          updatedAt: now,
        },
        version: localVersion,
      };
    }
  }

  const accounts = readOfflineAccounts();
  const matched = accounts.find((a) => normalizeName(a.displayName) === normalized);
  if (!matched) {
    throw new Error('Akun belum terdaftar di perangkat ini. Klik tab "Daftar Baru" untuk langsung membuat akun.');
  }
  const ok = await verifyLocalPassword(password, matched.passwordHash);
  if (!ok) {
    throw new Error('Nama pengguna atau kata sandi salah.');
  }

  return {
    token: `${LOCAL_TOKEN_PREFIX}${matched.uid}`,
    user: toUserProfile(matched),
    version: localVersion,
  };
}

export async function localBootstrapAdmin(
  displayName: string,
  password: string,
  localVersion: number
): Promise<{ token: string; user: UserProfile; version: number }> {
  const cleanName = displayName.trim().replace(/\s+/g, ' ').slice(0, 80) || 'Administrator Utama';
  if (cleanName.length < 2) {
    throw new Error('Nama administrator minimal 2 karakter.');
  }
  if (password.length < 6 || password.length > 128) {
    throw new Error('Kata sandi administrator minimal 6 karakter.');
  }

  const existing = readOfflineAdmin();
  if (existing?.claimed) {
    throw new Error('Kata sandi administrator sudah diaktifkan sebelumnya. Silakan gunakan formulir masuk.');
  }

  const now = Date.now();
  const pwHash = await hashLocalPassword(password);
  writeOfflineAdmin({
    claimed: true,
    adminName: cleanName,
    passwordHash: pwHash,
    claimedAt: now,
  });

  return {
    token: `${LOCAL_TOKEN_PREFIX}admin`,
    user: {
      uid: 'local_admin',
      displayName: cleanName,
      email: 'admin@akun.pacu',
      photoURL: '',
      department: 'Panitia Undian Pacu',
      phone: '',
      role: 'admin',
      status: 'active',
      approvalStatus: 'approved',
      points: 0,
      badges: [],
      passwordResetRequestedAt: null,
      createdAt: now,
      updatedAt: now,
    },
    version: localVersion,
  };
}

export async function localLoginAdmin(
  displayName: string,
  password: string,
  localVersion: number
): Promise<{ token: string; user: UserProfile; version: number }> {
  const adminCfg = readOfflineAdmin();
  if (!adminCfg?.claimed) {
    return localBootstrapAdmin(displayName, password, localVersion);
  }
  const normalized = normalizeName(displayName);
  const validAlias =
    !normalized ||
    ['admin', 'administrator', 'administrator utama', normalizeName(adminCfg.adminName)].includes(normalized);
  if (!validAlias || !(await verifyLocalPassword(password, adminCfg.passwordHash))) {
    throw new Error('Nama administrator atau kata sandi salah.');
  }

  return {
    token: `${LOCAL_TOKEN_PREFIX}admin`,
    user: {
      uid: 'local_admin',
      displayName: adminCfg.adminName,
      email: 'admin@akun.pacu',
      photoURL: '',
      department: 'Panitia Undian Pacu',
      phone: '',
      role: 'admin',
      status: 'active',
      approvalStatus: 'approved',
      points: 0,
      badges: [],
      passwordResetRequestedAt: null,
      createdAt: adminCfg.claimedAt,
      updatedAt: Date.now(),
    },
    version: localVersion,
  };
}

export async function localChangeOwnPassword(
  token: string,
  newPassword: string,
  localVersion: number
): Promise<{ ok: boolean; version: number }> {
  const uid = token.slice(LOCAL_TOKEN_PREFIX.length);
  const pwHash = await hashLocalPassword(newPassword);
  if (uid === 'admin') {
    const existing = readOfflineAdmin();
    writeOfflineAdmin({
      claimed: true,
      adminName: existing?.adminName || 'Administrator Utama',
      passwordHash: pwHash,
      claimedAt: existing?.claimedAt || Date.now(),
    });
    return { ok: true, version: localVersion + 1 };
  }

  const accounts = readOfflineAccounts();
  const idx = accounts.findIndex((a) => a.uid === uid);
  if (idx >= 0) {
    accounts[idx] = { ...accounts[idx], passwordHash: pwHash, updatedAt: Date.now() };
    writeOfflineAccounts(accounts);
  }
  return { ok: true, version: localVersion + 1 };
}

export function localUpdateOwnProfile(
  token: string,
  input: { displayName: string; department: string; phone: string },
  localVersion: number
): { user: UserProfile; version: number } {
  const uid = token.slice(LOCAL_TOKEN_PREFIX.length);
  const cleanName = input.displayName.trim().replace(/\s+/g, ' ').slice(0, 80);
  const cleanDept = input.department.trim().slice(0, 100);
  const cleanPhone = input.phone.trim().slice(0, 24);
  const now = Date.now();

  if (uid === 'admin') {
    const existing = readOfflineAdmin();
    if (existing) {
      writeOfflineAdmin({ ...existing, adminName: cleanName || existing.adminName });
    }
    return {
      user: {
        uid: 'local_admin',
        displayName: cleanName || existing?.adminName || 'Administrator Utama',
        email: 'admin@akun.pacu',
        photoURL: '',
        department: cleanDept || 'Panitia Undian Pacu',
        phone: cleanPhone,
        role: 'admin',
        status: 'active',
        approvalStatus: 'approved',
        points: 0,
        badges: [],
        passwordResetRequestedAt: null,
        createdAt: existing?.claimedAt || now,
        updatedAt: now,
      },
      version: localVersion + 1,
    };
  }

  const accounts = readOfflineAccounts();
  const idx = accounts.findIndex((a) => a.uid === uid);
  if (idx >= 0) {
    accounts[idx] = {
      ...accounts[idx],
      displayName: cleanName || accounts[idx].displayName,
      department: cleanDept,
      phone: cleanPhone,
      updatedAt: now,
    };
    writeOfflineAccounts(accounts);
    return { user: toUserProfile(accounts[idx]), version: localVersion + 1 };
  }

  throw new Error('Profil pengguna lokal tidak ditemukan.');
}

export function buildSeededPortalFallback(localVersion: number) {
  const now = Date.now();
  const jalurList = buildSeedJalur(now).map((j) => ({
    ...j,
    createdBy: 'system_seed',
    createdAt: now,
    updatedAt: now,
  }));
  const { events, matches } = buildSeedEventsAndDraws(now);
  const articles = buildSeedArticles(now);
  return {
    version: localVersion,
    landingConfig: DEFAULT_LANDING_CONFIG,
    sponsorConfig: DEFAULT_SPONSOR_CONFIG,
    themeConfig: DEFAULT_THEME_CONFIG,
    portalSettings: DEFAULT_PORTAL_SETTINGS,
    stats: {
      totalEvents: events.length,
      totalJalur: jalurList.length,
      totalMatches: matches.length,
      totalUsers: readOfflineAccounts().length,
    },
    leaderboard: [],
    events,
    jalur: jalurList,
    jalurPhotos: [],
    allMatches: matches,
    announcements: [],
    articles,
    predictions: [],
    rewardCatalog: DEFAULT_REWARD_CATALOG,
  };
}

export function buildSeededEventDrawFallback(
  eventId: string,
  localVersion: number
): { version: number; rounds: PacuRound[]; matches: PacuMatch[]; pdfWatermarkConfig: typeof DEFAULT_PDF_WATERMARK_CONFIG } {
  const now = Date.now();
  const { rounds, matches } = buildSeedEventsAndDraws(now);
  return {
    version: localVersion,
    rounds: rounds.filter((r) => r.eventId === eventId),
    matches: matches.filter((m) => m.eventId === eventId),
    pdfWatermarkConfig: DEFAULT_PDF_WATERMARK_CONFIG,
  };
}
