import * as XLSX from 'xlsx';
import firebaseConfig from '../../firebase-applet-config.json';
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
  const projectId = firebaseConfig.projectId || '';
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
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
    projectId: firebaseConfig.projectId || '',
    firestoreDatabaseId: firebaseConfig.firestoreDatabaseId || '',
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
