import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { aiParseJalurText, bulkImportJalur, ParsedJalurDraft } from '../lib/apiService';
import { SCHEMA_LIMITS } from '../lib/validation';
import { TukangMember } from '../types/models';

interface AiJalurImportModalProps {
  existingNames: Set<string>;
  onImported: () => void;
  onClose: () => void;
}

type ImportModeTab = 'ai' | 'excel' | 'json';

const EXAMPLE_PASTE = `1. Siposan Rimbo - Desa Pauh Angit, Kec. Pangean, Kab. Kuantan Singingi
2. Tuah Koghi Dubalang Ghajo - Desa Pintu Gobang Kari, Kec. Kuantan Tengah, Kuansing
3. Langkah Siluman Buayo Danau - Sitorajo Kari, Kuantan Tengah`;

const EXAMPLE_JSON = JSON.stringify(
  [
    {
      namaJalur: 'Siposan Rimbo',
      desaAsal: 'Pauh Angit',
      kecamatanAsal: 'Pangean',
      kabupatenAsal: 'Kuantan Singingi',
      alamatSingkat: 'Pauh Angit, Pangean',
    },
    {
      namaJalur: 'Tuah Koghi Dubalang Ghajo',
      desaAsal: 'Pintu Gobang Kari',
      kecamatanAsal: 'Kuantan Tengah',
      kabupatenAsal: 'Kuantan Singingi',
      alamatSingkat: 'Kari, Kuanteng',
    },
  ],
  null,
  2
);

function normalizeHeaderKey(key: string): string {
  return key
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function parseTukangFromAny(raw: unknown): TukangMember[] | undefined {
  if (Array.isArray(raw)) {
    const parsed = raw
      .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
      .map((t) => ({
        nama: String(t.nama || t.name || '').trim().slice(0, 80),
        peran: String(t.peran || t.role || 'Anggota').trim().slice(0, 60) || 'Anggota',
      }))
      .filter((t) => t.nama.length >= 1);
    return parsed.length > 0 ? parsed : undefined;
  }
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = raw
      .split(/[;,\n]+/)
      .map((part) => part.trim())
      .filter(Boolean)
      .slice(0, 50)
      .map((part) => {
        const match = part.match(/^(.+?)\s*\((.+?)\)\s*$/);
        if (match) {
          return {
            nama: match[1].trim().slice(0, 80),
            peran: match[2].trim().slice(0, 60) || 'Anggota',
          };
        }
        return { nama: part.slice(0, 80), peran: 'Anggota' };
      });
    return parsed.length > 0 ? parsed : undefined;
  }
  return undefined;
}

function mapStructuredObjectsToDrafts(
  rows: Array<Record<string, unknown>>,
  defaultKabupaten: string
): ParsedJalurDraft[] {
  const fallbackKab = defaultKabupaten.trim() || 'Kuantan Singingi';
  const mapped: ParsedJalurDraft[] = [];

  for (const row of rows.slice(0, 200)) {
    const normalized: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      normalized[normalizeHeaderKey(k)] = v;
    }

    const pickStr = (candidates: string[], maxLen: number): string => {
      for (const c of candidates) {
        const val = normalized[c];
        if (val !== undefined && val !== null && String(val).trim() !== '') {
          return String(val).trim().slice(0, maxLen);
        }
      }
      return '';
    };

    const namaJalur = pickStr(
      ['namajalur', 'nama', 'jalur', 'namatim', 'perahu'],
      SCHEMA_LIMITS.JALUR_NAME_MAX
    );
    if (!namaJalur) continue;

    const desaAsal =
      pickStr(['desaasal', 'desa', 'kelurahan', 'kampung'], SCHEMA_LIMITS.DESA_MAX) || '-';
    const kecamatanAsal =
      pickStr(['kecamatanasal', 'kecamatan', 'kec'], SCHEMA_LIMITS.KECAMATAN_MAX) || '-';
    const kabupatenAsal =
      pickStr(['kabupatenasal', 'kabupaten', 'kab', 'kota'], SCHEMA_LIMITS.KABUPATEN_MAX) ||
      fallbackKab;
    const alamatSingkat =
      pickStr(
        ['alamatsingkat', 'singkatan', 'alamat', 'alamatekspor'],
        SCHEMA_LIMITS.ALAMAT_SINGKAT_MAX
      ) ||
      [desaAsal, kecamatanAsal]
        .filter((x) => x && x !== '-')
        .join(', ')
        .slice(0, SCHEMA_LIMITS.ALAMAT_SINGKAT_MAX);
    const fotoUrl = pickStr(['fotourl', 'foto', 'gambar', 'imageurl'], SCHEMA_LIMITS.IMAGE_URL_MAX);
    const tukangRaw =
      normalized.daftartukang ?? normalized.tukang ?? normalized.anggotatukang ?? normalized.crew;
    const daftarTukang = parseTukangFromAny(tukangRaw);

    mapped.push({
      namaJalur,
      desaAsal,
      kecamatanAsal,
      kabupatenAsal,
      alamatSingkat,
      ...(fotoUrl ? { fotoUrl } : {}),
      ...(daftarTukang ? { daftarTukang } : {}),
    });
  }

  return mapped;
}

export function AiJalurImportModal({
  existingNames,
  onImported,
  onClose,
}: AiJalurImportModalProps) {
  const [modeTab, setModeTab] = useState<ImportModeTab>('ai');
  const [rawText, setRawText] = useState('');
  const [jsonText, setJsonText] = useState('');
  const [excelFileName, setExcelFileName] = useState('');
  const [defaultKabupaten, setDefaultKabupaten] = useState('Kuantan Singingi');
  const [drafts, setDrafts] = useState<ParsedJalurDraft[]>([]);
  const [hasAnalyzed, setHasAnalyzed] = useState(false);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalizedExisting = useMemo(
    () => new Set(Array.from(existingNames).map((n) => n.trim().toLowerCase())),
    [existingNames]
  );

  const itemsToImport = useMemo(() => {
    return drafts.filter((d) => {
      if (!skipDuplicates) return true;
      return !normalizedExisting.has(d.namaJalur.trim().toLowerCase());
    });
  }, [drafts, skipDuplicates, normalizedExisting]);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = rawText.trim();
    if (cleaned.length < 3) {
      setError('Tempel daftar jalur terlebih dahulu sebelum dianalisis.');
      return;
    }

    setAnalyzing(true);
    setError(null);
    try {
      const res = await aiParseJalurText(cleaned, defaultKabupaten.trim());
      if (!res.items || res.items.length === 0) {
        setError('AI tidak menemukan data jalur dari teks tersebut. Pastikan format daftar jelas.');
        setDrafts([]);
        setHasAnalyzed(true);
      } else {
        setDrafts(res.items);
        setHasAnalyzed(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menganalisis teks dengan AI.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleExcelFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setExcelFileName(file.name);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setError('File Excel tidak memiliki sheet yang terbaca.');
        return;
      }
      const worksheet = workbook.Sheets[firstSheetName];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });
      const parsed = mapStructuredObjectsToDrafts(rows, defaultKabupaten);
      if (parsed.length === 0) {
        setError(
          'Tidak ada baris valid ditemukan di Excel. Pastikan ada kolom "Nama Jalur", "Desa", "Kecamatan", dan "Kabupaten".'
        );
        setDrafts([]);
        setHasAnalyzed(true);
        return;
      }
      setDrafts(parsed);
      setHasAnalyzed(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Gagal membaca file Excel: ${err.message}`
          : 'File Excel/CSV tidak valid atau rusak.'
      );
    }
  };

  const handleDownloadExcelTemplate = () => {
    const sampleRows = [
      {
        'Nama Jalur': 'Siposan Rimbo',
        'Desa Asal': 'Pauh Angit',
        'Kecamatan Asal': 'Pangean',
        'Kabupaten Asal': defaultKabupaten.trim() || 'Kuantan Singingi',
        'Alamat Singkat': 'Pauh Angit, Pangean',
        'Daftar Tukang': 'Budi (Tukang Tari), Andi (Tukang Timbo)',
      },
      {
        'Nama Jalur': 'Tuah Koghi Dubalang Ghajo',
        'Desa Asal': 'Pintu Gobang Kari',
        'Kecamatan Asal': 'Kuantan Tengah',
        'Kabupaten Asal': defaultKabupaten.trim() || 'Kuantan Singingi',
        'Alamat Singkat': 'Kari, Kuanteng',
        'Daftar Tukang': 'Rian (Tukang Concang)',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template_Jalur');
    XLSX.writeFile(wb, 'template-import-jalur.xlsx');
  };

  const parseJsonPayloadToDrafts = (rawJson: string) => {
    setError(null);
    const trimmed = rawJson.trim();
    if (!trimmed) {
      setError('Tempel teks JSON atau unggah file .json terlebih dahulu.');
      return;
    }
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown }).items)
        ? (parsed as { items: unknown[] }).items
        : null;
      if (!list) {
        setError('Format JSON harus berupa array [...] atau objek { "items": [...] }.');
        return;
      }
      const objectRows = list.filter(
        (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
      );
      const mapped = mapStructuredObjectsToDrafts(objectRows, defaultKabupaten);
      if (mapped.length === 0) {
        setError('Tidak ada data jalur valid di JSON (minimal memiliki namaJalur / nama).');
        setDrafts([]);
        setHasAnalyzed(true);
        return;
      }
      setDrafts(mapped);
      setHasAnalyzed(true);
    } catch {
      setError('Sintaks JSON tidak valid. Periksa tanda kurung dan koma pada JSON.');
    }
  };

  const handleJsonFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    setJsonText(text);
    parseJsonPayloadToDrafts(text);
  };

  const handleUpdateDraft = (idx: number, field: keyof ParsedJalurDraft, value: string) => {
    setDrafts((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
  };

  const handleRemoveDraft = (idx: number) => {
    setDrafts((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAddEmptyRow = () => {
    setDrafts((prev) => [
      ...prev,
      {
        namaJalur: '',
        desaAsal: '',
        kecamatanAsal: '',
        kabupatenAsal: defaultKabupaten.trim() || 'Kuantan Singingi',
        alamatSingkat: '',
      },
    ]);
    setHasAnalyzed(true);
  };

  const handleConfirmImport = async () => {
    setError(null);
    if (itemsToImport.length === 0) {
      setError('Tidak ada baris jalur baru yang siap diimpor.');
      return;
    }

    for (let i = 0; i < itemsToImport.length; i += 1) {
      const row = itemsToImport[i];
      if (
        row.namaJalur.trim().length < SCHEMA_LIMITS.JALUR_NAME_MIN ||
        row.desaAsal.trim().length < SCHEMA_LIMITS.DESA_MIN ||
        row.kecamatanAsal.trim().length < SCHEMA_LIMITS.KECAMATAN_MIN ||
        row.kabupatenAsal.trim().length < SCHEMA_LIMITS.KABUPATEN_MIN
      ) {
        setError(
          `Baris "${row.namaJalur || `#${i + 1}`}" belum lengkap. Pastikan Nama Jalur, Desa, Kecamatan, dan Kabupaten minimal 2 karakter.`
        );
        return;
      }
    }

    setImporting(true);
    try {
      await bulkImportJalur(itemsToImport);
      onImported();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan daftar jalur ke database.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
      <div className="w-full max-w-5xl bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="h-0.5 bg-gradient-to-r from-red-700 via-amber-400 to-red-700 shrink-0" />
        <div className="px-6 py-4 border-b border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                Import Daftar Jalur (AI, Excel &amp; JSON)
              </h2>
              <p className="text-xs text-stone-600 dark:text-stone-400">
                Pilih import otomatis via AI dari teks bebas, file Excel (.xlsx/.xls/.csv), atau file JSON.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {/* Format Selector Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap gap-1.5 p-1 bg-stone-100 dark:bg-[#0B0909] border border-stone-200 dark:border-[#2A1D1D] rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setModeTab('ai');
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  modeTab === 'ai'
                    ? 'bg-amber-400 text-neutral-950'
                    : 'text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-[#1B1414]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Analisis AI (Teks)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setModeTab('excel');
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  modeTab === 'excel'
                    ? 'bg-amber-400 text-neutral-950'
                    : 'text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-[#1B1414]'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel / CSV (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setModeTab('json');
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  modeTab === 'json'
                    ? 'bg-amber-400 text-neutral-950'
                    : 'text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-[#1B1414]'
                }`}
              >
                <FileJson className="w-3.5 h-3.5" />
                <span>File / Teks JSON</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="aiDefaultKab" className="text-xs font-medium text-stone-700 dark:text-stone-300 whitespace-nowrap">
                Kabupaten Default:
              </label>
              <input
                id="aiDefaultKab"
                type="text"
                maxLength={SCHEMA_LIMITS.KABUPATEN_MAX}
                value={defaultKabupaten}
                onChange={(e) => setDefaultKabupaten(e.target.value)}
                placeholder="Mis. Kuantan Singingi"
                className="w-44 px-3 py-1.5 text-xs bg-[#FAF7F4] text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none focus:border-red-700 dark:focus:border-amber-400"
              />
            </div>
          </div>

          {/* Mode 1: AI Paste Form */}
          {modeTab === 'ai' && (
            <form onSubmit={handleAnalyze} className="space-y-3">
              <label htmlFor="aiRawPaste" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                Tempel Teks Daftar Jalur (WhatsApp, catatan, atau daftar bernomor)
              </label>
              <textarea
                id="aiRawPaste"
                rows={5}
                maxLength={25000}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={`Contoh tempelan bebas:\n${EXAMPLE_PASTE}`}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none focus:border-red-700 dark:focus:border-amber-400 placeholder:text-stone-500"
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={analyzing || importing}
                  onClick={() => setRawText(EXAMPLE_PASTE)}
                  className="px-3 py-2 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Isi Contoh
                </button>
                <button
                  type="submit"
                  disabled={analyzing || importing}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>{analyzing ? 'Menganalisis...' : 'Analisis dengan AI'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Mode 2: Excel / CSV Import */}
          {modeTab === 'excel' && (
            <div className="p-4 rounded-xl border border-dashed border-stone-300 dark:border-[#332424] bg-[#FAF7F4] dark:bg-[#0E0B0B] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                    Unggah File Excel (.xlsx, .xls) atau CSV
                  </p>
                  <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                    Kolom yang didukung: <strong>Nama Jalur</strong>, <strong>Desa Asal</strong>,{' '}
                    <strong>Kecamatan Asal</strong>, <strong>Kabupaten Asal</strong>,{' '}
                    <strong>Alamat Singkat</strong>, dan <strong>Daftar Tukang</strong> (opsional).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadExcelTemplate}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-700 bg-white hover:bg-stone-100 border border-stone-300 dark:text-stone-200 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Unduh Template .xlsx</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 rounded-lg cursor-pointer">
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>Pilih File Excel / CSV</span>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={(e) => void handleExcelFileUpload(e)}
                    className="hidden"
                  />
                </label>
                {excelFileName && (
                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    File dipilih: {excelFileName}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Mode 3: JSON Import */}
          {modeTab === 'json' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="jsonJalurInput" className="text-xs font-medium text-stone-700 dark:text-stone-300">
                  Tempel Array JSON atau Unggah File .json
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setJsonText(EXAMPLE_JSON)}
                    className="px-3 py-1.5 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:border-[#332424] rounded-lg cursor-pointer"
                  >
                    Contoh JSON
                  </button>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-stone-300 dark:border-[#332424] bg-white dark:bg-[#1B1414] text-stone-800 dark:text-stone-200 rounded-lg cursor-pointer hover:bg-stone-100 dark:hover:bg-[#261C1C]">
                    <Upload className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>Pilih File .json</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => void handleJsonFileUpload(e)}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
              <textarea
                id="jsonJalurInput"
                rows={5}
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
                placeholder={EXAMPLE_JSON}
                className="w-full px-3.5 py-2.5 text-xs font-mono bg-[#FAF7F4] text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none focus:border-red-700 dark:focus:border-amber-400"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => parseJsonPayloadToDrafts(jsonText)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 rounded-lg cursor-pointer"
                >
                  <FileJson className="w-4 h-4" />
                  <span>Muat Data JSON ke Pratinjau</span>
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3.5 bg-red-50 border border-red-200 text-red-800 dark:bg-red-950/60 dark:border-red-800/70 rounded-lg flex items-start gap-2.5 text-xs dark:text-red-200">
              <AlertCircle className="w-4 h-4 text-red-700 dark:text-red-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Step 2: Editable Preview Table */}
          {hasAnalyzed && (
            <div className="space-y-4 pt-2 border-t border-stone-200 dark:border-[#2A1D1D]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-bold text-amber-700 dark:text-amber-300">
                    Pratinjau Hasil Ekstraksi ({drafts.length} baris)
                  </h3>
                  <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                    Periksa atau sunting langsung tiap kolom sebelum disimpan ke Master Jalur.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={skipDuplicates}
                      onChange={(e) => setSkipDuplicates(e.target.checked)}
                      className="w-4 h-4 rounded border-stone-300 dark:border-[#332424] bg-white dark:bg-[#0B0909] accent-red-700 dark:accent-amber-400"
                    />
                    <span>Lewati nama yang sudah terdaftar</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleAddEmptyRow}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-200 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Baris</span>
                  </button>
                </div>
              </div>

              {drafts.length === 0 ? (
                <div className="p-8 text-center border border-dashed border-stone-300 dark:border-[#332424] rounded-xl text-xs text-stone-600 dark:text-stone-400">
                  Belum ada baris data. Muat file/teks di atas atau klik &quot;Tambah Baris&quot;.
                </div>
              ) : (
                <div className="bg-[#FAF7F4] dark:bg-[#0E0B0B] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-stone-200 dark:border-[#2A1D1D] bg-stone-100 dark:bg-[#161010] text-xs font-medium text-stone-600 dark:text-stone-400">
                        <th className="py-2.5 px-3 w-10">#</th>
                        <th className="py-2.5 px-3 min-w-[180px]">Nama Jalur</th>
                        <th className="py-2.5 px-3 min-w-[140px]">Desa Asal</th>
                        <th className="py-2.5 px-3 min-w-[150px]">Kecamatan Asal</th>
                        <th className="py-2.5 px-3 min-w-[150px]">Kabupaten Asal</th>
                        <th className="py-2.5 px-3 min-w-[150px]">Alamat Singkat (PDF)</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                        <th className="py-2.5 px-3 text-right">Hapus</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200 dark:divide-[#221818] text-xs">
                      {drafts.map((row, idx) => {
                        const isDup = normalizedExisting.has(row.namaJalur.trim().toLowerCase());
                        return (
                          <tr
                            key={idx}
                            className={isDup && skipDuplicates ? 'opacity-55 bg-stone-100/60 dark:bg-[#120D0D]' : ''}
                          >
                            <td className="py-2 px-3 font-mono text-stone-500 tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="text"
                                maxLength={SCHEMA_LIMITS.JALUR_NAME_MAX}
                                value={row.namaJalur}
                                onChange={(e) => handleUpdateDraft(idx, 'namaJalur', e.target.value)}
                                className="w-full px-2.5 py-1.5 text-xs bg-white text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded focus:outline-none focus:border-red-700 dark:focus:border-amber-400"
                              />
                              {row.daftarTukang && row.daftarTukang.length > 0 && (
                                <p className="mt-0.5 text-[10px] text-amber-700 dark:text-amber-300">
                                  +{row.daftarTukang.length} tukang
                                </p>
                              )}
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="text"
                                maxLength={SCHEMA_LIMITS.DESA_MAX}
                                value={row.desaAsal}
                                onChange={(e) => handleUpdateDraft(idx, 'desaAsal', e.target.value)}
                                className="w-full px-2.5 py-1.5 text-xs bg-white text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded focus:outline-none focus:border-red-700 dark:focus:border-amber-400"
                              />
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="text"
                                maxLength={SCHEMA_LIMITS.KECAMATAN_MAX}
                                value={row.kecamatanAsal}
                                onChange={(e) =>
                                  handleUpdateDraft(idx, 'kecamatanAsal', e.target.value)
                                }
                                className="w-full px-2.5 py-1.5 text-xs bg-white text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded focus:outline-none focus:border-red-700 dark:focus:border-amber-400"
                              />
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="text"
                                maxLength={SCHEMA_LIMITS.KABUPATEN_MAX}
                                value={row.kabupatenAsal}
                                onChange={(e) =>
                                  handleUpdateDraft(idx, 'kabupatenAsal', e.target.value)
                                }
                                className="w-full px-2.5 py-1.5 text-xs bg-white text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded focus:outline-none focus:border-red-700 dark:focus:border-amber-400"
                              />
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="text"
                                maxLength={SCHEMA_LIMITS.ALAMAT_SINGKAT_MAX}
                                value={row.alamatSingkat || ''}
                                placeholder="Mis. Pauh Angit, Pangean"
                                onChange={(e) =>
                                  handleUpdateDraft(idx, 'alamatSingkat', e.target.value)
                                }
                                className="w-full px-2.5 py-1.5 text-xs bg-white text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded focus:outline-none focus:border-red-700 dark:focus:border-amber-400"
                              />
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              {isDup ? (
                                <span className="text-amber-700 dark:text-amber-300 font-medium">Sudah ada</span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Baru</span>
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => handleRemoveDraft(idx)}
                                title="Hapus baris"
                                className="p-1 text-stone-500 hover:text-red-700 dark:text-stone-400 dark:hover:text-red-400 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-stone-200 dark:border-[#2A1D1D] bg-[#FAF7F4] dark:bg-[#0E0B0B] flex items-center justify-between gap-4 shrink-0">
          <p className="text-xs text-stone-600 dark:text-stone-400 font-mono tabular-nums">
            {hasAnalyzed
              ? `${itemsToImport.length} jalur siap diimpor`
              : 'Pilih AI, Excel, atau JSON untuk memproses daftar jalur'}
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-stone-700 bg-white hover:bg-stone-100 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg whitespace-nowrap cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={importing || analyzing || itemsToImport.length === 0}
              onClick={() => void handleConfirmImport()}
              className="px-5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
            >
              {importing ? 'Mengimpor...' : `Simpan & Import (${itemsToImport.length} Jalur)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
