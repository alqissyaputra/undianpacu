import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileCode2,
  FileJson,
  FileSpreadsheet,
  FileText,
  HardDrive,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { AppsScriptSheetsPanel } from './AppsScriptSheetsPanel';
import {
  fetchAdminDatabaseBackupPayload,
  fetchAdminDatabaseStats,
  restoreAdminDatabaseBackup,
} from '../lib/apiService';
import {
  type BackupPreviewInfo,
  type BackupScope,
  type CsvBackupTable,
  exportBackupCsv,
  exportBackupExcel,
  exportBackupJson,
  exportHostingerSqlDump,
  FIRESTORE_FREE_TIER_QUOTA,
  formatBytes,
  getFirebaseConsoleUrls,
  inspectJsonBackupText,
} from '../lib/databaseBackup';
import { formatReadableFirebaseError } from '../lib/firebase';
import {
  type FirebaseExportPayload,
  type FirebaseHealthReport,
  type FirebaseSyncSummary,
  pullAllDataFromFirestore,
  scheduleAdminBackgroundFirebaseSync,
} from '../lib/firebaseSync';
import {
  type FirestoreDailyUsageSnapshot,
  getFirestoreDailyUsage,
  getNextQuotaResetCountdown,
  resetLocalFirestoreDailyUsage,
} from '../lib/firestoreUsageTracker';
import { formatDateTime } from '../lib/format';
import type { DatabaseQuotaReport, DatabaseRestoreResult } from '../types/models';

interface DatabaseQuotaBackupPanelProps {
  firebaseEnabled?: boolean;
  firebaseSignedIn: boolean;
  fbHealth: FirebaseHealthReport | null;
  fbHealthLoading: boolean;
  fbSyncBusy: boolean;
  fbSyncStage: string | null;
  fbSyncResult: FirebaseSyncSummary | null;
  fbSyncError: string | null;
  onRefreshFirebaseHealth: () => Promise<void>;
  onSyncAllToFirebase: () => Promise<void>;
  onRestoredData: () => Promise<void>;
}

const BACKUP_SCOPE_OPTIONS: Array<{ id: BackupScope; label: string }> = [
  { id: 'all', label: 'Semua Data Lengkap (Full Backup)' },
  { id: 'jalur', label: 'Data Jalur, Tukang & Galeri' },
  { id: 'events', label: 'Iven, Putaran, Hilir & Prediksi' },
  { id: 'media', label: 'Artikel Media, Pengumuman & Saran' },
  { id: 'settings', label: 'Pengaturan Portal, Tema & Sponsor' },
];

const CSV_TABLE_OPTIONS: Array<{ id: CsvBackupTable; label: string }> = [
  { id: 'jalur', label: 'Master Jalur & Poin' },
  { id: 'events', label: 'Daftar Iven Pacu Jalur' },
  { id: 'matches', label: 'Seluruh Hilir Pertandingan' },
  { id: 'users', label: 'Akun Pengguna' },
  { id: 'articles', label: 'Artikel Media' },
  { id: 'announcements', label: 'Pengumuman Panitia' },
  { id: 'suggestions', label: 'Saran Masuk Pengguna' },
  { id: 'predictions', label: 'Prediksi Komunitas' },
];

const HOSTINGER_ENV_TEMPLATE = `NODE_ENV=production
PORT=3000
APP_URL=https://domain-anda.com

# PostgreSQL Hostinger (isi salah satu: DATABASE_URL atau parameter terpisah di bawah)
DATABASE_URL=postgresql://USER_DB:PASSWORD_DB@localhost:5432/NAMA_DB
SQL_SSL=false

# Mode Standalone Hostinger (matikan Firebase sepenuhnya)
DISABLE_FIREBASE_AUTH=true
VITE_DISABLE_FIREBASE=true

# Login Admin Utama (/admin1)
ADMIN_EMAIL=alkissaputra@gmail.com
ADMIN_PASSWORD=
`;

export function DatabaseQuotaBackupPanel({
  firebaseEnabled = true,
  firebaseSignedIn,
  fbHealth,
  fbHealthLoading,
  fbSyncBusy,
  fbSyncStage,
  fbSyncResult,
  fbSyncError,
  onRefreshFirebaseHealth,
  onSyncAllToFirebase,
  onRestoredData,
}: DatabaseQuotaBackupPanelProps) {
  const [stats, setStats] = useState<DatabaseQuotaReport | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);

  const [jsonScope, setJsonScope] = useState<BackupScope>('all');
  const [csvTable, setCsvTable] = useState<CsvBackupTable>('jalur');
  const [exportBusy, setExportBusy] = useState<'json' | 'xlsx' | 'csv' | 'sql' | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [envCopied, setEnvCopied] = useState(false);

  const [pullBusy, setPullBusy] = useState(false);
  const [pullStage, setPullStage] = useState<string | null>(null);
  const [pullError, setPullError] = useState<string | null>(null);
  const [pulledPayload, setPulledPayload] = useState<FirebaseExportPayload | null>(null);
  const [pullRestoreBusy, setPullRestoreBusy] = useState(false);

  const [restorePreview, setRestorePreview] = useState<BackupPreviewInfo | null>(null);
  const [restoreFilename, setRestoreFilename] = useState('');
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreResult, setRestoreResult] = useState<DatabaseRestoreResult | null>(null);
  const [dailyUsage, setDailyUsage] = useState<FirestoreDailyUsageSnapshot>(() =>
    getFirestoreDailyUsage()
  );

  const consoleUrls = getFirebaseConsoleUrls();
  const resetInfo = getNextQuotaResetCountdown();

  const loadStats = async () => {
    setStatsLoading(true);
    setStatsError(null);
    try {
      const report = await fetchAdminDatabaseStats();
      setStats(report);
      setDailyUsage(getFirestoreDailyUsage());
    } catch (err) {
      setStatsError(err instanceof Error ? err.message : 'Gagal memuat kuota database.');
    } finally {
      setStatsLoading(false);
    }
  };

  useEffect(() => {
    void loadStats();
  }, []);

  const handleRefreshAll = async () => {
    await Promise.all([
      loadStats(),
      firebaseEnabled ? onRefreshFirebaseHealth() : Promise.resolve(),
    ]);
    setDailyUsage(getFirestoreDailyUsage());
  };

  const handleResetUsageCounter = () => {
    setDailyUsage(resetLocalFirestoreDailyUsage());
  };

  const handleExportJson = async (scopeOverride?: BackupScope) => {
    const scopeToUse = scopeOverride ?? jsonScope;
    setExportBusy('json');
    setExportError(null);
    setExportNotice(null);
    try {
      const payload = await fetchAdminDatabaseBackupPayload();
      const res = exportBackupJson(payload, scopeToUse);
      setExportNotice(`Backup JSON berhasil diunduh: ${res.filename} (${formatBytes(res.bytes)}).`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Gagal membuat file backup JSON.');
    } finally {
      setExportBusy(null);
    }
  };

  const handleExportSqlDump = async () => {
    setExportBusy('sql');
    setExportError(null);
    setExportNotice(null);
    try {
      const payload = await fetchAdminDatabaseBackupPayload();
      const res = exportHostingerSqlDump(payload);
      setExportNotice(
        `Dump SQL PostgreSQL Hostinger berhasil diunduh: ${res.filename} (${res.totalStatements} perintah SQL, ${formatBytes(res.bytes)}).`
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Gagal menyusun dump SQL PostgreSQL.');
    } finally {
      setExportBusy(null);
    }
  };

  const handleCopyHostingerEnv = async () => {
    try {
      await navigator.clipboard.writeText(HOSTINGER_ENV_TEMPLATE);
      setEnvCopied(true);
      setTimeout(() => setEnvCopied(false), 2500);
    } catch {
      setExportError('Tidak dapat menyalin otomatis ke clipboard browser. Salin manual dari panduan HOSTINGER_DEPLOY.md.');
    }
  };

  const handlePullFromFirestore = async () => {
    setPullBusy(true);
    setPullError(null);
    setPullStage('Menghubungkan ke Firebase Firestore...');
    try {
      const pulled = await pullAllDataFromFirestore((stage) => setPullStage(stage));
      setPulledPayload(pulled);
      setExportNotice(
        `Berhasil menarik data Firestore: ${pulled.jalur.length} jalur, ${pulled.events.length} iven, ${pulled.matches.length} hilir, ${pulled.users.length} pengguna.`
      );
    } catch (err) {
      setPullError(
        formatReadableFirebaseError(
          err,
          'Gagal menarik data dari Firestore. Pastikan Anda masuk memakai Google Administrator.'
        )
      );
    } finally {
      setPullBusy(false);
      setPullStage(null);
    }
  };

  const handleImportPulledToSql = async () => {
    if (!pulledPayload) return;
    setPullRestoreBusy(true);
    setPullError(null);
    try {
      const result = await restoreAdminDatabaseBackup(pulledPayload);
      setRestoreResult(result);
      await Promise.all([onRestoredData(), loadStats()]);
    } catch (err) {
      setPullError(
        err instanceof Error ? err.message : 'Gagal menyimpan data tarikan Firestore ke PostgreSQL.'
      );
    } finally {
      setPullRestoreBusy(false);
    }
  };

  const handleExportExcel = async () => {
    setExportBusy('xlsx');
    setExportError(null);
    setExportNotice(null);
    try {
      const payload = await fetchAdminDatabaseBackupPayload();
      const res = exportBackupExcel(payload);
      setExportNotice(`Workbook Excel multi-sheet berhasil diunduh: ${res.filename}.`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Gagal mengekspor workbook Excel.');
    } finally {
      setExportBusy(null);
    }
  };

  const handleExportCsv = async () => {
    setExportBusy('csv');
    setExportError(null);
    setExportNotice(null);
    try {
      const payload = await fetchAdminDatabaseBackupPayload();
      const res = exportBackupCsv(payload, csvTable);
      setExportNotice(`Backup CSV berhasil diunduh: ${res.filename} (${res.rowCount} baris).`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Gagal mengekspor tabel CSV.');
    } finally {
      setExportBusy(null);
    }
  };

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoreError(null);
    setRestoreResult(null);
    try {
      const text = await file.text();
      const info = inspectJsonBackupText(text);
      setRestorePreview(info);
      setRestoreFilename(file.name);
    } catch (err) {
      setRestorePreview(null);
      setRestoreFilename('');
      setRestoreError(err instanceof Error ? err.message : 'Gagal membaca file backup JSON.');
    }
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview) return;
    setRestoreBusy(true);
    setRestoreError(null);
    setRestoreResult(null);
    try {
      const result = await restoreAdminDatabaseBackup(restorePreview.payload);
      setRestoreResult(result);
      setRestorePreview(null);
      setRestoreFilename('');
      if (firebaseEnabled && firebaseSignedIn) {
        scheduleAdminBackgroundFirebaseSync(300);
      }
      await Promise.all([
        onRestoredData(),
        loadStats(),
        firebaseEnabled ? onRefreshFirebaseHealth() : Promise.resolve(),
      ]);
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Gagal memulihkan data dari backup JSON.');
    } finally {
      setRestoreBusy(false);
    }
  };

  const getFirestoreCountForTable = (table: string): number | null => {
    if (!fbHealth) return null;
    switch (table) {
      case 'users':
        return fbHealth.firestoreCounts.users;
      case 'jalur':
        return fbHealth.firestoreCounts.jalur;
      case 'jalur_photos':
        return fbHealth.firestoreCounts.jalurPhotos;
      case 'events':
        return fbHealth.firestoreCounts.events;
      case 'rounds':
        return fbHealth.firestoreCounts.rounds;
      case 'matches':
        return fbHealth.firestoreCounts.matches;
      case 'announcements':
        return fbHealth.firestoreCounts.announcements;
      case 'articles':
        return fbHealth.firestoreCounts.articles;
      case 'suggestions':
        return fbHealth.firestoreCounts.suggestions;
      case 'predictions':
        return fbHealth.firestoreCounts.predictions;
      case 'reward_redemptions':
        return fbHealth.firestoreCounts.rewardRedemptions;
      case 'audit_logs':
        return fbHealth.firestoreCounts.auditLogs;
      case 'app_settings':
        return fbHealth.firestoreCounts.appSettings;
      default:
        return null;
    }
  };

  const estSyncWriteUnits = stats
    ? Math.max(stats.totalRows, Math.ceil(stats.estimatedBackupBytes / 1024))
    : 0;
  const estWriteQuotaPct = Math.min(
    100,
    Number(((estSyncWriteUnits / FIRESTORE_FREE_TIER_QUOTA.dailyWrites) * 100).toFixed(1))
  );

  const usedStorageBytes = stats?.estimatedBackupBytes ?? 0;
  const remainingStorageBytes = Math.max(
    0,
    FIRESTORE_FREE_TIER_QUOTA.freeStorageBytes - usedStorageBytes
  );
  const storagePct = Math.min(
    100,
    Number(((usedStorageBytes / FIRESTORE_FREE_TIER_QUOTA.freeStorageBytes) * 100).toFixed(3))
  );

  const largestDocBytes = stats?.largestDoc?.sizeBytes ?? 0;
  const remainingDocBytes = Math.max(0, FIRESTORE_FREE_TIER_QUOTA.maxDocBytes - largestDocBytes);
  const largestDocPct = Math.min(
    100,
    Number(((largestDocBytes / FIRESTORE_FREE_TIER_QUOTA.maxDocBytes) * 100).toFixed(1))
  );

  const remainingReads = Math.max(0, FIRESTORE_FREE_TIER_QUOTA.dailyReads - dailyUsage.readUnits);
  const readPct = Math.min(
    100,
    Number(((dailyUsage.readUnits / FIRESTORE_FREE_TIER_QUOTA.dailyReads) * 100).toFixed(2))
  );

  const remainingWrites = Math.max(0, FIRESTORE_FREE_TIER_QUOTA.dailyWrites - dailyUsage.writeUnits);
  const writePct = Math.min(
    100,
    Number(((dailyUsage.writeUnits / FIRESTORE_FREE_TIER_QUOTA.dailyWrites) * 100).toFixed(2))
  );

  const remainingRealtime = Math.max(
    0,
    FIRESTORE_FREE_TIER_QUOTA.dailyRealtimeUpdates - dailyUsage.realtimeUnits
  );
  const realtimePct = Math.min(
    100,
    Number(
      ((dailyUsage.realtimeUnits / FIRESTORE_FREE_TIER_QUOTA.dailyRealtimeUpdates) * 100).toFixed(2)
    )
  );

  const barVisualWidth = (used: number, pct: number) => {
    if (used <= 0) return 0;
    return Math.max(2, Math.min(100, pct));
  };

  const totalUserTableBytes =
    stats?.userTablesBytes ||
    (stats?.tables || []).reduce((sum, item) => sum + item.sizeBytes, 0) ||
    1;

  const rowDiffCount =
    stats && fbHealth ? Math.max(0, stats.totalRows - fbHealth.totalFirestoreDocs) : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            {firebaseEnabled
              ? 'Database, Migrasi Hostinger & Pusat Backup'
              : 'Database PostgreSQL & Pusat Backup Hostinger'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {firebaseEnabled
              ? 'Pantau kuota Firestore, tarik data dari Firebase, dan ekspor paket SQL / JSON untuk migrasi mandiri ke Hostinger.'
              : 'Mode Hostinger Standalone aktif. Kelola kapasitas tabel PostgreSQL dan cadangkan/pulihkan data dalam format SQL, JSON, Excel, atau CSV.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleRefreshAll()}
            disabled={statsLoading || fbHealthLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${statsLoading || fbHealthLoading ? 'animate-spin' : ''}`} />
            <span>Perbarui Statistik</span>
          </button>
          {firebaseEnabled && consoleUrls.projectId && (
            <a
              href={consoleUrls.usageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-theme-primary rounded-lg"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Buka Kuota Firebase Console</span>
            </a>
          )}
        </div>
      </div>

      {statsError && (
        <div className="p-3.5 text-xs text-red-700 bg-red-50 border border-red-200 dark:bg-red-950/40 dark:border-red-800/60 dark:text-red-300 rounded-lg">
          {statsError}
        </div>
      )}

      {/* Google Sheets & Apps Script Auto-Sync Database */}
      <AppsScriptSheetsPanel
        onRestoredData={onRestoredData}
        onStatsChanged={loadStats}
      />

      {/* Hostinger Migration & Standalone Toolkit */}
      <div className="bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 dark:bg-emerald-950/60 dark:border-emerald-800/60 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Server className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  Pusat Migrasi ke Hostinger (Node.js + PostgreSQL)
                </h2>
                <span
                  className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-md ${
                    firebaseEnabled
                      ? 'bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/60'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60'
                  }`}
                >
                  {firebaseEnabled
                    ? 'Siap Migrasi dari Firebase ke Hostinger'
                    : 'Mode Hostinger Standalone Aktif'}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Ekspor seluruh isi database ke skrip SQL PostgreSQL (<span className="font-mono">.sql</span>) atau JSON lengkap agar dapat dipindahkan langsung ke hosting Node.js &amp; PostgreSQL di Hostinger tanpa Firebase.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={exportBusy !== null}
              onClick={() => void handleExportSqlDump()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer disabled:opacity-50"
            >
              <FileCode2 className="w-4 h-4" />
              <span>{exportBusy === 'sql' ? 'Menyusun SQL...' : 'Download Dump SQL (.sql)'}</span>
            </button>
            <button
              type="button"
              disabled={exportBusy !== null}
              onClick={() => void handleExportJson('all')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold bg-theme-primary rounded-lg cursor-pointer disabled:opacity-50"
            >
              <FileJson className="w-4 h-4" />
              <span>{exportBusy === 'json' ? 'Menyiapkan JSON...' : 'Download Full JSON'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyHostingerEnv()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
            >
              {envCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{envCopied ? 'Template .env Disalin' : 'Salin Template .env'}</span>
            </button>
          </div>
        </div>

        {/* Pull directly from Firestore when Firebase is still active */}
        {firebaseEnabled && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <ArrowRightLeft className="w-4 h-4 text-theme-primary shrink-0" />
                  <span>Tarik Data Langsung dari Firebase Firestore (Sebelum Pindah)</span>
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  {firebaseSignedIn
                    ? 'Ambil snapshot langsung seluruh koleksi Firestore lalu unduh sebagai paket JSON / SQL PostgreSQL atau impor ke database server.'
                    : 'Masuk memakai Google Administrator untuk menarik koleksi langsung dari Firestore, atau langsung gunakan tombol Download Dump SQL / Full JSON di atas dari database utama server.'}
                </p>
              </div>
              <button
                type="button"
                disabled={!firebaseSignedIn || pullBusy || pullRestoreBusy}
                onClick={() => void handlePullFromFirestore()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white rounded-lg cursor-pointer disabled:opacity-50 shrink-0 self-start sm:self-auto"
              >
                <CloudDownload className={`w-4 h-4 ${pullBusy ? 'animate-pulse' : ''}`} />
                <span>{pullBusy ? 'Menarik Firestore...' : 'Tarik Data dari Firestore'}</span>
              </button>
            </div>

            {pullStage && (
              <p className="text-xs text-slate-700 dark:text-slate-300">{pullStage}</p>
            )}
            {pullError && (
              <p className="text-xs text-red-700 dark:text-red-300">{pullError}</p>
            )}

            {pulledPayload && (
              <div className="rounded-lg bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800/60 p-3.5 space-y-3">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Snapshot Firestore siap dimigrasi: {pulledPayload.jalur.length} jalur · {pulledPayload.events.length} iven · {pulledPayload.rounds.length} putaran · {pulledPayload.matches.length} hilir · {pulledPayload.users.length} pengguna · {pulledPayload.articles.length} artikel.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const res = exportHostingerSqlDump(pulledPayload);
                      setExportNotice(`Dump SQL dari Firestore diunduh: ${res.filename} (${res.totalStatements} perintah).`);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer"
                  >
                    <FileCode2 className="w-3.5 h-3.5" />
                    <span>Simpan SQL dari Firestore</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const res = exportBackupJson(pulledPayload, 'all');
                      setExportNotice(`JSON dari Firestore diunduh: ${res.filename}.`);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white rounded-lg cursor-pointer"
                  >
                    <FileJson className="w-3.5 h-3.5" />
                    <span>Simpan JSON dari Firestore</span>
                  </button>
                  <button
                    type="button"
                    disabled={pullRestoreBusy}
                    onClick={() => void handleImportPulledToSql()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-theme-primary rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className={`w-3.5 h-3.5 ${pullRestoreBusy ? 'animate-spin' : ''}`} />
                    <span>{pullRestoreBusy ? 'Mengimpor...' : 'Impor ke PostgreSQL Sekarang'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 4-step deployment guide summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <p className="font-bold text-slate-900 dark:text-slate-100">1. Unduh Paket Data</p>
            <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
              Klik <span className="font-semibold">Download Dump SQL</span> dan <span className="font-semibold">Full JSON</span> sebagai cadangan migrasi.
            </p>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <p className="font-bold text-slate-900 dark:text-slate-100">2. Siapkan PostgreSQL</p>
            <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
              Buat database PostgreSQL di Hostinger lalu salin <span className="font-mono">.env</span> (<span className="font-mono">DISABLE_FIREBASE_AUTH=true</span>).
            </p>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <p className="font-bold text-slate-900 dark:text-slate-100">3. Build &amp; Jalankan Server</p>
            <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
              Jalankan <span className="font-mono">npm run build:hostinger</span> lalu <span className="font-mono">npm run start:hostinger</span> (skema dibuat otomatis).
            </p>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <p className="font-bold text-slate-900 dark:text-slate-100">4. Klaim Admin &amp; Restore</p>
            <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
              Buka <span className="font-mono">/admin1</span>, buat kata sandi admin, lalu impor <span className="font-mono">.sql</span> atau unggah file <span className="font-mono">.json</span> di bawah.
            </p>
          </div>
        </div>
      </div>

      {/* Top KPI Cards */}
      {firebaseEnabled ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Penyimpanan Data (Free 1 GiB)
              </p>
              <HardDrive className="w-4 h-4 text-theme-accent shrink-0" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-mono text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {statsLoading && !stats ? '...' : formatBytes(usedStorageBytes)}
              </p>
              <span className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                Sisa {statsLoading && !stats ? '...' : formatBytes(remainingStorageBytes)}
              </span>
            </div>
            <svg
              viewBox="0 0 100 6"
              preserveAspectRatio="none"
              className="w-full h-1.5 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800"
            >
              <rect
                x="0"
                y="0"
                height="6"
                width={barVisualWidth(usedStorageBytes, storagePct)}
                className="fill-amber-500"
              />
            </svg>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              DB Server SQL: {stats ? formatBytes(stats.totalBytes) : '...'} · Terpakai {storagePct}% dari 1 GiB
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Dokumen Terbesar (Maks 1 MiB)
              </p>
              <AlertTriangle
                className={`w-4 h-4 shrink-0 ${
                  largestDocPct >= 20 ? 'text-amber-500' : 'text-emerald-500'
                }`}
              />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-mono text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {statsLoading && !stats ? '...' : formatBytes(largestDocBytes)}
              </p>
              <span className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                Sisa {statsLoading && !stats ? '...' : formatBytes(remainingDocBytes)}
              </span>
            </div>
            <svg
              viewBox="0 0 100 6"
              preserveAspectRatio="none"
              className="w-full h-1.5 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800"
            >
              <rect
                x="0"
                y="0"
                height="6"
                width={barVisualWidth(largestDocBytes, largestDocPct)}
                className={largestDocPct >= 50 ? 'fill-amber-500' : 'fill-emerald-500'}
              />
            </svg>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {stats?.largestDoc
                ? `Terbesar: ${stats.largestDoc.label} (${largestDocPct}%)`
                : 'Memeriksa ukuran dokumen...'}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Sinkronisasi Data (SQL ↔ Firebase)
              </p>
              <Database className="w-4 h-4 text-theme-primary shrink-0" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-mono text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {fbHealth?.totalFirestoreDocs ?? '-'} <span className="text-xs font-normal text-slate-400">/ {stats?.totalRows ?? '-'}</span>
              </p>
              <span
                className={`text-[11px] font-mono font-semibold ${
                  rowDiffCount !== null && rowDiffCount > 0
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {rowDiffCount === null
                  ? 'Cek status'
                  : rowDiffCount > 0
                  ? `Kurang ${rowDiffCount} dok`
                  : 'Semua sinkron'}
              </span>
            </div>
            <svg
              viewBox="0 0 100 6"
              preserveAspectRatio="none"
              className="w-full h-1.5 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800"
            >
              <rect
                x="0"
                y="0"
                height="6"
                width={
                  stats && fbHealth && stats.totalRows > 0
                    ? Math.min(100, Math.round((fbHealth.totalFirestoreDocs / stats.totalRows) * 100))
                    : 0
                }
                className="fill-sky-500"
              />
            </svg>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Total {stats?.totalRows ?? 0} entri server vs 14 koleksi Firestore
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Operasi Harian (Baca / Tulis)
              </p>
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-mono text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {dailyUsage.readUnits.toLocaleString('id-ID')} / {dailyUsage.writeUnits.toLocaleString('id-ID')}
              </p>
              <span className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                Sisa {remainingReads.toLocaleString('id-ID')} / {remainingWrites.toLocaleString('id-ID')}
              </span>
            </div>
            <svg
              viewBox="0 0 100 6"
              preserveAspectRatio="none"
              className="w-full h-1.5 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800"
            >
              <rect
                x="0"
                y="0"
                height="6"
                width={barVisualWidth(dailyUsage.readUnits + dailyUsage.writeUnits, Math.max(readPct, writePct))}
                className="fill-emerald-500"
              />
            </svg>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Reset {resetInfo.resetWibLabel} (sisa {resetInfo.remainingLabel})
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Total Ukuran PostgreSQL
              </p>
              <HardDrive className="w-4 h-4 text-theme-accent shrink-0" />
            </div>
            <p className="font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {statsLoading && !stats ? '...' : formatBytes(stats?.totalBytes ?? 0)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Data tabel aktif: {stats ? formatBytes(stats.userTablesBytes) : '...'}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Total Baris Tersimpan
              </p>
              <Database className="w-4 h-4 text-theme-primary shrink-0" />
            </div>
            <p className="font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {statsLoading && !stats ? '...' : (stats?.totalRows ?? 0).toLocaleString('id-ID')}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Tersebar pada {(stats?.tables || []).length} tabel PostgreSQL
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Estimasi File Backup JSON
              </p>
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            </div>
            <p className="font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {statsLoading && !stats ? '...' : formatBytes(usedStorageBytes)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {stats?.largestDoc ? `Entri terbesar: ${stats.largestDoc.label}` : 'Database aktif & sehat'}
            </p>
          </div>
        </div>
      )}

      {/* Firestore Terpakai vs Sisa Quota Details (only when Firebase is enabled) */}
      {firebaseEnabled && (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              Rincian Terpakai &amp; Sisa Kuota Firebase Firestore
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Project: <span className="font-mono font-semibold">{consoleUrls.projectId}</span> · Database:{' '}
              <span className="font-mono font-semibold">{consoleUrls.databaseId}</span> · Periode PT:{' '}
              <span className="font-mono font-semibold">{dailyUsage.dateKey}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleResetUsageCounter}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Penghitung Sesi</span>
            </button>
            <a
              href={consoleUrls.dataUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Data Firestore</span>
            </a>
            <a
              href={consoleUrls.upgradeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800/60 rounded-lg"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Detail Paket / Upgrade</span>
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
          {/* 1. Storage Used vs Remaining */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-slate-800 dark:text-slate-100">
                1. Kapasitas Penyimpanan (Batas Gratis 1 GiB)
              </p>
              <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                {storagePct}% terpakai
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-0.5">
              <div>
                <p className="text-[11px] text-slate-500">Sudah Terpakai (Data)</p>
                <p className="font-mono text-base font-bold text-slate-900 dark:text-slate-100">
                  {formatBytes(usedStorageBytes)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Sisa Kuota (dari 1 GiB)</p>
                <p className="font-mono text-base font-bold text-emerald-600 dark:text-emerald-400">
                  {formatBytes(remainingStorageBytes)}
                </p>
              </div>
            </div>
            <svg
              viewBox="0 0 100 8"
              preserveAspectRatio="none"
              className="w-full h-2 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800"
            >
              <rect
                x="0"
                y="0"
                height="8"
                width={barVisualWidth(usedStorageBytes, storagePct)}
                className="fill-amber-500"
              />
            </svg>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Total ruang PostgreSQL server (termasuk indeks &amp; katalog SQL):{' '}
              <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                {formatBytes(stats?.totalBytes || 0)}
              </span>{' '}
              (Data tabel: {formatBytes(stats?.userTablesBytes || 0)}).
            </p>
          </div>

          {/* 2. Daily Read Units */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-slate-800 dark:text-slate-100">
                2. Kuota Baca Harian (50.000 unit/hari)
              </p>
              <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300">
                {readPct}% terpakai
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-0.5">
              <div>
                <p className="text-[11px] text-slate-500">Terpakai (Perangkat Ini)</p>
                <p className="font-mono text-base font-bold text-slate-900 dark:text-slate-100">
                  {dailyUsage.readUnits.toLocaleString('id-ID')} unit
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Estimasi Sisa Hari Ini</p>
                <p className="font-mono text-base font-bold text-emerald-600 dark:text-emerald-400">
                  {remainingReads.toLocaleString('id-ID')} unit
                </p>
              </div>
            </div>
            <svg
              viewBox="0 0 100 8"
              preserveAspectRatio="none"
              className="w-full h-2 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800"
            >
              <rect
                x="0"
                y="0"
                height="8"
                width={barVisualWidth(dailyUsage.readUnits, readPct)}
                className={readPct >= 80 ? 'fill-red-500' : 'fill-sky-500'}
              />
            </svg>
            <p className="text-[11px] text-slate-500">
              1 unit per 4 KiB scan dokumen/indeks. Reset otomatis tiap pukul {resetInfo.resetWibLabel}.
            </p>
          </div>

          {/* 3. Daily Write Units */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-slate-800 dark:text-slate-100">
                3. Kuota Tulis Harian (40.000 unit/hari)
              </p>
              <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300">
                {writePct}% terpakai
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-0.5">
              <div>
                <p className="text-[11px] text-slate-500">Terpakai (Perangkat Ini)</p>
                <p className="font-mono text-base font-bold text-slate-900 dark:text-slate-100">
                  {dailyUsage.writeUnits.toLocaleString('id-ID')} unit
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Estimasi Sisa Hari Ini</p>
                <p className="font-mono text-base font-bold text-emerald-600 dark:text-emerald-400">
                  {remainingWrites.toLocaleString('id-ID')} unit
                </p>
              </div>
            </div>
            <svg
              viewBox="0 0 100 8"
              preserveAspectRatio="none"
              className="w-full h-2 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800"
            >
              <rect
                x="0"
                y="0"
                height="8"
                width={barVisualWidth(dailyUsage.writeUnits, writePct)}
                className={writePct >= 80 ? 'fill-red-500' : 'fill-indigo-500'}
              />
            </svg>
            <p className="text-[11px] text-slate-500">
              Beban 1× sinkron penuh: ~{estSyncWriteUnits.toLocaleString('id-ID')} unit ({estWriteQuotaPct}% dari 40.000 unit/hari).
            </p>
          </div>

          {/* 4. Realtime Update Units */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-slate-800 dark:text-slate-100">
                4. Kuota Real-Time Update (50.000 unit/hari)
              </p>
              <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                {realtimePct}% terpakai
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-0.5">
              <div>
                <p className="text-[11px] text-slate-500">Terpakai (Perangkat Ini)</p>
                <p className="font-mono text-base font-bold text-slate-900 dark:text-slate-100">
                  {dailyUsage.realtimeUnits.toLocaleString('id-ID')} unit
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Estimasi Sisa Hari Ini</p>
                <p className="font-mono text-base font-bold text-emerald-600 dark:text-emerald-400">
                  {remainingRealtime.toLocaleString('id-ID')} unit
                </p>
              </div>
            </div>
            <svg
              viewBox="0 0 100 8"
              preserveAspectRatio="none"
              className="w-full h-2 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800"
            >
              <rect
                x="0"
                y="0"
                height="8"
                width={barVisualWidth(dailyUsage.realtimeUnits, realtimePct)}
                className="fill-emerald-500"
              />
            </svg>
            <p className="text-[11px] text-slate-500">
              Catatan: Penghitung operasi harian mencatat aktivitas terukur pada perangkat ini; angka tagihan resmi lintas semua pengguna tersedia di tombol Konsol Firebase di atas.
            </p>
          </div>
        </div>

        {stats && stats.largeDocs.length > 0 && (
          <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 space-y-2">
            <p className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Dokumen Berukuran Besar (&gt;150 KB, Batas Firestore 1 MiB):</span>
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {stats.largeDocs.map((d) => (
                <div
                  key={`${d.collection}_${d.id}`}
                  className="px-3 py-2 rounded bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800/50 text-xs flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">{d.label}</p>
                    <p className="text-[11px] text-slate-500 font-mono truncate">{d.collection}</p>
                  </div>
                  <span className="font-mono font-bold text-amber-700 dark:text-amber-300 shrink-0">
                    {formatBytes(d.sizeBytes)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      )}

      {/* Per-Table Storage & Sync Breakdown */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              {firebaseEnabled
                ? 'Rincian Kapasitas Tabel Server & Koleksi Firebase'
                : 'Rincian Kapasitas Tabel PostgreSQL Server'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {firebaseEnabled
                ? 'Perbandingan jumlah catatan di database utama dengan jumlah dokumen di Firebase Firestore.'
                : 'Distribusi ukuran dan jumlah baris pada seluruh tabel database PostgreSQL Hostinger.'}
            </p>
          </div>
          {firebaseEnabled && (
            <button
              type="button"
              onClick={() => void onSyncAllToFirebase()}
              disabled={fbSyncBusy}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-theme-primary rounded-lg cursor-pointer disabled:opacity-50 self-start sm:self-auto"
            >
              <CloudUpload className={`w-4 h-4 ${fbSyncBusy ? 'animate-pulse' : ''}`} />
              <span>{fbSyncBusy ? 'Menyinkronkan...' : 'Sinkronkan Semua Data ke Firebase'}</span>
            </button>
          )}
        </div>

        {firebaseEnabled && (fbSyncStage || fbSyncResult || fbSyncError || (!firebaseSignedIn && !fbSyncError)) && (
          <div className="px-5 pt-4 space-y-2">
            {fbSyncStage && (
              <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300">
                {fbSyncStage}
              </div>
            )}
            {fbSyncResult && !fbSyncBusy && (
              <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
                Sinkronisasi selesai ({formatDateTime(fbSyncResult.syncedAt)}): {fbSyncResult.totalWritten} dokumen diperbarui.
              </div>
            )}
            {fbSyncError && (
              <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                {fbSyncError}
              </div>
            )}
            {!firebaseSignedIn && !fbSyncError && (
              <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs text-slate-600 dark:text-slate-300">
                Untuk menulis atau menarik langsung dari Firestore browser, masuk memakai akun Google Administrator. Ekspor SQL, JSON &amp; Excel tetap aktif penuh pada akun Admin mana pun.
              </div>
            )}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-3 px-5">Modul Data</th>
                <th className="py-3 px-4 font-mono">Koleksi / Tabel</th>
                <th className="py-3 px-4 text-right">Baris Server</th>
                {firebaseEnabled && <th className="py-3 px-4 text-right">Dok. Firestore</th>}
                <th className="py-3 px-4 text-right">Ukuran Terpakai</th>
                <th className="py-3 px-4 text-right">Porsi</th>
                {firebaseEnabled && <th className="py-3 px-5 text-right">Status</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {(stats?.tables || []).map((t) => {
                const fbCnt = firebaseEnabled ? getFirestoreCountForTable(t.table) : null;
                const synced = fbCnt !== null && fbCnt >= t.rowCount;
                const sharePct = ((t.sizeBytes / totalUserTableBytes) * 100).toFixed(1);
                return (
                  <tr key={t.table} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-5 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {t.label}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {t.table}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {t.rowCount}
                    </td>
                    {firebaseEnabled && (
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-theme-primary tabular-nums">
                        {fbCnt === null ? '-' : fbCnt}
                      </td>
                    )}
                    <td className="py-2.5 px-4 text-right font-mono text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                      {formatBytes(t.sizeBytes)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {sharePct}%
                    </td>
                    {firebaseEnabled && (
                      <td className="py-2.5 px-5 text-right whitespace-nowrap">
                        {fbCnt === null ? (
                          <span className="text-slate-400">-</span>
                        ) : synced ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            Sinkron
                          </span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400 font-semibold">
                            Kurang {t.rowCount - fbCnt}
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Multi-Format Backup Download */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Download className="w-5 h-5 text-theme-accent" />
            <span>Backup Database oleh Admin (JSON, Excel &amp; CSV)</span>
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Unduh salinan cadangan data portal secara utuh atau per modul. File backup JSON dapat diunggah kembali kapan saja untuk pemulihan penuh.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* JSON Backup */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <FileJson className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  Backup JSON (.json)
                </h3>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Format standar pemulihan penuh (mendukung seluruh relasi data, foto, tukang, bagan undian, dan pengaturan).
              </p>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Pilih Cakupan Data
                </label>
                <select
                  value={jsonScope}
                  onChange={(e) => setJsonScope(e.target.value as BackupScope)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  {BACKUP_SCOPE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="button"
              disabled={exportBusy !== null}
              onClick={() => void handleExportJson()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold bg-theme-primary rounded-lg cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{exportBusy === 'json' ? 'Menyiapkan JSON...' : 'Download Backup JSON'}</span>
            </button>
          </div>

          {/* Excel XLSX Backup */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  Backup Excel Multi-Sheet (.xlsx)
                </h3>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Satu file workbook berisi 9 sheet rapi (Ringkasan DB, Jalur, Iven, Putaran, Hilir, Pengguna, Artikel, Pengumuman, dan Saran) untuk arsip laporan panitia.
              </p>
            </div>
            <button
              type="button"
              disabled={exportBusy !== null}
              onClick={() => void handleExportExcel()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>{exportBusy === 'xlsx' ? 'Menyusun Excel...' : 'Download Workbook Excel'}</span>
            </button>
          </div>

          {/* CSV Table Backup */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  Backup Tabel CSV (.csv)
                </h3>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Ekspor satu tabel spesifik dalam format CSV UTF-8 agar mudah dibuka di Excel, Google Sheets, atau diolah ulang.
              </p>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Pilih Tabel
                </label>
                <select
                  value={csvTable}
                  onChange={(e) => setCsvTable(e.target.value as CsvBackupTable)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  {CSV_TABLE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="button"
              disabled={exportBusy !== null}
              onClick={() => void handleExportCsv()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold bg-slate-800 hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600 text-white rounded-lg cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{exportBusy === 'csv' ? 'Menyiapkan CSV...' : 'Download Tabel CSV'}</span>
            </button>
          </div>
        </div>

        {exportNotice && (
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{exportNotice}</span>
          </p>
        )}
        {exportError && (
          <p className="text-xs font-medium text-red-700 dark:text-red-300">{exportError}</p>
        )}
      </div>

      {/* Restore from JSON Backup */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-theme-primary" />
              <span>Pulihkan (Restore) dari File Backup JSON</span>
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Unggah file backup <span className="font-mono">.json</span> hasil unduhan menu ini untuk memulihkan atau menggabungkan ulang data ke database server{firebaseEnabled ? ' dan Firebase' : ''}.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg cursor-pointer shrink-0 self-start sm:self-auto">
            <Upload className="w-4 h-4" />
            <span>Pilih File Backup (.json)</span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleSelectBackupFile(e)}
              className="sr-only"
            />
          </label>
        </div>

        {restorePreview && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Pratinjau File: {restoreFilename} ({formatBytes(restorePreview.fileBytes)})
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  {restorePreview.exportedAt
                    ? `Diekspor pada ${formatDateTime(Date.parse(restorePreview.exportedAt) || null)}`
                    : 'File JSON tervalidasi'}{' '}
                  · Total {restorePreview.totalRecords} item siap dipulihkan
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={restoreBusy}
                  onClick={() => {
                    setRestorePreview(null);
                    setRestoreFilename('');
                  }}
                  className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={restoreBusy}
                  onClick={() => void handleConfirmRestore()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold bg-theme-primary rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${restoreBusy ? 'animate-spin' : ''}`} />
                  <span>{restoreBusy ? 'Memulihkan Data...' : 'Pulihkan Data Sekarang'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 text-xs">
              <div className="bg-white dark:bg-slate-900 rounded-lg p-2 border border-slate-200 dark:border-slate-800">
                <p className="text-[11px] text-slate-500">Jalur</p>
                <p className="font-mono font-bold">{restorePreview.counts.jalur}</p>
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-lg p-2 border border-slate-200 dark:border-slate-800">
                <p className="text-[11px] text-slate-500">Iven</p>
                <p className="font-mono font-bold">{restorePreview.counts.events}</p>
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-lg p-2 border border-slate-200 dark:border-slate-800">
                <p className="text-[11px] text-slate-500">Putaran &amp; Hilir</p>
                <p className="font-mono font-bold">
                  {restorePreview.counts.rounds} / {restorePreview.counts.matches}
                </p>
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-lg p-2 border border-slate-200 dark:border-slate-800">
                <p className="text-[11px] text-slate-500">Pengguna</p>
                <p className="font-mono font-bold">{restorePreview.counts.users}</p>
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-lg p-2 border border-slate-200 dark:border-slate-800">
                <p className="text-[11px] text-slate-500">Artikel &amp; Pengumuman</p>
                <p className="font-mono font-bold">
                  {restorePreview.counts.articles} / {restorePreview.counts.announcements}
                </p>
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-lg p-2 border border-slate-200 dark:border-slate-800">
                <p className="text-[11px] text-slate-500">Pengaturan Portal</p>
                <p className="font-mono font-bold">{restorePreview.counts.appSettings} modul</p>
              </div>
            </div>
          </div>
        )}

        {restoreResult && (
          <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Pemulihan berhasil ({formatDateTime(restoreResult.restoredAt)}): {restoreResult.counts.jalur} jalur,{' '}
              {restoreResult.counts.events} iven, {restoreResult.counts.rounds} putaran,{' '}
              {restoreResult.counts.matches} hilir, {restoreResult.counts.articles} artikel,{' '}
              {restoreResult.counts.users} pengguna, dan {restoreResult.counts.appSettings} modul pengaturan dipulihkan.
            </span>
          </div>
        )}

        {restoreError && (
          <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 px-4 py-3 text-xs text-red-700 dark:text-red-300">
            {restoreError}
          </div>
        )}
      </div>
    </div>
  );
}
