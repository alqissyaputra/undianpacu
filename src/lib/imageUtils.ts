import { SCHEMA_LIMITS } from './validation';

/**
 * Compresses an uploaded image file client-side via canvas so it stays lightweight
 * and safely within Firestore document boundaries.
 */
export async function compressImageFile(
  file: File,
  options: { maxWidth?: number; maxHeight?: number } = {}
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Pilih berkas gambar yang valid (JPG, PNG, atau WebP).');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Ukuran file gambar maksimal 10 MB.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Gagal membaca berkas gambar.'));
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Format gambar tidak dapat diproses.'));
    image.src = dataUrl;
  });

  const maxW = options.maxWidth ?? 760;
  const maxH = options.maxHeight ?? 540;

  let targetW = img.width;
  let targetH = img.height;
  const ratio = Math.min(maxW / targetW, maxH / targetH, 1);
  targetW = Math.max(1, Math.round(targetW * ratio));
  targetH = Math.max(1, Math.round(targetH * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pemrosesan gambar.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  let quality = 0.78;
  let result = canvas.toDataURL('image/jpeg', quality);

  while (result.length > SCHEMA_LIMITS.IMAGE_URL_MAX && quality > 0.35) {
    quality -= 0.12;
    result = canvas.toDataURL('image/jpeg', quality);
  }

  if (result.length > SCHEMA_LIMITS.IMAGE_URL_MAX) {
    const smallerCanvas = document.createElement('canvas');
    smallerCanvas.width = Math.round(targetW * 0.65);
    smallerCanvas.height = Math.round(targetH * 0.65);
    const sCtx = smallerCanvas.getContext('2d');
    if (sCtx) {
      sCtx.fillStyle = '#ffffff';
      sCtx.fillRect(0, 0, smallerCanvas.width, smallerCanvas.height);
      sCtx.drawImage(canvas, 0, 0, smallerCanvas.width, smallerCanvas.height);
      result = smallerCanvas.toDataURL('image/jpeg', 0.65);
    }
  }

  if (result.length > SCHEMA_LIMITS.IMAGE_URL_MAX) {
    throw new Error('Ukuran gambar terlalu besar setelah dikompres. Pilih gambar yang lebih kecil.');
  }

  return result;
}
