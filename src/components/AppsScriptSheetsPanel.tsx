import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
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
  DEFAULT_APPS_SCRIPT_WEBHOOK_URL,
  DEFAULT_DATABASE_SPREADSHEET_ID,
  DEFAULT_DATABASE_SPREADSHEET_URL,
  extractSpreadsheetIdFromInput,
  GoogleSheetsAuthExpiredError,
} from '../lib/googleSheetsApi';
import type { SheetDatabasePayload } from '../lib/sheetsPayloadMapper';

interface AppsScriptSheetsPanelProps {
  onRestoredData: () => Promise<void>;
  onStatsChanged?: () => Promise<void>;
}

type ConfirmModalState =
  | null
  | {
      type: 'enable_auto_sync';
      spreadsheetId: string;
      spreadsheetUrl: string;
    }
  | {
      type: 'overwrite_sheet';
      spreadsheetId: string;
      spreadsheetUrl: string;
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
    syncVersion,
  } = useAuth();

  const [status, setStatus] = useState<AppsScriptPublicStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [scriptUrlInput, setScriptUrlInput] = useState(DEFAULT_APPS_SCRIPT_WEBHOOK_URL);
  const [secretInput, setSecretInput] = useState('');
  const [generatedInitialSecret] = useState(() => generateRandomSyncSecretHex(20));
  const [showSecret, setShowSecret] = useState(false);

  const [manualSheetInput, setManualSheetInput] = useState(DEFAULT_DATABASE_SPREADSHEET_URL);
  const [enabledInput, setEnabledInput] = useState(true);
  const [autoHydrateInput, setAutoHydrateInput] = useState(true);

  const [codePreviewOpen, setCodePreviewOpen] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);

  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [creatingSheet, setCreatingSheet] = useState(false);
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
      setScriptUrlInput(next.scriptUrl || DEFAULT_APPS_SCRIPT_WEBHOOK_URL);
      setEnabledInput(next.enabled);
      setAutoHydrateInput(next.autoHydrateOnEmpty);
      if (next.spreadsheetUrl) {
        setManualSheetInput(next.spreadsheetUrl);
      } else if (next.spreadsheetId) {
        setManualSheetInput(`https://docs.google.com/spreadsheets/d/${next.spreadsheetId}/edit`);
      } else {
        setManualSheetInput(DEFAULT_DATABASE_SPREADSHEET_URL);
      }
    }
  }, []);

  const loadStatus = useCallback(
    async (preserveInputs = false, silent = false) => {
      if (!silent) {
        setLoading(true);
      }
      setLoadError(null);
      try {
        const res = await fetchAppsScriptStatus();
        applyServerStatus(res, preserveInputs);
      } catch (err) {
        if (!silent) {
          setLoadError(
            err instanceof Error ? err.message : 'Gagal memuat status sinkronisasi Google Sheet.'
          );
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [applyServerStatus]
  );

  useEffect(() => {
    void loadStatus(false, false);
  }, [loadStatus]);

  // Refresh status automatically right after portal data mutates so auto-sync status stays live
  useEffect(() => {
    const timer = setTimeout(() => {
      void loadStatus(true, true);
    }, 1500);
    return () => clearTimeout(timer);
  }, [syncVersion, loadStatus]);

  // Poll briefly while a background sync is in progress
  useEffect(() => {
    if (!status?.syncInFlight) return;
    const timer = setInterval(() => {
      void loadStatus(true, true);
    }, 1800);
    return () => clearInterval(timer);
  }, [status?.syncInFlight, loadStatus]);

  const effectiveSpreadsheetId = status?.spreadsheetId || DEFAULT_DATABASE_SPREADSHEET_ID;
  const effectiveSpreadsheetUrl =
    status?.spreadsheetUrl ||
    `https://docs.google.com/spreadsheets/d/${effectiveSpreadsheetId}/edit`;

  const isGoogleConnected = useMemo(() => {
    if (status) {
      return Boolean(status.hasGoogleSheetsToken || sheetsAccessToken);
    }
    return Boolean(sheetsAccessToken);
  }, [status, sheetsAccessToken]);

  const hasWebhookActive = Boolean(status?.scriptUrl);
  const isAutoSyncActive = Boolean(
    status?.enabled && ((effectiveSpreadsheetId && isGoogleConnected) || hasWebhookActive)
  );

  const effectiveCodeSecret = useMemo(() => {
    if (secretInput.trim()) return secretInput.trim();
    if (status?.hasSecret) return 'ISI_TOKEN_RAHASIA_YANG_SUDAH_TERSIMPAN';
    return generatedInitialSecret;
  }, [secretInput, status?.hasSecret, generatedInitialSecret]);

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

  // One-time Admin Google OAuth setup flow (prompts explicit confirmation modal before writing to Google Sheet)
  const handleConnectAndEnableAutoSync = async () => {
    setConnectingGoogle(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      await connectGoogleSheets();
      const latest = await fetchAppsScriptStatus();
      applyServerStatus(latest, true);
      const targetId = latest.spreadsheetId || effectiveSpreadsheetId;
      const targetUrl =
        latest.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${targetId}/edit`;
      setConfirmModal({
        type: 'enable_auto_sync',
        spreadsheetId: targetId,
        spreadsheetUrl: targetUrl,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal menghubungkan akun Google Admin untuk auto-sync.'
      );
    } finally {
      setConnectingGoogle(false);
    }
  };

  const handleConfirmEnableAutoSync = async (spreadsheetId: string, spreadsheetUrl: string) => {
    setConfirmModal(null);
    setSyncingNow(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      await saveAppsScriptConfig({
        enabled: true,
        spreadsheetId,
        spreadsheetUrl,
        autoHydrateOnEmpty: autoHydrateInput,
      });
      const res = await triggerAppsScriptSyncNow();
      applyServerStatus(res.status, true);
      setEnabledInput(true);
      setNotice(
        `Auto-Sync Google Sheet AKTIF! Seluruh data (${res.counts.jalur ?? 0} jalur, ${res.counts.events ?? 0} iven, ${res.counts.matches ?? 0} hilir, ${res.counts.users ?? 0} pengguna) tersinkron ke Google Sheet dan akan diperbarui otomatis setiap ada perubahan.`
      );
      if (onStatsChanged) {
        await onStatsChanged();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal mengaktifkan sinkronisasi otomatis ke Google Sheet.'
      );
    } finally {
      setSyncingNow(false);
    }
  };

  const handleToggleAutoSync = async (nextEnabled: boolean, nextAutoHydrate: boolean) => {
    setSavingConfig(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const updated = await saveAppsScriptConfig({
        enabled: nextEnabled,
        autoHydrateOnEmpty: nextAutoHydrate,
      });
      applyServerStatus(updated, true);
      setEnabledInput(updated.enabled);
      setAutoHydrateInput(updated.autoHydrateOnEmpty);
      setNotice(
        nextEnabled
          ? 'Sinkronisasi otomatis Google Sheet diaktifkan.'
          : 'Sinkronisasi otomatis Google Sheet dijeda sementara.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memperbarui pengaturan auto-sync.'
      );
    } finally {
      setSavingConfig(false);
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
      const updated = await saveAppsScriptConfig({
        spreadsheetId: cleanId,
        spreadsheetUrl: sheetUrl,
      });
      applyServerStatus(updated, true);
      setManualSheetInput(sheetUrl);
      if (isGoogleConnected) {
        setConfirmModal({
          type: 'overwrite_sheet',
          spreadsheetId: cleanId,
          spreadsheetUrl: sheetUrl,
        });
      } else {
        setNotice(
          `Google Sheet (${cleanId}) berhasil ditautkan. Klik "Hubungkan Google & Aktifkan Auto-Sync" untuk mulai menyinkronkan otomatis.`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menautkan Google Sheet.');
    } finally {
      setAttachingSheet(false);
    }
  };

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

      const updated = await saveAppsScriptConfig({
        enabled: true,
        spreadsheetId: created.spreadsheetId,
        spreadsheetUrl: created.spreadsheetUrl,
      });
      applyServerStatus(updated, true);
      setManualSheetInput(created.spreadsheetUrl);
      setEnabledInput(true);
      setNotice(
        `Google Sheet baru berhasil dibuat & diisi otomatis (${created.totalRowsWritten} baris di 13 tab) sekaligus dijadikan target auto-sync.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal membuat Google Sheet baru di akun Google Anda.'
      );
    } finally {
      setCreatingSheet(false);
    }
  };

  const handleConfirmOverwriteExistingSheet = async () => {
    setConfirmModal(null);
    setSyncingNow(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await triggerAppsScriptSyncNow();
      applyServerStatus(res.status, true);
      setNotice(
        `Seluruh isi Google Sheet berhasil diperbarui (${res.counts.jalur ?? 0} jalur, ${res.counts.events ?? 0} iven, ${res.counts.matches ?? 0} hilir, ${res.counts.users ?? 0} pengguna, ${res.counts.articles ?? 0} artikel).`
      );
      if (onStatsChanged) {
        await onStatsChanged();
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Gagal menyinkronkan database ke Google Sheet.';
      if (/berakhir|expired|401/i.test(message)) {
        clearSheetsAccessToken();
      }
      setErrorMsg(message);
      await loadStatus(true, true);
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
      const message =
        err instanceof Error ? err.message : 'Gagal menarik data dari Google Sheet.';
      if (/berakhir|expired|401/i.test(message)) {
        clearSheetsAccessToken();
      }
      setErrorMsg(message);
      await loadStatus(true, true);
    } finally {
      setPullingRestore(false);
    }
  };

  // Optional Apps Script webhook handlers
  const handleRegenerateSecret = () => {
    const next = generateRandomSyncSecretHex(20);
    setSecretInput(next);
    setShowSecret(true);
    setNotice(
      'Token rahasia baru dibuat. Salin ulang Code.gs yang baru ke Apps Script lalu klik Simpan & Uji Koneksi.'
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
        `Webhook Apps Script berhasil terhubung ke "${testRes.spreadsheetName}" (${testRes.tabs.length} tab terdeteksi).`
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
      setNotice('Pengaturan opsional webhook Apps Script berhasil disimpan.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menyimpan pengaturan Apps Script.'
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const anyBusy =
    connectingGoogle ||
    creatingSheet ||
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
                Database Google Sheet Otomatis (Tanpa Apps Script)
              </h2>
              <span
                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-md border ${
                  isAutoSyncActive
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60'
                    : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60'
                }`}
              >
                {status?.syncInFlight || status?.lastSyncStatus === 'syncing'
                  ? 'Menyinkronkan Otomatis...'
                  : isAutoSyncActive
                  ? 'Auto-Sync Langsung Aktif'
                  : 'Aktivasi 1x oleh Admin'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Google Sheet database Anda sudah tertaut. Cukup hubungkan akun Google Admin 1 kali saja — tidak perlu menyalin Code.gs atau deploy Apps Script lagi. Setiap perubahan data di portal otomatis tersinkron langsung ke Google Sheet.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={loading || anyBusy}
          onClick={() => void loadStatus(true, false)}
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

      {/* Primary Section: One-Time Admin Setup & Pre-Linked Spreadsheet */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 sm:p-5 space-y-4">
        {/* Connected Spreadsheet Box */}
        <div className="rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/60 p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Google Sheet Database Tertaut</span>
            </p>
            <p className="mt-0.5 text-[11px] font-mono text-slate-600 dark:text-slate-400 truncate">
              ID: {effectiveSpreadsheetId}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={effectiveSpreadsheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-theme-primary rounded-lg"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Buka Google Sheet Database</span>
            </a>

            {sheetsOAuthEnabled && !isGoogleConnected && (
              <button
                type="button"
                disabled={anyBusy}
                onClick={() => void handleConnectAndEnableAutoSync()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                <Sparkles className={`w-4 h-4 ${connectingGoogle ? 'animate-spin' : ''}`} />
                <span>
                  {connectingGoogle
                    ? 'Menghubungkan Google...'
                    : 'Hubungkan Google & Aktifkan Auto-Sync'}
                </span>
              </button>
            )}

            {sheetsOAuthEnabled && isGoogleConnected && (
              <button
                type="button"
                disabled={anyBusy}
                onClick={() => {
                  clearSheetsAccessToken();
                  setNotice(
                    'Sesi Google Sheets Admin diputus. Hubungkan ulang kapan saja untuk melanjutkan auto-sync.'
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 rounded-lg cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Google Admin Terhubung (Putus)</span>
              </button>
            )}
          </div>
        </div>

        {/* Setup status callout when OAuth session not yet connected */}
        {sheetsOAuthEnabled && !isGoogleConnected && (
          <div className="rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-amber-900 dark:text-amber-200 space-y-0.5">
              <p className="font-bold">
                {status?.lastSyncedAt
                  ? 'Sesi Google Admin perlu diperbarui (1 klik)'
                  : 'Langkah Terakhir (Sekali Saja oleh Admin)'}
              </p>
              <p className="text-[11px] opacity-90">
                {status?.lastSyncedAt
                  ? 'Izin Google OAuth berlangsung ~1 jam per sesi. Klik tombol di kanan agar sistem kembali menulis otomatis ke Google Sheet Anda.'
                  : 'Klik tombol "Hubungkan Google & Aktifkan Auto-Sync" untuk memberi izin akses ke Google Sheet di atas. Setelah aktif, semua update jalur, undian, hilir, peserta, dan artikel tersinkron otomatis.'}
              </p>
            </div>
            <button
              type="button"
              disabled={anyBusy}
              onClick={() => void handleConnectAndEnableAutoSync()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg cursor-pointer disabled:opacity-50 shrink-0"
            >
              <Sparkles className={`w-3.5 h-3.5 ${connectingGoogle ? 'animate-spin' : ''}`} />
              <span>
                {connectingGoogle
                  ? 'Membuka Google...'
                  : status?.lastSyncedAt
                  ? 'Hubungkan Ulang Google'
                  : 'Aktifkan Sekarang'}
              </span>
            </button>
          </div>
        )}

        {/* Auto-sync toggles & actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={enabledInput}
                disabled={anyBusy}
                onChange={(e) => {
                  const nextVal = e.target.checked;
                  setEnabledInput(nextVal);
                  void handleToggleAutoSync(nextVal, autoHydrateInput);
                }}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span className="font-medium text-slate-800 dark:text-slate-200">
                Sinkron otomatis setiap ada perubahan data
              </span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoHydrateInput}
                disabled={anyBusy}
                onChange={(e) => {
                  const nextVal = e.target.checked;
                  setAutoHydrateInput(nextVal);
                  void handleToggleAutoSync(enabledInput, nextVal);
                }}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span className="font-medium text-slate-800 dark:text-slate-200">
                Pulihkan otomatis dari Sheet jika DB server kosong
              </span>
            </label>
          </div>

          {status?.googleSheetsTokenExpiresAt && isGoogleConnected && (
            <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300">
              Sesi Google aktif s.d. {formatDateTime(status.googleSheetsTokenExpiresAt)}
            </span>
          )}
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={anyBusy || (!isGoogleConnected && !hasWebhookActive)}
            onClick={() =>
              setConfirmModal({
                type: 'overwrite_sheet',
                spreadsheetId: effectiveSpreadsheetId,
                spreadsheetUrl: effectiveSpreadsheetUrl,
              })
            }
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold bg-theme-primary rounded-lg cursor-pointer disabled:opacity-50"
          >
            <CloudUpload className={`w-4 h-4 ${syncingNow ? 'animate-pulse' : ''}`} />
            <span>{syncingNow ? 'Menyinkronkan...' : 'Sinkronkan Ulang Sheet Sekarang'}</span>
          </button>

          <button
            type="button"
            disabled={anyBusy || (!isGoogleConnected && !hasWebhookActive)}
            onClick={() => setConfirmModal({ type: 'pull_restore' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 dark:text-amber-200 dark:border-amber-800/60 rounded-lg cursor-pointer disabled:opacity-50"
          >
            <CloudDownload className={`w-4 h-4 ${pullingRestore ? 'animate-pulse' : ''}`} />
            <span>{pullingRestore ? 'Menarik Data...' : 'Tarik & Pulihkan dari Google Sheet'}</span>
          </button>

          {sheetsOAuthEnabled && (
            <button
              type="button"
              disabled={anyBusy}
              onClick={() => void handleCreateNewGoogleSheet()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet className={`w-3.5 h-3.5 ${creatingSheet ? 'animate-spin' : ''}`} />
              <span>{creatingSheet ? 'Membuat Sheet...' : 'Buat Sheet Baru (Opsional)'}</span>
            </button>
          )}
        </div>

        {/* Change/relink target Google Sheet URL */}
        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <input
            type="text"
            value={manualSheetInput}
            onChange={(e) => setManualSheetInput(e.target.value)}
            placeholder="Link Google Spreadsheet (https://docs.google.com/spreadsheets/d/...)"
            className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-mono"
          />
          <button
            type="button"
            disabled={anyBusy || !manualSheetInput.trim()}
            onClick={() => void handleAttachManualSheet()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600 text-white rounded-lg cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>{attachingSheet ? 'Menyimpan...' : 'Ganti & Simpan Link Sheet'}</span>
          </button>
        </div>

        {/* Last Sync Summary */}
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
                  {status.lastSyncMessage || 'Status sinkronisasi Google Sheet'}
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

      {/* Collapsed Optional Legacy Apps Script Section (never required) */}
      <details className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 group">
        <summary className="px-4 py-3 cursor-pointer select-none flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 list-none">
          <span>Opsi Lanjutan: Webhook Apps Script Permanen (Opsional — Tidak Wajib)</span>
          <ChevronDown className="w-4 h-4 text-slate-500 transition-transform group-open:rotate-180" />
        </summary>
        <div className="px-4 pb-4 pt-2 border-t border-slate-200 dark:border-slate-800 space-y-4">
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            Anda <strong>tidak perlu</strong> mengisi bagian ini jika menggunakan koneksi Google Admin langsung di atas. Gunakan opsi ini hanya bila ingin webhook background permanen tanpa masa kedaluwarsa sesi OAuth 1 jam.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-theme-primary rounded-lg cursor-pointer"
            >
              {codeCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{codeCopied ? 'Kode Code.gs Disalin' : 'Salin Code.gs'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadCodeGs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Code.gs</span>
            </button>
            <button
              type="button"
              onClick={() => setCodePreviewOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>{codePreviewOpen ? 'Tutup Kode' : 'Lihat Code.gs'}</span>
            </button>
            <button
              type="button"
              onClick={handleRegenerateSecret}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-theme-primary hover:underline cursor-pointer ml-auto"
            >
              <KeyRound className="w-3 h-3" />
              <span>Buat Token Baru</span>
            </button>
          </div>

          {codePreviewOpen && (
            <pre className="max-h-64 overflow-auto rounded-lg bg-slate-950 text-slate-100 p-3.5 text-[11px] font-mono leading-relaxed border border-slate-800">
              <code>{appsScriptCode}</code>
            </pre>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                URL Web App Apps Script (/exec)
              </label>
              <input
                type="url"
                value={scriptUrlInput}
                onChange={(e) => setScriptUrlInput(e.target.value)}
                disabled={Boolean(status?.envWebhookActive)}
                placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-mono disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Token Rahasia (<span className="font-mono">SYNC_SECRET</span>)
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

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={anyBusy || !scriptUrlInput.trim()}
              onClick={() => void handleSaveAndTestConnection()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer disabled:opacity-50"
            >
              <Play className={`w-3.5 h-3.5 ${testingConn ? 'animate-spin' : ''}`} />
              <span>{testingConn ? 'Menguji...' : 'Simpan & Uji Webhook'}</span>
            </button>
            <button
              type="button"
              disabled={anyBusy}
              onClick={() => void handleSaveSettingsOnly()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingConfig ? 'Menyimpan...' : 'Simpan Webhook'}</span>
            </button>
          </div>
        </div>
      </details>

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
                  {confirmModal.type === 'enable_auto_sync'
                    ? 'Aktifkan Auto-Sync ke Google Sheet?'
                    : confirmModal.type === 'overwrite_sheet'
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

            <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed space-y-2">
              {confirmModal.type === 'enable_auto_sync' ? (
                <>
                  <p>
                    Sistem akan menuliskan 13 tab database Undian Pacu ke Google Sheet Anda (tanpa menghapus tab panduan/catatan lain) dan mengaktifkan sinkronisasi otomatis setiap data berubah.
                  </p>
                  <p className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 rounded break-all">
                    {confirmModal.spreadsheetUrl}
                  </p>
                </>
              ) : confirmModal.type === 'overwrite_sheet' ? (
                <>
                  <p>
                    Seluruh 13 tab database pada Google Spreadsheet yang tertaut akan diperbarui menggunakan data terbaru dari server Undian Pacu saat ini. Lanjutkan?
                  </p>
                  <p className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 rounded break-all">
                    {confirmModal.spreadsheetUrl}
                  </p>
                </>
              ) : (
                <p>
                  Seluruh tabel database server akan diperbarui / ditimpa dengan data yang tersimpan di Google Sheet saat ini. Pastikan data pada Google Sheet sudah benar sebelum melanjutkan.
                </p>
              )}
            </div>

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
                  if (confirmModal.type === 'enable_auto_sync') {
                    void handleConfirmEnableAutoSync(
                      confirmModal.spreadsheetId,
                      confirmModal.spreadsheetUrl
                    );
                  } else if (confirmModal.type === 'overwrite_sheet') {
                    void handleConfirmOverwriteExistingSheet();
                  } else {
                    void handleConfirmPullRestore();
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  {confirmModal.type === 'enable_auto_sync'
                    ? 'Ya, Aktifkan & Sinkronkan Sekarang'
                    : confirmModal.type === 'overwrite_sheet'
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
