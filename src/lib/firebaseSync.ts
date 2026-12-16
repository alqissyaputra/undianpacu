import {
  Timestamp,
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  writeBatch,
  type DocumentReference,
  type WriteBatch,
} from 'firebase/firestore';
import {
  Announcement,
  Article,
  AuditLog,
  BOOTSTRAPPED_ADMIN_EMAIL,
  Jalur,
  JalurPhoto,
  LandingConfig,
  PacuEvent,
  PacuMatch,
  PacuRound,
  PdfWatermarkConfig,
  PortalSettingsConfig,
  Prediction,
  RewardRedemption,
  SponsorConfig,
  Suggestion,
  ThemeConfig,
  UserProfile,
} from '../types/models';
import { auth, db, formatReadableFirebaseError } from './firebase';
import { isStaticDeployment, sqlApiRequestRaw } from './apiServiceHelper';
import {
  estimateWriteUnits,
  trackFirestoreReadUnits,
  trackFirestoreWriteUnits,
} from './firestoreUsageTracker';
import { SCHEMA_LIMITS, sanitizeString } from './validation';

export interface FirebaseExportPayload {
  version: number;
  users: UserProfile[];
  jalur: Jalur[];
  jalurPhotos: JalurPhoto[];
  events: PacuEvent[];
  rounds: PacuRound[];
  matches: PacuMatch[];
  announcements: Announcement[];
  suggestions: Suggestion[];
  articles: Article[];
  predictions: Prediction[];
  rewardRedemptions: RewardRedemption[];
  auditLogs: AuditLog[];
  appSettings: {
    landing: LandingConfig;
    watermark: PdfWatermarkConfig;
    sponsor: SponsorConfig;
    theme: ThemeConfig;
    portal: PortalSettingsConfig;
  };
}

export interface FirebaseSyncSummary {
  syncedAt: number;
  counts: {
    appSettings: number;
    users: number;
    admins: number;
    jalur: number;
    events: number;
    rounds: number;
    matches: number;
    jalurPhotos: number;
    announcements: number;
    articles: number;
    suggestions: number;
    predictions: number;
    rewardRedemptions: number;
    auditLogs: number;
  };
  totalWritten: number;
}

export interface FirebaseHealthReport {
  portalSettingsExists: boolean;
  adminDocExists: boolean;
  firestoreCounts: {
    users: number;
    admins: number;
    jalur: number;
    jalurPhotos: number;
    events: number;
    rounds: number;
    matches: number;
    announcements: number;
    articles: number;
    suggestions: number;
    predictions: number;
    rewardRedemptions: number;
    auditLogs: number;
    appSettings: number;
  };
  totalFirestoreDocs: number;
  needsSync: boolean;
  reason: string | null;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
let autoSyncAttemptedUid: string | null = null;
let activeSyncPromise: Promise<FirebaseSyncSummary> | null = null;

function sanitizeDocId(raw: string | undefined | null, fallback = 'system_seed'): string {
  const cleaned = String(raw || '').trim().slice(0, 128);
  if (cleaned && VALID_ID_REGEX.test(cleaned)) return cleaned;
  const normalized = cleaned.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return normalized || fallback;
}

function toTimestamp(ms: number | null | undefined, fallbackMs = Date.now()): Timestamp {
  const safe = typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? Math.round(ms) : fallbackMs;
  return Timestamp.fromMillis(safe);
}

function ensureMinLen(val: string | undefined | null, minLen: number, maxLen: number, fallback: string): string {
  const cleaned = sanitizeString(val || '', maxLen);
  if (cleaned.length >= minLen) return cleaned;
  return fallback.slice(0, maxLen);
}

interface BatchWriteOp {
  ref: DocumentReference;
  data: Record<string, unknown>;
  mode: 'set' | 'update';
}

async function commitBatchOps(ops: BatchWriteOp[], chunkSize = 350): Promise<void> {
  if (ops.length === 0) return;
  for (let i = 0; i < ops.length; i += chunkSize) {
    const chunk = ops.slice(i, i + chunkSize);
    const batch: WriteBatch = writeBatch(db);
    let chunkWriteUnits = 0;
    for (const op of chunk) {
      chunkWriteUnits += estimateWriteUnits(op.data);
      if (op.mode === 'update') {
        batch.update(op.ref, op.data);
      } else {
        batch.set(op.ref, op.data);
      }
    }
    await batch.commit();
    trackFirestoreWriteUnits(chunkWriteUnits);
  }
}

async function loadExistingDocsMeta(
  collectionName: string,
  scanLimit = 600
): Promise<Map<string, Record<string, unknown>>> {
  const map = new Map<string, Record<string, unknown>>();
  try {
    const snap = await getDocs(query(collection(db, collectionName), limit(scanLimit)));
    trackFirestoreReadUnits(Math.max(1, snap.size));
    for (const d of snap.docs) {
      map.set(d.id, d.data() as Record<string, unknown>);
    }
  } catch {
    // If scan fails (e.g. empty/rules before portal setting exists), treat as empty map
  }
  return map;
}

export async function fetchFirebaseExportFromServer(): Promise<FirebaseExportPayload> {
  return sqlApiRequestRaw<FirebaseExportPayload>('GET', '/api/admin/firebase-export');
}

export async function checkFirebaseSyncHealth(expectedCounts?: {
  jalur?: number;
  events?: number;
  matches?: number;
  users?: number;
}): Promise<FirebaseHealthReport> {
  const curUser = auth.currentUser;
  const uid = curUser?.uid;

  const [
    portalSnap,
    adminSnap,
    usersCountSnap,
    adminsCountSnap,
    jalurCountSnap,
    photosCountSnap,
    eventsCountSnap,
    roundsCountSnap,
    matchesCountSnap,
    annCountSnap,
    articlesCountSnap,
    suggCountSnap,
    predCountSnap,
    redempCountSnap,
    logsCountSnap,
    settingsCountSnap,
  ] = await Promise.all([
    getDoc(doc(db, 'app_settings', 'portal')).catch(() => null),
    uid ? getDoc(doc(db, 'admins', uid)).catch(() => null) : Promise.resolve(null),
    getCountFromServer(collection(db, 'users')).catch(() => null),
    getCountFromServer(collection(db, 'admins')).catch(() => null),
    getCountFromServer(collection(db, 'jalur')).catch(() => null),
    getCountFromServer(collection(db, 'jalur_photos')).catch(() => null),
    getCountFromServer(collection(db, 'events')).catch(() => null),
    getCountFromServer(collection(db, 'rounds')).catch(() => null),
    getCountFromServer(collection(db, 'matches')).catch(() => null),
    getCountFromServer(collection(db, 'announcements')).catch(() => null),
    getCountFromServer(collection(db, 'articles')).catch(() => null),
    getCountFromServer(collection(db, 'suggestions')).catch(() => null),
    getCountFromServer(collection(db, 'predictions')).catch(() => null),
    getCountFromServer(collection(db, 'reward_redemptions')).catch(() => null),
    getCountFromServer(collection(db, 'audit_logs')).catch(() => null),
    getCountFromServer(collection(db, 'app_settings')).catch(() => null),
  ]);

  const portalSettingsExists = Boolean(portalSnap?.exists());
  const adminDocExists = Boolean(adminSnap?.exists());
  trackFirestoreReadUnits(16);

  const firestoreCounts = {
    users: usersCountSnap?.data().count ?? 0,
    admins: adminsCountSnap?.data().count ?? 0,
    jalur: jalurCountSnap?.data().count ?? 0,
    jalurPhotos: photosCountSnap?.data().count ?? 0,
    events: eventsCountSnap?.data().count ?? 0,
    rounds: roundsCountSnap?.data().count ?? 0,
    matches: matchesCountSnap?.data().count ?? 0,
    announcements: annCountSnap?.data().count ?? 0,
    articles: articlesCountSnap?.data().count ?? 0,
    suggestions: suggCountSnap?.data().count ?? 0,
    predictions: predCountSnap?.data().count ?? 0,
    rewardRedemptions: redempCountSnap?.data().count ?? 0,
    auditLogs: logsCountSnap?.data().count ?? 0,
    appSettings: settingsCountSnap?.data().count ?? 0,
  };
  const totalFirestoreDocs = Object.values(firestoreCounts).reduce((sum, n) => sum + n, 0);
  const roundsCount = firestoreCounts.rounds;

  let needsSync = false;
  let reason: string | null = null;

  if (!portalSettingsExists) {
    needsSync = true;
    reason = 'Dokumen pengaturan portal di Firebase terhapus atau belum tersedia.';
  } else if (uid && !adminDocExists) {
    needsSync = true;
    reason = 'Dokumen otorisasi admin di Firebase belum tersinkron.';
  } else if (
    (expectedCounts?.jalur && firestoreCounts.jalur < expectedCounts.jalur) ||
    (expectedCounts?.events && firestoreCounts.events < expectedCounts.events) ||
    (expectedCounts?.matches && firestoreCounts.matches < expectedCounts.matches) ||
    (expectedCounts?.users && firestoreCounts.users < expectedCounts.users) ||
    (firestoreCounts.events > 0 && roundsCount === 0)
  ) {
    needsSync = true;
    reason = 'Sebagian data di Firebase lebih sedikit dari database utama atau putaran terhapus.';
  } else if (firestoreCounts.jalur === 0 && firestoreCounts.events === 0) {
    needsSync = true;
    reason = 'Koleksi data utama di Firebase masih kosong.';
  }

  return {
    portalSettingsExists,
    adminDocExists,
    firestoreCounts,
    totalFirestoreDocs,
    needsSync,
    reason,
  };
}

export async function syncAllDataToFirebase(
  onProgress?: (stage: string) => void
): Promise<FirebaseSyncSummary> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  const runSync = async (): Promise<FirebaseSyncSummary> => {
    if (isStaticDeployment()) {
      throw new Error('Sinkronisasi penuh hanya berjalan saat terhubung ke server database utama.');
    }
    onProgress?.('Mengambil seluruh data dari database server...');
    const exported = await fetchFirebaseExportFromServer();
    return syncExportPayloadToFirestore(exported, onProgress);
  };

  activeSyncPromise = runSync().finally(() => {
    activeSyncPromise = null;
  });

  return activeSyncPromise;
}

export async function syncExportPayloadToFirestore(
  exported: FirebaseExportPayload,
  onProgress?: (stage: string) => void
): Promise<FirebaseSyncSummary> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) {
    throw new Error('Login Administrator Firebase terverifikasi diperlukan untuk sinkronisasi.');
  }

  onProgress?.('Memeriksa otorisasi Administrator di Firebase...');
  const adminRef = doc(db, 'admins', fbUser.uid);
  const adminSnap = await getDoc(adminRef).catch(() => null);
  trackFirestoreReadUnits(1);
  if (!adminSnap?.exists()) {
    const batch = writeBatch(db);
    batch.set(adminRef, {
      uid: fbUser.uid,
      email: (fbUser.email || BOOTSTRAPPED_ADMIN_EMAIL).trim().toLowerCase(),
      grantedBy: fbUser.uid,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    trackFirestoreWriteUnits(1);
  }

  onProgress?.('Menyinkronkan pengaturan portal, tampilan, & sponsor...');
    const settingsEntries: Array<{
      key: 'landing' | 'watermark' | 'sponsor' | 'theme' | 'portal';
      payload: Record<string, unknown>;
    }> = [
      { key: 'portal', payload: stripUpdatedAt(exported.appSettings.portal) },
      { key: 'landing', payload: stripUpdatedAt(exported.appSettings.landing) },
      { key: 'watermark', payload: stripUpdatedAt(exported.appSettings.watermark) },
      { key: 'sponsor', payload: stripUpdatedAt(exported.appSettings.sponsor) },
      { key: 'theme', payload: stripUpdatedAt(exported.appSettings.theme) },
    ];
    await commitBatchOps(
      settingsEntries.map((item) => ({
        ref: doc(db, 'app_settings', item.key),
        mode: 'set',
        data: {
          settingKey: item.key,
          payload: item.payload,
          updatedAt: serverTimestamp(),
        },
      }))
    );

    onProgress?.('Menyinkronkan akun pengguna & hak admin...');
    const [existingUsers, existingAdmins] = await Promise.all([
      loadExistingDocsMeta('users', 400),
      loadExistingDocsMeta('admins', 100),
    ]);

    const userOps: BatchWriteOp[] = [];
    const adminOps: BatchWriteOp[] = [];

    for (const u of exported.users) {
      const uid = sanitizeDocId(u.uid, '');
      if (!uid) continue;
      const isBoot = u.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
      const role = isBoot ? 'admin' : u.role === 'admin' ? 'admin' : 'user';
      const status = isBoot ? 'active' : u.status === 'suspended' ? 'suspended' : 'active';
      const approvalStatus = isBoot
        ? 'approved'
        : u.approvalStatus === 'approved' || u.approvalStatus === 'rejected'
        ? u.approvalStatus
        : 'pending';

      const prev = existingUsers.get(uid);
      if (prev) {
        userOps.push({
          ref: doc(db, 'users', uid),
          mode: 'update',
          data: {
            displayName: ensureMinLen(u.displayName, 1, SCHEMA_LIMITS.DISPLAY_NAME_MAX, 'Pengguna'),
            photoURL: sanitizeString(u.photoURL || '', SCHEMA_LIMITS.IMAGE_URL_MAX),
            department: sanitizeString(u.department || '', SCHEMA_LIMITS.DEPARTMENT_MAX),
            phone: sanitizeString(u.phone || '', SCHEMA_LIMITS.PHONE_MAX),
            role,
            status,
            approvalStatus,
            points: Math.max(0, Math.min(10000000, Math.round(Number(u.points) || 0))),
            badges: Array.isArray(u.badges) ? u.badges.slice(0, 50) : [],
            updatedAt: serverTimestamp(),
          },
        });
      } else {
        userOps.push({
          ref: doc(db, 'users', uid),
          mode: 'set',
          data: {
            uid,
            displayName: ensureMinLen(u.displayName, 1, SCHEMA_LIMITS.DISPLAY_NAME_MAX, 'Pengguna'),
            email: ensureMinLen(u.email, 3, SCHEMA_LIMITS.EMAIL_MAX, `${uid}@example.com`),
            photoURL: sanitizeString(u.photoURL || '', SCHEMA_LIMITS.IMAGE_URL_MAX),
            department: sanitizeString(u.department || '', SCHEMA_LIMITS.DEPARTMENT_MAX),
            phone: sanitizeString(u.phone || '', SCHEMA_LIMITS.PHONE_MAX),
            role,
            status,
            approvalStatus,
            points: Math.max(0, Math.min(10000000, Math.round(Number(u.points) || 0))),
            badges: Array.isArray(u.badges) ? u.badges.slice(0, 50) : [],
            createdAt: toTimestamp(u.createdAt),
            updatedAt: serverTimestamp(),
          },
        });
      }

      if (role === 'admin' && !existingAdmins.has(uid)) {
        adminOps.push({
          ref: doc(db, 'admins', uid),
          mode: 'set',
          data: {
            uid,
            email: ensureMinLen(u.email.toLowerCase(), 3, SCHEMA_LIMITS.EMAIL_MAX, BOOTSTRAPPED_ADMIN_EMAIL),
            grantedBy: fbUser.uid,
            createdAt: serverTimestamp(),
          },
        });
      }
    }
    await commitBatchOps(adminOps);
    await commitBatchOps(userOps);

    onProgress?.('Menyinkronkan master data jalur & iven...');
    const [existingJalur, existingEvents] = await Promise.all([
      loadExistingDocsMeta('jalur', 400),
      loadExistingDocsMeta('events', 200),
    ]);

    const syncedJalurIds = new Set<string>(existingJalur.keys());
    const jalurOps: BatchWriteOp[] = [];
    for (const j of exported.jalur) {
      const id = sanitizeDocId(j.id, '');
      if (!id) continue;
      syncedJalurIds.add(id);
      const prev = existingJalur.get(id);
      const common = {
        namaJalur: ensureMinLen(j.namaJalur, 2, SCHEMA_LIMITS.JALUR_NAME_MAX, 'Jalur Pacu'),
        desaAsal: ensureMinLen(j.desaAsal, 2, SCHEMA_LIMITS.DESA_MAX, 'Desa'),
        kecamatanAsal: ensureMinLen(j.kecamatanAsal, 2, SCHEMA_LIMITS.KECAMATAN_MAX, 'Kecamatan'),
        kabupatenAsal: ensureMinLen(j.kabupatenAsal, 2, SCHEMA_LIMITS.KABUPATEN_MAX, 'Kuantan Singingi'),
        alamatSingkat: sanitizeString(j.alamatSingkat || '', SCHEMA_LIMITS.ALAMAT_SINGKAT_MAX),
        fotoUrl: sanitizeString(j.fotoUrl || '', SCHEMA_LIMITS.IMAGE_URL_MAX),
        daftarTukang: Array.isArray(j.daftarTukang) ? j.daftarTukang.slice(0, 120) : [],
        totalPoints: Math.max(0, Math.min(10000000, Math.round(Number(j.totalPoints) || 0))),
        totalWins: Math.max(0, Math.min(100000, Math.round(Number(j.totalWins) || 0))),
        totalEvents: Math.max(0, Math.min(100000, Math.round(Number(j.totalEvents) || 0))),
        updatedAt: serverTimestamp(),
      };
      if (prev) {
        jalurOps.push({ ref: doc(db, 'jalur', id), mode: 'update', data: common });
      } else {
        jalurOps.push({
          ref: doc(db, 'jalur', id),
          mode: 'set',
          data: {
            ...common,
            createdBy: sanitizeDocId(j.createdBy, fbUser.uid),
            createdAt: toTimestamp(j.createdAt),
          },
        });
      }
    }
    await commitBatchOps(jalurOps);

    const syncedEventIds = new Set<string>(existingEvents.keys());
    const eventOps: BatchWriteOp[] = [];
    for (const ev of exported.events) {
      const id = sanitizeDocId(ev.id, '');
      if (!id) continue;
      syncedEventIds.add(id);
      const prev = existingEvents.get(id);
      const common = {
        namaIven: ensureMinLen(ev.namaIven, 3, SCHEMA_LIMITS.EVENT_NAME_MAX, 'Iven Pacu Jalur'),
        lokasi: ensureMinLen(ev.lokasi, 2, SCHEMA_LIMITS.LOKASI_MAX, 'Kuantan Singingi'),
        tanggalMulai: ensureMinLen(ev.tanggalMulai, 4, SCHEMA_LIMITS.DATE_MAX, '2025-08-01'),
        tanggalSelesai: sanitizeString(ev.tanggalSelesai || ev.tanggalMulai || '', SCHEMA_LIMITS.DATE_MAX),
        fotoUrl: sanitizeString(ev.fotoUrl || '', SCHEMA_LIMITS.IMAGE_URL_MAX),
        description: sanitizeString(ev.description || '', SCHEMA_LIMITS.EVENT_DESC_MAX),
        estimatedJalurCount: Math.max(0, Math.min(500, Math.round(Number(ev.estimatedJalurCount) || 0))),
        bookingSlots: Array.isArray(ev.bookingSlots) ? ev.bookingSlots.slice(0, 200) : [],
        eventGallery: Array.isArray(ev.eventGallery) ? ev.eventGallery.slice(0, 40) : [],
        champions: Array.isArray(ev.champions) ? ev.champions.slice(0, 40) : [],
        streamUrl: sanitizeString(ev.streamUrl || '', 1500),
        winPoints: Math.max(1, Math.min(10000, Math.round(Number(ev.winPoints) || 10))),
        status: ['Akan Datang', 'Berlangsung', 'Selesai'].includes(ev.status) ? ev.status : 'Akan Datang',
        currentRound: Math.max(1, Math.min(50, Math.round(Number(ev.currentRound) || 1))),
        participantIds: Array.isArray(ev.participantIds) ? ev.participantIds.slice(0, 256) : [],
        championJalurId: sanitizeString(ev.championJalurId || '', 128),
        championJalurName: sanitizeString(ev.championJalurName || '', 80),
        predictionsClosed: Boolean(ev.predictionsClosed),
        predictionsCloseAt:
          typeof ev.predictionsCloseAt === 'number' && Number.isFinite(ev.predictionsCloseAt) && ev.predictionsCloseAt > 0
            ? Math.round(ev.predictionsCloseAt)
            : null,
        updatedAt: serverTimestamp(),
      };
      if (prev) {
        eventOps.push({ ref: doc(db, 'events', id), mode: 'update', data: common });
      } else {
        eventOps.push({
          ref: doc(db, 'events', id),
          mode: 'set',
          data: {
            ...common,
            createdBy: sanitizeDocId(ev.createdBy, fbUser.uid),
            createdAt: toTimestamp(ev.createdAt),
          },
        });
      }
    }
    await commitBatchOps(eventOps);

    onProgress?.('Menyinkronkan putaran & bagan hilir pertandingan...');
    const existingRounds = await loadExistingDocsMeta('rounds', 400);
    const syncedRoundIds = new Set<string>(existingRounds.keys());
    const roundOps: BatchWriteOp[] = [];
    for (const rnd of exported.rounds) {
      const id = sanitizeDocId(rnd.id, '');
      const eventId = sanitizeDocId(rnd.eventId, '');
      if (!id || !eventId || !syncedEventIds.has(eventId)) continue;
      syncedRoundIds.add(id);
      const prev = existingRounds.get(id);
      const common = {
        dayNumber: Math.max(1, Math.min(30, Math.round(Number(rnd.dayNumber) || 1))),
        roundNumber: Math.max(1, Math.min(50, Math.round(Number(rnd.roundNumber) || 1))),
        roundName: ensureMinLen(rnd.roundName, 2, SCHEMA_LIMITS.ROUND_NAME_MAX, 'Putaran 1'),
        targetJalurCount: Math.max(0, Math.min(256, Math.round(Number(rnd.targetJalurCount) || 0))),
        updatedAt: serverTimestamp(),
      };
      if (prev) {
        roundOps.push({ ref: doc(db, 'rounds', id), mode: 'update', data: common });
      } else {
        roundOps.push({
          ref: doc(db, 'rounds', id),
          mode: 'set',
          data: {
            ...common,
            eventId,
            createdAt: toTimestamp(rnd.createdAt),
          },
        });
      }
    }
    await commitBatchOps(roundOps);

    const existingMatches = await loadExistingDocsMeta('matches', 800);
    const matchOps: BatchWriteOp[] = [];
    for (const m of exported.matches) {
      const id = sanitizeDocId(m.id, '');
      const eventId = sanitizeDocId(m.eventId, '');
      const roundId = sanitizeDocId(m.roundId, '');
      if (!id || !eventId || !roundId || !syncedEventIds.has(eventId) || !syncedRoundIds.has(roundId)) {
        continue;
      }
      const prev = existingMatches.get(id);
      const common = {
        roundNumber: Math.max(1, Math.min(50, Math.round(Number(m.roundNumber) || 1))),
        matchOrder: Math.max(1, Math.min(200, Math.round(Number(m.matchOrder) || 1))),
        jalurKiriId: sanitizeString(m.jalurKiriId || '', 128),
        jalurKiriName: sanitizeString(m.jalurKiriName || '', 80),
        jalurKiriAsal: sanitizeString(m.jalurKiriAsal || '', 200),
        jalurKananId: sanitizeString(m.jalurKananId || '', 128),
        jalurKananName: sanitizeString(m.jalurKananName || '', 80),
        jalurKananAsal: sanitizeString(m.jalurKananAsal || '', 200),
        isBay: Boolean(m.isBay),
        isRacing: Boolean(m.isRacing),
        matchType: [
          'regular',
          'final_segitiga',
          'perebutan_juara_2',
          'perebutan_juara_3_4',
          'perebutan_juara_3_4_cabut_undi',
        ].includes(m.matchType || '')
          ? m.matchType
          : 'regular',
        winnerSide: ['kiri', 'kanan', 'bay', 'none'].includes(m.winnerSide) ? m.winnerSide : 'none',
        winnerJalurId: sanitizeString(m.winnerJalurId || '', 128),
        winnerJalurName: sanitizeString(m.winnerJalurName || '', 80),
        keterangan: sanitizeString(m.keterangan || '', SCHEMA_LIMITS.MATCH_NOTE_MAX),
        updatedAt: serverTimestamp(),
      };
      if (prev) {
        matchOps.push({ ref: doc(db, 'matches', id), mode: 'update', data: common });
      } else {
        matchOps.push({
          ref: doc(db, 'matches', id),
          mode: 'set',
          data: {
            ...common,
            eventId,
            roundId,
            createdAt: toTimestamp(m.createdAt),
          },
        });
      }
    }
    await commitBatchOps(matchOps);

    onProgress?.('Menyinkronkan galeri, pengumuman, berita & aktivitas...');
    const [
      existingPhotos,
      existingAnn,
      existingArticles,
      existingSuggestions,
      existingPredictions,
      existingRedemptions,
      existingLogs,
    ] = await Promise.all([
      loadExistingDocsMeta('jalur_photos', 400),
      loadExistingDocsMeta('announcements', 200),
      loadExistingDocsMeta('articles', 200),
      loadExistingDocsMeta('suggestions', 300),
      loadExistingDocsMeta('predictions', 400),
      loadExistingDocsMeta('reward_redemptions', 300),
      loadExistingDocsMeta('audit_logs', 400),
    ]);

    const photoOps: BatchWriteOp[] = [];
    for (const p of exported.jalurPhotos) {
      const id = sanitizeDocId(p.id, '');
      const jalurId = sanitizeDocId(p.jalurId, '');
      if (!id || !jalurId || !syncedJalurIds.has(jalurId)) continue;
      if (!p.imageUrl || p.imageUrl.trim().length < 5) continue;
      const approvalStatus =
        p.approvalStatus === 'pending' || p.approvalStatus === 'rejected' ? p.approvalStatus : 'approved';
      const prev = existingPhotos.get(id);
      if (prev) {
        photoOps.push({
          ref: doc(db, 'jalur_photos', id),
          mode: 'update',
          data: {
            imageUrl: sanitizeString(p.imageUrl, SCHEMA_LIMITS.IMAGE_URL_MAX),
            caption: sanitizeString(p.caption || '', SCHEMA_LIMITS.CAPTION_MAX),
            uploadedByName: sanitizeString(p.uploadedByName || '', SCHEMA_LIMITS.DISPLAY_NAME_MAX),
            approvalStatus,
          },
        });
      } else {
        photoOps.push({
          ref: doc(db, 'jalur_photos', id),
          mode: 'set',
          data: {
            jalurId,
            imageUrl: sanitizeString(p.imageUrl, SCHEMA_LIMITS.IMAGE_URL_MAX),
            caption: sanitizeString(p.caption || '', SCHEMA_LIMITS.CAPTION_MAX),
            uploadedBy: sanitizeDocId(p.uploadedBy, fbUser.uid),
            uploadedByName: sanitizeString(p.uploadedByName || '', SCHEMA_LIMITS.DISPLAY_NAME_MAX),
            approvalStatus,
            createdAt: toTimestamp(p.createdAt),
          },
        });
      }
    }

    const annOps: BatchWriteOp[] = [];
    for (const a of exported.announcements) {
      const id = sanitizeDocId(a.id, '');
      if (!id) continue;
      const prev = existingAnn.get(id);
      const common = {
        title: ensureMinLen(a.title, 3, SCHEMA_LIMITS.ANNOUNCEMENT_TITLE_MAX, 'Pengumuman'),
        content: ensureMinLen(a.content, 5, SCHEMA_LIMITS.ANNOUNCEMENT_CONTENT_MAX, 'Informasi panitia.'),
        category: ['Umum', 'Keamanan', 'Pemeliharaan', 'Kebijakan'].includes(a.category) ? a.category : 'Umum',
        published: Boolean(a.published),
        updatedAt: serverTimestamp(),
      };
      if (prev) {
        annOps.push({ ref: doc(db, 'announcements', id), mode: 'update', data: common });
      } else {
        annOps.push({
          ref: doc(db, 'announcements', id),
          mode: 'set',
          data: {
            ...common,
            authorId: sanitizeDocId(a.authorId, fbUser.uid),
            authorName: ensureMinLen(a.authorName, 1, SCHEMA_LIMITS.DISPLAY_NAME_MAX, 'Panitia'),
            createdAt: toTimestamp(a.createdAt),
          },
        });
      }
    }

    const articleOps: BatchWriteOp[] = [];
    for (const art of exported.articles) {
      const id = sanitizeDocId(art.id, '');
      if (!id) continue;
      const prev = existingArticles.get(id);
      const common = {
        title: ensureMinLen(art.title, 3, SCHEMA_LIMITS.ARTICLE_TITLE_MAX, 'Artikel Pacu Jalur'),
        category: ensureMinLen(art.category, SCHEMA_LIMITS.ARTICLE_CATEGORY_MIN, SCHEMA_LIMITS.ARTICLE_CATEGORY_MAX, 'Berita'),
        summary: sanitizeString(art.summary || '', SCHEMA_LIMITS.ARTICLE_SUMMARY_MAX),
        content: ensureMinLen(art.content, 10, SCHEMA_LIMITS.ARTICLE_CONTENT_MAX, 'Liputan resmi Pacu Jalur Kuantan Singingi.'),
        imageUrl: sanitizeString(art.imageUrl || '', SCHEMA_LIMITS.IMAGE_URL_MAX),
        published: Boolean(art.published),
        updatedAt: serverTimestamp(),
      };
      if (prev) {
        articleOps.push({ ref: doc(db, 'articles', id), mode: 'update', data: common });
      } else {
        articleOps.push({
          ref: doc(db, 'articles', id),
          mode: 'set',
          data: {
            ...common,
            authorId: sanitizeDocId(art.authorId, fbUser.uid),
            authorName: ensureMinLen(art.authorName, 1, SCHEMA_LIMITS.DISPLAY_NAME_MAX, 'Redaksi Pacu'),
            createdAt: toTimestamp(art.createdAt),
          },
        });
      }
    }

    const suggOps: BatchWriteOp[] = [];
    for (const s of exported.suggestions) {
      const id = sanitizeDocId(s.id, '');
      if (!id) continue;
      const prev = existingSuggestions.get(id);
      const status = ['Baru', 'Dibaca', 'Selesai'].includes(s.status) ? s.status : 'Baru';
      if (prev) {
        suggOps.push({
          ref: doc(db, 'suggestions', id),
          mode: 'update',
          data: {
            status,
            subject: ensureMinLen(s.subject, 3, SCHEMA_LIMITS.SUGGESTION_SUBJECT_MAX, 'Saran'),
            message: ensureMinLen(s.message, 5, SCHEMA_LIMITS.SUGGESTION_MESSAGE_MAX, 'Masukan pengguna.'),
            updatedAt: serverTimestamp(),
          },
        });
      } else {
        suggOps.push({
          ref: doc(db, 'suggestions', id),
          mode: 'set',
          data: {
            userId: sanitizeDocId(s.userId, fbUser.uid),
            userName: ensureMinLen(s.userName, 1, SCHEMA_LIMITS.DISPLAY_NAME_MAX, 'Pengguna'),
            userEmail: sanitizeString(s.userEmail || '', SCHEMA_LIMITS.EMAIL_MAX),
            subject: ensureMinLen(s.subject, 3, SCHEMA_LIMITS.SUGGESTION_SUBJECT_MAX, 'Saran'),
            message: ensureMinLen(s.message, 5, SCHEMA_LIMITS.SUGGESTION_MESSAGE_MAX, 'Masukan pengguna.'),
            status,
            createdAt: toTimestamp(s.createdAt),
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    const predOps: BatchWriteOp[] = [];
    for (const p of exported.predictions) {
      const id = sanitizeDocId(p.id, '');
      if (!id) continue;
      const prev = existingPredictions.get(id);
      const status = ['pending', 'won', 'lost'].includes(p.status) ? p.status : 'pending';
      const pointsAwarded = Math.max(0, Math.min(1000, Math.round(Number(p.pointsAwarded) || 0)));
      if (prev) {
        predOps.push({
          ref: doc(db, 'predictions', id),
          mode: 'update',
          data: {
            predictedJalurId: sanitizeDocId(p.predictedJalurId, 'jalur'),
            predictedJalurName: ensureMinLen(p.predictedJalurName, 1, 80, 'Jalur'),
            status,
            pointsAwarded,
            updatedAt: serverTimestamp(),
          },
        });
      } else {
        predOps.push({
          ref: doc(db, 'predictions', id),
          mode: 'set',
          data: {
            userId: sanitizeDocId(p.userId, fbUser.uid),
            userName: ensureMinLen(p.userName, 1, SCHEMA_LIMITS.DISPLAY_NAME_MAX, 'Pengguna'),
            eventId: sanitizeDocId(p.eventId, 'event'),
            matchId: sanitizeDocId(p.matchId, 'match'),
            predictedJalurId: sanitizeDocId(p.predictedJalurId, 'jalur'),
            predictedJalurName: ensureMinLen(p.predictedJalurName, 1, 80, 'Jalur'),
            status,
            pointsAwarded,
            createdAt: toTimestamp(p.createdAt),
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    const redemptionOps: BatchWriteOp[] = [];
    for (const r of exported.rewardRedemptions) {
      const id = sanitizeDocId(r.id, '');
      if (!id) continue;
      if (existingRedemptions.has(id)) continue;
      redemptionOps.push({
        ref: doc(db, 'reward_redemptions', id),
        mode: 'set',
        data: {
          userId: sanitizeDocId(r.userId, fbUser.uid),
          userName: ensureMinLen(r.userName, 1, SCHEMA_LIMITS.DISPLAY_NAME_MAX, 'Pengguna'),
          rewardId: ensureMinLen(r.rewardId, 1, 80, 'reward'),
          rewardTitle: ensureMinLen(r.rewardTitle, 2, 120, 'Hadiah Komunitas'),
          costPoints: Math.max(1, Math.min(100000, Math.round(Number(r.costPoints) || 10))),
          status: ensureMinLen(r.status, 2, 40, 'Diproses Panitia'),
          createdAt: toTimestamp(r.createdAt),
        },
      });
    }

    const logOps: BatchWriteOp[] = [];
    for (const l of exported.auditLogs) {
      const id = sanitizeDocId(l.id, '');
      if (!id || existingLogs.has(id)) continue;
      logOps.push({
        ref: doc(db, 'audit_logs', id),
        mode: 'set',
        data: {
          actorId: sanitizeDocId(l.actorId, fbUser.uid),
          actorName: ensureMinLen(l.actorName, 1, SCHEMA_LIMITS.DISPLAY_NAME_MAX, 'Admin'),
          action: ensureMinLen(l.action, 1, SCHEMA_LIMITS.AUDIT_ACTION_MAX, 'Aksi Admin'),
          targetId: ensureMinLen(l.targetId, 1, 128, 'system'),
          targetLabel: ensureMinLen(l.targetLabel, 1, SCHEMA_LIMITS.AUDIT_TARGET_LABEL_MAX, 'Sistem'),
          details: ensureMinLen(l.details, 1, SCHEMA_LIMITS.AUDIT_DETAILS_MAX, '-'),
          createdAt: toTimestamp(l.createdAt),
        },
      });
    }

    await commitBatchOps([
      ...photoOps,
      ...annOps,
      ...articleOps,
      ...suggOps,
      ...predOps,
      ...redemptionOps,
      ...logOps,
    ]);

    const counts = {
      appSettings: settingsEntries.length,
      users: userOps.length,
      admins: adminOps.length,
      jalur: jalurOps.length,
      events: eventOps.length,
      rounds: roundOps.length,
      matches: matchOps.length,
      jalurPhotos: photoOps.length,
      announcements: annOps.length,
      articles: articleOps.length,
      suggestions: suggOps.length,
      predictions: predOps.length,
      rewardRedemptions: redemptionOps.length,
      auditLogs: logOps.length,
    };

  const totalWritten = Object.values(counts).reduce((sum, n) => sum + n, 0);
  return {
    syncedAt: Date.now(),
    counts,
    totalWritten,
  };
}

export async function autoSyncMissingFirebaseDataIfNeeded(): Promise<FirebaseSyncSummary | null> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || isStaticDeployment()) return null;
  if (autoSyncAttemptedUid === fbUser.uid) return null;
  autoSyncAttemptedUid = fbUser.uid;

  try {
    const health = await checkFirebaseSyncHealth();
    if (!health.needsSync) return null;
    return await syncAllDataToFirebase();
  } catch (err) {
    console.warn('Auto-sync Firebase dilewati:', formatReadableFirebaseError(err));
    return null;
  }
}

export function resetAutoSyncGuard(): void {
  autoSyncAttemptedUid = null;
}

let backgroundSyncTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Menjadwalkan sinkronisasi latar belakang ke Firebase setelah mutasi Admin di server utama,
 * agar jika ada perubahan dari panel Admin, Firebase ikut ter-update otomatis (termasuk memulihkan file terhapus).
 */
export function scheduleAdminBackgroundFirebaseSync(delayMs = 1200): void {
  if (typeof window === 'undefined' || isStaticDeployment()) return;
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;

  if (backgroundSyncTimer) {
    clearTimeout(backgroundSyncTimer);
  }
  backgroundSyncTimer = setTimeout(() => {
    backgroundSyncTimer = null;
    if (!auth.currentUser?.emailVerified) return;
    void syncAllDataToFirebase().catch((err) => {
      console.warn('Background Firebase sync warning:', formatReadableFirebaseError(err));
    });
  }, delayMs);
}

function stripUpdatedAt(cfg: unknown): Record<string, unknown> {
  if (!cfg || typeof cfg !== 'object') return {};
  const copy = { ...(cfg as Record<string, unknown>) };
  delete copy.updatedAt;
  return copy;
}
