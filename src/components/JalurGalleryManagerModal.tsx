import React, { useRef, useState } from 'react';
import { ImagePlus, Link2, Trash2, Upload, X } from 'lucide-react';
import { addJalurPhoto, deleteJalurPhoto } from '../lib/apiService';
import { compressImageFile } from '../lib/imageUtils';
import { isSafeImageUrl, SCHEMA_LIMITS } from '../lib/validation';
import { Jalur, JalurPhoto } from '../types/models';

interface JalurGalleryManagerModalProps {
  jalur: Jalur;
  photos: JalurPhoto[];
  onClose: () => void;
}

export function JalurGalleryManagerModal({
  jalur,
  photos,
  onClose,
}: JalurGalleryManagerModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [caption, setCaption] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [showUrlForm, setShowUrlForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setBusy(true);
    setError(null);
    try {
      for (const file of files.slice(0, 6)) {
        const compressed = await compressImageFile(file, { maxWidth: 880, maxHeight: 660 });
        await addJalurPhoto({
          jalurId: jalur.id,
          imageUrl: compressed,
          caption: caption.trim() || file.name.replace(/\.[^/.]+$/, '').slice(0, SCHEMA_LIMITS.CAPTION_MAX),
        });
      }
      setCaption('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunggah foto galeri.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddByUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed || !/^https?:\/\/\S+$/i.test(trimmed) || !isSafeImageUrl(trimmed)) {
      setError('Masukkan tautan URL gambar yang valid (https://...).');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await addJalurPhoto({
        jalurId: jalur.id,
        imageUrl: trimmed,
        caption: caption.trim(),
      });
      setUrlInput('');
      setCaption('');
      setShowUrlForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambahkan foto dari tautan.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePhoto = async (photoId: string) => {
    setBusy(true);
    setError(null);
    try {
      await deleteJalurPhoto(photoId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus foto.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
      <div className="w-full max-w-3xl bg-white dark:bg-[#141010] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="h-0.5 bg-gradient-to-r from-red-700 via-amber-400 to-red-700 shrink-0" />
        <div className="px-6 py-4 border-b border-stone-200 dark:border-[#2A1D1D] flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-amber-700 dark:text-amber-300/80">Galeri Foto Jalur</p>
            <h2 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100">
              {jalur.namaJalur} ({photos.length} foto)
            </h2>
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
          {/* Upload Toolbar */}
          <div className="p-5 bg-[#FAF7F4] dark:bg-[#0E0B0B] border border-stone-200 dark:border-[#2A1D1D] rounded-xl space-y-3.5">
            <div>
              <label htmlFor="galleryCaption" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                Keterangan Foto (Opsional)
              </label>
              <input
                id="galleryCaption"
                type="text"
                maxLength={SCHEMA_LIMITS.CAPTION_MAX}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Contoh: Aksi di Tepian Narosa / Foto tim jalur"
                className="w-full px-3.5 py-2 text-sm bg-white text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none focus:border-red-700 dark:focus:border-amber-400 placeholder:text-stone-500"
              />
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(e) => void handleFilesSelected(e)}
              className="hidden"
            />

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-600 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{busy ? 'Mengunggah...' : 'Unggah Foto (Bisa Pilih Banyak)'}</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setShowUrlForm((prev) => !prev);
                  setError(null);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-stone-800 bg-white border border-stone-300 hover:bg-stone-100 dark:text-stone-200 dark:bg-[#1B1414] dark:border-[#332424] dark:hover:bg-[#261C1C] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Tambah via Tautan URL</span>
              </button>
            </div>

            {showUrlForm && (
              <form onSubmit={handleAddByUrl} className="flex items-center gap-2 pt-1">
                <input
                  type="url"
                  required
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://contoh.com/foto-jalur.jpg"
                  className="flex-1 px-3 py-2 text-xs bg-white text-stone-900 border border-stone-300 dark:bg-[#0B0909] dark:text-stone-100 dark:border-[#332424] rounded-lg focus:outline-none focus:border-red-700 dark:focus:border-amber-400 placeholder:text-stone-500"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-semibold text-neutral-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Simpan URL
                </button>
              </form>
            )}

            {error && <p className="text-xs text-red-700 dark:text-red-400">{error}</p>}
          </div>

          {/* Photo Grid */}
          {photos.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-stone-300 dark:border-[#332424] rounded-xl bg-[#FAF7F4] dark:bg-[#0E0B0B]">
              <ImagePlus className="w-9 h-9 text-stone-400 dark:text-stone-500 mx-auto mb-2.5" />
              <p className="text-sm font-medium text-stone-800 dark:text-stone-200">Galeri foto masih kosong</p>
              <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                Unggah foto dokumentasi jalur agar tampil di profil jalur pengguna.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {photos.map((photo) => (
                <div
                  key={photo.id}
                  className="group relative bg-[#FAF7F4] dark:bg-[#0E0B0B] border border-stone-200 dark:border-[#2A1D1D] rounded-xl overflow-hidden flex flex-col"
                >
                  <div className="aspect-[4/3] bg-black overflow-hidden">
                    <img
                      src={photo.imageUrl}
                      alt={photo.caption || jalur.namaJalur}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-3 flex items-start justify-between gap-2 bg-white dark:bg-[#141010] border-t border-stone-200 dark:border-[#2A1D1D]">
                    <p className="text-xs text-stone-700 dark:text-stone-300 line-clamp-2 flex-1">
                      {photo.caption || 'Dokumentasi jalur'}
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeletePhoto(photo.id)}
                      title="Hapus foto dari galeri"
                      className="p-1.5 text-stone-500 hover:text-red-700 hover:bg-red-50 dark:text-stone-400 dark:hover:text-red-400 dark:hover:bg-red-950/60 rounded-md shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
