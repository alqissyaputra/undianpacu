import { eq } from 'drizzle-orm';
import * as XLSX from 'xlsx';
import {
  ApiError,
  appSettings,
  db,
  getFullDatabaseExportDb,
  restoreDatabaseBackupDb,
} from '../db/repository.ts';
import {
  DEFAULT_APPS_SCRIPT_WEBHOOK_URL,
  DEFAULT_DATABASE_SPREADSHEET_ID,
  DEFAULT_DATABASE_SPREADSHEET_URL,
  GoogleSheetsAuthExpiredError,
  overwriteExistingDatabaseSpreadsheet,
  readDatabaseFromSpreadsheet,
} from './googleSheetsApi.ts';
import {
  buildSheetTablesFromPayload,
  parsePayloadFromSheetTables,
  type SheetDatabasePayload,
} from './sheetsPayloadMapper.ts';
import {
  decryptServerSecretPayload,
  encryptServerSecretPayload,
} from './passwordAuth.ts';

const SETTING_KEY_APPS_SCRIPT = 'apps_script';
const SETTING_KEY_ADMIN_SHEETS_TOKEN = 'apps_script_admin_sheets_token';
const ADMIN_SHEETS_TOKEN_TTL_MS = 55 * 60 * 1000;

export interface AppsScriptStoredConfig {
  enabled: boolean;
  scriptUrl: string;
  secretToken: string;
  spreadsheetId: string;
  spreadsheetUrl: string;
  autoHydrateOnEmpty: boolean;
  lastSyncedAt: number | null;
  lastSyncStatus: 'idle' | 'syncing' | 'ok' | 'error';
  lastSyncMessage: string | null;
  lastSyncedCounts: Record<string, number> | null;
  updatedAt: number;
}

export interface AppsScriptPublicStatus {
  enabled: boolean;
  scriptUrl: string;
  envWebhookActive: boolean;
  envSecretActive: boolean;
  hasSecret: boolean;
  hasGoogleSheetsToken: boolean;
  googleSheetsTokenExpiresAt: number | null;
  spreadsheetId: string;
  spreadsheetUrl: string;
  autoHydrateOnEmpty: boolean;
  lastSyncedAt: number | null;
  lastSyncStatus: 'idle' | 'syncing' | 'ok' | 'error';
  lastSyncMessage: string | null;
  lastSyncedCounts: Record<string, number> | null;
  syncInFlight: boolean;
}

const DEFAULT_STORED_CONFIG: AppsScriptStoredConfig = {
  enabled: true,
  scriptUrl: DEFAULT_APPS_SCRIPT_WEBHOOK_URL,
  secretToken: '',
  spreadsheetId: DEFAULT_DATABASE_SPREADSHEET_ID,
  spreadsheetUrl: DEFAULT_DATABASE_SPREADSHEET_URL,
  autoHydrateOnEmpty: true,
  lastSyncedAt: null,
  lastSyncStatus: 'idle',
  lastSyncMessage: null,
  lastSyncedCounts: null,
  updatedAt: 0,
};

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let syncInFlight = false;
let pendingResync = false;
let suppressNextSyncCount = 0;

export function suppressNextAppsScriptSync(): void {
  suppressNextSyncCount += 1;
}

export function validateAppsScriptWebhookUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ApiError(400, 'Format URL Google Apps Script tidak valid.');
  }
  if (parsed.protocol !== 'https:') {
    throw new ApiError(400, 'URL Google Apps Script wajib menggunakan HTTPS.');
  }
  if (parsed.hostname.toLowerCase() !== 'script.google.com') {
    throw new ApiError(
      400,
      'URL harus berasal dari domain resmi Google Apps Script (https://script.google.com/macros/s/.../exec).'
    );
  }
  if (!parsed.pathname.startsWith('/macros/s/') || (!parsed.pathname.endsWith('/exec') && !parsed.pathname.endsWith('/dev'))) {
    throw new ApiError(
      400,
      'URL Web App Apps Script harus berbentuk https://script.google.com/macros/s/.../exec'
    );
  }
  return parsed.toString();
}

export function validateGoogleSpreadsheetUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ApiError(400, 'URL Google Spreadsheet tidak valid.');
  }
  if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'docs.google.com') {
    throw new ApiError(400, 'URL Google Spreadsheet harus berasal dari https://docs.google.com.');
  }
  if (!parsed.pathname.startsWith('/spreadsheets/')) {
    throw new ApiError(400, 'URL Google Spreadsheet tidak valid.');
  }
  return parsed.toString();
}

function isAllowedAppsScriptRedirectTarget(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'script.google.com' || host === 'script.googleusercontent.com';
  } catch {
    return false;
  }
}

async function postToAppsScript(
  rawScriptUrl: string,
  bodyPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const safeUrl = validateAppsScriptWebhookUrl(rawScriptUrl);
  if (!safeUrl) {
    throw new ApiError(400, 'URL Web App Google Apps Script belum diatur.');
  }

  let res = await fetch(safeUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(bodyPayload),
    redirect: 'manual',
    signal: AbortSignal.timeout(35000),
  });

  // Google Apps Script Web App responds with 302 redirect to script.googleusercontent.com
  let hops = 0;
  while ([301, 302, 303, 307, 308].includes(res.status) && hops < 4) {
    const location = res.headers.get('location') || '';
    const nextUrl = new URL(location, safeUrl).toString();
    if (!isAllowedAppsScriptRedirectTarget(nextUrl)) {
      throw new ApiError(502, 'Redirect Apps Script menuju domain yang tidak diizinkan.');
    }
    res = await fetch(nextUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(35000),
    });
    hops += 1;
  }

  const text = await res.text();
  if (!res.ok) {
    throw new ApiError(
      502,
      `Google Apps Script merespons HTTP ${res.status}. Pastikan deployment Web App disetel ke "Anyone / Siapa saja".`
    );
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    if (/accounts\.google\.com|ServiceLogin/i.test(text)) {
      throw new ApiError(
        502,
        'Apps Script meminta login Google. Ubah akses deployment Web App menjadi "Siapa saja (Anyone)".'
      );
    }
    throw new ApiError(
      502,
      'Respons Google Apps Script bukan JSON valid. Pastikan kode Code.gs sudah disalin utuh dan dideploy sebagai Web App.'
    );
  }

  if (parsed.ok === false) {
    const msg =
      typeof parsed.error === 'string' && parsed.error.trim()
        ? parsed.error
        : 'Apps Script mengembalikan kegagalan.';
    throw new ApiError(502, msg);
  }

  return parsed;
}

async function readStoredConfigRaw(): Promise<AppsScriptStoredConfig> {
  try {
    const rows = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.settingKey, SETTING_KEY_APPS_SCRIPT))
      .limit(1);
    const raw = (rows[0]?.payload || {}) as Partial<AppsScriptStoredConfig>;
    const spreadsheetId =
      typeof raw.spreadsheetId === 'string' && raw.spreadsheetId.trim()
        ? raw.spreadsheetId.trim()
        : DEFAULT_DATABASE_SPREADSHEET_ID;
    const spreadsheetUrl =
      typeof raw.spreadsheetUrl === 'string' && raw.spreadsheetUrl.trim()
        ? raw.spreadsheetUrl.trim()
        : DEFAULT_DATABASE_SPREADSHEET_URL;
    const scriptUrl =
      typeof raw.scriptUrl === 'string' && raw.scriptUrl.trim()
        ? raw.scriptUrl.trim()
        : DEFAULT_APPS_SCRIPT_WEBHOOK_URL;
    return {
      enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
      scriptUrl,
      secretToken: typeof raw.secretToken === 'string' ? raw.secretToken : '',
      spreadsheetId,
      spreadsheetUrl,
      autoHydrateOnEmpty:
        typeof raw.autoHydrateOnEmpty === 'boolean' ? raw.autoHydrateOnEmpty : true,
      lastSyncedAt:
        typeof raw.lastSyncedAt === 'number' && Number.isFinite(raw.lastSyncedAt)
          ? raw.lastSyncedAt
          : null,
      lastSyncStatus:
        raw.lastSyncStatus === 'syncing' ||
        raw.lastSyncStatus === 'ok' ||
        raw.lastSyncStatus === 'error'
          ? raw.lastSyncStatus
          : 'idle',
      lastSyncMessage: typeof raw.lastSyncMessage === 'string' ? raw.lastSyncMessage : null,
      lastSyncedCounts:
        raw.lastSyncedCounts && typeof raw.lastSyncedCounts === 'object'
          ? (raw.lastSyncedCounts as Record<string, number>)
          : null,
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0,
    };
  } catch {
    return { ...DEFAULT_STORED_CONFIG };
  }
}

async function writeStoredConfigRaw(next: AppsScriptStoredConfig): Promise<void> {
  const now = Date.now();
  await db
    .insert(appSettings)
    .values({
      settingKey: SETTING_KEY_APPS_SCRIPT,
      payload: next as unknown as Record<string, unknown>,
      version: 1,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: appSettings.settingKey,
      set: {
        payload: next as unknown as Record<string, unknown>,
        updatedAt: now,
      },
    });
}

function resolveEffectiveCredentials(stored: AppsScriptStoredConfig) {
  const envUrl = (process.env.APPS_SCRIPT_WEBHOOK_URL || '').trim();
  const envSecret = (process.env.APPS_SCRIPT_SECRET || '').trim();
  return {
    envWebhookActive: Boolean(envUrl),
    envSecretActive: Boolean(envSecret),
    effectiveUrl: envUrl || stored.scriptUrl,
    effectiveSecret: envSecret || stored.secretToken,
    effectiveEnabled: envUrl ? true : stored.enabled,
  };
}

export async function getAppsScriptPublicStatusDb(): Promise<AppsScriptPublicStatus> {
  const [stored, tokenEntry] = await Promise.all([
    readStoredConfigRaw(),
    getLatestValidAdminSheetsOAuthTokenDb(),
  ]);
  const eff = resolveEffectiveCredentials(stored);
  return {
    enabled: eff.effectiveEnabled,
    scriptUrl: eff.effectiveUrl,
    envWebhookActive: eff.envWebhookActive,
    envSecretActive: eff.envSecretActive,
    hasSecret: Boolean(eff.effectiveSecret),
    hasGoogleSheetsToken: Boolean(tokenEntry?.accessToken),
    googleSheetsTokenExpiresAt: tokenEntry?.expiresAt ?? null,
    spreadsheetId: stored.spreadsheetId,
    spreadsheetUrl: stored.spreadsheetUrl,
    autoHydrateOnEmpty: stored.autoHydrateOnEmpty,
    lastSyncedAt: stored.lastSyncedAt,
    lastSyncStatus: syncInFlight ? 'syncing' : stored.lastSyncStatus,
    lastSyncMessage: stored.lastSyncMessage,
    lastSyncedCounts: stored.lastSyncedCounts,
    syncInFlight,
  };
}

export async function saveAppsScriptConfigDb(input: {
  enabled?: boolean;
  scriptUrl?: string;
  secretToken?: string;
  clearSecret?: boolean;
  spreadsheetId?: string;
  spreadsheetUrl?: string;
  autoHydrateOnEmpty?: boolean;
}): Promise<AppsScriptPublicStatus> {
  const prev = await readStoredConfigRaw();
  const nextScriptUrl =
    input.scriptUrl !== undefined ? validateAppsScriptWebhookUrl(input.scriptUrl) : prev.scriptUrl;
  const nextSpreadsheetUrl =
    input.spreadsheetUrl !== undefined
      ? validateGoogleSpreadsheetUrl(input.spreadsheetUrl)
      : prev.spreadsheetUrl;
  const nextSpreadsheetId =
    input.spreadsheetId !== undefined
      ? String(input.spreadsheetId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128)
      : prev.spreadsheetId;

  let nextSecret = prev.secretToken;
  if (input.clearSecret) {
    nextSecret = '';
  } else if (typeof input.secretToken === 'string' && input.secretToken.trim().length > 0) {
    nextSecret = input.secretToken.trim().slice(0, 160);
  }

  const next: AppsScriptStoredConfig = {
    ...prev,
    enabled:
      typeof input.enabled === 'boolean'
        ? input.enabled
        : nextSpreadsheetId || nextScriptUrl
        ? prev.enabled
        : false,
    scriptUrl: nextScriptUrl,
    secretToken: nextSecret,
    spreadsheetId: nextSpreadsheetId,
    spreadsheetUrl: nextSpreadsheetUrl,
    autoHydrateOnEmpty:
      typeof input.autoHydrateOnEmpty === 'boolean'
        ? input.autoHydrateOnEmpty
        : prev.autoHydrateOnEmpty,
    updatedAt: Date.now(),
  };

  await writeStoredConfigRaw(next);
  return getAppsScriptPublicStatusDb();
}

export async function pingAppsScriptDb(options?: {
  scriptUrl?: string;
  secretToken?: string;
}): Promise<{
  ok: true;
  spreadsheetId: string;
  spreadsheetName: string;
  spreadsheetUrl: string;
  tabs: string[];
}> {
  const stored = await readStoredConfigRaw();
  const eff = resolveEffectiveCredentials(stored);

  const targetUrl =
    options?.scriptUrl !== undefined
      ? validateAppsScriptWebhookUrl(options.scriptUrl)
      : eff.effectiveUrl;
  const targetSecret =
    options?.secretToken && options.secretToken.trim().length > 0
      ? options.secretToken.trim()
      : eff.effectiveSecret;

  const response = await postToAppsScript(targetUrl, {
    action: 'ping',
    secret: targetSecret,
  });

  const spreadsheetId =
    typeof response.spreadsheetId === 'string' ? response.spreadsheetId : stored.spreadsheetId;
  const spreadsheetName =
    typeof response.spreadsheetName === 'string' ? response.spreadsheetName : 'Google Spreadsheet';
  const spreadsheetUrl =
    typeof response.spreadsheetUrl === 'string' ? response.spreadsheetUrl : stored.spreadsheetUrl;
  const tabs = Array.isArray(response.tabs)
    ? response.tabs.filter((t): t is string => typeof t === 'string')
    : [];

  await writeStoredConfigRaw({
    ...stored,
    scriptUrl: targetUrl || stored.scriptUrl,
    secretToken:
      options?.secretToken && options.secretToken.trim().length > 0
        ? options.secretToken.trim()
        : stored.secretToken,
    spreadsheetId: spreadsheetId || stored.spreadsheetId,
    spreadsheetUrl: spreadsheetUrl || stored.spreadsheetUrl,
    updatedAt: Date.now(),
  });

  return {
    ok: true,
    spreadsheetId,
    spreadsheetName,
    spreadsheetUrl,
    tabs,
  };
}

export async function syncAllDataToAppsScriptNow(): Promise<{
  status: AppsScriptPublicStatus;
  counts: Record<string, number>;
}> {
  const [stored, tokenEntry] = await Promise.all([
    readStoredConfigRaw(),
    getLatestValidAdminSheetsOAuthTokenDb(),
  ]);
  const eff = resolveEffectiveCredentials(stored);
  const hasDirectSheets = Boolean(stored.spreadsheetId && tokenEntry?.accessToken);

  if (!hasDirectSheets && !eff.effectiveUrl) {
    throw new ApiError(
      400,
      'Klik "Hubungkan Google & Aktifkan Auto-Sync" di panel Admin agar sistem dapat menyinkronkan otomatis ke Google Sheet Anda.'
    );
  }

  syncInFlight = true;
  try {
    const exported = (await getFullDatabaseExportDb()) as unknown as SheetDatabasePayload;

    // Priority 1: Direct Google Sheets API v4 (no Apps Script required)
    if (hasDirectSheets && tokenEntry) {
      try {
        const directRes = await overwriteExistingDatabaseSpreadsheet(
          tokenEntry.accessToken,
          stored.spreadsheetId,
          exported
        );
        const syncedAt = Date.now();
        const updatedStored: AppsScriptStoredConfig = {
          ...stored,
          spreadsheetId: directRes.spreadsheetId,
          spreadsheetUrl: directRes.spreadsheetUrl,
          lastSyncedAt: syncedAt,
          lastSyncStatus: 'ok',
          lastSyncMessage: `Auto-sync langsung ke Google Sheet berhasil (${directRes.counts.jalur} jalur, ${directRes.counts.events} iven, ${directRes.counts.matches} hilir, ${directRes.counts.users} pengguna).`,
          lastSyncedCounts: directRes.counts,
          updatedAt: syncedAt,
        };
        await writeStoredConfigRaw(updatedStored);
        return {
          status: await getAppsScriptPublicStatusDb(),
          counts: directRes.counts,
        };
      } catch (err) {
        if (err instanceof GoogleSheetsAuthExpiredError) {
          await clearAdminSheetsOAuthTokenDb();
          if (!eff.effectiveUrl) {
            throw new ApiError(
              401,
              'Sesi koneksi Google Sheets Admin sudah berakhir. Klik Hubungkan Google sekali lagi di panel Admin untuk melanjutkan auto-sync.'
            );
          }
        } else if (!eff.effectiveUrl) {
          throw err;
        }
      }
    }

    // Priority 2: Optional Apps Script Webhook fallback
    const { tables, counts } = buildSheetTablesFromPayload(exported);
    const res = await postToAppsScript(eff.effectiveUrl, {
      action: 'syncAll',
      secret: eff.effectiveSecret,
      tables,
    });

    const syncedAt = typeof res.syncedAt === 'number' ? res.syncedAt : Date.now();
    const updatedStored: AppsScriptStoredConfig = {
      ...stored,
      spreadsheetId:
        typeof res.spreadsheetId === 'string' && res.spreadsheetId
          ? res.spreadsheetId
          : stored.spreadsheetId,
      spreadsheetUrl:
        typeof res.spreadsheetUrl === 'string' && res.spreadsheetUrl
          ? res.spreadsheetUrl
          : stored.spreadsheetUrl,
      lastSyncedAt: syncedAt,
      lastSyncStatus: 'ok',
      lastSyncMessage: `Sinkron otomatis berhasil (${counts.jalur} jalur, ${counts.events} iven, ${counts.matches} hilir, ${counts.users} pengguna).`,
      lastSyncedCounts: counts,
      updatedAt: syncedAt,
    };
    await writeStoredConfigRaw(updatedStored);
    return {
      status: await getAppsScriptPublicStatusDb(),
      counts,
    };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Gagal menyinkronkan ke Google Sheet.';
    const friendlyMsg = /Token rahasia Apps Script tidak cocok/i.test(rawMsg)
      ? 'Token rahasia Apps Script tidak cocok dengan SYNC_SECRET di Code.gs. Masukkan SYNC_SECRET Anda di Kelola Sheet -> Token Rahasia (atau Hubungkan Google Sheet 1x).'
      : rawMsg;
    await writeStoredConfigRaw({
      ...stored,
      lastSyncStatus: 'error',
      lastSyncMessage: friendlyMsg,
      updatedAt: Date.now(),
    }).catch(() => {});
    throw err;
  } finally {
    syncInFlight = false;
  }
}

export function scheduleAppsScriptBackgroundSync(delayMs = 900): void {
  if (suppressNextSyncCount > 0) {
    suppressNextSyncCount -= 1;
    return;
  }

  if (debounceTimer) {
    clearTimeout(debounceTimer);
  }
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void runBackgroundSyncCycle();
  }, Math.max(250, delayMs));
}

async function runBackgroundSyncCycle(): Promise<void> {
  if (syncInFlight) {
    pendingResync = true;
    return;
  }

  try {
    const [stored, tokenEntry] = await Promise.all([
      readStoredConfigRaw(),
      getLatestValidAdminSheetsOAuthTokenDb(),
    ]);
    const eff = resolveEffectiveCredentials(stored);
    const canSyncDirect = Boolean(eff.effectiveEnabled && stored.spreadsheetId && tokenEntry?.accessToken);
    const canSyncWebhook = Boolean(eff.effectiveEnabled && eff.effectiveUrl);
    if (!canSyncDirect && !canSyncWebhook) {
      return;
    }
    await syncAllDataToAppsScriptNow();
  } catch (err) {
    console.warn('Background Google Sheets sync skipped/failed:', err instanceof Error ? err.message : err);
  } finally {
    if (pendingResync) {
      pendingResync = false;
      scheduleAppsScriptBackgroundSync(500);
    }
  }
}

async function readDatabaseFromPublicSpreadsheetExport(
  spreadsheetId: string
): Promise<SheetDatabasePayload> {
  const safeId = spreadsheetId.trim();
  if (!/^[a-zA-Z0-9_-]{10,128}$/.test(safeId)) {
    throw new ApiError(400, 'ID Google Spreadsheet tidak valid.');
  }
  const exportUrl = `https://docs.google.com/spreadsheets/d/${safeId}/export?format=xlsx`;
  const res = await fetch(exportUrl, {
    method: 'GET',
    redirect: 'follow',
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) {
    throw new ApiError(
      502,
      `Google Sheet mengembalikan HTTP ${res.status}. Pastikan akses berbagi Sheet aktif ("Siapa saja yang memiliki link") atau hubungkan akun Google Admin.`
    );
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 4 || buf.subarray(0, 2).toString('utf8') !== 'PK') {
    throw new ApiError(
      502,
      'Google Sheet tidak mengembalikan file spreadsheet valid (mungkin masih bersifat privat). Buka akses berbagi atau hubungkan Google Admin.'
    );
  }
  const wb = XLSX.read(buf, { type: 'buffer' });
  const tables: Record<string, unknown[][]> = {};
  for (const name of wb.SheetNames) {
    tables[name] = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' }) as unknown[][];
  }
  return parsePayloadFromSheetTables(tables);
}

export async function pullAllDataFromAppsScriptDb(): Promise<SheetDatabasePayload> {
  const [stored, tokenEntry] = await Promise.all([
    readStoredConfigRaw(),
    getLatestValidAdminSheetsOAuthTokenDb(),
  ]);
  const eff = resolveEffectiveCredentials(stored);

  // Priority 1: Direct Google Sheets API v4 (Admin OAuth token)
  if (stored.spreadsheetId && tokenEntry?.accessToken) {
    try {
      return await readDatabaseFromSpreadsheet(tokenEntry.accessToken, stored.spreadsheetId);
    } catch (err) {
      if (err instanceof GoogleSheetsAuthExpiredError) {
        await clearAdminSheetsOAuthTokenDb();
      } else if (!eff.effectiveUrl && !stored.spreadsheetId) {
        throw err;
      }
    }
  }

  // Priority 2: Apps Script Web App pullAll
  let appsScriptError: unknown = null;
  if (eff.effectiveUrl) {
    try {
      const response = await postToAppsScript(eff.effectiveUrl, {
        action: 'pullAll',
        secret: eff.effectiveSecret,
      });
      if (response.sheets && typeof response.sheets === 'object') {
        return parsePayloadFromSheetTables(response.sheets as Record<string, unknown[][]>);
      }
    } catch (err) {
      appsScriptError = err;
    }
  }

  // Priority 3: Shared Google Spreadsheet XLSX Export fallback
  if (stored.spreadsheetId) {
    try {
      return await readDatabaseFromPublicSpreadsheetExport(stored.spreadsheetId);
    } catch (exportErr) {
      if (appsScriptError) throw appsScriptError;
      throw exportErr;
    }
  }

  if (appsScriptError) {
    throw appsScriptError;
  }

  throw new ApiError(
    400,
    'Klik "Hubungkan Google & Aktifkan Auto-Sync" atau atur Google Spreadsheet terlebih dahulu.'
  );
}

export async function pullAndRestoreFromAppsScriptDb(actor: {
  uid: string;
  displayName: string;
}) {
  const pulled = await pullAllDataFromAppsScriptDb();
  const totalItems =
    pulled.jalur.length +
    pulled.events.length +
    pulled.matches.length +
    pulled.users.length +
    pulled.articles.length +
    pulled.announcements.length;
  if (totalItems === 0) {
    throw new ApiError(
      400,
      'Google Sheet masih kosong atau belum memiliki baris data Undian Pacu untuk dipulihkan.'
    );
  }
  suppressNextAppsScriptSync();
  const result = await restoreDatabaseBackupDb(pulled, actor);
  return result;
}

export async function tryAutoHydrateFromAppsScriptIfEmptyDb(): Promise<boolean> {
  try {
    const [stored, tokenEntry] = await Promise.all([
      readStoredConfigRaw(),
      getLatestValidAdminSheetsOAuthTokenDb(),
    ]);
    const eff = resolveEffectiveCredentials(stored);
    const hasSource = Boolean(stored.spreadsheetId || eff.effectiveUrl || tokenEntry?.accessToken);
    if (!hasSource || !stored.autoHydrateOnEmpty) {
      return false;
    }
    const pulled = await pullAllDataFromAppsScriptDb();
    const hasData = pulled.jalur.length > 0 || pulled.events.length > 0 || pulled.users.length > 0;
    if (!hasData) {
      return false;
    }
    suppressNextAppsScriptSync();
    await restoreDatabaseBackupDb(pulled, {
      uid: 'system_apps_script_hydrate',
      displayName: 'Google Sheet Apps Script Sync',
    });
    console.log(
      `Database terisi otomatis dari Google Sheet Apps Script (${pulled.jalur.length} jalur, ${pulled.events.length} iven).`
    );
    return true;
  } catch (err) {
    console.warn(
      'Auto-hydrate dari Google Sheet dilewati:',
      err instanceof Error ? err.message : err
    );
    return false;
  }
}

interface StoredAdminSheetsTokenRecord {
  adminUid: string;
  encryptedToken: string;
  expiresAt: number;
  updatedAt: number;
}

export async function saveAdminSheetsOAuthTokenDb(
  adminUid: string,
  accessToken: string
): Promise<{ expiresAt: number }> {
  const cleaned = accessToken.trim();
  if (!cleaned || cleaned.length < 20 || cleaned.length > 4096) {
    throw new ApiError(400, 'Format token koneksi Google Sheets tidak valid.');
  }
  const now = Date.now();
  const expiresAt = now + ADMIN_SHEETS_TOKEN_TTL_MS;
  const record: StoredAdminSheetsTokenRecord = {
    adminUid,
    encryptedToken: encryptServerSecretPayload(cleaned),
    expiresAt,
    updatedAt: now,
  };
  await db
    .insert(appSettings)
    .values({
      settingKey: SETTING_KEY_ADMIN_SHEETS_TOKEN,
      payload: record as unknown as Record<string, unknown>,
      version: 1,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: appSettings.settingKey,
      set: {
        payload: record as unknown as Record<string, unknown>,
        updatedAt: now,
      },
    });
  return { expiresAt };
}

export async function getLatestValidAdminSheetsOAuthTokenDb(): Promise<{
  accessToken: string;
  expiresAt: number;
} | null> {
  try {
    const rows = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.settingKey, SETTING_KEY_ADMIN_SHEETS_TOKEN))
      .limit(1);
    const raw = (rows[0]?.payload || null) as Partial<StoredAdminSheetsTokenRecord> | null;
    if (
      !raw ||
      typeof raw.encryptedToken !== 'string' ||
      typeof raw.expiresAt !== 'number' ||
      raw.expiresAt <= Date.now()
    ) {
      return null;
    }
    const decrypted = decryptServerSecretPayload(raw.encryptedToken);
    if (!decrypted) return null;
    return {
      accessToken: decrypted,
      expiresAt: raw.expiresAt,
    };
  } catch {
    return null;
  }
}

export async function getAdminSheetsOAuthTokenDb(
  adminUid: string
): Promise<{ accessToken: string; expiresAt: number } | null> {
  try {
    const rows = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.settingKey, SETTING_KEY_ADMIN_SHEETS_TOKEN))
      .limit(1);
    const raw = (rows[0]?.payload || null) as Partial<StoredAdminSheetsTokenRecord> | null;
    if (
      !raw ||
      typeof raw.encryptedToken !== 'string' ||
      typeof raw.expiresAt !== 'number' ||
      raw.expiresAt <= Date.now() ||
      (raw.adminUid && raw.adminUid !== adminUid)
    ) {
      return null;
    }
    const decrypted = decryptServerSecretPayload(raw.encryptedToken);
    if (!decrypted) return null;
    return {
      accessToken: decrypted,
      expiresAt: raw.expiresAt,
    };
  } catch {
    return null;
  }
}

export async function clearAdminSheetsOAuthTokenDb(): Promise<void> {
  await db
    .delete(appSettings)
    .where(eq(appSettings.settingKey, SETTING_KEY_ADMIN_SHEETS_TOKEN))
    .catch(() => {});
}

