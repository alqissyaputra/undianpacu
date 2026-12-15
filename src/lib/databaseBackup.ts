import * as XLSX from 'xlsx';
import { firebaseConfigInfo } from './firebase';
import type { FirebaseExportPayload } from './firebaseSync';
import {
  DEFAULT_LANDING_CONFIG,
  DEFAULT_PDF_WATERMARK_CONFIG,
  DEFAULT_PORTAL_SETTINGS,
  DEFAULT_SPONSOR_CONFIG,
  DEFAULT_THEME_CONFIG,
} from '../types/models';

export const FIRESTORE_FREE_TIER_QUOTA = {
  freeStorageBytes: 1073741824, // 1 GiB Spark Free Tier
  dailyReads: 50000,
  dailyWrites: 40000,
  dailyRealtimeUpdates: 50000,
  maxDocBytes: 1048576,
  warningDocBytes: 180000,
} as const;

export function getFirebaseConsoleUrls() {
  const projectId = firebaseConfigInfo.projectId || '';
  const databaseId = firebaseConfigInfo.firestoreDatabaseId || '(default)';
  const base = `https://console.firebase.google.com/project/${encodeURIComponent(
    projectId
  )}/firestore/databases/${encodeURIComponent(databaseId)}`;
  return {
    projectId,
    databaseId,
    dataUrl: `${base}/data`,
    usageUrl: `${base}/usage`,
    upgradeUrl: `${base}/data?openUpgradeDialog=true`,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export type BackupScope = 'all' | 'jalur' | 'events' | 'media' | 'settings';
export type CsvBackupTable =
  | 'jalur'
  | 'events'
  | 'matches'
  | 'users'
  | 'articles'
  | 'announcements'
  | 'suggestions'
  | 'predictions';

function makeTimestampSlug(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(
    d.getHours()
  )}${pad(d.getMinutes())}`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportBackupJson(
  payload: FirebaseExportPayload,
  scope: BackupScope = 'all'
): { filename: string; bytes: number } {
  const stamp = makeTimestampSlug();
  const baseMeta = {
    app: 'Undian Pacu',
    exportedAt: new Date().toISOString(),
    projectId: firebaseConfigInfo.projectId || '',
    firestoreDatabaseId: firebaseConfigInfo.firestoreDatabaseId || '',
    scope,
    version: payload.version,
  };

  let body: Record<string, unknown>;
  let suffix = 'lengkap';
  if (scope === 'jalur') {
    suffix = 'jalur-galeri';
    body = {
      ...baseMeta,
      jalur: payload.jalur,
      jalurPhotos: payload.jalurPhotos,
    };
  } else if (scope === 'events') {
    suffix = 'iven-undian';
    body = {
      ...baseMeta,
      events: payload.events,
      rounds: payload.rounds,
      matches: payload.matches,
      predictions: payload.predictions,
    };
  } else if (scope === 'media') {
    suffix = 'media-saran';
    body = {
      ...baseMeta,
      articles: payload.articles,
      announcements: payload.announcements,
      suggestions: payload.suggestions,
    };
  } else if (scope === 'settings') {
    suffix = 'pengaturan-portal';
    body = {
      ...baseMeta,
      appSettings: payload.appSettings,
    };
  } else {
    body = {
      ...baseMeta,
      ...payload,
    };
  }

  const text = JSON.stringify(body, null, 2);
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const filename = `backup-undian-pacu-${suffix}-${stamp}.json`;
  triggerBlobDownload(blob, filename);
  return { filename, bytes: blob.size };
}

export function exportBackupExcel(payload: FirebaseExportPayload): { filename: string } {
  const wb = XLSX.utils.book_new();
  const stamp = makeTimestampSlug();

  const summaryRows = [
    { Koleksi: 'Jalur & Tukang', Jumlah: payload.jalur.length },
    { Koleksi: 'Galeri Foto Jalur', Jumlah: payload.jalurPhotos.length },
    { Koleksi: 'Iven Pacu Jalur', Jumlah: payload.events.length },
    { Koleksi: 'Putaran Undian', Jumlah: payload.rounds.length },
    { Koleksi: 'Hilir Pertandingan', Jumlah: payload.matches.length },
    { Koleksi: 'Pengguna Terdaftar', Jumlah: payload.users.length },
    { Koleksi: 'Artikel Media', Jumlah: payload.articles.length },
    { Koleksi: 'Pengumuman Panitia', Jumlah: payload.announcements.length },
    { Koleksi: 'Saran Pengguna', Jumlah: payload.suggestions.length },
    { Koleksi: 'Prediksi Komunitas', Jumlah: payload.predictions.length },
    { Koleksi: 'Penukaran Reward', Jumlah: payload.rewardRedemptions.length },
    { Koleksi: 'Log Aktivitas', Jumlah: payload.auditLogs.length },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Ringkasan_DB');

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      payload.jalur.map((j) => ({
        ID: j.id,
        Nama_Jalur: j.namaJalur,
        Desa: j.desaAsal,
        Kecamatan: j.kecamatanAsal,
        Kabupaten: j.kabupatenAsal,
        Alamat_Singkat: j.alamatSingkat || '',
        Total_Poin: j.totalPoints,
        Total_Menang: j.totalWins,
        Total_Iven: j.totalEvents,
        Daftar_Tukang: (j.daftarTukang || []).map((t) => `${t.nama} (${t.peran})`).join('; '),
      }))
    ),
    'Jalur'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      payload.events.map((e) => ({
        ID: e.id,
        Nama_Iven: e.namaIven,
        Lokasi: e.lokasi,
        Tanggal_Mulai: e.tanggalMulai,
        Tanggal_Selesai: e.tanggalSelesai || e.tanggalMulai,
        Status: e.status,
        Poin_Menang: e.winPoints,
        Perkiraan_Jalur: e.estimatedJalurCount,
        Peserta_Terdaftar: (e.participantIds || []).length,
        Juara_Utama: e.championJalurName || '',
      }))
    ),
    'Iven'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      payload.rounds.map((r) => ({
        ID: r.id,
        Event_ID: r.eventId,
        Hari_Ke: r.dayNumber,
        Putaran_Ke: r.roundNumber,
        Nama_Putaran: r.roundName,
        Target_Jalur: r.targetJalurCount || 0,
      }))
    ),
    'Putaran'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      payload.matches.map((m) => ({
        ID: m.id,
        Event_ID: m.eventId,
        Putaran_Ke: m.roundNumber,
        Hilir_Ke: m.matchOrder,
        Tipe: m.matchType,
        Jalan_Kiri: m.jalurKiriName,
        Asal_Kiri: m.jalurKiriAsal,
        Jalan_Kanan: m.jalurKananName,
        Asal_Kanan: m.jalurKananAsal,
        Bay: m.isBay ? 'Ya' : 'Tidak',
        Sedang_Berpacu: m.isRacing ? 'Ya' : 'Tidak',
        Pemenang_Sisi: m.winnerSide,
        Pemenang_Jalur: m.winnerJalurName,
        Keterangan: m.keterangan || '',
      }))
    ),
    'Hilir'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      payload.users.map((u) => ({
        UID: u.uid,
        Nama: u.displayName,
        Email: u.email,
        Daerah_Instansi: u.department,
        No_HP: u.phone,
        Peran: u.role,
        Status: u.status,
        ACC: u.approvalStatus,
        Poin: u.points,
      }))
    ),
    'Pengguna'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      payload.articles.map((a) => ({
        ID: a.id,
        Judul: a.title,
        Kategori: a.category,
        Ringkasan: a.summary,
        Penulis: a.authorName,
        Status: a.published ? 'Tayang' : 'Draf',
      }))
    ),
    'Artikel_Media'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      payload.announcements.map((a) => ({
        ID: a.id,
        Judul: a.title,
        Kategori: a.category,
        Isi: a.content,
        Penulis: a.authorName,
        Status: a.published ? 'Tayang' : 'Draf',
      }))
    ),
    'Pengumuman'
  );

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      payload.suggestions.map((s) => ({
        ID: s.id,
        Pengirim: s.userName,
        Email: s.userEmail,
        Subjek: s.subject,
        Pesan: s.message,
        Status: s.status,
      }))
    ),
    'Saran_Masuk'
  );

  const filename = `backup-undian-pacu-${stamp}.xlsx`;
  XLSX.writeFile(wb, filename);
  return { filename };
}

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportBackupCsv(
  payload: FirebaseExportPayload,
  table: CsvBackupTable
): { filename: string; rowCount: number } {
  const stamp = makeTimestampSlug();
  let rows: Array<Record<string, unknown>> = [];

  if (table === 'jalur') {
    rows = payload.jalur.map((j) => ({
      id: j.id,
      namaJalur: j.namaJalur,
      desaAsal: j.desaAsal,
      kecamatanAsal: j.kecamatanAsal,
      kabupatenAsal: j.kabupatenAsal,
      alamatSingkat: j.alamatSingkat || '',
      totalPoints: j.totalPoints,
      totalWins: j.totalWins,
      totalEvents: j.totalEvents,
    }));
  } else if (table === 'events') {
    rows = payload.events.map((e) => ({
      id: e.id,
      namaIven: e.namaIven,
      lokasi: e.lokasi,
      tanggalMulai: e.tanggalMulai,
      tanggalSelesai: e.tanggalSelesai || e.tanggalMulai,
      status: e.status,
      winPoints: e.winPoints,
      estimatedJalurCount: e.estimatedJalurCount,
      championJalurName: e.championJalurName || '',
    }));
  } else if (table === 'matches') {
    rows = payload.matches.map((m) => ({
      id: m.id,
      eventId: m.eventId,
      roundNumber: m.roundNumber,
      matchOrder: m.matchOrder,
      matchType: m.matchType,
      jalurKiriName: m.jalurKiriName,
      jalurKiriAsal: m.jalurKiriAsal,
      jalurKananName: m.jalurKananName,
      jalurKananAsal: m.jalurKananAsal,
      winnerSide: m.winnerSide,
      winnerJalurName: m.winnerJalurName,
      keterangan: m.keterangan || '',
    }));
  } else if (table === 'users') {
    rows = payload.users.map((u) => ({
      uid: u.uid,
      displayName: u.displayName,
      email: u.email,
      department: u.department,
      phone: u.phone,
      role: u.role,
      status: u.status,
      approvalStatus: u.approvalStatus,
      points: u.points,
    }));
  } else if (table === 'articles') {
    rows = payload.articles.map((a) => ({
      id: a.id,
      title: a.title,
      category: a.category,
      summary: a.summary,
      authorName: a.authorName,
      published: a.published,
    }));
  } else if (table === 'announcements') {
    rows = payload.announcements.map((a) => ({
      id: a.id,
      title: a.title,
      category: a.category,
      content: a.content,
      authorName: a.authorName,
      published: a.published,
    }));
  } else if (table === 'suggestions') {
    rows = payload.suggestions.map((s) => ({
      id: s.id,
      userName: s.userName,
      userEmail: s.userEmail,
      subject: s.subject,
      message: s.message,
      status: s.status,
    }));
  } else {
    rows = payload.predictions.map((p) => ({
      id: p.id,
      userName: p.userName,
      eventId: p.eventId,
      matchId: p.matchId,
      predictedJalurName: p.predictedJalurName,
      status: p.status,
      pointsAwarded: p.pointsAwarded,
    }));
  }

  const headers = rows.length > 0 ? Object.keys(rows[0]) : ['empty'];
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => headers.map((h) => escapeCsvCell(r[h])).join(',')),
  ];
  const blob = new Blob([`\uFEFF${csvLines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8',
  });
  const filename = `backup-${table}-${stamp}.csv`;
  triggerBlobDownload(blob, filename);
  return { filename, rowCount: rows.length };
}

export interface BackupPreviewInfo {
  exportedAt: string | null;
  scope: string;
  fileBytes: number;
  counts: {
    appSettings: number;
    users: number;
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
  };
  totalRecords: number;
  payload: FirebaseExportPayload;
}

export function inspectJsonBackupText(rawText: string): BackupPreviewInfo {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('File bukan format JSON yang valid.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Struktur root JSON harus berupa objek backup.');
  }
  const envelope = parsed as Record<string, unknown>;
  const root =
    envelope.data && typeof envelope.data === 'object' && !Array.isArray(envelope.data)
      ? (envelope.data as Record<string, unknown>)
      : envelope;

  const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const appSettingsObj =
    root.appSettings && typeof root.appSettings === 'object'
      ? (root.appSettings as Record<string, unknown>)
      : {};

  const appSettingsCount = ['landing', 'watermark', 'sponsor', 'theme', 'portal'].filter(
    (k) => appSettingsObj[k] && typeof appSettingsObj[k] === 'object'
  ).length;

  const normalizedPayload: FirebaseExportPayload = {
    version: typeof root.version === 'number' ? root.version : 1,
    users: arr(root.users),
    jalur: arr(root.jalur),
    jalurPhotos: arr(root.jalurPhotos),
    events: arr(root.events),
    rounds: arr(root.rounds),
    matches: arr(root.matches),
    announcements: arr(root.announcements),
    suggestions: arr(root.suggestions),
    articles: arr(root.articles),
    predictions: arr(root.predictions),
    rewardRedemptions: arr(root.rewardRedemptions),
    auditLogs: arr(root.auditLogs),
    appSettings: {
      landing: (appSettingsObj.landing as FirebaseExportPayload['appSettings']['landing']) || DEFAULT_LANDING_CONFIG,
      watermark:
        (appSettingsObj.watermark as FirebaseExportPayload['appSettings']['watermark']) ||
        DEFAULT_PDF_WATERMARK_CONFIG,
      sponsor: (appSettingsObj.sponsor as FirebaseExportPayload['appSettings']['sponsor']) || DEFAULT_SPONSOR_CONFIG,
      theme: (appSettingsObj.theme as FirebaseExportPayload['appSettings']['theme']) || DEFAULT_THEME_CONFIG,
      portal: (appSettingsObj.portal as FirebaseExportPayload['appSettings']['portal']) || DEFAULT_PORTAL_SETTINGS,
    },
  };

  const counts = {
    appSettings: appSettingsCount,
    users: normalizedPayload.users.length,
    jalur: normalizedPayload.jalur.length,
    jalurPhotos: normalizedPayload.jalurPhotos.length,
    events: normalizedPayload.events.length,
    rounds: normalizedPayload.rounds.length,
    matches: normalizedPayload.matches.length,
    announcements: normalizedPayload.announcements.length,
    articles: normalizedPayload.articles.length,
    suggestions: normalizedPayload.suggestions.length,
    predictions: normalizedPayload.predictions.length,
    rewardRedemptions: normalizedPayload.rewardRedemptions.length,
  };

  const totalRecords = Object.values(counts).reduce((sum, n) => sum + n, 0);
  if (totalRecords === 0) {
    throw new Error('File JSON tidak berisi catatan data Undian Pacu untuk dipulihkan.');
  }

  return {
    exportedAt: typeof envelope.exportedAt === 'string' ? envelope.exportedAt : null,
    scope: typeof envelope.scope === 'string' ? envelope.scope : 'all',
    fileBytes: new Blob([rawText]).size,
    counts,
    totalRecords,
    payload: normalizedPayload,
  };
}

function sqlText(val: unknown): string {
  const s = String(val ?? '').replace(/\0/g, '');
  return `'${s.replace(/'/g, "''")}'`;
}

function sqlNullableBigint(val: number | null | undefined): string {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return String(Math.round(val));
  }
  return 'NULL';
}

function sqlBigint(val: number | null | undefined, fallback = Date.now()): string {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return String(Math.round(val));
  }
  return String(Math.round(fallback));
}

function sqlInt(val: number | null | undefined, fallback = 0): string {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return String(Math.round(val));
  }
  return String(fallback);
}

function sqlBool(val: unknown): string {
  return val ? 'TRUE' : 'FALSE';
}

function sqlJsonb(val: unknown): string {
  const raw = JSON.stringify(val ?? null);
  return `${sqlText(raw)}::jsonb`;
}

export function exportHostingerSqlDump(payload: FirebaseExportPayload): {
  filename: string;
  bytes: number;
  totalStatements: number;
} {
  const now = Date.now();
  const stamp = makeTimestampSlug();
  const lines: string[] = [
    '-- ============================================================================',
    '-- Undian Pacu - Dump Migrasi PostgreSQL untuk Hostinger',
    `-- Diekspor pada: ${new Date().toISOString()}`,
    '-- Catatan: Aman dijalankan berulang kali (idempotent ON CONFLICT DO UPDATE).',
    '-- ============================================================================',
    '',
    'BEGIN;',
    '',
  ];

  let statements = 0;

  // 1. app_settings
  const settingsEntries: Array<[string, unknown]> = [
    ['landing', payload.appSettings.landing || DEFAULT_LANDING_CONFIG],
    ['watermark', payload.appSettings.watermark || DEFAULT_PDF_WATERMARK_CONFIG],
    ['sponsor', payload.appSettings.sponsor || DEFAULT_SPONSOR_CONFIG],
    ['theme', payload.appSettings.theme || DEFAULT_THEME_CONFIG],
    ['portal', payload.appSettings.portal || DEFAULT_PORTAL_SETTINGS],
  ];
  for (const [key, value] of settingsEntries) {
    lines.push(
      `INSERT INTO app_settings (setting_key, payload, version, updated_at) VALUES (${sqlText(key)}, ${sqlJsonb(value)}, ${sqlInt(payload.version, 1)}, ${sqlBigint(now)}) ON CONFLICT (setting_key) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at;`
    );
    statements += 1;
  }
  lines.push('');

  // 2. users
  for (const u of payload.users) {
    lines.push(
      `INSERT INTO users (uid, display_name, email, photo_url, department, phone, role, status, approval_status, points, badges, password_hash, password_reset_requested_at, created_at, updated_at) VALUES (${sqlText(u.uid)}, ${sqlText(u.displayName)}, ${sqlText(u.email)}, ${sqlText(u.photoURL || '')}, ${sqlText(u.department || '')}, ${sqlText(u.phone || '')}, ${sqlText(u.role)}, ${sqlText(u.status)}, ${sqlText(u.approvalStatus)}, ${sqlInt(u.points, 0)}, ${sqlJsonb(u.badges || [])}, '', ${sqlNullableBigint(u.passwordResetRequestedAt)}, ${sqlBigint(u.createdAt, now)}, ${sqlBigint(u.updatedAt, now)}) ON CONFLICT (uid) DO UPDATE SET display_name = EXCLUDED.display_name, email = EXCLUDED.email, photo_url = EXCLUDED.photo_url, department = EXCLUDED.department, phone = EXCLUDED.phone, role = EXCLUDED.role, status = EXCLUDED.status, approval_status = EXCLUDED.approval_status, points = EXCLUDED.points, badges = EXCLUDED.badges, updated_at = EXCLUDED.updated_at;`
    );
    statements += 1;
  }
  if (payload.users.length > 0) lines.push('');

  // 3. jalur
  for (const j of payload.jalur) {
    lines.push(
      `INSERT INTO jalur (id, nama_jalur, desa_asal, kecamatan_asal, kabupaten_asal, alamat_singkat, foto_url, daftar_tukang, total_points, total_wins, total_events, created_by, created_at, updated_at) VALUES (${sqlText(j.id)}, ${sqlText(j.namaJalur)}, ${sqlText(j.desaAsal)}, ${sqlText(j.kecamatanAsal)}, ${sqlText(j.kabupatenAsal || '')}, ${sqlText(j.alamatSingkat || '')}, ${sqlText(j.fotoUrl || '')}, ${sqlJsonb(j.daftarTukang || [])}, ${sqlInt(j.totalPoints, 0)}, ${sqlInt(j.totalWins, 0)}, ${sqlInt(j.totalEvents, 0)}, ${sqlText(j.createdBy || '')}, ${sqlBigint(j.createdAt, now)}, ${sqlBigint(j.updatedAt, now)}) ON CONFLICT (id) DO UPDATE SET nama_jalur = EXCLUDED.nama_jalur, desa_asal = EXCLUDED.desa_asal, kecamatan_asal = EXCLUDED.kecamatan_asal, kabupaten_asal = EXCLUDED.kabupaten_asal, alamat_singkat = EXCLUDED.alamat_singkat, foto_url = EXCLUDED.foto_url, daftar_tukang = EXCLUDED.daftar_tukang, total_points = EXCLUDED.total_points, total_wins = EXCLUDED.total_wins, total_events = EXCLUDED.total_events, updated_at = EXCLUDED.updated_at;`
    );
    statements += 1;
  }
  if (payload.jalur.length > 0) lines.push('');

  // 4. jalur_photos
  for (const p of payload.jalurPhotos) {
    lines.push(
      `INSERT INTO jalur_photos (id, jalur_id, image_url, caption, uploaded_by, uploaded_by_name, approval_status, created_at) VALUES (${sqlText(p.id)}, ${sqlText(p.jalurId)}, ${sqlText(p.imageUrl)}, ${sqlText(p.caption || '')}, ${sqlText(p.uploadedBy || '')}, ${sqlText(p.uploadedByName || '')}, ${sqlText(p.approvalStatus || 'approved')}, ${sqlBigint(p.createdAt, now)}) ON CONFLICT (id) DO UPDATE SET image_url = EXCLUDED.image_url, caption = EXCLUDED.caption, approval_status = EXCLUDED.approval_status;`
    );
    statements += 1;
  }
  if (payload.jalurPhotos.length > 0) lines.push('');

  // 5. events
  for (const ev of payload.events) {
    lines.push(
      `INSERT INTO events (id, nama_iven, lokasi, tanggal_mulai, tanggal_selesai, foto_url, description, estimated_jalur_count, booking_slots, event_gallery, champions, stream_url, win_points, status, current_round, participant_ids, champion_jalur_id, champion_jalur_name, predictions_closed, predictions_close_at, created_by, created_at, updated_at) VALUES (${sqlText(ev.id)}, ${sqlText(ev.namaIven)}, ${sqlText(ev.lokasi)}, ${sqlText(ev.tanggalMulai)}, ${sqlText(ev.tanggalSelesai || ev.tanggalMulai)}, ${sqlText(ev.fotoUrl || '')}, ${sqlText(ev.description || '')}, ${sqlInt(ev.estimatedJalurCount, 0)}, ${sqlJsonb(ev.bookingSlots || [])}, ${sqlJsonb(ev.eventGallery || [])}, ${sqlJsonb(ev.champions || [])}, ${sqlText(ev.streamUrl || '')}, ${sqlInt(ev.winPoints, 10)}, ${sqlText(ev.status || 'Akan Datang')}, ${sqlInt(ev.currentRound, 1)}, ${sqlJsonb(ev.participantIds || [])}, ${sqlText(ev.championJalurId || '')}, ${sqlText(ev.championJalurName || '')}, ${sqlBool(ev.predictionsClosed)}, ${sqlNullableBigint(ev.predictionsCloseAt)}, ${sqlText(ev.createdBy || '')}, ${sqlBigint(ev.createdAt, now)}, ${sqlBigint(ev.updatedAt, now)}) ON CONFLICT (id) DO UPDATE SET nama_iven = EXCLUDED.nama_iven, lokasi = EXCLUDED.lokasi, tanggal_mulai = EXCLUDED.tanggal_mulai, tanggal_selesai = EXCLUDED.tanggal_selesai, foto_url = EXCLUDED.foto_url, description = EXCLUDED.description, estimated_jalur_count = EXCLUDED.estimated_jalur_count, booking_slots = EXCLUDED.booking_slots, event_gallery = EXCLUDED.event_gallery, champions = EXCLUDED.champions, stream_url = EXCLUDED.stream_url, win_points = EXCLUDED.win_points, status = EXCLUDED.status, current_round = EXCLUDED.current_round, participant_ids = EXCLUDED.participant_ids, champion_jalur_id = EXCLUDED.champion_jalur_id, champion_jalur_name = EXCLUDED.champion_jalur_name, predictions_closed = EXCLUDED.predictions_closed, predictions_close_at = EXCLUDED.predictions_close_at, updated_at = EXCLUDED.updated_at;`
    );
    statements += 1;
  }
  if (payload.events.length > 0) lines.push('');

  // 6. rounds
  for (const r of payload.rounds) {
    lines.push(
      `INSERT INTO rounds (id, event_id, day_number, round_number, round_name, target_jalur_count, created_at, updated_at) VALUES (${sqlText(r.id)}, ${sqlText(r.eventId)}, ${sqlInt(r.dayNumber, 1)}, ${sqlInt(r.roundNumber, 1)}, ${sqlText(r.roundName)}, ${sqlInt(r.targetJalurCount, 0)}, ${sqlBigint(r.createdAt, now)}, ${sqlBigint(r.updatedAt, now)}) ON CONFLICT (id) DO UPDATE SET day_number = EXCLUDED.day_number, round_number = EXCLUDED.round_number, round_name = EXCLUDED.round_name, target_jalur_count = EXCLUDED.target_jalur_count, updated_at = EXCLUDED.updated_at;`
    );
    statements += 1;
  }
  if (payload.rounds.length > 0) lines.push('');

  // 7. matches
  for (const m of payload.matches) {
    lines.push(
      `INSERT INTO matches (id, event_id, round_id, round_number, match_order, jalur_kiri_id, jalur_kiri_name, jalur_kiri_asal, jalur_kanan_id, jalur_kanan_name, jalur_kanan_asal, is_bay, is_racing, match_type, winner_side, winner_jalur_id, winner_jalur_name, keterangan, created_at, updated_at) VALUES (${sqlText(m.id)}, ${sqlText(m.eventId)}, ${sqlText(m.roundId)}, ${sqlInt(m.roundNumber, 1)}, ${sqlInt(m.matchOrder, 1)}, ${sqlText(m.jalurKiriId || '')}, ${sqlText(m.jalurKiriName || '')}, ${sqlText(m.jalurKiriAsal || '')}, ${sqlText(m.jalurKananId || '')}, ${sqlText(m.jalurKananName || '')}, ${sqlText(m.jalurKananAsal || '')}, ${sqlBool(m.isBay)}, ${sqlBool(m.isRacing)}, ${sqlText(m.matchType || 'regular')}, ${sqlText(m.winnerSide || 'none')}, ${sqlText(m.winnerJalurId || '')}, ${sqlText(m.winnerJalurName || '')}, ${sqlText(m.keterangan || '')}, ${sqlBigint(m.createdAt, now)}, ${sqlBigint(m.updatedAt, now)}) ON CONFLICT (id) DO UPDATE SET round_number = EXCLUDED.round_number, match_order = EXCLUDED.match_order, jalur_kiri_id = EXCLUDED.jalur_kiri_id, jalur_kiri_name = EXCLUDED.jalur_kiri_name, jalur_kiri_asal = EXCLUDED.jalur_kiri_asal, jalur_kanan_id = EXCLUDED.jalur_kanan_id, jalur_kanan_name = EXCLUDED.jalur_kanan_name, jalur_kanan_asal = EXCLUDED.jalur_kanan_asal, is_bay = EXCLUDED.is_bay, is_racing = EXCLUDED.is_racing, match_type = EXCLUDED.match_type, winner_side = EXCLUDED.winner_side, winner_jalur_id = EXCLUDED.winner_jalur_id, winner_jalur_name = EXCLUDED.winner_jalur_name, keterangan = EXCLUDED.keterangan, updated_at = EXCLUDED.updated_at;`
    );
    statements += 1;
  }
  if (payload.matches.length > 0) lines.push('');

  // 8. announcements
  for (const a of payload.announcements) {
    lines.push(
      `INSERT INTO announcements (id, title, content, category, author_id, author_name, published, created_at, updated_at) VALUES (${sqlText(a.id)}, ${sqlText(a.title)}, ${sqlText(a.content)}, ${sqlText(a.category || 'Umum')}, ${sqlText(a.authorId || '')}, ${sqlText(a.authorName || 'Panitia')}, ${sqlBool(a.published !== false)}, ${sqlBigint(a.createdAt, now)}, ${sqlBigint(a.updatedAt, now)}) ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, content = EXCLUDED.content, category = EXCLUDED.category, published = EXCLUDED.published, updated_at = EXCLUDED.updated_at;`
    );
    statements += 1;
  }
  if (payload.announcements.length > 0) lines.push('');

  // 9. articles
  for (const art of payload.articles) {
    lines.push(
      `INSERT INTO articles (id, title, category, summary, content, image_url, author_id, author_name, published, created_at, updated_at) VALUES (${sqlText(art.id)}, ${sqlText(art.title)}, ${sqlText(art.category || 'Berita')}, ${sqlText(art.summary || '')}, ${sqlText(art.content)}, ${sqlText(art.imageUrl || '')}, ${sqlText(art.authorId || '')}, ${sqlText(art.authorName || 'Redaksi Pacu')}, ${sqlBool(art.published !== false)}, ${sqlBigint(art.createdAt, now)}, ${sqlBigint(art.updatedAt, now)}) ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, category = EXCLUDED.category, summary = EXCLUDED.summary, content = EXCLUDED.content, image_url = EXCLUDED.image_url, published = EXCLUDED.published, updated_at = EXCLUDED.updated_at;`
    );
    statements += 1;
  }
  if (payload.articles.length > 0) lines.push('');

  // 10. suggestions
  for (const s of payload.suggestions) {
    lines.push(
      `INSERT INTO suggestions (id, user_id, user_name, user_email, subject, message, status, created_at, updated_at) VALUES (${sqlText(s.id)}, ${sqlText(s.userId || '')}, ${sqlText(s.userName || 'Pengguna')}, ${sqlText(s.userEmail || '')}, ${sqlText(s.subject)}, ${sqlText(s.message)}, ${sqlText(s.status || 'Baru')}, ${sqlBigint(s.createdAt, now)}, ${sqlBigint(s.updatedAt, now)}) ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, updated_at = EXCLUDED.updated_at;`
    );
    statements += 1;
  }
  if (payload.suggestions.length > 0) lines.push('');

  // 11. predictions
  for (const pr of payload.predictions) {
    lines.push(
      `INSERT INTO predictions (id, user_id, user_name, event_id, match_id, predicted_jalur_id, predicted_jalur_name, status, points_awarded, created_at, updated_at) VALUES (${sqlText(pr.id)}, ${sqlText(pr.userId)}, ${sqlText(pr.userName || 'Pengguna')}, ${sqlText(pr.eventId)}, ${sqlText(pr.matchId)}, ${sqlText(pr.predictedJalurId)}, ${sqlText(pr.predictedJalurName)}, ${sqlText(pr.status || 'pending')}, ${sqlInt(pr.pointsAwarded, 0)}, ${sqlBigint(pr.createdAt, now)}, ${sqlBigint(pr.updatedAt, now)}) ON CONFLICT (id) DO UPDATE SET predicted_jalur_id = EXCLUDED.predicted_jalur_id, predicted_jalur_name = EXCLUDED.predicted_jalur_name, status = EXCLUDED.status, points_awarded = EXCLUDED.points_awarded, updated_at = EXCLUDED.updated_at;`
    );
    statements += 1;
  }
  if (payload.predictions.length > 0) lines.push('');

  // 12. reward_redemptions
  for (const rr of payload.rewardRedemptions) {
    lines.push(
      `INSERT INTO reward_redemptions (id, user_id, user_name, reward_id, reward_title, cost_points, status, created_at) VALUES (${sqlText(rr.id)}, ${sqlText(rr.userId)}, ${sqlText(rr.userName || 'Pengguna')}, ${sqlText(rr.rewardId)}, ${sqlText(rr.rewardTitle)}, ${sqlInt(rr.costPoints, 0)}, ${sqlText(rr.status || 'Diproses')}, ${sqlBigint(rr.createdAt, now)}) ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status;`
    );
    statements += 1;
  }
  if (payload.rewardRedemptions.length > 0) lines.push('');

  // 13. audit_logs
  for (const l of payload.auditLogs) {
    lines.push(
      `INSERT INTO audit_logs (id, actor_id, actor_name, action, target_id, target_label, details, created_at) VALUES (${sqlText(l.id)}, ${sqlText(l.actorId || '')}, ${sqlText(l.actorName || 'Admin')}, ${sqlText(l.action)}, ${sqlText(l.targetId || '')}, ${sqlText(l.targetLabel || '')}, ${sqlText(l.details || '')}, ${sqlBigint(l.createdAt, now)}) ON CONFLICT (id) DO NOTHING;`
    );
    statements += 1;
  }

  lines.push('');
  lines.push('COMMIT;');
  lines.push('');

  const sqlTextOut = lines.join('\n');
  const blob = new Blob([sqlTextOut], { type: 'application/sql;charset=utf-8' });
  const filename = `migrasi-hostinger-postgresql-${stamp}.sql`;
  triggerBlobDownload(blob, filename);
  return { filename, bytes: blob.size, totalStatements: statements };
}
