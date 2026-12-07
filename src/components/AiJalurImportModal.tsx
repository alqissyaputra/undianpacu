import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { aiParseJalurText, bulkImportJalur, ParsedJalurDraft } from '../lib/apiService';
import { SCHEMA_LIMITS } from '../lib/validation';

interface AiJalurImportModalProps {
  existingNames: Set<string>;
  onImported: () => void;
  onClose: () => void;
}

const EXAMPLE_PASTE = `1. Siposan Rimbo - Desa Pauh Angit, Kec. Pangean, Kab. Kuantan Singingi
2. Tuah Koghi Dubalang Ghajo - Desa Pintu Gobang Kari, Kec. Kuantan Tengah, Kuansing
3. Langkah Siluman Buayo Danau - Sitorajo Kari, Kuantan Tengah`;

export function AiJalurImportModal({
  existingNames,
  onImported,
  onClose,
}: AiJalurImportModalProps) {
  const [rawText, setRawText] = useState('');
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
                Import Daftar Jalur dengan AI
              </h2>
              <p className="text-xs text-stone-600 dark:text-stone-400">
                Tempel daftar jalur dari WhatsApp, Excel, atau catatan — AI otomatis memisahkan nama jalur, desa, kecamatan, dan kabupaten.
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
          {/* Step 1: Paste Form */}
          <form onSubmit={handleAnalyze} className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-8">
                <label htmlFor="aiRawPaste" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                  Tempel Teks Daftar Jalur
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
              </div>

              <div className="lg:col-span-4 flex flex-col justify-between gap-3">
                <div>
                  <label htmlFor="aiDefaultKab" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                    Kabupaten Default (Opsional)
                  </label>
                  <input
                    id="aiDefaultKab"
                    type="text"
                    maxLength={SCHEMA_LIMITS.KABUPATEN_MAX}
                    value={defaultKabupaten}
                    onChange={(e) => setDefaultKabupaten(e.target.value)}
                    placeholder="Mis. Kuantan Singingi"
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF7F4] text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none focus:border-red-700 dark:focus:border-amber-400 placeholder:text-stone-500"
                  />
                  <p className="mt-1.5 text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                    Dipakai otomatis jika teks yang ditempel belum mencantumkan nama kabupaten.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={analyzing || importing}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>{analyzing ? 'Menganalisis...' : 'Analisis dengan AI'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={analyzing || importing}
                    onClick={() => setRawText(EXAMPLE_PASTE)}
                    className="px-3 py-2.5 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    Contoh
                  </button>
                </div>
              </div>
            </div>
          </form>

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
                  Belum ada baris data. Klik &quot;Analisis dengan AI&quot; atau &quot;Tambah Baris&quot;.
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
            {hasAnalyzed ? `${itemsToImport.length} jalur siap diimpor` : 'Tempel teks lalu klik Analisis dengan AI'}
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
