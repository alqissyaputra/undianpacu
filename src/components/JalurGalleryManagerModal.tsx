import React, { useRef, useState } from 'react';
import { Check, ImagePlus, Link2, Trash2, Upload, X, XCircle } from 'lucide-react';
import {
  addJalurPhoto,
  adminSetJalurPhotoApproval,
  deleteJalurPhoto,
} from '../lib/apiService';
import { compressImageFile } from '../lib/imageUtils';
import { isSafeImageUrl, SCHEMA_LIMITS } from '../lib/validation';
import { ApprovalStatus, Jalur, JalurPhoto } from '../types/models';
import { JalurName } from './JalurName';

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
          caption:
            caption.trim() || file.name.replace(/\.[^/.]+$/, '').slice(0, SCHEMA_LIMITS.CAPTION_MAX),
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

  const handleApprovalChange = async (photoId: string, nextStatus: ApprovalStatus) => {
    setBusy(true);
    setError(null);
    try {
      await adminSetJalurPhotoApproval(photoId, nextStatus);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui status ACC foto.');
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

  const pendingCount = photos.filter((p) => p.approvalStatus === 'pending').length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs">
      <div className="w-full max-w-3xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden max-h-[90vh] flex flex-col shadow-2xl">
        <div className="h-1 bg-theme-stripe shrink-0" />
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-theme-accent">
              Galeri Foto Jalur {pendingCount > 0 ? `· ${pendingCount} menunggu ACC` : ''}
            </p>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              <JalurName name={jalur.namaJalur} /> ({photos.length} foto)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {/* Admin Upload Toolbar (automatically ACC) */}
          <div className="p-5 bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3.5">
            <div>
              <label
                htmlFor="galleryCaption"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Keterangan Foto (Opsional)
              </label>
              <input
                id="galleryCaption"
                type="text"
                maxLength={SCHEMA_LIMITS.CAPTION_MAX}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Contoh: Aksi di Tepian Narosa / Foto tim jalur"
                className="w-full px-3.5 py-2 text-sm bg-white text-slate-900 border border-slate-300 dark:bg-slate-950 dark:text-slate-100 dark:border-slate-700 rounded-lg focus:outline-none"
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
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg bg-theme-primary disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{busy ? 'Mengunggah...' : 'Unggah Foto (Langsung ACC)'}</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setShowUrlForm((prev) => !prev);
                  setError(null);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5 text-theme-accent" />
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
                  className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Simpan URL
                </button>
              </form>
            )}

            {error && <p className="text-xs text-red-700 dark:text-red-400">{error}</p>}
          </div>

          {/* Photo Grid with ACC Controls (#2) */}
          {photos.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-900/50">
              <ImagePlus className="w-9 h-9 text-slate-400 mx-auto mb-2.5" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Galeri foto masih kosong
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Unggah foto dokumentasi jalur atau ACC foto kiriman pengguna.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {photos.map((photo) => {
                const status = photo.approvalStatus || 'approved';
                return (
                  <div
                    key={photo.id}
                    className="group relative bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden flex flex-col"
                  >
                    <div className="relative aspect-[4/3] bg-black overflow-hidden">
                      <img
                        src={photo.imageUrl}
                        alt={photo.caption || jalur.namaJalur}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <span
                        className={`absolute top-2 left-2 px-2 py-0.5 rounded text-[10px] font-bold ${
                          status === 'approved'
                            ? 'bg-emerald-600 text-white'
                            : status === 'rejected'
                            ? 'bg-red-600 text-white'
                            : 'bg-amber-400 text-slate-950'
                        }`}
                      >
                        {status === 'approved'
                          ? 'Di-ACC'
                          : status === 'rejected'
                          ? 'Ditolak'
                          : 'Menunggu ACC'}
                      </span>
                    </div>

                    <div className="p-3 space-y-2 bg-white dark:bg-[#0F172A] border-t border-slate-200 dark:border-slate-800 flex-1 flex flex-col justify-between">
                      <div>
                        <p className="text-xs text-slate-700 dark:text-slate-200 line-clamp-2">
                          {photo.caption || 'Dokumentasi jalur'}
                        </p>
                        {photo.uploadedByName && (
                          <p className="text-[10px] text-slate-500 mt-0.5">
                            Oleh: {photo.uploadedByName}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-1.5 pt-1">
                        {status !== 'approved' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleApprovalChange(photo.id, 'approved')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            <span>ACC</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleApprovalChange(photo.id, 'rejected')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <XCircle className="w-3 h-3 text-amber-600" />
                            <span>Sembunyikan</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeletePhoto(photo.id)}
                          title="Hapus foto dari galeri"
                          className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/60 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
