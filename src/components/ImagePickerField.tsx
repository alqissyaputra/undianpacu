import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Link2, Trash2, Upload } from 'lucide-react';
import { compressImageFile } from '../lib/imageUtils';

interface ImagePickerFieldProps {
  label: string;
  value: string;
  onChange: (nextUrl: string) => void;
  fallbackPreview?: string;
  aspectClass?: string;
  helperText?: string;
}

export function ImagePickerField({
  label,
  value,
  onChange,
  fallbackPreview,
  aspectClass = 'aspect-[16/9]',
  helperText,
}: ImagePickerFieldProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [urlInput, setUrlInput] = useState(value.startsWith('http') ? value : '');
  const [showUrlField, setShowUrlField] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setUrlInput(value.startsWith('http') ? value : '');
  }, [value]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBusy(true);
    setError(null);
    try {
      const compressed = await compressImageFile(file);
      onChange(compressed);
      setUrlInput('');
      setShowUrlField(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses foto.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) {
      onChange('');
      setShowUrlField(false);
      return;
    }
    if (!/^https?:\/\/\S+$/i.test(trimmed)) {
      setError('Masukkan tautan gambar valid yang diawali https:// atau http://');
      return;
    }
    setError(null);
    onChange(trimmed);
    setShowUrlField(false);
  };

  const previewSrc = value || fallbackPreview || '';

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="block text-sm font-medium text-stone-800 dark:text-stone-200">{label}</span>
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setUrlInput('');
              setError(null);
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300 hover:underline cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Hapus Foto</span>
          </button>
        )}
      </div>

      <div
        className={`relative w-full ${aspectClass} max-h-48 rounded-xl overflow-hidden border border-stone-300 dark:border-[#2D2020] bg-[#FAF7F4] dark:bg-[#0B0909]`}
      >
        {previewSrc ? (
          <>
            <img
              src={previewSrc}
              alt={label}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            {!value && (
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent flex items-end p-3">
                <span className="text-xs font-medium text-amber-200">
                  Pratinjau bawaan (belum ada foto khusus)
                </span>
              </div>
            )}
          </>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center text-stone-500 p-4">
            <ImagePlus className="w-7 h-7 mb-1.5" />
            <span className="text-xs">Belum ada foto dipilih</span>
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => void handleFileChange(e)}
        className="hidden"
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-800 bg-stone-100 hover:bg-stone-200 border border-stone-300 dark:text-stone-100 dark:bg-[#231919] dark:hover:bg-[#2F2121] dark:border-[#382727] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          <span>{busy ? 'Memproses...' : 'Unggah Foto dari Perangkat'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setShowUrlField((prev) => !prev);
            setError(null);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-300 hover:bg-stone-100 dark:text-stone-300 dark:bg-[#141010] dark:border-[#2D2020] dark:hover:bg-[#1E1717] rounded-lg transition-colors cursor-pointer"
        >
          <Link2 className="w-3.5 h-3.5 text-red-700 dark:text-red-400" />
          <span>Pakai Tautan URL</span>
        </button>
      </div>

      {showUrlField && (
        <div className="flex items-center gap-2">
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://contoh.com/foto.jpg"
            className="flex-1 px-3 py-1.5 text-xs bg-[#FAF7F4] text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#382727] rounded-lg focus:outline-none focus:border-red-700 dark:focus:border-amber-400"
          />
          <button
            type="button"
            onClick={handleApplyUrl}
            className="px-3 py-1.5 text-xs font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 rounded-lg cursor-pointer"
          >
            Terapkan
          </button>
        </div>
      )}

      {helperText && <p className="text-xs text-stone-600 dark:text-stone-400">{helperText}</p>}
      {error && <p className="text-xs text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
