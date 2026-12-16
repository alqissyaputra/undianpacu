import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';
import dotenv from 'dotenv';
import { and, desc, eq, gt, ne } from 'drizzle-orm';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  ApiError,
  appendAuditLogDb,
  articles,
  bumpDataVersion,
  cleanStr,
  cleanupEmptyWaitingSlotsForJalurDb,
  db,
  deleteUserDb,
  events,
  formatJalurAsal,
  getAdminOverviewDb,
  getDataVersion,
  getDatabaseStatsDb,
  getEventDrawDb,
  getFullDatabaseExportDb,
  getHeadToHeadDb,
  getJalurMatchesDb,
  getLandingConfigDb,
  getPortalDataDb,
  getPortalSettingsDb,
  getPublicPortalDataDb,
  getSponsorConfigDb,
  getThemeConfigDb,
  getUserByUidDb,
  getWatermarkConfigDb,
  HEX_COLOR_PATTERN,
  isSafeImageUrl,
  isValidIdParam,
  jalur,
  jalurPhotos,
  LIMITS,
  mapArticleRow,
  mapDbUserToProfile,
  mapEventRow,
  mapPredictionRow,
  mapRedemptionRow,
  mapSuggestionRow,
  matches,
  newId,
  normalizeLandingConfig,
  normalizePortalSettings,
  normalizeSponsorConfig,
  normalizeThemeConfig,
  predictions,
  recalculateAllJalurPointsDb,
  registerEmptyDbHydrateHook,
  registerPostMutationSyncHook,
  removeJalurFromSubsequentRoundsDb,
  resolveMatchPredictionsDb,
  restoreDatabaseBackupDb,
  rewardRedemptions,
  rounds,
  saveLandingConfigDb,
  savePortalSettingsDb,
  saveSponsorConfigDb,
  saveThemeConfigDb,
  saveWatermarkConfigDb,
  seedInitialDataIfEmptyDb,
  suggestions,
  updateUserApprovalDb,
  updateUserDepartmentDb,
  updateUserPasswordHashDb,
  updateUserPhotoDb,
  updateUserProfileDb,
  updateUserRoleDb,
  updateUserStatusDb,
  users,
  announcements,
} from './src/db/repository.ts';
import {
  ensureBootstrappedAdminUserDb,
  findUsersByIdentifierDb,
  getAdminAuthConfigDb,
  registerPasswordUserDb,
  saveAdminAuthPasswordDb,
} from './src/db/users.ts';
import {
  checkAuthRateLimit,
  hashPassword,
  issuePasswordSessionToken,
  verifyConstantTimePlaintext,
  verifyPassword,
} from './src/lib/passwordAuth.ts';
import {
  isBootstrappedAdminEmail,
  isUserAdmin,
  isUserApproved,
  requireAdmin,
  requireApproved,
  requireAuth,
  resolveOptionalAuthUser,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  clearAdminSheetsOAuthTokenDb,
  getAdminSheetsOAuthTokenDb,
  getAppsScriptPublicStatusDb,
  pingAppsScriptDb,
  pullAndRestoreFromAppsScriptDb,
  saveAdminSheetsOAuthTokenDb,
  saveAppsScriptConfigDb,
  scheduleAppsScriptBackgroundSync,
  syncAllDataToAppsScriptNow,
  tryAutoHydrateFromAppsScriptIfEmptyDb,
} from './src/lib/appsScriptSync.ts';
import {
  DEFAULT_LANDING_CONFIG,
  DEFAULT_PDF_WATERMARK_CONFIG,
  DEFAULT_REWARD_CATALOG,
  getEventPredictionStatus,
  type AccountStatus,
  type AnnouncementCategory,
  type ApprovalStatus,
  type ArticleCategory,
  type EventBookingSlot,
  type EventChampionEntry,
  type EventGalleryItem,
  type EventStatus,
  type LandingConfig,
  type MatchType,
  type PdfWatermarkColor,
  type PdfWatermarkConfig,
  type PdfWatermarkLayout,
  type SuggestionStatus,
  type TukangMember,
  type UserRole,
} from './src/types/models.ts';
import { computeAutoPodiumFromMatches } from './src/lib/podiumUtils.ts';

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

function resolveServerPort(): number {
  const idx = process.argv.indexOf('--port');
  if (idx !== -1 && process.argv[idx + 1]) {
    const cliPort = Number(process.argv[idx + 1]);
    if (Number.isInteger(cliPort) && cliPort > 0) return cliPort;
  }
  const envPort = Number(process.env.PORT);
  return Number.isInteger(envPort) && envPort > 0 ? envPort : 3000;
}

const PORT = resolveServerPort();
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'alkissaputra@gmail.com').trim().toLowerCase();

function sendRouteError(res: express.Response, err: unknown, fallbackMessage: string): void {
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error(fallbackMessage, err);
  res.status(500).json({ error: fallbackMessage });
}

async function syncEventAutoPodiumDb(
  eventId: string,
  options?: { resetPrevWinnerId?: string }
): Promise<void> {
  const [evRows, evMatches] = await Promise.all([
    db.select().from(events).where(eq(events.id, eventId)).limit(1),
    db.select().from(matches).where(eq(matches.eventId, eventId)),
  ]);
  const ev = evRows[0];
  if (!ev) return;

  const existingChamps: EventChampionEntry[] = Array.isArray(ev.champions) ? ev.champions : [];
  const auto = computeAutoPodiumFromMatches(evMatches, existingChamps);

  if (auto.isFinalConcluded && auto.podium.length > 0) {
    const autoIds = new Set(auto.podium.map((c) => c.jalurId));
    const maxAutoRank = Math.max(...auto.podium.map((c) => c.rank));
    const extraManual = existingChamps.filter(
      (c) => c.rank > maxAutoRank && c.jalurId && !autoIds.has(c.jalurId)
    );
    const merged = [...auto.podium, ...extraManual].sort((a, b) => a.rank - b.rank).slice(0, 20);
    const firstPlace = merged.find((c) => c.rank === 1) || merged[0];

    await db
      .update(events)
      .set({
        champions: merged,
        championJalurId: firstPlace?.jalurId || '',
        championJalurName: firstPlace?.jalurName || '',
        updatedAt: Date.now(),
      })
      .where(eq(events.id, eventId));
    return;
  }

  if (
    options?.resetPrevWinnerId &&
    !auto.isFinalConcluded &&
    ev.championJalurId === options.resetPrevWinnerId
  ) {
    await db
      .update(events)
      .set({
        champions: [],
        championJalurId: '',
        championJalurName: '',
        updatedAt: Date.now(),
      })
      .where(eq(events.id, eventId));
  }
}

const VALID_MATCH_TYPES: MatchType[] = [
  'regular',
  'final_segitiga',
  'perebutan_juara_2',
  'perebutan_juara_3_4',
  'perebutan_juara_3_4_cabut_undi',
];

function isSpecialPlayoffType(matchType: string | null | undefined): boolean {
  return (
    matchType === 'perebutan_juara_2' ||
    matchType === 'perebutan_juara_3_4' ||
    matchType === 'perebutan_juara_3_4_cabut_undi'
  );
}

async function syncSemifinalFollowupMatchesDb(eventId: string, roundNumber: number): Promise<void> {
  const [evRows, roundRows, matchRows] = await Promise.all([
    db.select().from(events).where(eq(events.id, eventId)).limit(1),
    db.select().from(rounds).where(eq(rounds.eventId, eventId)),
    db.select().from(matches).where(eq(matches.eventId, eventId)),
  ]);
  const ev = evRows[0];
  if (!ev) return;

  const currRound = roundRows.find((r) => r.roundNumber === roundNumber);
  const currMatches = matchRows
    .filter((m) => m.roundNumber === roundNumber)
    .sort((a, b) => a.matchOrder - b.matchOrder);
  const mainCurr = currMatches.filter((m) => !isSpecialPlayoffType(m.matchType));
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
  let nextRound = roundRows.find((r) => r.roundNumber === nextRoundNum);
  const nextMatches = matchRows
    .filter((m) => m.roundNumber === nextRoundNum)
    .sort((a, b) => a.matchOrder - b.matchOrder);
  const now = Date.now();

  if (!bothDecided) {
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
        const keepKiri = Boolean(nm.jalurKiriId && activeSemiJalur.has(nm.jalurKiriId));
        const keepKanan = Boolean(nm.jalurKananId && activeSemiJalur.has(nm.jalurKananId));
        if (!keepKiri || !keepKanan) {
          await db
            .update(matches)
            .set({
              ...(keepKiri ? {} : { jalurKiriId: '', jalurKiriName: '', jalurKiriAsal: '' }),
              ...(keepKanan ? {} : { jalurKananId: '', jalurKananName: '', jalurKananAsal: '' }),
              updatedAt: now,
            })
            .where(eq(matches.id, nm.id));
        }
      }
    }
    return;
  }

  const pick = (m: typeof matches.$inferSelect, winner: boolean) => {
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
    const newRndId = newId('rnd');
    const insertedRound = {
      id: newRndId,
      eventId,
      dayNumber: currRound?.dayNumber || 1,
      roundNumber: nextRoundNum,
      roundName: 'Final & Juara 3-4',
      targetJalurCount: 4,
      createdAt: now,
      updatedAt: now,
    };
    await db.insert(rounds).values(insertedRound);
    await db
      .update(events)
      .set({
        currentRound: Math.max(ev.currentRound, nextRoundNum),
        updatedAt: now,
      })
      .where(eq(events.id, eventId));
    nextRound = insertedRound;
  }

  const existingThird = nextMatches.find(
    (m) => m.matchType === 'perebutan_juara_3_4' || m.matchType === 'perebutan_juara_3_4_cabut_undi'
  );
  const existingFinal = nextMatches.find((m) => !isSpecialPlayoffType(m.matchType));

  const usedOrders = new Set(nextMatches.map((m) => m.matchOrder));
  const nextFreeOrder = () => {
    let o = 1;
    while (usedOrders.has(o)) o += 1;
    usedOrders.add(o);
    return o;
  };

  if (!existingThird) {
    await db.insert(matches).values({
      id: newId('mch'),
      eventId,
      roundId: nextRound.id,
      roundNumber: nextRoundNum,
      matchOrder: nextFreeOrder(),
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
      createdAt: now,
      updatedAt: now,
    });
  } else if (existingThird.winnerSide === 'none') {
    await db
      .update(matches)
      .set({
        jalurKiriId: l1.id,
        jalurKiriName: l1.name,
        jalurKiriAsal: l1.asal,
        jalurKananId: l2.id,
        jalurKananName: l2.name,
        jalurKananAsal: l2.asal,
        isBay: false,
        updatedAt: now,
      })
      .where(eq(matches.id, existingThird.id));
  }

  if (!existingFinal) {
    await db.insert(matches).values({
      id: newId('mch'),
      eventId,
      roundId: nextRound.id,
      roundNumber: nextRoundNum,
      matchOrder: nextFreeOrder(),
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
      createdAt: now,
      updatedAt: now,
    });
  } else if (existingFinal.winnerSide === 'none' && !existingFinal.isBay) {
    await db
      .update(matches)
      .set({
        jalurKiriId: w1.id,
        jalurKiriName: w1.name,
        jalurKiriAsal: w1.asal,
        jalurKananId: w2.id,
        jalurKananName: w2.name,
        jalurKananAsal: w2.asal,
        isBay: false,
        updatedAt: now,
      })
      .where(eq(matches.id, existingFinal.id));
  }
}

function parseTukangArray(raw: unknown): TukangMember[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 80)
    .map((item) => ({
      nama: cleanStr(item.nama, 80),
      peran: cleanStr(item.peran || 'Anggota', 60) || 'Anggota',
    }))
    .filter((t) => t.nama.length >= 1);
}

async function startServer(): Promise<void> {
  registerEmptyDbHydrateHook(() => tryAutoHydrateFromAppsScriptIfEmptyDb());
  registerPostMutationSyncHook(() => {
    scheduleAppsScriptBackgroundSync(900);
  });

  const seedReady = seedInitialDataIfEmptyDb().catch((err) => {
    console.error('Initial database seed error:', err);
  });

  const app = express();
  app.set('trust proxy', true);
  const defaultJsonParser = express.json({ limit: '2mb' });
  const largeBackupJsonParser = express.json({ limit: '25mb' });
  app.use((req, res, next) => {
    if (req.path === '/api/admin/database-restore') {
      largeBackupJsonParser(req, res, next);
      return;
    }
    defaultJsonParser(req, res, next);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/api', async (_req, _res, next) => {
    await seedReady;
    next();
  });

  // --- Public Pre-Login Config & Portal Routes ---

  app.get('/api/public/landing', async (_req, res) => {
    try {
      const data = await getLandingConfigDb();
      res.json(data);
    } catch (err) {
      sendRouteError(res, err, 'Gagal memuat konfigurasi tampilan halaman depan.');
    }
  });

  app.get('/api/public/portal', async (_req, res) => {
    try {
      const data = await getPublicPortalDataDb(false);
      res.json(data);
    } catch (err) {
      sendRouteError(res, err, 'Gagal memuat data portal publik.');
    }
  });

  app.get('/api/public/events/:eventId/draw', async (req, res) => {
    const { eventId } = req.params;
    if (!isValidIdParam(eventId)) {
      res.status(400).json({ error: 'ID iven tidak valid.' });
      return;
    }
    try {
      const portalSettings = await getPortalSettingsDb();
      if (!portalSettings.publicEventsEnabled) {
        res.status(403).json({ error: 'Akses iven publik sedang dinonaktifkan admin. Silakan login terlebih dahulu.' });
        return;
      }
      const data = await getEventDrawDb(eventId);
      res.json(data);
    } catch (err) {
      sendRouteError(res, err, 'Gagal memuat bagan undian publik.');
    }
  });

  app.get('/api/public/jalur/:jalurId/matches', async (req, res) => {
    const { jalurId } = req.params;
    if (!isValidIdParam(jalurId)) {
      res.status(400).json({ error: 'ID jalur tidak valid.' });
      return;
    }
    try {
      const portalSettings = await getPortalSettingsDb();
      if (!portalSettings.publicEventsEnabled) {
        res.status(403).json({ error: 'Akses publik sedang dinonaktifkan admin.' });
        return;
      }
      const data = await getJalurMatchesDb(jalurId);
      res.json(data);
    } catch (err) {
      sendRouteError(res, err, 'Gagal memuat riwayat pertandingan jalur.');
    }
  });

  app.get('/api/public/head-to-head', async (req, res) => {
    const jalurAId = typeof req.query.jalurA === 'string' ? req.query.jalurA.trim() : '';
    const jalurBId = typeof req.query.jalurB === 'string' ? req.query.jalurB.trim() : '';
    if (!isValidIdParam(jalurAId) || !isValidIdParam(jalurBId) || jalurAId === jalurBId) {
      res.status(400).json({ error: 'Pilih dua jalur berbeda yang valid.' });
      return;
    }
    try {
      const portalSettings = await getPortalSettingsDb();
      if (!portalSettings.publicEventsEnabled) {
        res.status(403).json({ error: 'Akses publik sedang dinonaktifkan admin.' });
        return;
      }
      const data = await getHeadToHeadDb(jalurAId, jalurBId);
      res.json(data);
    } catch (err) {
      sendRouteError(res, err, 'Gagal memuat data Head to Head publik.');
    }
  });

  app.get('/api/auth/admin-status', async (_req, res) => {
    try {
      const envAdminPass = (process.env.ADMIN_PASSWORD || '').trim();
      const envOverrideActive = Boolean(envAdminPass);
      const storedAdminAuth = await getAdminAuthConfigDb();
      res.json({
        adminEmail: ADMIN_EMAIL,
        adminName: storedAdminAuth.adminName,
        needsBootstrap: !envOverrideActive && !storedAdminAuth.claimed,
        envOverrideActive,
      });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memeriksa status administrator.');
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkAuthRateLimit(`register:${clientIp}`, 15, 5 * 60 * 1000)) {
      res.status(429).json({ error: 'Terlalu banyak percobaan pendaftaran. Silakan tunggu beberapa menit.' });
      return;
    }

    const rawName = cleanStr(req.body?.displayName, LIMITS.DISPLAY_NAME_MAX).replace(/\s+/g, ' ');
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
    const rawPhone = cleanStr(req.body?.phone, LIMITS.PHONE_MAX).replace(/\s+/g, ' ');
    const digitsCount = rawPhone.replace(/\D/g, '').length;

    if (rawName.length < 2) {
      res.status(400).json({ error: 'Nama pengguna minimal 2 karakter.' });
      return;
    }
    if (digitsCount < 8 || !/^[0-9+\-\s()]{8,24}$/.test(rawPhone)) {
      res.status(400).json({ error: 'Nomor HP wajib diisi dengan benar (minimal 8 angka).' });
      return;
    }
    if (rawPassword.length < 4 || rawPassword.length > 128) {
      res.status(400).json({ error: 'Kata sandi harus antara 4 hingga 128 karakter.' });
      return;
    }

    try {
      const created = await registerPasswordUserDb(rawName, hashPassword(rawPassword), rawPhone);
      const version = await bumpDataVersion();
      const token = issuePasswordSessionToken(created.uid, created.displayName);
      res.status(201).json({
        token,
        user: mapDbUserToProfile(created),
        version,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mendaftarkan akun.';
      const status = /sudah terdaftar|dicadangkan/i.test(msg) ? 409 : 400;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkAuthRateLimit(`login:${clientIp}`, 25, 5 * 60 * 1000)) {
      res.status(429).json({ error: 'Terlalu banyak percobaan login. Silakan tunggu beberapa menit.' });
      return;
    }

    const identifier = cleanStr(req.body?.displayName, LIMITS.EMAIL_MAX).replace(/\s+/g, ' ');
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!identifier || !password) {
      res.status(400).json({ error: 'Nama dan kata sandi wajib diisi.' });
      return;
    }

    try {
      const normalized = identifier.toLowerCase();
      const envAdminPass = (process.env.ADMIN_PASSWORD || '').trim();
      const storedAdminAuth = await getAdminAuthConfigDb();
      const adminAliases = new Set([
        ADMIN_EMAIL,
        'admin',
        'administrator',
        'administrator utama',
        storedAdminAuth.adminName.toLowerCase(),
      ]);

      if (adminAliases.has(normalized)) {
        const envMatch = envAdminPass ? verifyConstantTimePlaintext(password, envAdminPass) : false;
        const storedMatch =
          !envAdminPass && storedAdminAuth.claimed
            ? verifyPassword(password, storedAdminAuth.passwordHash)
            : false;

        if (envMatch || storedMatch) {
          const adminUser = await ensureBootstrappedAdminUserDb(storedAdminAuth.adminName);
          const version = await getDataVersion();
          const token = issuePasswordSessionToken(adminUser.uid, adminUser.displayName);
          res.json({ token, user: mapDbUserToProfile(adminUser), version });
          return;
        }
      }

      const candidates = await findUsersByIdentifierDb(identifier);
      const matched = candidates.find(
        (u) => Boolean(u.passwordHash) && verifyPassword(password, u.passwordHash)
      );

      if (!matched) {
        const missingPasswordOnly =
          candidates.length > 0 && candidates.every((u) => !u.passwordHash);
        res.status(401).json({
          error: missingPasswordOnly
            ? 'Akun ini belum memiliki kata sandi di database. Hubungi Administrator untuk mengatur kata sandi Anda, atau daftar akun baru.'
            : 'Nama pengguna atau kata sandi salah.',
        });
        return;
      }

      if (matched.status !== 'active') {
        res.status(403).json({
          error: 'Akun ini sedang ditangguhkan oleh Administrator.',
        });
        return;
      }

      const version = await getDataVersion();
      const token = issuePasswordSessionToken(matched.uid, matched.displayName);
      res.json({ token, user: mapDbUserToProfile(matched), version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memproses login.');
    }
  });

  app.post('/api/auth/admin-bootstrap', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkAuthRateLimit(`admin-bootstrap:${clientIp}`, 10, 5 * 60 * 1000)) {
      res.status(429).json({ error: 'Terlalu banyak percobaan aktivasi admin.' });
      return;
    }

    const envAdminPass = (process.env.ADMIN_PASSWORD || '').trim();
    if (envAdminPass) {
      res.status(409).json({
        error: 'Kata sandi administrator sudah diatur melalui environment server.',
      });
      return;
    }

    const adminName =
      cleanStr(req.body?.displayName, LIMITS.DISPLAY_NAME_MAX).replace(/\s+/g, ' ') ||
      'Administrator Utama';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (adminName.length < 2) {
      res.status(400).json({ error: 'Nama administrator minimal 2 karakter.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Kata sandi administrator minimal 6 karakter.' });
      return;
    }

    try {
      const pwHash = hashPassword(password);
      const claimedNow = await saveAdminAuthPasswordDb(adminName, pwHash, true);
      if (!claimedNow) {
        res.status(409).json({
          error: 'Kata sandi administrator sudah diaktifkan sebelumnya. Silakan gunakan formulir masuk.',
        });
        return;
      }
      const adminUser = await ensureBootstrappedAdminUserDb(adminName, pwHash);
      const version = await bumpDataVersion();
      const token = issuePasswordSessionToken(adminUser.uid, adminUser.displayName);
      res.status(201).json({ token, user: mapDbUserToProfile(adminUser), version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal mengaktifkan kata sandi administrator.');
    }
  });

  app.post('/api/auth/admin-login', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (!checkAuthRateLimit(`admin-login:${clientIp}`, 20, 5 * 60 * 1000)) {
      res.status(429).json({ error: 'Terlalu banyak percobaan login admin. Silakan tunggu beberapa menit.' });
      return;
    }

    const identifier = cleanStr(req.body?.displayName, LIMITS.EMAIL_MAX).replace(/\s+/g, ' ');
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!password) {
      res.status(400).json({ error: 'Kata sandi administrator wajib diisi.' });
      return;
    }

    try {
      const normalized = identifier.toLowerCase();
      const envAdminPass = (process.env.ADMIN_PASSWORD || '').trim();
      const storedAdminAuth = await getAdminAuthConfigDb();

      const adminAliases = new Set([
        '',
        ADMIN_EMAIL,
        'admin',
        'administrator',
        'administrator utama',
        storedAdminAuth.adminName.toLowerCase(),
      ]);

      if (adminAliases.has(normalized)) {
        if (envAdminPass) {
          if (verifyConstantTimePlaintext(password, envAdminPass)) {
            const adminUser = await ensureBootstrappedAdminUserDb(
              identifier && !['admin', 'administrator'].includes(normalized) && !normalized.includes('@')
                ? identifier
                : storedAdminAuth.adminName
            );
            const version = await getDataVersion();
            const token = issuePasswordSessionToken(adminUser.uid, adminUser.displayName);
            res.json({ token, user: mapDbUserToProfile(adminUser), version });
            return;
          }
        } else if (storedAdminAuth.claimed && verifyPassword(password, storedAdminAuth.passwordHash)) {
          const adminUser = await ensureBootstrappedAdminUserDb(storedAdminAuth.adminName);
          const version = await getDataVersion();
          const token = issuePasswordSessionToken(adminUser.uid, adminUser.displayName);
          res.json({ token, user: mapDbUserToProfile(adminUser), version });
          return;
        }
      }

      if (identifier) {
        const candidates = await findUsersByIdentifierDb(identifier);
        const matchedAdmin = candidates.find(
          (u) =>
            isUserAdmin(u) &&
            Boolean(u.passwordHash) &&
            verifyPassword(password, u.passwordHash)
        );
        if (matchedAdmin) {
          const version = await getDataVersion();
          const token = issuePasswordSessionToken(matchedAdmin.uid, matchedAdmin.displayName);
          res.json({ token, user: mapDbUserToProfile(matchedAdmin), version });
          return;
        }
      }

      res.status(401).json({ error: 'Nama administrator atau kata sandi salah.' });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memproses login administrator.');
    }
  });

  // --- Authenticated Profile & Sync Routes ---

  app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const version = await getDataVersion();
      res.json({ user: mapDbUserToProfile(req.dbUser!), version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memuat profil pengguna.');
    }
  });

  app.get('/api/sync', requireAuth, async (req: AuthRequest, res) => {
    try {
      const version = await getDataVersion();
      res.json({ user: mapDbUserToProfile(req.dbUser!), version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menyinkronkan data sesi.');
    }
  });

  app.patch('/api/profile', requireAuth, async (req: AuthRequest, res) => {
    const dbUser = req.dbUser!;
    if (dbUser.status !== 'active') {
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

    try {
      const updated = await updateUserProfileDb(dbUser.uid, displayName, department, phone);
      res.json(updated);
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui profil pengguna.');
    }
  });

  app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res) => {
    const dbUser = req.dbUser!;
    if (dbUser.status !== 'active') {
      res.status(403).json({ error: 'Akun sedang ditangguhkan.' });
      return;
    }

    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const minLen = isUserAdmin(dbUser) ? 6 : 4;
    if (newPassword.length < minLen || newPassword.length > 128) {
      res.status(400).json({ error: `Kata sandi baru minimal ${minLen} karakter.` });
      return;
    }

    try {
      const pwHash = hashPassword(newPassword);
      const version = await updateUserPasswordHashDb(dbUser.uid, pwHash);
      if (isBootstrappedAdminEmail(dbUser.email)) {
        await saveAdminAuthPasswordDb(dbUser.displayName, pwHash, false);
      }
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui kata sandi akun.');
    }
  });

  // --- Suggestions (Auth / Approved Users) ---

  app.get('/api/suggestions/mine', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(suggestions)
        .where(eq(suggestions.userId, req.dbUser!.uid))
        .orderBy(desc(suggestions.createdAt));
      res.json({ items: rows.map(mapSuggestionRow) });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memuat riwayat saran Anda.');
    }
  });

  app.post('/api/suggestions', requireAuth, async (req: AuthRequest, res) => {
    const subject = cleanStr(req.body?.subject, LIMITS.SUGGESTION_SUBJECT_MAX);
    const message = cleanStr(req.body?.message, LIMITS.SUGGESTION_MESSAGE_MAX);
    if (subject.length < LIMITS.SUGGESTION_SUBJECT_MIN || message.length < LIMITS.SUGGESTION_MESSAGE_MIN) {
      res.status(400).json({ error: 'Subjek (min 3 karakter) dan isi saran (min 5 karakter) wajib diisi.' });
      return;
    }
    const now = Date.now();
    const id = newId('sug');
    try {
      await db.insert(suggestions).values({
        id,
        userId: req.dbUser!.uid,
        userName: req.dbUser!.displayName,
        userEmail: req.dbUser!.email,
        subject,
        message,
        status: 'Baru',
        createdAt: now,
        updatedAt: now,
      });
      const version = await bumpDataVersion();
      res.status(201).json({ id, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal mengirim saran ke admin.');
    }
  });

  // --- Portal Read Routes (Authenticated OR Public when publicEventsEnabled) ---

  app.get('/api/portal-data', async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveOptionalAuthUser(req);
      if (dbUser && isUserApproved(dbUser)) {
        const data = await getPortalDataDb(isUserAdmin(dbUser));
        res.json(data);
        return;
      }
      const portalSettings = await getPortalSettingsDb();
      if (!portalSettings.publicEventsEnabled) {
        res.status(403).json({ error: 'Akses publik sedang dinonaktifkan admin.' });
        return;
      }
      const data = await getPublicPortalDataDb(false);
      res.json(data);
    } catch (err) {
      sendRouteError(res, err, 'Gagal memuat data portal utama.');
    }
  });

  app.get('/api/events/:eventId/draw', async (req: AuthRequest, res) => {
    const { eventId } = req.params;
    if (!isValidIdParam(eventId)) {
      res.status(400).json({ error: 'ID iven tidak valid.' });
      return;
    }
    try {
      const dbUser = await resolveOptionalAuthUser(req);
      if (!dbUser || !isUserApproved(dbUser)) {
        const portalSettings = await getPortalSettingsDb();
        if (!portalSettings.publicEventsEnabled) {
          res.status(403).json({ error: 'Akses publik sedang dinonaktifkan admin.' });
          return;
        }
      }
      const data = await getEventDrawDb(eventId);
      res.json(data);
    } catch (err) {
      sendRouteError(res, err, 'Gagal memuat bagan undian iven.');
    }
  });

  app.get('/api/watermark', async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveOptionalAuthUser(req);
      if (!dbUser || !isUserApproved(dbUser)) {
        const portalSettings = await getPortalSettingsDb();
        if (!portalSettings.publicEventsEnabled) {
          res.status(403).json({ error: 'Akses publik sedang dinonaktifkan admin.' });
          return;
        }
      }
      const data = await getWatermarkConfigDb();
      res.json(data);
    } catch (err) {
      sendRouteError(res, err, 'Gagal memuat pengaturan kop dan watermark PDF.');
    }
  });

  app.get('/api/jalur/:jalurId/matches', async (req: AuthRequest, res) => {
    const { jalurId } = req.params;
    if (!isValidIdParam(jalurId)) {
      res.status(400).json({ error: 'ID jalur tidak valid.' });
      return;
    }
    try {
      const dbUser = await resolveOptionalAuthUser(req);
      if (!dbUser || !isUserApproved(dbUser)) {
        const portalSettings = await getPortalSettingsDb();
        if (!portalSettings.publicEventsEnabled) {
          res.status(403).json({ error: 'Akses publik sedang dinonaktifkan admin.' });
          return;
        }
      }
      const data = await getJalurMatchesDb(jalurId);
      res.json(data);
    } catch (err) {
      sendRouteError(res, err, 'Gagal memuat riwayat pertandingan jalur.');
    }
  });

  app.get('/api/head-to-head', async (req: AuthRequest, res) => {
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
    try {
      const dbUser = await resolveOptionalAuthUser(req);
      if (!dbUser || !isUserApproved(dbUser)) {
        const portalSettings = await getPortalSettingsDb();
        if (!portalSettings.publicEventsEnabled) {
          res.status(403).json({ error: 'Akses publik sedang dinonaktifkan admin.' });
          return;
        }
      }
      const data = await getHeadToHeadDb(jalurAId, jalurBId);
      res.json(data);
    } catch (err) {
      sendRouteError(res, err, 'Gagal memuat data Head to Head.');
    }
  });

  // Requirement #2: Approved user submits gallery photo (pending ACC Admin)
  app.post('/api/jalur/:jalurId/photos', requireApproved, async (req: AuthRequest, res) => {
    const { jalurId } = req.params;
    if (!isValidIdParam(jalurId)) {
      res.status(400).json({ error: 'ID jalur tidak valid.' });
      return;
    }
    const imageUrl = cleanStr(req.body?.imageUrl, LIMITS.IMAGE_URL_MAX);
    const caption = cleanStr(req.body?.caption || '', LIMITS.CAPTION_MAX);
    if (!imageUrl || imageUrl.length < 5 || !isSafeImageUrl(imageUrl)) {
      res.status(400).json({ error: 'Unggahan foto atau tautan gambar tidak valid.' });
      return;
    }

    try {
      const jRows = await db.select().from(jalur).where(eq(jalur.id, jalurId)).limit(1);
      if (!jRows[0]) {
        res.status(404).json({ error: 'Jalur tidak ditemukan.' });
        return;
      }
      const isAdminActor = isUserAdmin(req.dbUser!);
      const id = newId('pho');
      await db.insert(jalurPhotos).values({
        id,
        jalurId,
        imageUrl,
        caption,
        uploadedBy: req.dbUser!.uid,
        uploadedByName: req.dbUser!.displayName,
        approvalStatus: isAdminActor ? 'approved' : 'pending',
        createdAt: Date.now(),
      });
      const version = await bumpDataVersion();
      res.status(201).json({
        id,
        approvalStatus: isAdminActor ? 'approved' : 'pending',
        version,
      });
    } catch (err) {
      sendRouteError(res, err, 'Gagal mengirim foto ke galeri jalur.');
    }
  });

  // Gamification Predictions & Rewards
  app.get('/api/predictions', requireApproved, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(predictions)
        .where(eq(predictions.userId, req.dbUser!.uid))
        .orderBy(desc(predictions.createdAt));
      res.json({ items: rows.map(mapPredictionRow) });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memuat riwayat tebak pemenang.');
    }
  });

  app.post('/api/predictions', requireApproved, async (req: AuthRequest, res) => {
    const eventId = cleanStr(req.body?.eventId, 128);
    const matchId = cleanStr(req.body?.matchId, 128);
    const predictedJalurId = cleanStr(req.body?.predictedJalurId, 128);
    if (!isValidIdParam(eventId) || !isValidIdParam(matchId) || !isValidIdParam(predictedJalurId)) {
      res.status(400).json({ error: 'Parameter prediksi tidak valid.' });
      return;
    }
    try {
      const mRows = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
      const m = mRows[0];
      if (!m || m.isBay || m.winnerSide !== 'none' || !m.jalurKiriId || !m.jalurKananId) {
        res.status(400).json({ error: 'Hilir sudah selesai, belum memiliki lawan, atau tidak valid untuk ditebak.' });
        return;
      }
      const evRows = await db.select().from(events).where(eq(events.id, m.eventId)).limit(1);
      if (!evRows[0]) {
        res.status(404).json({ error: 'Iven pacu tidak ditemukan.' });
        return;
      }
      const predStatus = getEventPredictionStatus(mapEventRow(evRows[0]));
      if (!predStatus.isOpen) {
        res.status(400).json({ error: predStatus.label || 'Tebak pemenang untuk iven ini sudah ditutup.' });
        return;
      }
      if (predictedJalurId !== m.jalurKiriId && predictedJalurId !== m.jalurKananId) {
        res.status(400).json({ error: 'Jalur pilihan tidak bertanding pada hilir ini.' });
        return;
      }
      const predictedJalurName =
        predictedJalurId === m.jalurKiriId ? m.jalurKiriName : m.jalurKananName;

      const existing = await db
        .select()
        .from(predictions)
        .where(and(eq(predictions.userId, req.dbUser!.uid), eq(predictions.matchId, matchId)))
        .limit(1);

      const now = Date.now();
      if (existing[0]) {
        await db
          .update(predictions)
          .set({ predictedJalurId, predictedJalurName, updatedAt: now })
          .where(eq(predictions.id, existing[0].id));
        const version = await bumpDataVersion();
        res.json({ id: existing[0].id, version });
        return;
      }

      const id = newId('prd');
      await db.insert(predictions).values({
        id,
        userId: req.dbUser!.uid,
        userName: req.dbUser!.displayName,
        eventId: m.eventId,
        matchId,
        predictedJalurId,
        predictedJalurName,
        status: 'pending',
        pointsAwarded: 0,
        createdAt: now,
        updatedAt: now,
      });
      const version = await bumpDataVersion();
      res.status(201).json({ id, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menyimpan tebakan pemenang.');
    }
  });

  app.get('/api/rewards/redemptions', requireApproved, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(rewardRedemptions)
        .where(eq(rewardRedemptions.userId, req.dbUser!.uid))
        .orderBy(desc(rewardRedemptions.createdAt));
      res.json({ items: rows.map(mapRedemptionRow) });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memuat riwayat penukaran poin.');
    }
  });

  app.post('/api/rewards/redeem', requireApproved, async (req: AuthRequest, res) => {
    const rewardId = cleanStr(req.body?.rewardId, 80);
    const rewardItem = DEFAULT_REWARD_CATALOG.find((r) => r.id === rewardId);
    if (!rewardItem) {
      res.status(404).json({ error: 'Item hadiah tidak ditemukan.' });
      return;
    }
    try {
      const dbUser = req.dbUser!;
      if ((dbUser.points || 0) < rewardItem.costPoints) {
        res.status(400).json({ error: `Poin Anda belum mencukupi (${rewardItem.costPoints} poin diperlukan).` });
        return;
      }
      const now = Date.now();
      const nextPoints = (dbUser.points || 0) - rewardItem.costPoints;
      await db
        .update(users)
        .set({ points: nextPoints, updatedAt: now })
        .where(eq(users.uid, dbUser.uid));

      const id = newId('rdm');
      await db.insert(rewardRedemptions).values({
        id,
        userId: dbUser.uid,
        userName: dbUser.displayName,
        rewardId: rewardItem.id,
        rewardTitle: rewardItem.title,
        costPoints: rewardItem.costPoints,
        status: 'Diproses Panitia',
        createdAt: now,
      });
      const version = await bumpDataVersion();
      res.status(201).json({ id, remainingPoints: nextPoints, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menukar poin hadiah.');
    }
  });

  // --- Admin Overview & Settings Routes ---

  app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
    try {
      const data = await getAdminOverviewDb();
      res.json(data);
    } catch (err) {
      sendRouteError(res, err, 'Gagal memuat ringkasan data administrator.');
    }
  });

  const handleDatabaseExport = async (_req: AuthRequest, res: express.Response) => {
    try {
      const data = await getFullDatabaseExportDb();
      res.json(data);
    } catch (err) {
      sendRouteError(res, err, 'Gagal mengekspor data database.');
    }
  };

  app.get('/api/admin/database-export', requireAdmin, handleDatabaseExport);
  app.get('/api/admin/firebase-export', requireAdmin, handleDatabaseExport);

  app.get('/api/admin/database-stats', requireAdmin, async (_req, res) => {
    try {
      const stats = await getDatabaseStatsDb();
      res.json(stats);
    } catch (err) {
      sendRouteError(res, err, 'Gagal memeriksa statistik & kuota database.');
    }
  });

  app.post('/api/admin/database-restore', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const result = await restoreDatabaseBackupDb(req.body, {
        uid: req.dbUser!.uid,
        displayName: req.dbUser!.displayName,
      });
      res.json(result);
    } catch (err) {
      sendRouteError(res, err, 'Gagal memulihkan backup database.');
    }
  });

  app.put('/api/admin/landing', requireAdmin, async (req: AuthRequest, res) => {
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

    const updated: LandingConfig = normalizeLandingConfig({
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
    });

    try {
      const version = await saveLandingConfigDb(updated);
      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        'Ubah Tampilan Beranda',
        'landing_config',
        brandTitle,
        `Tampilan beranda & hero diperbarui oleh ${req.dbUser!.displayName}.`
      );
      res.json({ ok: true, landingConfig: updated, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menyimpan tampilan beranda.');
    }
  });

  app.post('/api/admin/landing/reset', requireAdmin, async (req: AuthRequest, res) => {
    const resetCfg: LandingConfig = { ...DEFAULT_LANDING_CONFIG, updatedAt: Date.now() };
    try {
      const version = await saveLandingConfigDb(resetCfg);
      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        'Reset Tampilan Beranda',
        'landing_config',
        DEFAULT_LANDING_CONFIG.brandTitle,
        'Tampilan beranda dikembalikan ke pengaturan bawaan.'
      );
      res.json({ ok: true, landingConfig: resetCfg, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal mereset tampilan beranda.');
    }
  });

  app.put('/api/admin/sponsor', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const normalized = normalizeSponsorConfig({ ...(req.body || {}), updatedAt: Date.now() });
      const version = await saveSponsorConfigDb(normalized);
      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        'Ubah Slot Sponsor',
        'sponsor_config',
        normalized.enabled ? 'Aktif' : 'Nonaktif',
        `Slot sponsor diperbarui (${normalized.sponsors.length} mitra, status: ${normalized.enabled ? 'Aktif' : 'Nonaktif'}).`
      );
      res.json({ ok: true, sponsorConfig: normalized, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menyimpan konfigurasi sponsor.');
    }
  });

  app.put('/api/admin/theme', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const normalized = normalizeThemeConfig({ ...(req.body || {}), updatedAt: Date.now() });
      const version = await saveThemeConfigDb(normalized);
      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        'Ubah Tema Warna Portal',
        'theme_config',
        normalized.presetId,
        `Tema warna portal diubah ke "${normalized.presetId}".`
      );
      res.json({ ok: true, themeConfig: normalized, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menyimpan tema warna.');
    }
  });

  app.put('/api/admin/portal-settings', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const normalized = normalizePortalSettings({ ...(req.body || {}), updatedAt: Date.now() });
      const version = await savePortalSettingsDb(normalized);
      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        'Pengaturan Akses Iven Publik & Beranda',
        'portal_settings',
        normalized.publicEventsEnabled ? 'Publik Aktif' : 'Wajib Login',
        `Menu Iven tanpa login: ${normalized.publicEventsEnabled ? 'Aktif untuk Semua' : 'Khusus Pengguna Login'}.`
      );
      res.json({ ok: true, portalSettings: normalized, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menyimpan pengaturan portal.');
    }
  });

  app.put('/api/admin/watermark', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const existing = (await getWatermarkConfigDb()).pdfWatermarkConfig;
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
          ? existing.kopHeaderLine
          : cleanStr(body.kopHeaderLine, LIMITS.KOP_HEADER_MAX);
      const kopTitle =
        body.kopTitle === undefined ? existing.kopTitle : cleanStr(body.kopTitle, LIMITS.KOP_TITLE_MAX);
      const kopSubLine =
        body.kopSubLine === undefined ? existing.kopSubLine : cleanStr(body.kopSubLine, LIMITS.KOP_SUBLINE_MAX);

      const primaryRaw =
        body.exportPrimaryColor === undefined
          ? existing.exportPrimaryColor
          : String(body.exportPrimaryColor).trim().toUpperCase();
      const accentRaw =
        body.exportAccentColor === undefined
          ? existing.exportAccentColor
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
      if (!HEX_COLOR_PATTERN.test(primaryRaw) || !HEX_COLOR_PATTERN.test(accentRaw)) {
        res.status(400).json({ error: 'Warna utama/aksen ekspor PDF harus berformat hex (mis. #1E3A8A).' });
        return;
      }
      if (
        !Number.isFinite(opacityNum) ||
        opacityNum < LIMITS.WATERMARK_OPACITY_MIN ||
        opacityNum > LIMITS.WATERMARK_OPACITY_MAX ||
        !Number.isFinite(angleNum) ||
        angleNum < LIMITS.WATERMARK_ANGLE_MIN ||
        angleNum > LIMITS.WATERMARK_ANGLE_MAX ||
        !Number.isFinite(fontSizeNum) ||
        fontSizeNum < LIMITS.WATERMARK_FONT_MIN ||
        fontSizeNum > LIMITS.WATERMARK_FONT_MAX
      ) {
        res.status(400).json({ error: 'Parameter angka watermark tidak berada dalam batas wajar.' });
        return;
      }

      const nextCfg: PdfWatermarkConfig = {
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

      const version = await saveWatermarkConfigDb(nextCfg);
      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        'Ubah Pengaturan Kop, Warna & Watermark PDF',
        'pdf_watermark',
        nextCfg.kopHeaderLine || nextCfg.text,
        `Pengaturan kop & watermark diperbarui.`
      );
      res.json({ ok: true, pdfWatermarkConfig: nextCfg, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menyimpan pengaturan watermark PDF.');
    }
  });

  app.post('/api/admin/watermark/reset', requireAdmin, async (req: AuthRequest, res) => {
    const resetCfg: PdfWatermarkConfig = { ...DEFAULT_PDF_WATERMARK_CONFIG, updatedAt: Date.now() };
    try {
      const version = await saveWatermarkConfigDb(resetCfg);
      res.json({ ok: true, pdfWatermarkConfig: resetCfg, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal mereset pengaturan watermark PDF.');
    }
  });

  // --- Admin User Management Routes ---

  app.post('/api/admin/users/:uid/approval', requireAdmin, async (req: AuthRequest, res) => {
    const targetUid = req.params.uid;
    const approvalStatus = req.body?.approvalStatus as ApprovalStatus;
    if (!isValidIdParam(targetUid) || !['pending', 'approved', 'rejected'].includes(approvalStatus)) {
      res.status(400).json({ error: 'Parameter persetujuan tidak valid.' });
      return;
    }
    try {
      const target = await getUserByUidDb(targetUid);
      if (!target) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      const version = await updateUserApprovalDb(targetUid, approvalStatus);
      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        approvalStatus === 'approved' ? 'ACC Login Pengguna' : 'Ubah Status ACC Pengguna',
        target.uid,
        target.displayName,
        `Status ACC untuk ${target.email} diubah menjadi ${approvalStatus}.`
      );
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui status ACC pengguna.');
    }
  });

  app.post('/api/admin/users/:uid/role', requireAdmin, async (req: AuthRequest, res) => {
    const targetUid = req.params.uid;
    const newRole = req.body?.role as UserRole;
    if (!isValidIdParam(targetUid) || !['admin', 'user'].includes(newRole)) {
      res.status(400).json({ error: 'Peran tidak valid.' });
      return;
    }
    try {
      const target = await getUserByUidDb(targetUid);
      if (!target) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      if (target.uid === req.dbUser!.uid || isBootstrappedAdminEmail(target.email)) {
        res.status(400).json({ error: 'Tidak dapat mengubah peran Administrator utama atau diri sendiri.' });
        return;
      }
      const version = await updateUserRoleDb(
        targetUid,
        newRole,
        newRole === 'admin' ? 'approved' : undefined
      );
      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        newRole === 'admin' ? 'Promosi ke Admin' : 'Cabut Akses Admin',
        target.uid,
        target.displayName,
        `Peran akun ${target.email} diubah menjadi ${newRole}.`
      );
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui peran pengguna.');
    }
  });

  app.post('/api/admin/users/:uid/status', requireAdmin, async (req: AuthRequest, res) => {
    const targetUid = req.params.uid;
    const newStatus = req.body?.status as AccountStatus;
    if (!isValidIdParam(targetUid) || !['active', 'suspended'].includes(newStatus)) {
      res.status(400).json({ error: 'Status keaktifan tidak valid.' });
      return;
    }
    try {
      const target = await getUserByUidDb(targetUid);
      if (!target) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      if (target.uid === req.dbUser!.uid || isBootstrappedAdminEmail(target.email)) {
        res.status(400).json({ error: 'Tidak dapat menangguhkan akun Administrator utama atau diri sendiri.' });
        return;
      }
      const version = await updateUserStatusDb(targetUid, newStatus);
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui status keaktifan pengguna.');
    }
  });

  app.patch('/api/admin/users/:uid/department', requireAdmin, async (req: AuthRequest, res) => {
    const targetUid = req.params.uid;
    if (!isValidIdParam(targetUid)) {
      res.status(400).json({ error: 'ID pengguna tidak valid.' });
      return;
    }
    try {
      const target = await getUserByUidDb(targetUid);
      if (!target) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      const cleanDept = cleanStr(req.body?.department, LIMITS.DEPARTMENT_MAX);
      const version = await updateUserDepartmentDb(targetUid, cleanDept);
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui asal/divisi pengguna.');
    }
  });

  // Requirement #1: Admin sets user profile avatar photo
  app.patch('/api/admin/users/:uid/photo', requireAdmin, async (req: AuthRequest, res) => {
    const targetUid = req.params.uid;
    if (!isValidIdParam(targetUid)) {
      res.status(400).json({ error: 'ID pengguna tidak valid.' });
      return;
    }
    const photoUrl = cleanStr(req.body?.photoURL ?? '', LIMITS.IMAGE_URL_MAX);
    if (!isSafeImageUrl(photoUrl)) {
      res.status(400).json({ error: 'Format foto profil tidak valid.' });
      return;
    }
    try {
      const target = await getUserByUidDb(targetUid);
      if (!target) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      const version = await updateUserPhotoDb(targetUid, photoUrl);
      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        photoUrl ? 'Atur Foto Profil Pengguna' : 'Kosongkan Foto Profil Pengguna',
        target.uid,
        target.displayName,
        `Foto profil ${target.email} diperbarui oleh Admin.`
      );
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui foto profil pengguna.');
    }
  });

  // Requirement #10: Admin deletes user account permanently
  app.delete('/api/admin/users/:uid', requireAdmin, async (req: AuthRequest, res) => {
    const targetUid = req.params.uid;
    if (!isValidIdParam(targetUid)) {
      res.status(400).json({ error: 'ID pengguna tidak valid.' });
      return;
    }
    try {
      const target = await getUserByUidDb(targetUid);
      if (!target) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      if (target.uid === req.dbUser!.uid || isBootstrappedAdminEmail(target.email)) {
        res.status(400).json({ error: 'Tidak dapat menghapus akun Administrator utama atau akun sendiri.' });
        return;
      }
      const version = await deleteUserDb(targetUid);
      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        'Hapus Akun Pengguna',
        target.uid,
        target.displayName,
        `Akun ${target.email} dihapus permanen oleh Admin.`
      );
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menghapus akun pengguna.');
    }
  });

  app.post('/api/admin/users/:uid/password', requireAdmin, async (req: AuthRequest, res) => {
    const targetUid = req.params.uid;
    if (!isValidIdParam(targetUid)) {
      res.status(400).json({ error: 'ID pengguna tidak valid.' });
      return;
    }
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    try {
      const target = await getUserByUidDb(targetUid);
      if (!target) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      if (isBootstrappedAdminEmail(target.email) && req.dbUser!.uid !== target.uid) {
        res.status(403).json({
          error: 'Kata sandi administrator utama hanya dapat diubah oleh akun administrator utama sendiri.',
        });
        return;
      }
      const minLen = isUserAdmin(target) ? 6 : 4;
      if (newPassword.length < minLen || newPassword.length > 128) {
        res.status(400).json({ error: `Kata sandi baru harus antara ${minLen} hingga 128 karakter.` });
        return;
      }
      const pwHash = hashPassword(newPassword);
      const version = await updateUserPasswordHashDb(targetUid, pwHash);
      if (isBootstrappedAdminEmail(target.email)) {
        await saveAdminAuthPasswordDb(target.displayName, pwHash, false);
      }
      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        'Atur Kata Sandi Pengguna',
        target.uid,
        target.displayName,
        `Admin menetapkan ulang kata sandi lokal untuk ${target.displayName}.`
      );
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui kata sandi pengguna.');
    }
  });

  // --- Jalur, Tukang & Photos Admin Routes ---

  app.post('/api/admin/jalur/recalculate', requireAdmin, async (_req, res) => {
    try {
      await recalculateAllJalurPointsDb();
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menghitung ulang poin jalur.');
    }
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
            'Kamu adalah asisten panitia Pacu Jalur Indonesia yang ahli mengekstrak daftar jalur dari teks mentah.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                namaJalur: { type: Type.STRING },
                desaAsal: { type: Type.STRING },
                kecamatanAsal: { type: Type.STRING },
                kabupatenAsal: { type: Type.STRING },
                alamatSingkat: { type: Type.STRING },
              },
              required: ['namaJalur', 'desaAsal', 'kecamatanAsal', 'kabupatenAsal'],
            },
          },
        },
      });

      const parsedRaw = JSON.parse((response.text ?? '[]').trim()) as Array<Record<string, unknown>>;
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

  app.post('/api/admin/jalur/bulk', requireAdmin, async (req: AuthRequest, res) => {
    const rawItems: unknown[] = Array.isArray(req.body?.items) ? (req.body.items as unknown[]) : [];
    if (rawItems.length === 0 || rawItems.length > 200) {
      res.status(400).json({ error: 'Jumlah data jalur yang diimpor harus antara 1 hingga 200.' });
      return;
    }

    const validated: Array<typeof jalur.$inferInsert> = [];
    const now = Date.now();
    for (let i = 0; i < rawItems.length; i += 1) {
      const item = rawItems[i] as Record<string, unknown>;
      const namaJalur = cleanStr(item?.namaJalur, LIMITS.JALUR_NAME_MAX);
      const desaAsal = cleanStr(item?.desaAsal, LIMITS.DESA_MAX);
      const kecamatanAsal = cleanStr(item?.kecamatanAsal, LIMITS.KECAMATAN_MAX);
      const kabupatenAsal = cleanStr(item?.kabupatenAsal, LIMITS.KABUPATEN_MAX);
      const alamatSingkat = cleanStr(item?.alamatSingkat || '', LIMITS.ALAMAT_SINGKAT_MAX);
      const rawFoto = cleanStr(item?.fotoUrl || '', LIMITS.IMAGE_URL_MAX);
      const fotoUrl = rawFoto && isSafeImageUrl(rawFoto) ? rawFoto : '';
      const daftarTukang = parseTukangArray(item?.daftarTukang);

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
      validated.push({
        id: newId('jlr'),
        namaJalur,
        desaAsal,
        kecamatanAsal,
        kabupatenAsal,
        alamatSingkat,
        fotoUrl,
        daftarTukang,
        totalPoints: 0,
        totalWins: 0,
        totalEvents: 0,
        createdBy: req.dbUser!.uid,
        createdAt: now,
        updatedAt: now,
      });
    }

    try {
      await db.insert(jalur).values(validated);
      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        'Import Massal Jalur (AI)',
        'bulk_import',
        `${validated.length} Jalur`,
        `Mengimpor ${validated.length} data jalur.`
      );
      const version = await bumpDataVersion();
      res.status(201).json({ createdCount: validated.length, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal mengimpor data jalur.');
    }
  });

  app.post('/api/admin/jalur', requireAdmin, async (req: AuthRequest, res) => {
    const namaJalur = cleanStr(req.body?.namaJalur, LIMITS.JALUR_NAME_MAX);
    const desaAsal = cleanStr(req.body?.desaAsal, LIMITS.DESA_MAX);
    const kecamatanAsal = cleanStr(req.body?.kecamatanAsal, LIMITS.KECAMATAN_MAX);
    const kabupatenAsal = cleanStr(req.body?.kabupatenAsal, LIMITS.KABUPATEN_MAX);
    const alamatSingkat = cleanStr(req.body?.alamatSingkat || '', LIMITS.ALAMAT_SINGKAT_MAX);
    const fotoUrl = cleanStr(req.body?.fotoUrl || '', LIMITS.IMAGE_URL_MAX);
    const daftarTukang = parseTukangArray(req.body?.daftarTukang);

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
    try {
      await db.insert(jalur).values({
        id,
        namaJalur,
        desaAsal,
        kecamatanAsal,
        kabupatenAsal,
        alamatSingkat,
        fotoUrl,
        daftarTukang,
        totalPoints: 0,
        totalWins: 0,
        totalEvents: 0,
        createdBy: req.dbUser!.uid,
        createdAt: now,
        updatedAt: now,
      });
      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        'Tambah Jalur',
        id,
        namaJalur,
        `Jalur "${namaJalur}" (${desaAsal}, ${kecamatanAsal}, ${kabupatenAsal}) ditambahkan.`
      );
      const version = await bumpDataVersion();
      res.status(201).json({ id, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menambahkan jalur baru.');
    }
  });

  app.patch('/api/admin/jalur/:jalurId', requireAdmin, async (req: AuthRequest, res) => {
    const { jalurId } = req.params;
    if (!isValidIdParam(jalurId)) {
      res.status(400).json({ error: 'ID jalur tidak valid.' });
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

    try {
      const existing = await db.select().from(jalur).where(eq(jalur.id, jalurId)).limit(1);
      if (!existing[0]) {
        res.status(404).json({ error: 'Jalur tidak ditemukan.' });
        return;
      }
      const nextTukang =
        req.body?.daftarTukang !== undefined
          ? parseTukangArray(req.body.daftarTukang)
          : existing[0].daftarTukang;

      await db
        .update(jalur)
        .set({
          namaJalur,
          desaAsal,
          kecamatanAsal,
          kabupatenAsal,
          alamatSingkat,
          fotoUrl,
          daftarTukang: nextTukang,
          updatedAt: Date.now(),
        })
        .where(eq(jalur.id, jalurId));

      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        'Perbarui Profil Jalur',
        jalurId,
        namaJalur,
        `Data jalur diperbarui: ${namaJalur} (${desaAsal}, ${kecamatanAsal}, ${kabupatenAsal}).`
      );
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui profil jalur.');
    }
  });

  // Requirement #3: Admin updates daftarTukang roster
  app.patch('/api/admin/jalur/:jalurId/tukang', requireAdmin, async (req: AuthRequest, res) => {
    const { jalurId } = req.params;
    if (!isValidIdParam(jalurId)) {
      res.status(400).json({ error: 'ID jalur tidak valid.' });
      return;
    }
    const daftarTukang = parseTukangArray(req.body?.daftarTukang);
    try {
      const existing = await db.select().from(jalur).where(eq(jalur.id, jalurId)).limit(1);
      if (!existing[0]) {
        res.status(404).json({ error: 'Jalur tidak ditemukan.' });
        return;
      }
      await db
        .update(jalur)
        .set({ daftarTukang, updatedAt: Date.now() })
        .where(eq(jalur.id, jalurId));
      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        'Perbarui Daftar Nama Tukang',
        jalurId,
        existing[0].namaJalur,
        `Daftar tukang (${daftarTukang.length} personel) untuk "${existing[0].namaJalur}" diperbarui.`
      );
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menyimpan daftar nama tukang.');
    }
  });

  app.delete('/api/admin/jalur/:jalurId', requireAdmin, async (req: AuthRequest, res) => {
    const { jalurId } = req.params;
    if (!isValidIdParam(jalurId)) {
      res.status(400).json({ error: 'ID jalur tidak valid.' });
      return;
    }
    try {
      const existing = await db.select().from(jalur).where(eq(jalur.id, jalurId)).limit(1);
      if (!existing[0]) {
        res.status(404).json({ error: 'Jalur tidak ditemukan.' });
        return;
      }
      await db.delete(jalur).where(eq(jalur.id, jalurId));
      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        'Hapus Jalur',
        jalurId,
        existing[0].namaJalur,
        `Jalur "${existing[0].namaJalur}" dihapus dari master data.`
      );
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menghapus jalur.');
    }
  });

  app.post('/api/admin/jalur/:jalurId/photos', requireAdmin, async (req: AuthRequest, res) => {
    const { jalurId } = req.params;
    if (!isValidIdParam(jalurId)) {
      res.status(400).json({ error: 'ID jalur tidak valid.' });
      return;
    }

    const imageUrl = cleanStr(req.body?.imageUrl, LIMITS.IMAGE_URL_MAX);
    const caption = cleanStr(req.body?.caption || '', LIMITS.CAPTION_MAX);
    if (!imageUrl || imageUrl.length < 5 || !isSafeImageUrl(imageUrl)) {
      res.status(400).json({ error: 'Foto galeri tidak valid.' });
      return;
    }

    try {
      const jRows = await db.select().from(jalur).where(eq(jalur.id, jalurId)).limit(1);
      if (!jRows[0]) {
        res.status(404).json({ error: 'Jalur tidak ditemukan.' });
        return;
      }
      const id = newId('pho');
      await db.insert(jalurPhotos).values({
        id,
        jalurId,
        imageUrl,
        caption,
        uploadedBy: req.dbUser!.uid,
        uploadedByName: req.dbUser!.displayName,
        approvalStatus: 'approved',
        createdAt: Date.now(),
      });
      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        'Tambah Foto Galeri Jalur',
        jalurId,
        jRows[0].namaJalur,
        `Foto ditambahkan ke galeri jalur "${jRows[0].namaJalur}".`
      );
      const version = await bumpDataVersion();
      res.status(201).json({ id, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menambahkan foto galeri jalur.');
    }
  });

  // Requirement #2: Admin ACC or Reject user-uploaded photo
  app.patch('/api/admin/jalur-photos/:photoId/approval', requireAdmin, async (req: AuthRequest, res) => {
    const { photoId } = req.params;
    const approvalStatus = req.body?.approvalStatus as ApprovalStatus;
    if (!isValidIdParam(photoId) || !['pending', 'approved', 'rejected'].includes(approvalStatus)) {
      res.status(400).json({ error: 'Parameter persetujuan foto tidak valid.' });
      return;
    }
    try {
      const pRows = await db.select().from(jalurPhotos).where(eq(jalurPhotos.id, photoId)).limit(1);
      if (!pRows[0]) {
        res.status(404).json({ error: 'Foto tidak ditemukan.' });
        return;
      }
      await db
        .update(jalurPhotos)
        .set({ approvalStatus })
        .where(eq(jalurPhotos.id, photoId));
      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        approvalStatus === 'approved' ? 'ACC Foto Galeri Pengguna' : 'Tolak Foto Galeri Pengguna',
        photoId,
        pRows[0].caption || photoId,
        `Foto kiriman pengguna (${pRows[0].uploadedByName || pRows[0].uploadedBy}) diubah ke status ${approvalStatus}.`
      );
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui status moderasi foto.');
    }
  });

  app.delete('/api/admin/jalur-photos/:photoId', requireAdmin, async (req: AuthRequest, res) => {
    const { photoId } = req.params;
    if (!isValidIdParam(photoId)) {
      res.status(400).json({ error: 'ID foto tidak valid.' });
      return;
    }
    try {
      const pRows = await db.select().from(jalurPhotos).where(eq(jalurPhotos.id, photoId)).limit(1);
      if (!pRows[0]) {
        res.status(404).json({ error: 'Foto tidak ditemukan.' });
        return;
      }
      await db.delete(jalurPhotos).where(eq(jalurPhotos.id, photoId));
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menghapus foto galeri jalur.');
    }
  });

  // --- Events, Rounds, Matches, Champions & Import Admin Routes ---

  app.post('/api/admin/events', requireAdmin, async (req: AuthRequest, res) => {
    const namaIven = cleanStr(req.body?.namaIven, LIMITS.EVENT_NAME_MAX);
    const lokasi = cleanStr(req.body?.lokasi, LIMITS.LOKASI_MAX);
    const tanggalMulai = cleanStr(req.body?.tanggalMulai, LIMITS.DATE_MAX);
    const tanggalSelesaiRaw = cleanStr(req.body?.tanggalSelesai ?? '', LIMITS.DATE_MAX);
    const tanggalSelesai = tanggalSelesaiRaw || tanggalMulai;
    const fotoUrl = cleanStr(req.body?.fotoUrl || '', LIMITS.IMAGE_URL_MAX);
    const description = cleanStr(req.body?.description || '', LIMITS.EVENT_DESC_MAX);
    const streamUrl = cleanStr(req.body?.streamUrl || '', 1500);
    const estimatedJalurCount = Math.max(0, Math.min(500, Math.round(Number(req.body?.estimatedJalurCount) || 0)));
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
    const predictionsClosed = Boolean(req.body?.predictionsClosed);
    const rawCloseAt =
      req.body?.predictionsCloseAt !== undefined && req.body?.predictionsCloseAt !== null && req.body?.predictionsCloseAt !== ''
        ? Number(req.body.predictionsCloseAt)
        : null;
    if (rawCloseAt !== null && (!Number.isFinite(rawCloseAt) || rawCloseAt <= 0)) {
      res.status(400).json({ error: 'Batas waktu tutup otomatis tebak pemenang tidak valid.' });
      return;
    }
    const predictionsCloseAt = rawCloseAt !== null ? Math.round(rawCloseAt) : null;

    const now = Date.now();
    const eventId = newId('evt');
    const roundId = newId('rnd');

    try {
      await db.insert(events).values({
        id: eventId,
        namaIven,
        lokasi,
        tanggalMulai,
        tanggalSelesai,
        fotoUrl,
        description,
        estimatedJalurCount,
        bookingSlots: [],
        eventGallery: [],
        champions: [],
        streamUrl,
        winPoints,
        status,
        currentRound: 1,
        participantIds: [],
        championJalurId: '',
        championJalurName: '',
        predictionsClosed,
        predictionsCloseAt,
        createdBy: req.dbUser!.uid,
        createdAt: now,
        updatedAt: now,
      });
      await db.insert(rounds).values({
        id: roundId,
        eventId,
        dayNumber: 1,
        roundNumber: 1,
        roundName: 'Putaran 1',
        targetJalurCount: estimatedJalurCount,
        createdAt: now,
        updatedAt: now,
      });

      // Requirement #16: If estimatedJalurCount > 0, auto-generate empty hilir slots!
      if (estimatedJalurCount > 0) {
        const totalHilir = Math.ceil(estimatedJalurCount / 2);
        const hasOdd = estimatedJalurCount % 2 === 1;
        for (let order = 1; order <= totalHilir; order += 1) {
          const isLastBay = hasOdd && order === totalHilir;
          await db.insert(matches).values({
            id: newId('mch'),
            eventId,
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
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        'Buat Iven Pacu',
        eventId,
        namaIven,
        `Iven "${namaIven}" di ${lokasi} (${tanggalMulai}) dibuat dengan perkiraan ${estimatedJalurCount} jalur.`
      );
      const version = await bumpDataVersion();
      res.status(201).json({ id: eventId, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal membuat iven pacu.');
    }
  });

  app.patch('/api/admin/events/:eventId', requireAdmin, async (req: AuthRequest, res) => {
    const { eventId } = req.params;
    if (!isValidIdParam(eventId)) {
      res.status(400).json({ error: 'ID iven tidak valid.' });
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

    try {
      const evRows = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
      if (!evRows[0]) {
        res.status(404).json({ error: 'Iven tidak ditemukan.' });
        return;
      }
      const existing = evRows[0];
      const cleanPoints = Math.round(winPointsRaw);
      const description =
        req.body?.description !== undefined
          ? cleanStr(req.body.description, LIMITS.EVENT_DESC_MAX)
          : existing.description;
      const streamUrl =
        req.body?.streamUrl !== undefined
          ? cleanStr(req.body.streamUrl, 1500)
          : existing.streamUrl;
      const estimatedJalurCount =
        req.body?.estimatedJalurCount !== undefined
          ? Math.max(0, Math.min(500, Math.round(Number(req.body.estimatedJalurCount) || 0)))
          : existing.estimatedJalurCount;
      const predictionsClosed =
        req.body?.predictionsClosed !== undefined
          ? Boolean(req.body.predictionsClosed)
          : Boolean(existing.predictionsClosed);
      let predictionsCloseAt = existing.predictionsCloseAt ?? null;
      if (req.body?.predictionsCloseAt !== undefined) {
        if (req.body.predictionsCloseAt === null || req.body.predictionsCloseAt === '') {
          predictionsCloseAt = null;
        } else {
          const parsedCloseAt = Number(req.body.predictionsCloseAt);
          if (!Number.isFinite(parsedCloseAt) || parsedCloseAt <= 0) {
            res.status(400).json({ error: 'Batas waktu tutup otomatis tebak pemenang tidak valid.' });
            return;
          }
          predictionsCloseAt = Math.round(parsedCloseAt);
        }
      }

      await db
        .update(events)
        .set({
          namaIven,
          lokasi,
          tanggalMulai,
          tanggalSelesai,
          fotoUrl,
          description,
          streamUrl,
          estimatedJalurCount,
          winPoints: cleanPoints,
          status,
          predictionsClosed,
          predictionsCloseAt,
          updatedAt: Date.now(),
        })
        .where(eq(events.id, eventId));

      await recalculateAllJalurPointsDb();
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui iven pacu.');
    }
  });

  // Requirement #16 & #19: Update Event extended info (description, estimate, bookingSlots, eventGallery, streamUrl)
  app.put('/api/admin/events/:eventId/details', requireAdmin, async (req: AuthRequest, res) => {
    const { eventId } = req.params;
    if (!isValidIdParam(eventId)) {
      res.status(400).json({ error: 'ID iven tidak valid.' });
      return;
    }
    try {
      const evRows = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
      if (!evRows[0]) {
        res.status(404).json({ error: 'Iven tidak ditemukan.' });
        return;
      }
      const existing = evRows[0];
      const description =
        req.body?.description !== undefined
          ? cleanStr(req.body.description, LIMITS.EVENT_DESC_MAX)
          : existing.description;
      const streamUrl =
        req.body?.streamUrl !== undefined ? cleanStr(req.body.streamUrl, 1500) : existing.streamUrl;
      const estimatedJalurCount =
        req.body?.estimatedJalurCount !== undefined
          ? Math.max(0, Math.min(500, Math.round(Number(req.body.estimatedJalurCount) || 0)))
          : existing.estimatedJalurCount;

      const bookingSlots: EventBookingSlot[] = Array.isArray(req.body?.bookingSlots)
        ? (req.body.bookingSlots as Record<string, unknown>[])
            .slice(0, 150)
            .map((b, i) => ({
              id: cleanStr(b.id, 60) || `bk_${i + 1}`,
              label: cleanStr(b.label, 80) || `Slot Booking #${i + 1}`,
              catatan: cleanStr(b.catatan || '', 120),
            }))
        : existing.bookingSlots;

      const eventGallery: EventGalleryItem[] = Array.isArray(req.body?.eventGallery)
        ? (req.body.eventGallery as Record<string, unknown>[])
            .filter((g) => isSafeImageUrl(g.imageUrl))
            .slice(0, 30)
            .map((g, i) => ({
              id: cleanStr(g.id, 60) || `eg_${i + 1}`,
              imageUrl: cleanStr(g.imageUrl, LIMITS.IMAGE_URL_MAX),
              caption: cleanStr(g.caption || '', 160),
            }))
            .filter((g) => g.imageUrl.length >= 5)
        : existing.eventGallery;

      const predictionsClosed =
        req.body?.predictionsClosed !== undefined
          ? Boolean(req.body.predictionsClosed)
          : Boolean(existing.predictionsClosed);
      let predictionsCloseAt = existing.predictionsCloseAt ?? null;
      if (req.body?.predictionsCloseAt !== undefined) {
        if (req.body.predictionsCloseAt === null || req.body.predictionsCloseAt === '') {
          predictionsCloseAt = null;
        } else {
          const parsedCloseAt = Number(req.body.predictionsCloseAt);
          if (!Number.isFinite(parsedCloseAt) || parsedCloseAt <= 0) {
            res.status(400).json({ error: 'Batas waktu tutup otomatis tebak pemenang tidak valid.' });
            return;
          }
          predictionsCloseAt = Math.round(parsedCloseAt);
        }
      }

      await db
        .update(events)
        .set({
          description,
          streamUrl,
          estimatedJalurCount,
          bookingSlots,
          eventGallery,
          predictionsClosed,
          predictionsCloseAt,
          updatedAt: Date.now(),
        })
        .where(eq(events.id, eventId));

      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui rincian iven.');
    }
  });

  // Requirement #4: Menu Kelola Juara (multi-rank champions synced to Jalur profiles)
  app.put('/api/admin/events/:eventId/champions', requireAdmin, async (req: AuthRequest, res) => {
    const { eventId } = req.params;
    if (!isValidIdParam(eventId)) {
      res.status(400).json({ error: 'ID iven tidak valid.' });
      return;
    }
    try {
      const evRows = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
      if (!evRows[0]) {
        res.status(404).json({ error: 'Iven tidak ditemukan.' });
        return;
      }
      const rawChampions: unknown[] = Array.isArray(req.body?.champions) ? req.body.champions : [];
      const champions: EventChampionEntry[] = rawChampions
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
        .slice(0, 20)
        .map((c, idx) => ({
          rank: Math.max(1, Math.min(20, Math.round(Number(c.rank) || idx + 1))),
          jalurId: cleanStr(c.jalurId, 128),
          jalurName: cleanStr(c.jalurName, LIMITS.JALUR_NAME_MAX),
          hadiah: cleanStr(c.hadiah || '', 100),
        }))
        .filter((c) => Boolean(c.jalurId && c.jalurName))
        .sort((a, b) => a.rank - b.rank);

      const firstPlace = champions.find((c) => c.rank === 1) || champions[0];
      const markFinished = Boolean(req.body?.markFinished);

      await db
        .update(events)
        .set({
          champions,
          championJalurId: firstPlace?.jalurId || '',
          championJalurName: firstPlace?.jalurName || '',
          status: markFinished && firstPlace ? 'Selesai' : evRows[0].status,
          updatedAt: Date.now(),
        })
        .where(eq(events.id, eventId));

      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        'Kelola Peringkat Juara Iven',
        eventId,
        evRows[0].namaIven,
        `Daftar juara (${champions.length} peringkat) untuk "${evRows[0].namaIven}" diperbarui.`
      );
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menyimpan daftar juara iven.');
    }
  });

  app.delete('/api/admin/events/:eventId', requireAdmin, async (req: AuthRequest, res) => {
    const { eventId } = req.params;
    if (!isValidIdParam(eventId)) {
      res.status(400).json({ error: 'ID iven tidak valid.' });
      return;
    }
    try {
      const evRows = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
      if (!evRows[0]) {
        res.status(404).json({ error: 'Iven tidak ditemukan.' });
        return;
      }
      await db.delete(events).where(eq(events.id, eventId));
      await recalculateAllJalurPointsDb();
      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        'Hapus Iven Pacu',
        eventId,
        evRows[0].namaIven,
        `Iven "${evRows[0].namaIven}" beserta seluruh putaran & hilirnya dihapus.`
      );
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menghapus iven pacu.');
    }
  });

  app.put('/api/admin/events/:eventId/participants', requireAdmin, async (req: AuthRequest, res) => {
    const { eventId } = req.params;
    if (!isValidIdParam(eventId)) {
      res.status(400).json({ error: 'ID iven tidak valid.' });
      return;
    }
    try {
      const [evRows, allJalur] = await Promise.all([
        db.select().from(events).where(eq(events.id, eventId)).limit(1),
        db.select({ id: jalur.id }).from(jalur),
      ]);
      if (!evRows[0]) {
        res.status(404).json({ error: 'Iven tidak ditemukan.' });
        return;
      }
      const rawIds: unknown[] = Array.isArray(req.body?.participantIds)
        ? (req.body.participantIds as unknown[])
        : [];
      const validJalurSet = new Set(allJalur.map((j) => j.id));
      const uniqueIds: string[] = Array.from(
        new Set(rawIds.filter((id): id is string => typeof id === 'string' && validJalurSet.has(id)))
      ).slice(0, 200);

      await db
        .update(events)
        .set({ participantIds: uniqueIds, updatedAt: Date.now() })
        .where(eq(events.id, eventId));

      await recalculateAllJalurPointsDb();
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui daftar peserta iven.');
    }
  });

  app.post('/api/admin/events/:eventId/rounds', requireAdmin, async (req: AuthRequest, res) => {
    const { eventId } = req.params;
    if (!isValidIdParam(eventId)) {
      res.status(400).json({ error: 'ID iven tidak valid.' });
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

    try {
      const evRows = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
      if (!evRows[0]) {
        res.status(404).json({ error: 'Iven tidak ditemukan.' });
        return;
      }
      const existing = await db
        .select()
        .from(rounds)
        .where(and(eq(rounds.eventId, eventId), eq(rounds.roundNumber, roundNumber)))
        .limit(1);
      if (existing[0]) {
        const version = await getDataVersion();
        res.json({ id: existing[0].id, version });
        return;
      }

      const now = Date.now();
      const id = newId('rnd');
      await db.insert(rounds).values({
        id,
        eventId,
        dayNumber: dayNumberRaw,
        roundNumber,
        roundName,
        targetJalurCount: 0,
        createdAt: now,
        updatedAt: now,
      });
      await db
        .update(events)
        .set({
          currentRound: roundNumber,
          status: evRows[0].status === 'Akan Datang' ? 'Berlangsung' : evRows[0].status,
          updatedAt: now,
        })
        .where(eq(events.id, eventId));

      const version = await bumpDataVersion();
      res.status(201).json({ id, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal membuat putaran baru.');
    }
  });

  app.patch('/api/admin/rounds/:roundId', requireAdmin, async (req, res) => {
    const { roundId } = req.params;
    if (!isValidIdParam(roundId)) {
      res.status(400).json({ error: 'ID putaran tidak valid.' });
      return;
    }
    const roundName = cleanStr(req.body?.roundName, LIMITS.ROUND_NAME_MAX);
    if (roundName.length < LIMITS.ROUND_NAME_MIN) {
      res.status(400).json({ error: 'Nama putaran minimal 2 karakter.' });
      return;
    }

    try {
      const roundRows = await db.select().from(rounds).where(eq(rounds.id, roundId)).limit(1);
      const round = roundRows[0];
      if (!round) {
        res.status(404).json({ error: 'Putaran tidak ditemukan.' });
        return;
      }

      let nextDayNumber = round.dayNumber;
      if (req.body?.dayNumber !== undefined) {
        const dayNumber = Number(req.body.dayNumber);
        if (!Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > LIMITS.DAY_NUMBER_MAX) {
          res.status(400).json({ error: `Hari ke- harus antara 1 hingga ${LIMITS.DAY_NUMBER_MAX}.` });
          return;
        }
        nextDayNumber = dayNumber;
      }

      let nextRoundNumber = round.roundNumber;
      if (req.body?.roundNumber !== undefined) {
        nextRoundNumber = Number(req.body.roundNumber);
        if (!Number.isInteger(nextRoundNumber) || nextRoundNumber < 1 || nextRoundNumber > 20) {
          res.status(400).json({ error: 'Putaran ke- harus antara 1 hingga 20.' });
          return;
        }
        const conflict = await db
          .select()
          .from(rounds)
          .where(
            and(
              eq(rounds.eventId, round.eventId),
              ne(rounds.id, round.id),
              eq(rounds.roundNumber, nextRoundNumber)
            )
          )
          .limit(1);
        if (conflict[0]) {
          res.status(409).json({ error: `Putaran ke-${nextRoundNumber} sudah ada pada iven ini.` });
          return;
        }
      }

      const now = Date.now();
      if (round.roundNumber !== nextRoundNumber) {
        const oldRoundNumber = round.roundNumber;
        await db
          .update(matches)
          .set({ roundNumber: nextRoundNumber, updatedAt: now })
          .where(eq(matches.roundId, round.id));
        const evRows = await db.select().from(events).where(eq(events.id, round.eventId)).limit(1);
        if (evRows[0] && evRows[0].currentRound === oldRoundNumber) {
          await db
            .update(events)
            .set({ currentRound: nextRoundNumber, updatedAt: now })
            .where(eq(events.id, round.eventId));
        }
      }

      await db
        .update(rounds)
        .set({
          dayNumber: nextDayNumber,
          roundNumber: nextRoundNumber,
          roundName,
          updatedAt: now,
        })
        .where(eq(rounds.id, round.id));

      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui putaran.');
    }
  });

  app.put('/api/admin/rounds/:roundId/slots', requireAdmin, async (req: AuthRequest, res) => {
    const { roundId } = req.params;
    if (!isValidIdParam(roundId)) {
      res.status(400).json({ error: 'ID putaran tidak valid.' });
      return;
    }

    const jumlahJalur = Number(req.body?.jumlahJalur);
    if (!Number.isInteger(jumlahJalur) || jumlahJalur < 1 || jumlahJalur > 200) {
      res.status(400).json({ error: 'Jumlah jalur harus berupa bilangan bulat antara 1 hingga 200.' });
      return;
    }

    try {
      const roundRows = await db.select().from(rounds).where(eq(rounds.id, roundId)).limit(1);
      const round = roundRows[0];
      if (!round) {
        res.status(404).json({ error: 'Putaran tidak ditemukan.' });
        return;
      }

      const targetHilirCount = Math.ceil(jumlahJalur / 2);
      const hasOddBay = jumlahJalur % 2 === 1;
      const now = Date.now();

      const isGenericName = /^Putaran(\s+ke-?)?\s*\d+$/i.test(round.roundName.trim());
      const autoRoundName =
        jumlahJalur === 3 && isGenericName
          ? 'Final Segitiga'
          : jumlahJalur === 4 && isGenericName
          ? 'Semifinal'
          : round.roundName;

      await db
        .update(rounds)
        .set({
          targetJalurCount: jumlahJalur,
          ...(autoRoundName !== round.roundName ? { roundName: autoRoundName } : {}),
          updatedAt: now,
        })
        .where(eq(rounds.id, round.id));

      const roundMatches = await db
        .select()
        .from(matches)
        .where(and(eq(matches.eventId, round.eventId), eq(matches.roundNumber, round.roundNumber)));

      for (const m of roundMatches) {
        const isCompletelyEmpty =
          m.matchOrder > targetHilirCount &&
          !m.jalurKiriId &&
          !m.jalurKananId &&
          m.winnerSide !== 'kiri' &&
          m.winnerSide !== 'kanan';
        if (isCompletelyEmpty) {
          await db.delete(matches).where(eq(matches.id, m.id));
        }
      }

      const remaining = await db
        .select()
        .from(matches)
        .where(and(eq(matches.eventId, round.eventId), eq(matches.roundNumber, round.roundNumber)));
      const existingOrderMap = new Map(remaining.map((m) => [m.matchOrder, m]));

      const isFinalSegitiga = jumlahJalur === 3;
      const matchType: MatchType = isFinalSegitiga ? 'final_segitiga' : 'regular';

      for (let order = 1; order <= targetHilirCount; order += 1) {
        if (!existingOrderMap.has(order)) {
          const isLastOddBaySlot = hasOddBay && order === targetHilirCount;
          const inserted = {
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
            matchType,
            winnerSide: isLastOddBaySlot ? 'bay' : 'none',
            winnerJalurId: '',
            winnerJalurName: '',
            keterangan: isFinalSegitiga
              ? isLastOddBaySlot
                ? 'Final Segitiga — Jalur BAY langsung menunggu di Final'
                : 'Final Segitiga — Laga Semifinal'
              : '',
            createdAt: now,
            updatedAt: now,
          };
          await db.insert(matches).values(inserted);
          existingOrderMap.set(order, inserted);
        }
      }

      const version = await bumpDataVersion();
      res.json({
        ok: true,
        jumlahJalur,
        totalHilir: targetHilirCount,
        hasOddBay,
        version,
      });
    } catch (err) {
      sendRouteError(res, err, 'Gagal mengatur jumlah slot hilir putaran.');
    }
  });

  // Requirement #21: Admin Import Hasil Undian into a round
  app.post('/api/admin/events/:eventId/import-draw', requireAdmin, async (req: AuthRequest, res) => {
    const { eventId } = req.params;
    const roundId = cleanStr(req.body?.roundId, 128);
    const rows = Array.isArray(req.body?.rows) ? (req.body.rows as Record<string, unknown>[]) : [];
    if (!isValidIdParam(eventId) || !isValidIdParam(roundId) || rows.length === 0) {
      res.status(400).json({ error: 'Data impor undian tidak valid atau kosong.' });
      return;
    }

    try {
      const [evRows, rndRows, allJalur] = await Promise.all([
        db.select().from(events).where(eq(events.id, eventId)).limit(1),
        db.select().from(rounds).where(and(eq(rounds.id, roundId), eq(rounds.eventId, eventId))).limit(1),
        db.select().from(jalur),
      ]);
      const ev = evRows[0];
      const round = rndRows[0];
      if (!ev || !round) {
        res.status(404).json({ error: 'Iven atau putaran tidak ditemukan.' });
        return;
      }

      const jMap = new Map(allJalur.map((j) => [j.id, j]));
      const now = Date.now();
      let importedCount = 0;

      for (let i = 0; i < Math.min(200, rows.length); i += 1) {
        const r = rows[i];
        const matchOrder = Math.max(1, Math.min(200, Math.round(Number(r.matchOrder) || i + 1)));
        const kiriId = cleanStr(r.kiriId, 128);
        const kananId = cleanStr(r.kananId, 128);
        const kiri = kiriId ? jMap.get(kiriId) : undefined;
        const kanan = kananId ? jMap.get(kananId) : undefined;
        const isBay = Boolean(r.isBay) && !kanan;
        const rawWinner = cleanStr(r.winnerSide, 16);
        const winnerSide =
          isBay
            ? 'bay'
            : rawWinner === 'kiri' && kiri
            ? 'kiri'
            : rawWinner === 'kanan' && kanan
            ? 'kanan'
            : 'none';
        const winnerJalurId =
          winnerSide === 'kiri'
            ? kiri?.id || ''
            : winnerSide === 'kanan'
            ? kanan?.id || ''
            : isBay && kiri
            ? kiri.id
            : '';
        const winnerJalurName =
          winnerSide === 'kiri'
            ? kiri?.namaJalur || ''
            : winnerSide === 'kanan'
            ? kanan?.namaJalur || ''
            : isBay && kiri
            ? kiri.namaJalur
            : '';

        const existingSlot = await db
          .select()
          .from(matches)
          .where(
            and(
              eq(matches.eventId, eventId),
              eq(matches.roundNumber, round.roundNumber),
              eq(matches.matchOrder, matchOrder)
            )
          )
          .limit(1);

        const payload = {
          jalurKiriId: kiri ? kiri.id : '',
          jalurKiriName: kiri ? kiri.namaJalur : cleanStr(r.kiriName, 80),
          jalurKiriAsal: kiri ? formatJalurAsal(kiri) : '',
          jalurKananId: kanan ? kanan.id : '',
          jalurKananName: isBay ? 'BAY' : kanan ? kanan.namaJalur : cleanStr(r.kananName, 80),
          jalurKananAsal: kanan ? formatJalurAsal(kanan) : '',
          isBay,
          isRacing: false,
          matchType: VALID_MATCH_TYPES.includes(r.matchType as MatchType)
            ? (r.matchType as MatchType)
            : 'regular',
          winnerSide,
          winnerJalurId,
          winnerJalurName,
          keterangan: cleanStr(r.keterangan, LIMITS.MATCH_NOTE_MAX),
          updatedAt: now,
        };

        if (existingSlot[0]) {
          await db.update(matches).set(payload).where(eq(matches.id, existingSlot[0].id));
        } else {
          await db.insert(matches).values({
            id: newId('mch'),
            eventId,
            roundId: round.id,
            roundNumber: round.roundNumber,
            matchOrder,
            ...payload,
            createdAt: now,
          });
        }
        importedCount += 1;
      }

      await recalculateAllJalurPointsDb();
      await syncEventAutoPodiumDb(eventId);
      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        'Import Hasil Undian Hilir',
        round.id,
        ev.namaIven,
        `${importedCount} hilir diimpor pada Putaran ke-${round.roundNumber}.`
      );
      const version = await bumpDataVersion();
      res.json({ ok: true, importedCount, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal mengimpor hasil undian.');
    }
  });

  app.post('/api/admin/events/:eventId/matches', requireAdmin, async (req, res) => {
    const { eventId } = req.params;
    if (!isValidIdParam(eventId)) {
      res.status(400).json({ error: 'ID iven tidak valid.' });
      return;
    }

    const roundId = req.body?.roundId;
    const roundNumber = Number(req.body?.roundNumber);
    const matchOrder = Number(req.body?.matchOrder);
    const kiriId = typeof req.body?.kiriId === 'string' ? req.body.kiriId.trim() : '';
    const kananId = typeof req.body?.kananId === 'string' ? req.body.kananId.trim() : '';
    const isBayFlag = Boolean(req.body?.isBay);
    const matchType: MatchType = VALID_MATCH_TYPES.includes(req.body?.matchType as MatchType)
      ? (req.body.matchType as MatchType)
      : 'regular';
    const keterangan = cleanStr(req.body?.keterangan || '', LIMITS.MATCH_NOTE_MAX);

    if (!isValidIdParam(roundId)) {
      res.status(400).json({ error: 'Parameter putaran tidak valid.' });
      return;
    }

    try {
      const [evRows, roundRows, kiriRows, kananRows] = await Promise.all([
        db.select().from(events).where(eq(events.id, eventId)).limit(1),
        db
          .select()
          .from(rounds)
          .where(and(eq(rounds.id, roundId), eq(rounds.eventId, eventId)))
          .limit(1),
        kiriId ? db.select().from(jalur).where(eq(jalur.id, kiriId)).limit(1) : Promise.resolve([]),
        kananId ? db.select().from(jalur).where(eq(jalur.id, kananId)).limit(1) : Promise.resolve([]),
      ]);

      const ev = evRows[0];
      const round = roundRows[0];
      const kiri = kiriRows[0] || null;
      const kanan = kananRows[0] || null;

      if (!ev || !round) {
        res.status(404).json({ error: 'Iven atau putaran tidak ditemukan.' });
        return;
      }
      if (kiri && kanan && kanan.id === kiri.id) {
        res.status(400).json({ error: 'Jalan Kiri dan Jalan Kanan tidak boleh sama.' });
        return;
      }

      const effectiveRoundNum = Number.isInteger(roundNumber) ? roundNumber : round.roundNumber;
      const isBay = !kanan && isBayFlag;

      if (kiri) await cleanupEmptyWaitingSlotsForJalurDb(eventId, effectiveRoundNum, kiri.id);
      if (kanan) await cleanupEmptyWaitingSlotsForJalurDb(eventId, effectiveRoundNum, kanan.id);

      const roundMatches = await db
        .select()
        .from(matches)
        .where(and(eq(matches.eventId, eventId), eq(matches.roundNumber, effectiveRoundNum)));

      const computedOrder =
        Number.isInteger(matchOrder) && matchOrder >= 1
          ? matchOrder
          : roundMatches.length > 0
          ? Math.max(...roundMatches.map((m) => m.matchOrder)) + 1
          : 1;

      const existingPlaceholder = roundMatches.find(
        (m) => m.matchOrder === computedOrder && !m.jalurKiriId && !m.jalurKananId
      );
      const now = Date.now();

      let effectiveKiri: (typeof kiriRows)[number] | null = kiri;
      let effectiveKanan: (typeof kananRows)[number] | null = kanan;
      if (isBay && !effectiveKiri && effectiveKanan) {
        effectiveKiri = effectiveKanan;
        effectiveKanan = null;
      }

      if (existingPlaceholder) {
        await db
          .update(matches)
          .set({
            jalurKiriId: effectiveKiri ? effectiveKiri.id : '',
            jalurKiriName: effectiveKiri ? effectiveKiri.namaJalur : '',
            jalurKiriAsal: effectiveKiri ? formatJalurAsal(effectiveKiri) : '',
            jalurKananId: effectiveKanan ? effectiveKanan.id : '',
            jalurKananName: effectiveKanan ? effectiveKanan.namaJalur : isBay ? 'BAY' : '',
            jalurKananAsal: effectiveKanan ? formatJalurAsal(effectiveKanan) : '',
            isBay,
            isRacing: false,
            matchType,
            winnerSide: isBay ? 'bay' : 'none',
            winnerJalurId: isBay && effectiveKiri ? effectiveKiri.id : '',
            winnerJalurName: isBay && effectiveKiri ? effectiveKiri.namaJalur : '',
            keterangan: keterangan || existingPlaceholder.keterangan,
            updatedAt: now,
          })
          .where(eq(matches.id, existingPlaceholder.id));

        if (ev.status === 'Akan Datang') {
          await db
            .update(events)
            .set({ status: 'Berlangsung', currentRound: round.roundNumber, updatedAt: now })
            .where(eq(events.id, eventId));
        }

        const version = await bumpDataVersion();
        res.status(201).json({ id: existingPlaceholder.id, version });
        return;
      }

      const id = newId('mch');
      await db.insert(matches).values({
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
        matchType,
        winnerSide: isBay ? 'bay' : 'none',
        winnerJalurId: isBay && effectiveKiri ? effectiveKiri.id : '',
        winnerJalurName: isBay && effectiveKiri ? effectiveKiri.namaJalur : '',
        keterangan,
        createdAt: now,
        updatedAt: now,
      });

      if (ev.status === 'Akan Datang') {
        await db
          .update(events)
          .set({ status: 'Berlangsung', currentRound: round.roundNumber, updatedAt: now })
          .where(eq(events.id, eventId));
      }

      const version = await bumpDataVersion();
      res.status(201).json({ id, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal membuat hilir pertandingan.');
    }
  });

  app.put('/api/admin/matches/:matchId/lanes', requireAdmin, async (req: AuthRequest, res) => {
    const { matchId } = req.params;
    if (!isValidIdParam(matchId)) {
      res.status(400).json({ error: 'ID hilir tidak valid.' });
      return;
    }

    try {
      const mRows = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
      const match = mRows[0];
      if (!match) {
        res.status(404).json({ error: 'Hilir tidak ditemukan.' });
        return;
      }
      if (match.winnerSide === 'kiri' || match.winnerSide === 'kanan') {
        res.status(400).json({
          error: 'Reset hasil pemenang terlebih dahulu sebelum mengubah jalur atau nomor hilir.',
        });
        return;
      }

      const kiriId = typeof req.body?.kiriId === 'string' ? req.body.kiriId.trim() : '';
      const kananId = typeof req.body?.kananId === 'string' ? req.body.kananId.trim() : '';
      const isBayFlag = Boolean(req.body?.isBay);
      const nextOrderRaw = req.body?.matchOrder !== undefined ? Number(req.body.matchOrder) : match.matchOrder;

      const [kiriRows, kananRows] = await Promise.all([
        kiriId ? db.select().from(jalur).where(eq(jalur.id, kiriId)).limit(1) : Promise.resolve([]),
        kananId ? db.select().from(jalur).where(eq(jalur.id, kananId)).limit(1) : Promise.resolve([]),
      ]);
      let kiri: (typeof jalur.$inferSelect) | null = kiriRows[0] || null;
      let kanan: (typeof jalur.$inferSelect) | null = kananRows[0] || null;
      if (kiri && kanan && kiri.id === kanan.id) {
        res.status(400).json({ error: 'Jalan Kiri dan Jalan Kanan tidak boleh sama.' });
        return;
      }
      const isBay = !kanan && isBayFlag;
      if (isBay && !kiri && kanan) {
        kiri = kanan;
        kanan = null;
      }

      const now = Date.now();
      let finalOrder = match.matchOrder;
      if (nextOrderRaw !== match.matchOrder && Number.isInteger(nextOrderRaw) && nextOrderRaw >= 1) {
        const conflictRows = await db
          .select()
          .from(matches)
          .where(
            and(
              ne(matches.id, match.id),
              eq(matches.eventId, match.eventId),
              eq(matches.roundNumber, match.roundNumber),
              eq(matches.matchOrder, nextOrderRaw)
            )
          )
          .limit(1);
        const targetConflict = conflictRows[0];
        if (targetConflict) {
          if (!targetConflict.jalurKiriId && !targetConflict.jalurKananId) {
            await db.delete(matches).where(eq(matches.id, targetConflict.id));
          } else {
            await db
              .update(matches)
              .set({ matchOrder: match.matchOrder, updatedAt: now })
              .where(eq(matches.id, targetConflict.id));
          }
        }
        finalOrder = nextOrderRaw;
      }

      if (kiri) await cleanupEmptyWaitingSlotsForJalurDb(match.eventId, match.roundNumber, kiri.id, match.id);
      if (kanan) await cleanupEmptyWaitingSlotsForJalurDb(match.eventId, match.roundNumber, kanan.id, match.id);

      await db
        .update(matches)
        .set({
          matchOrder: finalOrder,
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
          updatedAt: now,
        })
        .where(eq(matches.id, match.id));

      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui pasangan hilir.');
    }
  });

  app.patch('/api/admin/matches/:matchId/opponent', requireAdmin, async (req: AuthRequest, res) => {
    const { matchId } = req.params;
    if (!isValidIdParam(matchId)) {
      res.status(400).json({ error: 'ID hilir tidak valid.' });
      return;
    }

    try {
      const mRows = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
      const match = mRows[0];
      if (!match) {
        res.status(404).json({ error: 'Hilir tidak ditemukan.' });
        return;
      }
      if (match.winnerSide === 'kiri' || match.winnerSide === 'kanan') {
        res.status(400).json({ error: 'Reset hasil pemenang terlebih dahulu sebelum mengubah lawan.' });
        return;
      }

      const isBay = Boolean(req.body?.isBay);
      const kananId = typeof req.body?.kananId === 'string' ? req.body.kananId.trim() : '';
      const now = Date.now();

      if (isBay) {
        const singleId = match.jalurKiriId || match.jalurKananId;
        const singleRows = singleId
          ? await db.select().from(jalur).where(eq(jalur.id, singleId)).limit(1)
          : [];
        const singleJalur = singleRows[0] || null;

        await db
          .update(matches)
          .set({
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
            updatedAt: now,
          })
          .where(eq(matches.id, match.id));
        const version = await bumpDataVersion();
        res.json({ ok: true, version });
        return;
      }

      if (!kananId) {
        if (match.isBay && match.winnerJalurId) {
          await removeJalurFromSubsequentRoundsDb(match.eventId, match.roundNumber, match.winnerJalurId);
        }
        await db
          .update(matches)
          .set({
            jalurKananId: '',
            jalurKananName: '',
            jalurKananAsal: '',
            isBay: false,
            isRacing: false,
            winnerSide: 'none',
            winnerJalurId: '',
            winnerJalurName: '',
            updatedAt: now,
          })
          .where(eq(matches.id, match.id));
        const version = await bumpDataVersion();
        res.json({ ok: true, version });
        return;
      }

      const kananRows = await db.select().from(jalur).where(eq(jalur.id, kananId)).limit(1);
      const kanan = kananRows[0];
      if (!kanan) {
        res.status(404).json({ error: 'Jalur pada Jalan Kanan tidak ditemukan.' });
        return;
      }

      if (match.isBay && match.winnerJalurId) {
        await removeJalurFromSubsequentRoundsDb(match.eventId, match.roundNumber, match.winnerJalurId);
      }
      await cleanupEmptyWaitingSlotsForJalurDb(match.eventId, match.roundNumber, kanan.id, match.id);

      await db
        .update(matches)
        .set({
          jalurKananId: kanan.id,
          jalurKananName: kanan.namaJalur,
          jalurKananAsal: formatJalurAsal(kanan),
          isBay: false,
          winnerSide: 'none',
          winnerJalurId: '',
          winnerJalurName: '',
          updatedAt: now,
        })
        .where(eq(matches.id, match.id));

      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menetapkan lawan hilir.');
    }
  });

  app.patch('/api/admin/matches/:matchId/note', requireAdmin, async (req: AuthRequest, res) => {
    const { matchId } = req.params;
    if (!isValidIdParam(matchId)) {
      res.status(400).json({ error: 'ID hilir tidak valid.' });
      return;
    }
    try {
      const keterangan = cleanStr(req.body?.keterangan || '', LIMITS.MATCH_NOTE_MAX);
      await db
        .update(matches)
        .set({ keterangan, updatedAt: Date.now() })
        .where(eq(matches.id, matchId));
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menyimpan keterangan hilir.');
    }
  });

  app.patch('/api/admin/matches/:matchId/match-type', requireAdmin, async (req: AuthRequest, res) => {
    const { matchId } = req.params;
    const matchType = req.body?.matchType as MatchType;
    if (!isValidIdParam(matchId) || !VALID_MATCH_TYPES.includes(matchType)) {
      res.status(400).json({ error: 'Parameter jenis hilir tidak valid.' });
      return;
    }
    try {
      const mRows = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
      const match = mRows[0];
      if (!match) {
        res.status(404).json({ error: 'Hilir tidak ditemukan.' });
        return;
      }

      let nextNote = match.keterangan || '';
      if (matchType === 'perebutan_juara_3_4_cabut_undi') {
        if (!nextNote || nextNote.startsWith('Perebutan Juara 3 & 4')) {
          nextNote = 'Perebutan Juara 3 & 4 · Tidak Hilir (Hanya Cabut Undi)';
        }
      } else if (matchType === 'perebutan_juara_3_4') {
        if (!nextNote || nextNote.startsWith('Perebutan Juara 3 & 4')) {
          nextNote = 'Perebutan Juara 3 & 4 (Kalah Semifinal)';
        }
      }

      await db
        .update(matches)
        .set({
          matchType,
          isRacing: matchType === 'perebutan_juara_3_4_cabut_undi' ? false : match.isRacing,
          keterangan: nextNote,
          updatedAt: Date.now(),
        })
        .where(eq(matches.id, matchId));

      await recalculateAllJalurPointsDb();
      await syncEventAutoPodiumDb(match.eventId);
      const version = await bumpDataVersion();
      res.json({ ok: true, matchType, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal mengubah mode hilir pertandingan.');
    }
  });

  app.post('/api/admin/matches/:matchId/swap', requireAdmin, async (req, res) => {
    const { matchId } = req.params;
    if (!isValidIdParam(matchId)) {
      res.status(400).json({ error: 'ID hilir tidak valid.' });
      return;
    }
    try {
      const mRows = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
      const match = mRows[0];
      if (!match || match.isBay || (!match.jalurKiriId && !match.jalurKananId)) {
        res.status(400).json({ error: 'Hilir belum memiliki jalur untuk ditukar posisinya.' });
        return;
      }
      await db
        .update(matches)
        .set({
          jalurKiriId: match.jalurKananId,
          jalurKiriName: match.jalurKananName,
          jalurKiriAsal: match.jalurKananAsal,
          jalurKananId: match.jalurKiriId,
          jalurKananName: match.jalurKiriName,
          jalurKananAsal: match.jalurKiriAsal,
          winnerSide:
            match.winnerSide === 'kiri' ? 'kanan' : match.winnerSide === 'kanan' ? 'kiri' : match.winnerSide,
          updatedAt: Date.now(),
        })
        .where(eq(matches.id, matchId));

      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menukar posisi jalan.');
    }
  });

  app.patch('/api/admin/matches/:matchId/racing', requireAdmin, async (req: AuthRequest, res) => {
    const { matchId } = req.params;
    const isRacing = Boolean(req.body?.isRacing);
    if (!isValidIdParam(matchId) || typeof req.body?.isRacing !== 'boolean') {
      res.status(400).json({ error: 'Parameter status sedang berpacu tidak valid.' });
      return;
    }
    try {
      const mRows = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
      const match = mRows[0];
      if (!match) {
        res.status(404).json({ error: 'Hilir tidak ditemukan.' });
        return;
      }
      await db
        .update(matches)
        .set({ isRacing, updatedAt: Date.now() })
        .where(eq(matches.id, matchId));
      const version = await bumpDataVersion();
      res.json({ ok: true, isRacing, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui status sedang berpacu.');
    }
  });

  app.post('/api/admin/matches/:matchId/winner', requireAdmin, async (req: AuthRequest, res) => {
    const { matchId } = req.params;
    const winnerSide = req.body?.winnerSide as 'kiri' | 'kanan' | 'none';
    if (!isValidIdParam(matchId) || !['kiri', 'kanan', 'none'].includes(winnerSide)) {
      res.status(400).json({ error: 'Parameter pemenang tidak valid.' });
      return;
    }

    try {
      const mRows = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
      const match = mRows[0];
      if (!match || match.isBay || !match.jalurKananId) {
        res.status(400).json({
          error: 'Hilir tidak ditemukan, merupakan BAY, atau belum memiliki lawan cabut undi.',
        });
        return;
      }

      const prevWinnerId = match.winnerJalurId;
      const winnerJalurId =
        winnerSide === 'kiri' ? match.jalurKiriId : winnerSide === 'kanan' ? match.jalurKananId : '';
      const winnerJalurName =
        winnerSide === 'kiri' ? match.jalurKiriName : winnerSide === 'kanan' ? match.jalurKananName : '';

      if (prevWinnerId && prevWinnerId !== winnerJalurId) {
        await removeJalurFromSubsequentRoundsDb(match.eventId, match.roundNumber, prevWinnerId);
      }

      await db
        .update(matches)
        .set({
          winnerSide,
          winnerJalurId,
          winnerJalurName,
          isRacing: winnerSide !== 'none' ? false : match.isRacing,
          updatedAt: Date.now(),
        })
        .where(eq(matches.id, matchId));

      await syncSemifinalFollowupMatchesDb(match.eventId, match.roundNumber);
      await recalculateAllJalurPointsDb();
      await resolveMatchPredictionsDb(matchId, winnerJalurId);
      await syncEventAutoPodiumDb(match.eventId, {
        resetPrevWinnerId: winnerSide === 'none' ? prevWinnerId : undefined,
      });
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menyimpan hasil pemenang hilir.');
    }
  });

  app.delete('/api/admin/matches/:matchId', requireAdmin, async (req, res) => {
    const { matchId } = req.params;
    if (!isValidIdParam(matchId)) {
      res.status(400).json({ error: 'ID hilir tidak valid.' });
      return;
    }
    try {
      const mRows = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
      const removed = mRows[0];
      if (!removed) {
        res.status(404).json({ error: 'Hilir tidak ditemukan.' });
        return;
      }
      if (removed.winnerJalurId) {
        await removeJalurFromSubsequentRoundsDb(removed.eventId, removed.roundNumber, removed.winnerJalurId);
      }
      await db.delete(matches).where(eq(matches.id, matchId));
      await recalculateAllJalurPointsDb();
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menghapus hilir.');
    }
  });

  app.post('/api/admin/events/:eventId/champion', requireAdmin, async (req: AuthRequest, res) => {
    const { eventId } = req.params;
    if (!isValidIdParam(eventId)) {
      res.status(400).json({ error: 'ID iven tidak valid.' });
      return;
    }
    const championId = cleanStr(req.body?.championId, 128);
    const championName = cleanStr(req.body?.championName, LIMITS.JALUR_NAME_MAX);
    if (!isValidIdParam(championId) || !championName) {
      res.status(400).json({ error: 'Data juara tidak valid.' });
      return;
    }

    try {
      const evRows = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
      const ev = evRows[0];
      if (!ev) {
        res.status(404).json({ error: 'Iven tidak ditemukan.' });
        return;
      }

      const evMatches = await db.select().from(matches).where(eq(matches.eventId, eventId));
      const decidedMatches = evMatches.filter(
        (m) =>
          m.winnerJalurId === championId &&
          (m.winnerSide === 'kiri' || m.winnerSide === 'kanan')
      );
      const highestDecidedRound =
        decidedMatches.length > 0 ? Math.max(...decidedMatches.map((m) => m.roundNumber)) : ev.currentRound;

      const trailingEmpty = evMatches.filter(
        (m) =>
          m.roundNumber > highestDecidedRound &&
          !m.isBay &&
          !m.jalurKananId &&
          m.jalurKiriId === championId
      );
      for (const m of trailingEmpty) {
        await db.delete(matches).where(eq(matches.id, m.id));
      }

      const remainingAfter = await db.select().from(matches).where(eq(matches.eventId, eventId));
      const evRounds = await db
        .select()
        .from(rounds)
        .where(and(eq(rounds.eventId, eventId), gt(rounds.roundNumber, highestDecidedRound)));
      for (const r of evRounds) {
        if (!remainingAfter.some((m) => m.roundNumber === r.roundNumber)) {
          await db.delete(rounds).where(eq(rounds.id, r.id));
        }
      }

      const existingChamps = Array.isArray(ev.champions) ? ev.champions : [];
      const auto = computeAutoPodiumFromMatches(remainingAfter, existingChamps);
      let nextChamps: EventChampionEntry[] =
        auto.isFinalConcluded && auto.podium.length > 0 ? [...auto.podium] : [...existingChamps];

      const rank1Hadiah = existingChamps.find((c) => c.rank === 1)?.hadiah || '';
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
      for (const ec of existingChamps) {
        if (ec.rank > maxRank && ec.jalurId && !usedIds.has(ec.jalurId)) {
          nextChamps.push(ec);
          usedIds.add(ec.jalurId);
        }
      }
      nextChamps = nextChamps.sort((a, b) => a.rank - b.rank).slice(0, 20);

      await db
        .update(events)
        .set({
          currentRound: Math.min(ev.currentRound, highestDecidedRound),
          status: 'Selesai',
          championJalurId: championId,
          championJalurName: championName,
          champions: nextChamps,
          updatedAt: Date.now(),
        })
        .where(eq(events.id, eventId));

      await appendAuditLogDb(
        req.dbUser!.uid,
        req.dbUser!.displayName,
        'Tetapkan Juara Iven',
        eventId,
        ev.namaIven,
        `Iven "${ev.namaIven}" selesai. Juara 1: ${championName}.`
      );
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menetapkan juara iven.');
    }
  });

  // --- Announcements, Suggestions & Articles Admin Routes ---

  app.post('/api/admin/announcements', requireAdmin, async (req: AuthRequest, res) => {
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
    try {
      await db.insert(announcements).values({
        id,
        title,
        content,
        category,
        authorId: req.dbUser!.uid,
        authorName: req.dbUser!.displayName,
        published,
        createdAt: now,
        updatedAt: now,
      });
      const version = await bumpDataVersion();
      res.status(201).json({ id, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menerbitkan pengumuman.');
    }
  });

  app.patch('/api/admin/announcements/:id', requireAdmin, async (req: AuthRequest, res) => {
    const { id } = req.params;
    if (!isValidIdParam(id)) {
      res.status(400).json({ error: 'ID pengumuman tidak valid.' });
      return;
    }
    try {
      await db
        .update(announcements)
        .set({ published: Boolean(req.body?.published), updatedAt: Date.now() })
        .where(eq(announcements.id, id));
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui status pengumuman.');
    }
  });

  app.delete('/api/admin/announcements/:id', requireAdmin, async (req: AuthRequest, res) => {
    const { id } = req.params;
    if (!isValidIdParam(id)) {
      res.status(400).json({ error: 'ID pengumuman tidak valid.' });
      return;
    }
    try {
      await db.delete(announcements).where(eq(announcements.id, id));
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menghapus pengumuman.');
    }
  });

  app.get('/api/admin/suggestions', requireAdmin, async (_req, res) => {
    try {
      const rows = await db.select().from(suggestions).orderBy(desc(suggestions.createdAt));
      res.json({ items: rows.map(mapSuggestionRow) });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memuat kotak saran.');
    }
  });

  app.patch('/api/admin/suggestions/:id', requireAdmin, async (req, res) => {
    const { id } = req.params;
    const status = req.body?.status as SuggestionStatus;
    if (!isValidIdParam(id) || !['Baru', 'Dibaca', 'Selesai'].includes(status)) {
      res.status(400).json({ error: 'Parameter status saran tidak valid.' });
      return;
    }
    try {
      await db
        .update(suggestions)
        .set({ status, updatedAt: Date.now() })
        .where(eq(suggestions.id, id));
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui status saran.');
    }
  });

  app.delete('/api/admin/suggestions/:id', requireAdmin, async (req, res) => {
    const { id } = req.params;
    if (!isValidIdParam(id)) {
      res.status(400).json({ error: 'ID saran tidak valid.' });
      return;
    }
    try {
      await db.delete(suggestions).where(eq(suggestions.id, id));
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menghapus saran.');
    }
  });

  // Media Articles CRUD & Match Result Auto News Generator
  app.post('/api/admin/articles', requireAdmin, async (req: AuthRequest, res) => {
    const title = cleanStr(req.body?.title, LIMITS.ARTICLE_TITLE_MAX);
    const category = cleanStr(req.body?.category, LIMITS.ARTICLE_CATEGORY_MAX);
    const summary = cleanStr(req.body?.summary || '', LIMITS.ARTICLE_SUMMARY_MAX);
    const content = cleanStr(req.body?.content, LIMITS.ARTICLE_CONTENT_MAX);
    const imageUrl = cleanStr(req.body?.imageUrl || '', LIMITS.IMAGE_URL_MAX);
    const published = req.body?.published === undefined ? true : Boolean(req.body.published);

    if (
      title.length < LIMITS.ARTICLE_TITLE_MIN ||
      content.length < LIMITS.ARTICLE_CONTENT_MIN ||
      category.length < LIMITS.ARTICLE_CATEGORY_MIN ||
      !isSafeImageUrl(imageUrl)
    ) {
      res.status(400).json({ error: 'Judul, kategori, atau isi artikel tidak valid.' });
      return;
    }
    const now = Date.now();
    const id = newId('art');
    try {
      await db.insert(articles).values({
        id,
        title,
        category,
        summary: summary || content.slice(0, 180),
        content,
        imageUrl,
        authorId: req.dbUser!.uid,
        authorName: req.dbUser!.displayName,
        published,
        createdAt: now,
        updatedAt: now,
      });
      const version = await bumpDataVersion();
      res.status(201).json({ id, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menerbitkan artikel.');
    }
  });

  app.patch('/api/admin/articles/:id', requireAdmin, async (req, res) => {
    const { id } = req.params;
    if (!isValidIdParam(id)) {
      res.status(400).json({ error: 'ID artikel tidak valid.' });
      return;
    }
    const incomingCat =
      req.body?.category !== undefined
        ? cleanStr(req.body.category, LIMITS.ARTICLE_CATEGORY_MAX)
        : null;
    if (incomingCat !== null && incomingCat.length < LIMITS.ARTICLE_CATEGORY_MIN) {
      res.status(400).json({
        error: `Kategori artikel minimal ${LIMITS.ARTICLE_CATEGORY_MIN} karakter.`,
      });
      return;
    }
    try {
      const existing = await db.select().from(articles).where(eq(articles.id, id)).limit(1);
      if (!existing[0]) {
        res.status(404).json({ error: 'Artikel tidak ditemukan.' });
        return;
      }
      await db
        .update(articles)
        .set({
          title: req.body?.title ? cleanStr(req.body.title, LIMITS.ARTICLE_TITLE_MAX) : existing[0].title,
          category: incomingCat ?? existing[0].category,
          summary:
            req.body?.summary !== undefined
              ? cleanStr(req.body.summary, LIMITS.ARTICLE_SUMMARY_MAX)
              : existing[0].summary,
          content: req.body?.content
            ? cleanStr(req.body.content, LIMITS.ARTICLE_CONTENT_MAX)
            : existing[0].content,
          imageUrl:
            req.body?.imageUrl !== undefined && isSafeImageUrl(req.body.imageUrl)
              ? cleanStr(req.body.imageUrl, LIMITS.IMAGE_URL_MAX)
              : existing[0].imageUrl,
          published: req.body?.published !== undefined ? Boolean(req.body.published) : existing[0].published,
          updatedAt: Date.now(),
        })
        .where(eq(articles.id, id));
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memperbarui artikel.');
    }
  });

  app.delete('/api/admin/articles/:id', requireAdmin, async (req, res) => {
    const { id } = req.params;
    if (!isValidIdParam(id)) {
      res.status(400).json({ error: 'ID artikel tidak valid.' });
      return;
    }
    try {
      await db.delete(articles).where(eq(articles.id, id));
      const version = await bumpDataVersion();
      res.json({ ok: true, version });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menghapus artikel.');
    }
  });

  app.post('/api/admin/articles/generate-summary', requireAdmin, async (req: AuthRequest, res) => {
    const eventId = cleanStr(req.body?.eventId, 128);
    if (!isValidIdParam(eventId)) {
      res.status(400).json({ error: 'Pilih iven yang valid untuk dirangkum.' });
      return;
    }
    try {
      const [evRows, mRows] = await Promise.all([
        db.select().from(events).where(eq(events.id, eventId)).limit(1),
        db.select().from(matches).where(eq(matches.eventId, eventId)),
      ]);
      const ev = evRows[0];
      if (!ev) {
        res.status(404).json({ error: 'Iven tidak ditemukan.' });
        return;
      }
      const decided = mRows.filter((m) => m.winnerSide === 'kiri' || m.winnerSide === 'kanan');
      const kiriWins = decided.filter((m) => m.winnerSide === 'kiri').length;
      const kananWins = decided.filter((m) => m.winnerSide === 'kanan').length;
      const highlights = decided
        .slice(0, 6)
        .map(
          (m) =>
            `• Hilir ${m.matchOrder} (Putaran ${m.roundNumber}): ${m.jalurKiriName} vs ${m.jalurKananName} — Pemenang: ${m.winnerJalurName}`
        )
        .join('\n');

      const title = `Laporan Hasil ${ev.namaIven}: ${ev.championJalurName ? `${ev.championJalurName} Juara` : `${decided.length} Hilir Tuntas`}`;
      const summary = `Rekap resmi ${ev.namaIven} di ${ev.lokasi}: ${ev.participantIds.length} jalur bertanding, ${decided.length} hilir selesai dengan statistik Jalan Kiri ${kiriWins} menang vs Jalan Kanan ${kananWins} menang.`;
      const content =
        `${summary}\n\n${ev.championJalurName ? `Podium Utama diraih oleh jalur ${ev.championJalurName}.\n\n` : ''}Ringkasan Hilir Terakhir:\n${highlights || 'Belum ada hilir yang diputuskan.'}`;

      res.json({
        draft: {
          title: title.slice(0, LIMITS.ARTICLE_TITLE_MAX),
          category: 'Berita' as ArticleCategory,
          summary: summary.slice(0, LIMITS.ARTICLE_SUMMARY_MAX),
          content,
          imageUrl: ev.fotoUrl || '/src/assets/images/event_pacu_banner_1796617677098.jpg',
        },
      });
    } catch (err) {
      sendRouteError(res, err, 'Gagal membuat ringkasan berita otomatis.');
    }
  });

  // --- Google Sheets & Apps Script Database Auto-Sync Routes ---

  app.get('/api/admin/apps-script/status', requireAdmin, async (_req, res) => {
    try {
      const status = await getAppsScriptPublicStatusDb();
      res.json(status);
    } catch (err) {
      sendRouteError(res, err, 'Gagal memuat status integrasi Google Apps Script.');
    }
  });

  app.put('/api/admin/apps-script/config', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const status = await saveAppsScriptConfigDb({
        enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
        scriptUrl: typeof body.scriptUrl === 'string' ? body.scriptUrl : undefined,
        secretToken: typeof body.secretToken === 'string' ? body.secretToken : undefined,
        clearSecret: body.clearSecret === true,
        spreadsheetId: typeof body.spreadsheetId === 'string' ? body.spreadsheetId : undefined,
        spreadsheetUrl: typeof body.spreadsheetUrl === 'string' ? body.spreadsheetUrl : undefined,
        autoHydrateOnEmpty:
          typeof body.autoHydrateOnEmpty === 'boolean' ? body.autoHydrateOnEmpty : undefined,
      });
      res.json(status);
    } catch (err) {
      sendRouteError(res, err, 'Gagal menyimpan konfigurasi Google Apps Script.');
    }
  });

  app.post('/api/admin/apps-script/test', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const ping = await pingAppsScriptDb({
        scriptUrl: typeof body.scriptUrl === 'string' ? body.scriptUrl : undefined,
        secretToken: typeof body.secretToken === 'string' ? body.secretToken : undefined,
      });
      const status = await getAppsScriptPublicStatusDb();
      res.json({ ...ping, status });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menguji koneksi ke Google Apps Script.');
    }
  });

  app.post('/api/admin/apps-script/sync-now', requireAdmin, async (_req, res) => {
    try {
      const out = await syncAllDataToAppsScriptNow();
      res.json({ ok: true, ...out });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menyinkronkan seluruh database ke Google Sheet.');
    }
  });

  app.post('/api/admin/apps-script/pull-restore', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const result = await pullAndRestoreFromAppsScriptDb({
        uid: req.dbUser!.uid,
        displayName: req.dbUser!.displayName,
      });
      const status = await getAppsScriptPublicStatusDb();
      res.json({ ok: true, result, status });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menarik & memulihkan database dari Google Sheet.');
    }
  });

  app.get('/api/admin/google-sheets/token', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const entry = await getAdminSheetsOAuthTokenDb(req.dbUser!.uid);
      res.json(entry ? { accessToken: entry.accessToken, expiresAt: entry.expiresAt } : { accessToken: null, expiresAt: null });
    } catch (err) {
      sendRouteError(res, err, 'Gagal memeriksa sesi koneksi Google Sheets Administrator.');
    }
  });

  app.put('/api/admin/google-sheets/token', requireAdmin, async (req: AuthRequest, res) => {
    try {
      const accessToken = typeof req.body?.accessToken === 'string' ? req.body.accessToken : '';
      const saved = await saveAdminSheetsOAuthTokenDb(req.dbUser!.uid, accessToken);
      const status = await getAppsScriptPublicStatusDb();
      if (status.enabled && status.spreadsheetId && status.lastSyncedAt) {
        scheduleAppsScriptBackgroundSync(300);
      }
      res.json({ ok: true, expiresAt: saved.expiresAt });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menyimpan sesi koneksi Google Sheets Administrator.');
    }
  });

  app.delete('/api/admin/google-sheets/token', requireAdmin, async (_req, res) => {
    try {
      await clearAdminSheetsOAuthTokenDb();
      res.json({ ok: true });
    } catch (err) {
      sendRouteError(res, err, 'Gagal menghapus sesi koneksi Google Sheets Administrator.');
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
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

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Undian Pacu server berjalan di http://0.0.0.0:${PORT}`);
  });
  server.on('error', (err) => {
    console.error('HTTP server listen error:', err);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

void startServer();
