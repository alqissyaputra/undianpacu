import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Link2,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  type AppsScriptPublicStatus,
  fetchAdminDatabaseBackupPayload,
  fetchAppsScriptStatus,
  pullAndRestoreFromAppsScript,
  saveAppsScriptConfig,
  testAppsScriptConnection,
  triggerAppsScriptSyncNow,
} from '../lib/apiService';
import {
  generateGoogleAppsScriptCode,
  generateRandomSyncSecretHex,
} from '../lib/appsScriptCodeGen';
import { formatDateTime } from '../lib/format';
import {
  createAndPopulateDatabaseSpreadsheet,
  extractSpreadsheetIdFromInput,
  GoogleSheetsAuthExpiredError,
  overwriteExistingDatabaseSpreadsheet,
} from '../lib/googleSheetsApi';
import type { SheetDatabasePayload } from '../lib/sheetsPayloadMapper';

interface AppsScriptSheetsPanelProps {
  onRestoredData: () => Promise<void>;
  onStatsChanged?: () => Promise<void>;
}

type ConfirmModalState =
  | null
  | {
      type: 'overwrite_sheet';
      spreadsheetId: string;
    }
  | {
      type: 'pull_restore';
    };

export function AppsScriptSheetsPanel({
  onRestoredData,
  onStatsChanged,
}: AppsScriptSheetsPanelProps) {
  const {
    sheetsAccessToken,
    connectGoogleSheets,
    clearSheetsAccessToken,
    sheetsOAuthEnabled,
  } = useAuth();

  const [status, setStatus] = useState<AppsScriptPublicStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [scriptUrlInput, setScriptUrlInput] = useState('');
  const [secretInput, setSecretInput] = useState('');
  const [generatedInitialSecret] = useState(() => generateRandomSyncSecretHex(20));
  const [showSecret, setShowSecret] = useState(false);

  const [manualSheetInput, setManualSheetInput] = useState('');
  const [enabledInput, setEnabledInput] = useState(true);
  const [autoHydrateInput, setAutoHydrateInput] = useState(true);

  const [codePreviewOpen, setCodePreviewOpen] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);

  const [creatingSheet, setCreatingSheet] = useState(false);
  const [overwritingSheet, setOverwritingSheet] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [pullingRestore, setPullingRestore] = useState(false);
  const [attachingSheet, setAttachingSheet] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalState>(null);

  const applyServerStatus = useCallback((next: AppsScriptPublicStatus, preserveDraftInputs = false) => {
    setStatus(next);
    if (!preserveDraftInputs) {
      setScriptUrlInput(next.scriptUrl || '');
      setEnabledInput(next.enabled || !next.scriptUrl);
      setAutoHydrateInput(next.autoHydrateOnEmpty);
      if (next.spreadsheetUrl) {
        setManualSheetInput(next.spreadsheetUrl);
      } else if (next.spreadsheetId) {
        setManualSheetInput(next.spreadsheetId);
      }
    }
  }, []);

  const loadStatus = useCallback(
    async (preserveInputs = false) => {
      setLoading(true);
      setLoadError(null);
      try {
        const res = await fetchAppsScriptStatus();
        applyServerStatus(res, preserveInputs);
      } catch (err) {
        setLoadError(
          err instanceof Error ? err.message : 'Gagal memuat status sinkronisasi Google Sheet.'
        );
      } finally {
        setLoading(false);
      }
    },
    [applyServerStatus]
  );

  useEffect(() => {
    void loadStatus(false);
  }, [loadStatus]);

  // Effective secret embedded into Code.gs preview
  const effectiveCodeSecret = useMemo(() => {
    if (secretInput.trim()) return secretInput.trim();
    if (status?.hasSecret) return 'ISI_TOKEN_RAHASIA_YANG_SUDAH_TERSIMPAN';
    return generatedInitialSecret;
  }, [secretInput, status?.hasSecret, generatedInitialSecret]);

  const effectiveSpreadsheetId = status?.spreadsheetId || '';

  const appsScriptCode = useMemo(
    () =>
      generateGoogleAppsScriptCode({
        spreadsheetId: effectiveSpreadsheetId,
        secretToken: effectiveCodeSecret,
      }),
    [effectiveSpreadsheetId, effectiveCodeSecret]
  );

  const resolveSecretToPersist = useCallback((): string | undefined => {
    if (secretInput.trim()) return secretInput.trim();
    if (!status?.hasSecret) return generatedInitialSecret;
    return undefined;
  }, [secretInput, status?.hasSecret, generatedInitialSecret]);

  const acquireSheetsToken = useCallback(async (): Promise<string> => {
    if (sheetsAccessToken) return sheetsAccessToken;
    return connectGoogleSheets();
  }, [sheetsAccessToken, connectGoogleSheets]);

  const handleCreateNewGoogleSheet = async () => {
    setCreatingSheet(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      let token = await acquireSheetsToken();
      const payload = (await fetchAdminDatabaseBackupPayload()) as unknown as SheetDatabasePayload;

      let created;
      try {
        created = await createAndPopulateDatabaseSpreadsheet(token, payload);
      } catch (err) {
        if (err instanceof GoogleSheetsAuthExpiredError) {
          clearSheetsAccessToken();
          token = await connectGoogleSheets();
          created = await createAndPopulateDatabaseSpreadsheet(token, payload);
        } else {
          throw err;
        }
      }

      const secretToSave = resolveSecretToPersist();
      const updated = await saveAppsScriptConfig({
        spreadsheetId: created.spreadsheetId,
        spreadsheetUrl: created.spreadsheetUrl,
        ...(secretToSave ? { secretToken: secretToSave } : {}),
      });
      applyServerStatus(updated, true);
      setManualSheetInput(created.spreadsheetUrl);
      if (secretToSave && !secretInput.trim()) {
        setSecretInput(secretToSave);
      }
      setNotice(
        `Google Sheet database berhasil dibuat & diisi otomatis (${created.totalRowsWritten} baris di 13 tab)! Buka Sheet Anda di bawah, lalu salin Code.gs pada Langkah 2 untuk mengambil URL script.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal membuat Google Sheet otomatis di akun Google Anda.'
      );
    } finally {
      setCreatingSheet(false);
    }
  };

  const handleConfirmOverwriteExistingSheet = async (spreadsheetId: string) => {
    setConfirmModal(null);
    setOverwritingSheet(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      let token = await acquireSheetsToken();
      const payload = (await fetchAdminDatabaseBackupPayload()) as unknown as SheetDatabasePayload;

      let result;
      try {
        result = await overwriteExistingDatabaseSpreadsheet(token, spreadsheetId, payload);
      } catch (err) {
        if (err instanceof GoogleSheetsAuthExpiredError) {
          clearSheetsAccessToken();
          token = await connectGoogleSheets();
          result = await overwriteExistingDatabaseSpreadsheet(token, spreadsheetId, payload);
        } else {
          throw err;
        }
      }

      const updated = await saveAppsScriptConfig({
        spreadsheetId: result.spreadsheetId,
        spreadsheetUrl: result.spreadsheetUrl,
      });
      applyServerStatus(updated, true);
      setNotice(
        `Isi Google Sheet berhasil diperbarui penuh (${result.totalRowsWritten} baris ditulis ke 13 tab database).`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memperbarui isi Google Sheet via Google API.'
      );
    } finally {
      setOverwritingSheet(false);
    }
  };

  const handleAttachManualSheet = async () => {
    const cleanId = extractSpreadsheetIdFromInput(manualSheetInput);
    if (!cleanId) {
      setErrorMsg(
        'Masukkan link Google Spreadsheet (https://docs.google.com/spreadsheets/d/...) atau ID Spreadsheet yang valid.'
      );
      return;
    }
    setAttachingSheet(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const sheetUrl = `https://docs.google.com/spreadsheets/d/${cleanId}/edit`;
      const secretToSave = resolveSecretToPersist();
      const updated = await saveAppsScriptConfig({
        spreadsheetId: cleanId,
        spreadsheetUrl: sheetUrl,
        ...(secretToSave ? { secretToken: secretToSave } : {}),
      });
      applyServerStatus(updated, true);
      setManualSheetInput(sheetUrl);
      setNotice(`Google Sheet (${cleanId}) berhasil ditautkan. Lanjutkan menyalin Code.gs di Langkah 2.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menautkan Google Sheet.');
    } finally {
      setAttachingSheet(false);
    }
  };

  const handleRegenerateSecret = () => {
    const next = generateRandomSyncSecretHex(20);
    setSecretInput(next);
    setShowSecret(true);
    setNotice(
      'Token rahasia baru dibuat. Pastikan Anda juga menyalin ulang Code.gs yang baru ke Apps Script lalu klik Simpan & Uji Koneksi.'
    );
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(appsScriptCode);
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 2500);
    } catch {
      setErrorMsg('Browser memblokir salin otomatis. Buka pratinjau kode lalu salin manual.');
    }
  };

  const handleDownloadCodeGs = () => {
    const blob = new Blob([appsScriptCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Code.gs';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleSaveAndTestConnection = async () => {
    setTestingConn(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const secretToSave = resolveSecretToPersist();
      const savedFirst = await saveAppsScriptConfig({
        scriptUrl: scriptUrlInput.trim(),
        ...(secretToSave ? { secretToken: secretToSave } : {}),
        enabled: true,
        autoHydrateOnEmpty: autoHydrateInput,
      });

      const testRes = await testAppsScriptConnection({
        scriptUrl: scriptUrlInput.trim() || savedFirst.scriptUrl,
        ...(secretToSave ? { secretToken: secretToSave } : {}),
      });

      const refreshed = await saveAppsScriptConfig({
        enabled: true,
        autoHydrateOnEmpty: autoHydrateInput,
        spreadsheetId: testRes.spreadsheetId || savedFirst.spreadsheetId,
        spreadsheetUrl: testRes.spreadsheetUrl || savedFirst.spreadsheetUrl,
      });
      applyServerStatus(refreshed, false);
      setSecretInput('');
      setNotice(
        `Koneksi Apps Script berhasil ke "${testRes.spreadsheetName}" (${testRes.tabs.length} tab terdeteksi). Sinkronisasi otomatis sekarang AKTIF.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal terhubung ke Web App Apps Script. Periksa URL & akses "Anyone / Siapa saja".'
      );
    } finally {
      setTestingConn(false);
    }
  };

  const handleSaveSettingsOnly = async () => {
    setSavingConfig(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const secretToSave = resolveSecretToPersist();
      const updated = await saveAppsScriptConfig({
        enabled: enabledInput,
        scriptUrl: scriptUrlInput.trim(),
        ...(secretToSave ? { secretToken: secretToSave } : {}),
        autoHydrateOnEmpty: autoHydrateInput,
      });
      applyServerStatus(updated, false);
      setSecretInput('');
      setNotice('Pengaturan sinkronisasi otomatis Google Apps Script berhasil disimpan.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menyimpan pengaturan Google Apps Script.'
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncingNow(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const secretToSave = resolveSecretToPersist();
      if (
        scriptUrlInput.trim() &&
        (scriptUrlInput.trim() !== (status?.scriptUrl || '') || secretToSave)
      ) {
        await saveAppsScriptConfig({
          scriptUrl: scriptUrlInput.trim(),
          ...(secretToSave ? { secretToken: secretToSave } : {}),
          enabled: enabledInput,
          autoHydrateOnEmpty: autoHydrateInput,
        });
      }
      const res = await triggerAppsScriptSyncNow();
      applyServerStatus(res.status, true);
      setNotice(
        `Seluruh database berhasil disinkronkan ke Google Sheet (${res.counts.jalur ?? 0} jalur, ${res.counts.events ?? 0} iven, ${res.counts.matches ?? 0} hilir, ${res.counts.users ?? 0} pengguna, ${res.counts.articles ?? 0} artikel).`
      );
      if (onStatsChanged) {
        await onStatsChanged();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menyinkronkan data ke Google Sheet.'
      );
    } finally {
      setSyncingNow(false);
    }
  };

  const handleConfirmPullRestore = async () => {
    setConfirmModal(null);
    setPullingRestore(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await pullAndRestoreFromAppsScript();
      applyServerStatus(res.status, true);
      setNotice(
        `Data berhasil ditarik dari Google Sheet ke database server: ${res.result.counts.jalur} jalur, ${res.result.counts.events} iven, ${res.result.counts.matches} hilir, ${res.result.counts.users} pengguna.`
      );
      await onRestoredData();
      if (onStatsChanged) {
        await onStatsChanged();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menarik data dari Google Sheet.'
      );
    } finally {
      setPullingRestore(false);
    }
  };

  const anyBusy =
    creatingSheet ||
    overwritingSheet ||
    testingConn ||
    savingConfig ||
    syncingNow ||
    pullingRestore ||
    attachingSheet;

  return (
    <div className="bg-white dark:bg-slate-900 border-2 border-emerald-200 dark:border-emerald-800/60 rounded-xl p-5 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 dark:bg-emerald-950/60 dark:border-emerald-800/60 dark:text-emerald-300 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                Database Google Sheet &amp; Auto-Sync Apps Script
              </h2>
              <span
                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-md border ${
                  status?.enabled && status.scriptUrl
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60'
                    : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60'
                }`}
              >
                {status?.enabled && status.scriptUrl
                  ? status.syncInFlight || status.lastSyncStatus === 'syncing'
                    ? 'Menyinkronkan Otomatis...'
                    : 'Auto-Sync Aktif'
                  : 'Menunggu Alamat Script'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Pindahkan seluruh 13 tabel database portal ke Google Spreadsheet Anda dan aktifkan sinkronisasi otomatis via Google Apps Script setiap ada perubahan data.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={loading || anyBusy}
          onClick={() => void loadStatus(true)}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer disabled:opacity-50 self-start lg:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Muat Ulang Status</span>
        </button>
      </div>

      {loadError && (
        <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
          {loadError}
        </div>
      )}

      {notice && (
        <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 px-4 py-3 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* STEP 1: Create & Populate Google Spreadsheet */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Langkah 1 — Buat Google Sheet Database (Terisi 13 Tabel Otomatis)
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
              Klik tombol di samping untuk langsung membuat Google Spreadsheet baru di Google Drive Anda beserta seluruh data saat ini, lalu buka untuk mengambil alamat Apps Script-nya.
            </p>
          </div>
          {sheetsOAuthEnabled && (
            <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
              {sheetsAccessToken && (
                <button
                  type="button"
                  disabled={anyBusy}
                  onClick={() => {
                    clearSheetsAccessToken();
                    setNotice('Sesi Google Sheets Admin diputus. Anda dapat menghubungkan ulang kapan saja.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Google Admin Terhubung (Putus)</span>
                </button>
              )}
              <button
                type="button"
                disabled={anyBusy}
                onClick={() => void handleCreateNewGoogleSheet()}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                <Sparkles className={`w-4 h-4 ${creatingSheet ? 'animate-spin' : ''}`} />
                <span>
                  {creatingSheet
                    ? 'Membuat & Mengisi Sheet...'
                    : sheetsAccessToken
                    ? 'Buat Google Sheet Baru Sekarang'
                    : 'Hubungkan Google & Buat Sheet'}
                </span>
              </button>
            </div>
          )}
        </div>

        {status?.spreadsheetUrl ? (
          <div className="rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/60 p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Google Sheet Database Terhubung</span>
              </p>
              <p className="mt-0.5 text-[11px] font-mono text-slate-600 dark:text-slate-400 truncate">
                ID: {status.spreadsheetId}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={status.spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-theme-primary rounded-lg"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Buka Google Sheet Database</span>
              </a>
              {sheetsOAuthEnabled && (
                <button
                  type="button"
                  disabled={anyBusy}
                  onClick={() =>
                    setConfirmModal({
                      type: 'overwrite_sheet',
                      spreadsheetId: status.spreadsheetId,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  <span>{overwritingSheet ? 'Memperbarui...' : 'Perbarui Isi Sheet via Google API'}</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 text-[11px] text-slate-600 dark:text-slate-400 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              Belum ada Google Spreadsheet tertaut. Anda dapat menekan tombol hijau di atas atau buat kosong di{' '}
              <a
                href="https://sheets.new"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-theme-primary underline"
              >
                sheets.new
              </a>{' '}
              lalu tempel linknya di bawah.
            </span>
          </div>
        )}

        {/* Optional manual Spreadsheet URL attach */}
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={manualSheetInput}
            onChange={(e) => setManualSheetInput(e.target.value)}
            placeholder="Atau tempel URL / ID Google Spreadsheet (https://docs.google.com/spreadsheets/d/...)"
            className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-mono"
          />
          <button
            type="button"
            disabled={anyBusy || !manualSheetInput.trim()}
            onClick={() => void handleAttachManualSheet()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600 text-white rounded-lg cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>{attachingSheet ? 'Menautkan...' : 'Tautkan ID Sheet'}</span>
          </button>
        </div>
      </div>

      {/* STEP 2: Copy Apps Script Code.gs */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Langkah 2 — Salin Kode Apps Script (<span className="font-mono">Code.gs</span>) &amp; Deploy Web App
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
              Buka Google Sheet Anda → menu <span className="font-semibold">Ekstensi (Extensions) → Apps Script</span> → tempel kode di bawah → <span className="font-semibold">Deploy → New deployment → Web app</span> (Jalankan sebagai: <span className="font-semibold">Me</span>, Akses: <span className="font-semibold">Anyone</span>).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-theme-primary rounded-lg cursor-pointer"
            >
              {codeCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{codeCopied ? 'Kode Code.gs Disalin' : 'Salin Kode Code.gs'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadCodeGs}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Code.gs</span>
            </button>
            <button
              type="button"
              onClick={() => setCodePreviewOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>{codePreviewOpen ? 'Tutup Kode' : 'Lihat Kode'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2">
            <span className="text-slate-500">SPREADSHEET_ID di Code.gs: </span>
            <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
              {effectiveSpreadsheetId || '(Otomatis pakai Sheet aktif)'}
            </span>
          </div>
          <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0 truncate">
              <span className="text-slate-500">SYNC_SECRET: </span>
              <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                {status?.hasSecret && !secretInput.trim()
                  ? '(Tersimpan aman di server)'
                  : effectiveCodeSecret}
              </span>
            </div>
            <button
              type="button"
              onClick={handleRegenerateSecret}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-theme-primary hover:underline shrink-0 cursor-pointer"
            >
              <KeyRound className="w-3 h-3" />
              <span>Buat Token Baru</span>
            </button>
          </div>
        </div>

        {status?.hasSecret && !secretInput.trim() && (
          <p className="text-[11px] text-amber-700 dark:text-amber-300">
            Catatan: Karena token keamanan lama tersimpan tersembunyi di server, klik <span className="font-semibold">Buat Token Baru</span> jika Anda baru akan menyalin <span className="font-mono">Code.gs</span> agar token di script dan server sama persis.
          </p>
        )}

        {codePreviewOpen && (
          <pre className="max-h-72 overflow-auto rounded-lg bg-slate-950 text-slate-100 p-3.5 text-[11px] font-mono leading-relaxed border border-slate-800">
            <code>{appsScriptCode}</code>
          </pre>
        )}
      </div>

      {/* STEP 3: Paste Script URL & Auto-Sync Control */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 sm:p-5 space-y-4">
        <div>
          <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
            Langkah 3 — Tempel Alamat Script Web App &amp; Aktifkan Sinkronisasi Otomatis
          </p>
          <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
            Setelah <span className="font-semibold">Deploy</span> di Apps Script selesai, tempel URL <span className="font-mono">/exec</span> di bawah. Setiap perubahan jalur, iven, undian, pemenang, artikel, pengguna, maupun pengaturan portal akan langsung tersinkron ke Google Sheet.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Alamat Script Web App Google Apps Script
            </label>
            <input
              type="url"
              value={scriptUrlInput}
              onChange={(e) => setScriptUrlInput(e.target.value)}
              disabled={Boolean(status?.envWebhookActive)}
              placeholder="https://script.google.com/macros/s/AKfycb.../exec"
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-mono disabled:opacity-60"
            />
            {status?.envWebhookActive && (
              <p className="mt-1 text-[11px] text-slate-500">
                Diatur melalui variabel environment server (<span className="font-mono">APPS_SCRIPT_WEBHOOK_URL</span>).
              </p>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Token Rahasia Apps Script (<span className="font-mono">SYNC_SECRET</span>)
            </label>
            <div className="relative flex items-center">
              <input
                type={showSecret ? 'text' : 'password'}
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                disabled={Boolean(status?.envSecretActive)}
                placeholder={
                  status?.hasSecret
                    ? 'Tersimpan aman — kosongkan jika tidak diubah'
                    : generatedInitialSecret
                }
                className="w-full pl-3 pr-10 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-mono disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowSecret((v) => !v)}
                aria-label={showSecret ? 'Sembunyikan token' : 'Tampilkan token'}
                className="absolute right-2.5 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer"
              >
                {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-4 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={enabledInput}
              onChange={(e) => setEnabledInput(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span className="font-medium text-slate-800 dark:text-slate-200">
              Aktifkan sinkronisasi otomatis setiap data berubah
            </span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoHydrateInput}
              onChange={(e) => setAutoHydrateInput(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span className="font-medium text-slate-800 dark:text-slate-200">
              Pulihkan otomatis dari Sheet jika database server kosong
            </span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={anyBusy || !scriptUrlInput.trim()}
            onClick={() => void handleSaveAndTestConnection()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Play className={`w-3.5 h-3.5 ${testingConn ? 'animate-spin' : ''}`} />
            <span>{testingConn ? 'Menguji Koneksi...' : 'Simpan & Uji Koneksi'}</span>
          </button>

          <button
            type="button"
            disabled={anyBusy}
            onClick={() => void handleSaveSettingsOnly()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingConfig ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
          </button>

          <button
            type="button"
            disabled={anyBusy || (!scriptUrlInput.trim() && !status?.scriptUrl)}
            onClick={() => void handleSyncNow()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold bg-theme-primary rounded-lg cursor-pointer disabled:opacity-50"
          >
            <CloudUpload className={`w-4 h-4 ${syncingNow ? 'animate-pulse' : ''}`} />
            <span>{syncingNow ? 'Menyinkronkan ke Sheet...' : 'Sinkronkan Semua Data Sekarang'}</span>
          </button>

          <button
            type="button"
            disabled={anyBusy || !status?.scriptUrl}
            onClick={() => setConfirmModal({ type: 'pull_restore' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 dark:text-amber-200 dark:border-amber-800/60 rounded-lg cursor-pointer disabled:opacity-50"
          >
            <CloudDownload className={`w-4 h-4 ${pullingRestore ? 'animate-pulse' : ''}`} />
            <span>{pullingRestore ? 'Menarik Data Sheet...' : 'Tarik & Pulihkan dari Google Sheet'}</span>
          </button>
        </div>

        {/* Last Sync Telemetry */}
        {status && (status.lastSyncedAt || status.lastSyncMessage) && (
          <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-block w-2 h-2 rounded-full ${
                    status.lastSyncStatus === 'ok'
                      ? 'bg-emerald-500'
                      : status.lastSyncStatus === 'error'
                      ? 'bg-red-500'
                      : 'bg-amber-500'
                  }`}
                />
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {status.lastSyncMessage || 'Status sinkronisasi Apps Script'}
                </span>
              </div>
              {status.lastSyncedAt && (
                <span className="text-[11px] font-mono text-slate-500">
                  Terakhir sinkron: {formatDateTime(status.lastSyncedAt)}
                </span>
              )}
            </div>
            {status.lastSyncedCounts && (
              <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-mono text-slate-600 dark:text-slate-400">
                <span>Jalur: {status.lastSyncedCounts.jalur ?? 0}</span>
                <span>· Iven: {status.lastSyncedCounts.events ?? 0}</span>
                <span>· Putaran: {status.lastSyncedCounts.rounds ?? 0}</span>
                <span>· Hilir: {status.lastSyncedCounts.matches ?? 0}</span>
                <span>· Pengguna: {status.lastSyncedCounts.users ?? 0}</span>
                <span>· Artikel: {status.lastSyncedCounts.articles ?? 0}</span>
                <span>· Pengumuman: {status.lastSyncedCounts.announcements ?? 0}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Explicit Confirmation Modal (No window.confirm) */}
      {confirmModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  {confirmModal.type === 'overwrite_sheet'
                    ? 'Konfirmasi Perbarui Isi Google Sheet'
                    : 'Konfirmasi Pulihkan Database dari Google Sheet'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {confirmModal.type === 'overwrite_sheet'
                ? 'Seluruh tab database pada Google Spreadsheet yang tertaut akan dikosongkan dan ditulis ulang menggunakan data terbaru dari server Undian Pacu saat ini. Lanjutkan?'
                : 'Seluruh tabel database server akan diperbarui / ditimpa dengan data yang tersimpan di Google Sheet melalui Apps Script. Pastikan data pada Google Sheet sudah benar sebelum melanjutkan.'}
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="px-3.5 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmModal.type === 'overwrite_sheet') {
                    void handleConfirmOverwriteExistingSheet(confirmModal.spreadsheetId);
                  } else {
                    void handleConfirmPullRestore();
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  {confirmModal.type === 'overwrite_sheet'
                    ? 'Ya, Perbarui Google Sheet'
                    : 'Ya, Tarik & Pulihkan'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
