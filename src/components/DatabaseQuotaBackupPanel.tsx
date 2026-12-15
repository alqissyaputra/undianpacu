import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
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
  formatBytes,
  inspectJsonBackupText,
} from '../lib/databaseBackup';
import { formatDateTime } from '../lib/format';
import type { DatabaseQuotaReport, DatabaseRestoreResult } from '../types/models';

interface DatabaseQuotaBackupPanelProps {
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

const STANDALONE_ENV_TEMPLATE = `NODE_ENV=production
PORT=3000
APP_URL=https://domain-anda.com

# PostgreSQL Database (isi DATABASE_URL atau parameter SQL_* terpisah)
DATABASE_URL=postgresql://USER_DB:PASSWORD_DB@localhost:5432/NAMA_DB
SQL_SSL=false

# Google Sheets Apps Script Auto-Sync (Opsional jika diatur via UI Admin)
APPS_SCRIPT_WEBHOOK_URL=
APPS_SCRIPT_SECRET=

# Login Admin Utama (/admin1)
ADMIN_EMAIL=alkissaputra@gmail.com
ADMIN_PASSWORD=
`;

export function DatabaseQuotaBackupPanel({ onRestoredData }: DatabaseQuotaBackupPanelProps) {
  const [stats, setStats] = useState<DatabaseQuotaReport | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);

  const [jsonScope, setJsonScope] = useState<BackupScope>('all');
  const [csvTable, setCsvTable] = useState<CsvBackupTable>('jalur');
  const [exportBusy, setExportBusy] = useState<'json' | 'xlsx' | 'csv' | 'sql' | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [envCopied, setEnvCopied] = useState(false);

  const [restorePreview, setRestorePreview] = useState<BackupPreviewInfo | null>(null);
  const [restoreFilename, setRestoreFilename] = useState('');
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreResult, setRestoreResult] = useState<DatabaseRestoreResult | null>(null);

  const loadStats = async () => {
    setStatsLoading(true);
    setStatsError(null);
    try {
      const report = await fetchAdminDatabaseStats();
      setStats(report);
    } catch (err) {
      setStatsError(err instanceof Error ? err.message : 'Gagal memuat statistik database.');
    } finally {
      setStatsLoading(false);
    }
  };

  useEffect(() => {
    void loadStats();
  }, []);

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
        `Dump SQL PostgreSQL berhasil diunduh: ${res.filename} (${res.totalStatements} perintah SQL, ${formatBytes(res.bytes)}).`
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Gagal menyusun dump SQL PostgreSQL.');
    } finally {
      setExportBusy(null);
    }
  };

  const handleCopyEnvTemplate = async () => {
    try {
      await navigator.clipboard.writeText(STANDALONE_ENV_TEMPLATE);
      setEnvCopied(true);
      setTimeout(() => setEnvCopied(false), 2500);
    } catch {
      setExportError(
        'Tidak dapat menyalin otomatis ke clipboard browser. Salin manual dari panduan HOSTINGER_DEPLOY.md.'
      );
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
      await Promise.all([onRestoredData(), loadStats()]);
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Gagal memulihkan data dari backup JSON.');
    } finally {
      setRestoreBusy(false);
    }
  };

  const usedStorageBytes = stats?.estimatedBackupBytes ?? 0;
  const totalUserTableBytes =
    stats?.userTablesBytes ||
    (stats?.tables || []).reduce((sum, item) => sum + item.sizeBytes, 0) ||
    1;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            Database PostgreSQL, Google Sheet &amp; Pusat Backup
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Database utama berjalan penuh di PostgreSQL dan tersinkron otomatis ke Google Sheets via Apps Script tanpa ketergantungan pihak ketiga.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadStats()}
            disabled={statsLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${statsLoading ? 'animate-spin' : ''}`} />
            <span>Perbarui Statistik</span>
          </button>
        </div>
      </div>

      {statsError && (
        <div className="p-3.5 text-xs text-red-700 bg-red-50 border border-red-200 dark:bg-red-950/40 dark:border-red-800/60 dark:text-red-300 rounded-lg">
          {statsError}
        </div>
      )}

      {/* Google Sheets & Apps Script Auto-Sync Database */}
      <AppsScriptSheetsPanel onRestoredData={onRestoredData} onStatsChanged={loadStats} />

      {/* PostgreSQL & Hostinger Deployment Toolkit */}
      <div className="bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 dark:bg-emerald-950/60 dark:border-emerald-800/60 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Server className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  Server PostgreSQL &amp; Ekspor Hosting Mandiri
                </h2>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60">
                  Database Mandiri Aktif
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Ekspor seluruh isi database ke skrip SQL PostgreSQL (<span className="font-mono">.sql</span>) atau JSON lengkap agar mudah dipindahkan ke VPS atau hosting Node.js &amp; PostgreSQL seperti Hostinger.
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
              onClick={() => void handleCopyEnvTemplate()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
            >
              {envCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{envCopied ? 'Template .env Disalin' : 'Salin Template .env'}</span>
            </button>
          </div>
        </div>

        {/* 4-step deployment guide summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <p className="font-bold text-slate-900 dark:text-slate-100">1. Unduh Paket Data</p>
            <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
              Klik <span className="font-semibold">Download Dump SQL</span> dan <span className="font-semibold">Full JSON</span> sebagai cadangan penuh.
            </p>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <p className="font-bold text-slate-900 dark:text-slate-100">2. Siapkan PostgreSQL</p>
            <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
              Buat database PostgreSQL di server/Hostinger lalu atur <span className="font-mono">DATABASE_URL</span> di file <span className="font-mono">.env</span>.
            </p>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <p className="font-bold text-slate-900 dark:text-slate-100">3. Build &amp; Jalankan Server</p>
            <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
              Jalankan <span className="font-mono">npm run build:hostinger</span> lalu <span className="font-mono">npm run start:hostinger</span> (tabel dibuat otomatis).
            </p>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <p className="font-bold text-slate-900 dark:text-slate-100">4. Klaim Admin &amp; Restore</p>
            <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
              Buka <span className="font-mono">/admin1</span>, buat kata sandi admin, lalu impor <span className="font-mono">.sql</span>, JSON, atau tarik langsung dari Google Sheet.
            </p>
          </div>
        </div>
      </div>

      {/* Top KPI Cards */}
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

      {/* Per-Table Storage Breakdown */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            Rincian Kapasitas Tabel PostgreSQL Server
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Distribusi ukuran dan jumlah baris pada seluruh tabel database utama.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-3 px-5">Modul Data</th>
                <th className="py-3 px-4 font-mono">Nama Tabel</th>
                <th className="py-3 px-4 text-right">Baris Tersimpan</th>
                <th className="py-3 px-4 text-right">Ukuran Terpakai</th>
                <th className="py-3 px-5 text-right">Porsi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {(stats?.tables || []).map((t) => {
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
                    <td className="py-2.5 px-4 text-right font-mono text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                      {formatBytes(t.sizeBytes)}
                    </td>
                    <td className="py-2.5 px-5 text-right font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                      {sharePct}%
                    </td>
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
              Unggah file backup <span className="font-mono">.json</span> hasil unduhan menu ini untuk memulihkan atau menggabungkan ulang data ke database server PostgreSQL.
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
