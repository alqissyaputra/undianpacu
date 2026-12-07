import React, { useEffect, useState } from 'react';
import { Palette, RotateCcw, Save, Stamp, Type, X } from 'lucide-react';
import { resetAdminPdfWatermarkConfig, updateAdminPdfWatermarkConfig } from '../lib/apiService';
import { formatDateTime } from '../lib/format';
import { SCHEMA_LIMITS, validatePdfWatermarkInput } from '../lib/validation';
import {
  DEFAULT_PDF_WATERMARK_CONFIG,
  PdfWatermarkColor,
  PdfWatermarkConfig,
  PdfWatermarkLayout,
} from '../types/models';

interface WatermarkSettingsModalProps {
  open: boolean;
  config: PdfWatermarkConfig;
  onClose: () => void;
  onSaved: (next: PdfWatermarkConfig) => void;
}

const COLOR_OPTIONS: { id: PdfWatermarkColor; label: string; previewClass: string }[] = [
  { id: 'red', label: 'Merah Crimson', previewClass: 'text-red-700' },
  { id: 'amber', label: 'Kuning Emas', previewClass: 'text-amber-700' },
  { id: 'slate', label: 'Abu-abu Netral', previewClass: 'text-slate-600' },
  { id: 'black', label: 'Hitam Pekat', previewClass: 'text-neutral-900' },
];

const EXPORT_COLOR_PRESETS: {
  name: string;
  primary: string;
  accent: string;
}[] = [
  { name: 'Merah Emas', primary: '#991B1B', accent: '#F59E0B' },
  { name: 'Hijau Melayu', primary: '#065F46', accent: '#D97706' },
  { name: 'Biru Samudra', primary: '#1E3A8A', accent: '#0EA5E9' },
  { name: 'Hitam Klasik', primary: '#18181B', accent: '#D97706' },
  { name: 'Ungu Royal', primary: '#581C87', accent: '#F59E0B' },
  { name: 'Teal Batang Kuantan', primary: '#0F766E', accent: '#FBBF24' },
];

export function WatermarkSettingsModal({
  open,
  config,
  onClose,
  onSaved,
}: WatermarkSettingsModalProps) {
  const [kopHeaderLine, setKopHeaderLine] = useState(config.kopHeaderLine || '');
  const [kopTitle, setKopTitle] = useState(config.kopTitle || '');
  const [kopSubLine, setKopSubLine] = useState(config.kopSubLine || '');
  const [exportPrimaryColor, setExportPrimaryColor] = useState(
    config.exportPrimaryColor || DEFAULT_PDF_WATERMARK_CONFIG.exportPrimaryColor
  );
  const [exportAccentColor, setExportAccentColor] = useState(
    config.exportAccentColor || DEFAULT_PDF_WATERMARK_CONFIG.exportAccentColor
  );

  const [enabled, setEnabled] = useState(config.enabled);
  const [text, setText] = useState(config.text);
  const [subtext, setSubtext] = useState(config.subtext);
  const [color, setColor] = useState<PdfWatermarkColor>(config.color);
  const [opacity, setOpacity] = useState(config.opacity);
  const [angle, setAngle] = useState(config.angle);
  const [fontSize, setFontSize] = useState(config.fontSize);
  const [layout, setLayout] = useState<PdfWatermarkLayout>(config.layout);

  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setKopHeaderLine(config.kopHeaderLine ?? DEFAULT_PDF_WATERMARK_CONFIG.kopHeaderLine);
    setKopTitle(config.kopTitle ?? '');
    setKopSubLine(config.kopSubLine ?? '');
    setExportPrimaryColor(
      config.exportPrimaryColor || DEFAULT_PDF_WATERMARK_CONFIG.exportPrimaryColor
    );
    setExportAccentColor(
      config.exportAccentColor || DEFAULT_PDF_WATERMARK_CONFIG.exportAccentColor
    );
    setEnabled(config.enabled);
    setText(config.text);
    setSubtext(config.subtext);
    setColor(config.color);
    setOpacity(config.opacity);
    setAngle(config.angle);
    setFontSize(config.fontSize);
    setLayout(config.layout);
    setError(null);
    setNotice(null);
    setConfirmReset(false);
  }, [open, config]);

  if (!open) return null;

  const previewColorClass =
    COLOR_OPTIONS.find((c) => c.id === color)?.previewClass || 'text-red-700';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const validationErr = validatePdfWatermarkInput({
      enabled,
      text,
      subtext,
      opacity,
      angle,
      fontSize,
      kopHeaderLine,
      kopTitle,
      kopSubLine,
      exportPrimaryColor,
      exportAccentColor,
    });
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setBusy(true);
    try {
      const res = await updateAdminPdfWatermarkConfig({
        enabled,
        text: text.trim() || DEFAULT_PDF_WATERMARK_CONFIG.text,
        subtext: subtext.trim(),
        color,
        opacity,
        angle,
        fontSize,
        layout,
        kopHeaderLine: kopHeaderLine.trim(),
        kopTitle: kopTitle.trim(),
        kopSubLine: kopSubLine.trim(),
        exportPrimaryColor: exportPrimaryColor.trim().toUpperCase(),
        exportAccentColor: exportAccentColor.trim().toUpperCase(),
      });
      onSaved(res.pdfWatermarkConfig);
      setNotice('Pengaturan kop surat, warna ekspor, dan watermark PDF berhasil disimpan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan ekspor PDF.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await resetAdminPdfWatermarkConfig();
      onSaved(res.pdfWatermarkConfig);
      setConfirmReset(false);
      setNotice('Pengaturan PDF dikembalikan ke bawaan sistem.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mereset pengaturan PDF.');
    } finally {
      setBusy(false);
    }
  };

  const safePrimary = SCHEMA_LIMITS.HEX_COLOR_PATTERN.test(exportPrimaryColor)
    ? exportPrimaryColor
    : '#991B1B';
  const safeAccent = SCHEMA_LIMITS.HEX_COLOR_PATTERN.test(exportAccentColor)
    ? exportAccentColor
    : '#F59E0B';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl shadow-2xl">
        <div
          className="h-1"
          style={{ background: `linear-gradient(to right, ${safePrimary}, ${safeAccent}, ${safePrimary})` }}
        />
        <div className="px-6 py-4 border-b border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Stamp className="w-5 h-5 text-red-700 dark:text-amber-300 shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
                Setting Kop Surat, Warna &amp; Watermark PDF
              </h2>
              {config.updatedAt && (
                <p className="text-[11px] text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                  Terakhir diubah: {formatDateTime(config.updatedAt)}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan PDF"
            className="p-1.5 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="p-6 space-y-5">
          {/* Live Paper Preview */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-stone-700 dark:text-stone-300">
              Pratinjau Dokumen PDF (Kop Atas Tengah &amp; Warna Ekspor)
            </p>
            <div className="relative rounded-lg border border-stone-300 dark:border-[#332424] bg-white overflow-hidden p-4 select-none">
              {/* Top primary & accent strip */}
              <div className="-mx-4 -mt-4 mb-3">
                <div className="h-1.5" style={{ backgroundColor: safePrimary }} />
                <div className="h-0.5" style={{ backgroundColor: safeAccent }} />
              </div>

              {/* Centered Kop Preview */}
              <div className="text-center space-y-0.5 pb-2 border-b-2" style={{ borderColor: safePrimary }}>
                {kopHeaderLine.trim() && (
                  <p className="text-[9px] font-bold tracking-wider uppercase" style={{ color: safePrimary }}>
                    {kopHeaderLine.trim()}
                  </p>
                )}
                <p className="text-[11px] font-bold text-neutral-900 leading-tight">
                  {kopTitle.trim() || 'DAFTAR ADUAN PACU — NAMA IVEN PACU JALUR'}
                </p>
                {kopSubLine.trim() && (
                  <p className="text-[8.5px] text-neutral-600">{kopSubLine.trim()}</p>
                )}
                <p className="text-[8px] font-semibold" style={{ color: safePrimary }}>
                  Hari ke-1 · Putaran ke-1
                </p>
              </div>
              <div className="h-[1px] mt-0.5 mb-2.5" style={{ backgroundColor: safeAccent }} />

              {/* Mini 5-Column Table */}
              <div className="border border-stone-200 rounded text-[9px] overflow-hidden">
                <div
                  className="grid grid-cols-5 text-white font-semibold px-2 py-1 text-center"
                  style={{ backgroundColor: safePrimary }}
                >
                  <span className="col-span-2 text-left">Jalan Kiri (Nama · Alamat)</span>
                  <span>Hilir</span>
                  <span className="col-span-2 text-left">Jalan Kanan (Nama · Alamat)</span>
                </div>
                <div className="grid grid-cols-5 px-2 py-1.5 border-t border-stone-200 text-neutral-700 bg-white items-center">
                  <span className="font-semibold">Jalur A</span>
                  <span className="text-neutral-500">Pangean</span>
                  <span className="text-center font-bold" style={{ color: safePrimary }}>
                    1
                  </span>
                  <span className="font-semibold">Jalur B</span>
                  <span className="text-neutral-500">Kuanteng</span>
                </div>
                <div className="grid grid-cols-5 px-2 py-1.5 border-t border-stone-200 text-neutral-700 bg-white items-center">
                  <span className="font-bold text-emerald-800 bg-emerald-50/70 px-1 rounded-l border-y border-l border-emerald-600">
                    Jalur C
                  </span>
                  <span className="text-emerald-700 bg-emerald-50/70 px-1 rounded-r border-y border-r border-emerald-600">
                    Cerenti
                  </span>
                  <span className="text-center font-bold" style={{ color: safePrimary }}>
                    2
                  </span>
                  <span className="font-semibold">Jalur D</span>
                  <span className="text-neutral-500">Benai</span>
                </div>
              </div>

              {/* Simulated Watermark Overlay */}
              {enabled && text.trim() && (
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-hidden">
                  {layout === 'tiled' ? (
                    <div className="grid grid-cols-2 gap-x-10 gap-y-6 w-full h-full items-center justify-items-center">
                      {[0, 1, 2, 3].map((slot) => (
                        <div
                          key={slot}
                          className={`text-center ${previewColorClass}`}
                          style={{
                            opacity,
                            transform: `rotate(${angle}deg)`,
                          }}
                        >
                          <p
                            className="font-bold leading-none whitespace-nowrap"
                            style={{ fontSize: `${Math.max(10, Math.round(fontSize * 0.34))}px` }}
                          >
                            {text}
                          </p>
                          {subtext.trim() && (
                            <p className="text-[8px] mt-0.5 whitespace-nowrap">{subtext}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div
                      className={`text-center ${previewColorClass}`}
                      style={{
                        opacity,
                        transform: `rotate(${angle}deg)`,
                      }}
                    >
                      <p
                        className="font-bold leading-none whitespace-nowrap"
                        style={{ fontSize: `${Math.max(14, Math.round(fontSize * 0.52))}px` }}
                      >
                        {text}
                      </p>
                      {subtext.trim() && (
                        <p className="text-[10px] mt-1 whitespace-nowrap">{subtext}</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* KOP SURAT (ATAS TENGAH) */}
          <div className="p-4 rounded-xl border border-stone-200 dark:border-[#2A1D1D] bg-[#FAF7F4] dark:bg-[#0E0B0B] space-y-3.5">
            <div className="flex items-center gap-2">
              <Type className="w-4 h-4 text-red-700 dark:text-amber-300 shrink-0" />
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-800 dark:text-stone-200">
                  Kop Surat PDF (Tengah Atas)
                </h3>
                <p className="text-[11px] text-stone-600 dark:text-stone-400">
                  Ditampilkan rata tengah di bagian atas setiap dokumen PDF hasil undian.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="kopHeaderLine" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Baris Atas Kop / Nama Panitia (Kosongkan jika tidak perlu)
                </label>
                <input
                  id="kopHeaderLine"
                  type="text"
                  maxLength={SCHEMA_LIMITS.KOP_HEADER_MAX}
                  value={kopHeaderLine}
                  onChange={(e) => setKopHeaderLine(e.target.value)}
                  placeholder="Contoh: PANITIA PELAKSANA FESTIVAL PACU JALUR"
                  className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg bg-white text-stone-900 focus:border-red-700 dark:border-[#332424] dark:bg-[#0B0909] dark:text-stone-100 dark:focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="kopTitle" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Judul Utama Kop (Opsional)
                  </label>
                  <input
                    id="kopTitle"
                    type="text"
                    maxLength={SCHEMA_LIMITS.KOP_TITLE_MAX}
                    value={kopTitle}
                    onChange={(e) => setKopTitle(e.target.value)}
                    placeholder="Otomatis: DAFTAR ADUAN PACU — [Nama Iven]"
                    className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg bg-white text-stone-900 focus:border-red-700 dark:border-[#332424] dark:bg-[#0B0909] dark:text-stone-100 dark:focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="kopSubLine" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Subjudul / Alamat Sekretariat (Opsional)
                  </label>
                  <input
                    id="kopSubLine"
                    type="text"
                    maxLength={SCHEMA_LIMITS.KOP_SUBLINE_MAX}
                    value={kopSubLine}
                    onChange={(e) => setKopSubLine(e.target.value)}
                    placeholder="Contoh: Sekretariat Tepian Narosa, Teluk Kuantan"
                    className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg bg-white text-stone-900 focus:border-red-700 dark:border-[#332424] dark:bg-[#0B0909] dark:text-stone-100 dark:focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* WARNA EKSPOR PDF */}
          <div className="p-4 rounded-xl border border-stone-200 dark:border-[#2A1D1D] bg-[#FAF7F4] dark:bg-[#0E0B0B] space-y-3.5">
            <div className="flex items-center gap-2">
              <Palette className="w-4 h-4 text-red-700 dark:text-amber-300 shrink-0" />
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-800 dark:text-stone-200">
                  Warna Tema Ekspor PDF
                </h3>
                <p className="text-[11px] text-stone-600 dark:text-stone-400">
                  Mengatur warna garis kop, header tabel, dan angka hilir. Pemenang tetap bergaris hijau.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {EXPORT_COLOR_PRESETS.map((preset) => {
                const active =
                  exportPrimaryColor.toUpperCase() === preset.primary &&
                  exportAccentColor.toUpperCase() === preset.accent;
                return (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => {
                      setExportPrimaryColor(preset.primary);
                      setExportAccentColor(preset.accent);
                    }}
                    className={`inline-flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-stone-900 text-white border-stone-900 dark:bg-amber-400 dark:text-neutral-950 dark:border-amber-400'
                        : 'bg-white text-stone-700 border-stone-300 hover:border-stone-400 dark:bg-[#141010] dark:text-stone-300 dark:border-[#332424]'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-black/20 shrink-0"
                      style={{ backgroundColor: preset.primary }}
                    />
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0 -ml-1"
                      style={{ backgroundColor: preset.accent }}
                    />
                    <span>{preset.name}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="exportPrimaryColor" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Warna Utama (Header Tabel &amp; Garis Kop)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="exportPrimaryColor"
                    type="color"
                    value={safePrimary}
                    onChange={(e) => setExportPrimaryColor(e.target.value.toUpperCase())}
                    className="h-9 w-11 rounded border border-stone-300 dark:border-[#332424] bg-white dark:bg-[#0B0909] p-0.5 cursor-pointer shrink-0"
                  />
                  <input
                    type="text"
                    maxLength={7}
                    value={exportPrimaryColor}
                    onChange={(e) => setExportPrimaryColor(e.target.value.toUpperCase())}
                    placeholder="#991B1B"
                    className="w-full px-3 py-1.5 text-sm font-mono border border-stone-300 rounded-lg bg-white text-stone-900 focus:border-red-700 dark:border-[#332424] dark:bg-[#0B0909] dark:text-stone-100 dark:focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="exportAccentColor" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Warna Aksen (Lis &amp; Garis Bawah Kop)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="exportAccentColor"
                    type="color"
                    value={safeAccent}
                    onChange={(e) => setExportAccentColor(e.target.value.toUpperCase())}
                    className="h-9 w-11 rounded border border-stone-300 dark:border-[#332424] bg-white dark:bg-[#0B0909] p-0.5 cursor-pointer shrink-0"
                  />
                  <input
                    type="text"
                    maxLength={7}
                    value={exportAccentColor}
                    onChange={(e) => setExportAccentColor(e.target.value.toUpperCase())}
                    placeholder="#F59E0B"
                    className="w-full px-3 py-1.5 text-sm font-mono border border-stone-300 rounded-lg bg-white text-stone-900 focus:border-red-700 dark:border-[#332424] dark:bg-[#0B0909] dark:text-stone-100 dark:focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* WATERMARK SETTINGS */}
          <div className="space-y-4 pt-1">
            <label className="flex items-center justify-between gap-4 p-3.5 rounded-lg border border-stone-200 dark:border-[#2A1D1D] bg-[#FAF7F4] dark:bg-[#0E0B0B] cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                  Aktifkan Watermark pada PDF Unduhan
                </p>
                <p className="text-xs text-stone-600 dark:text-stone-400">
                  Berlaku otomatis untuk seluruh PDF Aduan Pacu yang diunduh admin maupun pengguna.
                </p>
              </div>
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="w-4 h-4 accent-red-700 shrink-0 cursor-pointer"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="wmText" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Teks Utama Watermark
                </label>
                <input
                  id="wmText"
                  type="text"
                  maxLength={SCHEMA_LIMITS.WATERMARK_TEXT_MAX}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Contoh: UNDIAN PACU RESMI"
                  className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg bg-[#FAF7F4] text-stone-900 focus:border-red-700 dark:border-[#332424] dark:bg-[#0B0909] dark:text-stone-100 dark:focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="wmSubtext" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Subteks Tambahan (Opsional)
                </label>
                <input
                  id="wmSubtext"
                  type="text"
                  maxLength={SCHEMA_LIMITS.WATERMARK_SUBTEXT_MAX}
                  value={subtext}
                  onChange={(e) => setSubtext(e.target.value)}
                  placeholder="Contoh: Dokumen Jadwal & Hasil Aduan Pacu"
                  className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg bg-[#FAF7F4] text-stone-900 focus:border-red-700 dark:border-[#332424] dark:bg-[#0B0909] dark:text-stone-100 dark:focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                  Pola Tata Letak Watermark
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-stone-100 dark:bg-[#0B0909] border border-stone-200 dark:border-[#2A1D1D] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setLayout('diagonal')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      layout === 'diagonal'
                        ? 'bg-red-700 text-white'
                        : 'text-stone-700 hover:text-stone-900 dark:text-stone-300 dark:hover:text-white'
                    }`}
                  >
                    Diagonal Tengah
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayout('tiled')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      layout === 'tiled'
                        ? 'bg-red-700 text-white'
                        : 'text-stone-700 hover:text-stone-900 dark:text-stone-300 dark:hover:text-white'
                    }`}
                  >
                    Berulang (Tiled)
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="wmColor" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                  Warna Watermark
                </label>
                <select
                  id="wmColor"
                  value={color}
                  onChange={(e) => setColor(e.target.value as PdfWatermarkColor)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-[#FAF7F4] text-stone-900 focus:border-red-700 dark:border-[#332424] dark:bg-[#0B0909] dark:text-stone-100 dark:focus:border-amber-400 focus:outline-none"
                >
                  {COLOR_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-medium text-stone-700 dark:text-stone-300">Transparansi</span>
                  <span className="font-mono text-stone-900 dark:text-amber-300 tabular-nums">
                    {Math.round(opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={SCHEMA_LIMITS.WATERMARK_OPACITY_MIN}
                  max={SCHEMA_LIMITS.WATERMARK_OPACITY_MAX}
                  step={0.01}
                  value={opacity}
                  onChange={(e) => setOpacity(Number(e.target.value))}
                  className="w-full accent-red-700 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-medium text-stone-700 dark:text-stone-300">Kemiringan</span>
                  <span className="font-mono text-stone-900 dark:text-amber-300 tabular-nums">
                    {angle}°
                  </span>
                </div>
                <input
                  type="range"
                  min={SCHEMA_LIMITS.WATERMARK_ANGLE_MIN}
                  max={SCHEMA_LIMITS.WATERMARK_ANGLE_MAX}
                  step={1}
                  value={angle}
                  onChange={(e) => setAngle(Number(e.target.value))}
                  className="w-full accent-red-700 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-medium text-stone-700 dark:text-stone-300">Ukuran Teks</span>
                  <span className="font-mono text-stone-900 dark:text-amber-300 tabular-nums">
                    {fontSize} pt
                  </span>
                </div>
                <input
                  type="range"
                  min={SCHEMA_LIMITS.WATERMARK_FONT_MIN}
                  max={SCHEMA_LIMITS.WATERMARK_FONT_MAX}
                  step={1}
                  value={fontSize}
                  onChange={(e) => setFontSize(Number(e.target.value))}
                  className="w-full accent-red-700 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {error && (
            <p className="text-xs text-red-800 bg-red-50 border border-red-200 dark:text-red-200 dark:bg-red-950/60 dark:border-red-800/70 rounded-lg p-3">
              {error}
            </p>
          )}
          {notice && (
            <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 dark:text-emerald-200 dark:bg-emerald-950/60 dark:border-emerald-700/60 rounded-lg p-3">
              {notice}
            </p>
          )}

          {/* Footer Actions */}
          <div className="pt-2 border-t border-stone-200 dark:border-[#2A1D1D] flex flex-wrap items-center justify-between gap-3">
            {confirmReset ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-stone-600 dark:text-stone-400">Reset ke bawaan?</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleReset()}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-600 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Ya, Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-1.5 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:border-[#332424] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Bawaan</span>
              </button>
            )}

            <div className="flex items-center gap-2.5 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-300 dark:bg-[#1B1414] dark:hover:bg-[#261C1C] dark:border-[#332424] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-4 h-4 shrink-0" />
                <span>{busy ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
