// Boundary constants synchronized with PostgreSQL schema & API validation
export const SCHEMA_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  EMAIL_PATTERN: /^[^@\s]+@[^@\s]+\.[^@\s]+$/,
  UID_MAX: 128,
  DISPLAY_NAME_MIN: 1,
  DISPLAY_NAME_MAX: 80,
  EMAIL_MIN: 3,
  EMAIL_MAX: 120,
  PHOTO_URL_MAX: 180000,
  IMAGE_URL_MAX: 180000,
  CAPTION_MAX: 160,
  DEPARTMENT_MAX: 60,
  PHONE_MAX: 24,
  JALUR_NAME_MIN: 2,
  JALUR_NAME_MAX: 80,
  DESA_MIN: 2,
  DESA_MAX: 80,
  KECAMATAN_MIN: 2,
  KECAMATAN_MAX: 80,
  KABUPATEN_MIN: 2,
  KABUPATEN_MAX: 80,
  ALAMAT_SINGKAT_MAX: 60,
  EVENT_NAME_MIN: 3,
  EVENT_NAME_MAX: 120,
  EVENT_DESC_MAX: 2000,
  LOKASI_MIN: 2,
  LOKASI_MAX: 120,
  DATE_MIN: 4,
  DATE_MAX: 30,
  WIN_POINTS_MIN: 1,
  WIN_POINTS_MAX: 10000,
  ROUND_NAME_MIN: 2,
  ROUND_NAME_MAX: 80,
  DAY_NUMBER_MAX: 30,
  MATCH_NOTE_MAX: 300,
  ANNOUNCEMENT_TITLE_MIN: 3,
  ANNOUNCEMENT_TITLE_MAX: 120,
  ANNOUNCEMENT_CONTENT_MIN: 5,
  ANNOUNCEMENT_CONTENT_MAX: 2000,
  SUGGESTION_SUBJECT_MIN: 3,
  SUGGESTION_SUBJECT_MAX: 120,
  SUGGESTION_MESSAGE_MIN: 5,
  SUGGESTION_MESSAGE_MAX: 2000,
  ARTICLE_TITLE_MIN: 3,
  ARTICLE_TITLE_MAX: 140,
  ARTICLE_CATEGORY_MIN: 2,
  ARTICLE_CATEGORY_MAX: 60,
  ARTICLE_SUMMARY_MAX: 400,
  ARTICLE_CONTENT_MIN: 10,
  ARTICLE_CONTENT_MAX: 8000,
  AUDIT_ACTION_MAX: 80,
  AUDIT_TARGET_LABEL_MAX: 120,
  AUDIT_DETAILS_MAX: 500,
  LANDING_BRAND_MAX: 60,
  LANDING_KICKER_MAX: 140,
  LANDING_TITLE_MAX: 140,
  LANDING_DESC_MAX: 500,
  LANDING_NOTICE_MAX: 240,
  LANDING_ALT_MAX: 140,
  LANDING_CARD_TITLE_MAX: 90,
  LANDING_CARD_DESC_MAX: 320,
  LANDING_FOOTER_MAX: 120,
  WATERMARK_TEXT_MAX: 80,
  WATERMARK_SUBTEXT_MAX: 100,
  WATERMARK_OPACITY_MIN: 0.05,
  WATERMARK_OPACITY_MAX: 0.45,
  WATERMARK_ANGLE_MIN: -60,
  WATERMARK_ANGLE_MAX: 60,
  WATERMARK_FONT_MIN: 20,
  WATERMARK_FONT_MAX: 72,
  KOP_HEADER_MAX: 120,
  KOP_TITLE_MAX: 140,
  KOP_SUBLINE_MAX: 160,
  HEX_COLOR_PATTERN: /^#[0-9a-fA-F]{6}$/,
} as const;

export function sanitizeString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function isSafeImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.length > SCHEMA_LIMITS.IMAGE_URL_MAX) return false;
  if (/^https?:\/\/\S+$/i.test(trimmed)) return trimmed.length <= 1500;
  if (/^\/src\/assets\/[a-zA-Z0-9_./-]+$/.test(trimmed)) return trimmed.length <= 500;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return true;
  return false;
}

export function isSafeStreamOrExternalUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.length > 1500) return false;
  return /^https?:\/\/\S+$/i.test(trimmed);
}

export function validateProfileInput(input: {
  displayName: string;
  department: string;
  phone: string;
}): string | null {
  const name = input.displayName.trim();
  if (name.length < SCHEMA_LIMITS.DISPLAY_NAME_MIN || name.length > SCHEMA_LIMITS.DISPLAY_NAME_MAX) {
    return `Nama lengkap harus antara ${SCHEMA_LIMITS.DISPLAY_NAME_MIN} hingga ${SCHEMA_LIMITS.DISPLAY_NAME_MAX} karakter.`;
  }
  if (input.department.trim().length > SCHEMA_LIMITS.DEPARTMENT_MAX) {
    return `Asal daerah / instansi maksimal ${SCHEMA_LIMITS.DEPARTMENT_MAX} karakter.`;
  }
  if (input.phone.trim().length > SCHEMA_LIMITS.PHONE_MAX) {
    return `Nomor telepon maksimal ${SCHEMA_LIMITS.PHONE_MAX} karakter.`;
  }
  return null;
}

export function validateJalurInput(input: {
  namaJalur: string;
  desaAsal: string;
  kecamatanAsal: string;
  kabupatenAsal: string;
  alamatSingkat?: string;
  fotoUrl?: string;
}): string | null {
  if (input.namaJalur.trim().length < SCHEMA_LIMITS.JALUR_NAME_MIN) {
    return `Nama jalur minimal ${SCHEMA_LIMITS.JALUR_NAME_MIN} karakter.`;
  }
  if (input.desaAsal.trim().length < SCHEMA_LIMITS.DESA_MIN) {
    return `Desa asal minimal ${SCHEMA_LIMITS.DESA_MIN} karakter.`;
  }
  if (input.kecamatanAsal.trim().length < SCHEMA_LIMITS.KECAMATAN_MIN) {
    return `Kecamatan asal minimal ${SCHEMA_LIMITS.KECAMATAN_MIN} karakter.`;
  }
  if (input.kabupatenAsal.trim().length < SCHEMA_LIMITS.KABUPATEN_MIN) {
    return `Kabupaten asal minimal ${SCHEMA_LIMITS.KABUPATEN_MIN} karakter.`;
  }
  if (input.alamatSingkat && input.alamatSingkat.trim().length > SCHEMA_LIMITS.ALAMAT_SINGKAT_MAX) {
    return `Alamat singkatan maksimal ${SCHEMA_LIMITS.ALAMAT_SINGKAT_MAX} karakter.`;
  }
  if (input.fotoUrl && !isSafeImageUrl(input.fotoUrl)) {
    return 'Foto jalur harus berupa unggahan gambar (JPG/PNG/WebP) atau tautan URL https:// yang valid.';
  }
  return null;
}

export function validateEventInput(input: {
  namaIven: string;
  lokasi: string;
  tanggalMulai: string;
  tanggalSelesai?: string;
  winPoints: number;
  fotoUrl?: string;
  streamUrl?: string;
  predictionsClosed?: boolean;
  predictionsCloseAt?: number | null;
}): string | null {
  if (input.namaIven.trim().length < SCHEMA_LIMITS.EVENT_NAME_MIN) {
    return `Nama iven minimal ${SCHEMA_LIMITS.EVENT_NAME_MIN} karakter.`;
  }
  if (input.lokasi.trim().length < SCHEMA_LIMITS.LOKASI_MIN) {
    return `Lokasi tepian minimal ${SCHEMA_LIMITS.LOKASI_MIN} karakter.`;
  }
  const start = input.tanggalMulai.trim();
  if (start.length < SCHEMA_LIMITS.DATE_MIN) {
    return 'Tanggal mulai iven wajib diisi.';
  }
  const end = input.tanggalSelesai?.trim() || '';
  if (end) {
    if (end.length < SCHEMA_LIMITS.DATE_MIN) {
      return 'Tanggal selesai iven tidak valid.';
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(end) && end < start) {
      return 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.';
    }
  }
  if (
    !Number.isFinite(input.winPoints) ||
    input.winPoints < SCHEMA_LIMITS.WIN_POINTS_MIN ||
    input.winPoints > SCHEMA_LIMITS.WIN_POINTS_MAX
  ) {
    return `Poin kemenangan harus antara ${SCHEMA_LIMITS.WIN_POINTS_MIN} hingga ${SCHEMA_LIMITS.WIN_POINTS_MAX}.`;
  }
  if (input.fotoUrl && !isSafeImageUrl(input.fotoUrl)) {
    return 'Foto iven harus berupa unggahan gambar (JPG/PNG/WebP) atau tautan URL https:// yang valid.';
  }
  if (input.streamUrl && !isSafeStreamOrExternalUrl(input.streamUrl)) {
    return 'URL Live Streaming harus diawali http:// atau https://.';
  }
  if (
    input.predictionsCloseAt !== undefined &&
    input.predictionsCloseAt !== null &&
    (!Number.isFinite(input.predictionsCloseAt) || input.predictionsCloseAt <= 0)
  ) {
    return 'Batas waktu penutupan tebak pemenang tidak valid.';
  }
  return null;
}

export function validateAnnouncementInput(input: {
  title: string;
  content: string;
}): string | null {
  const title = input.title.trim();
  const content = input.content.trim();
  if (title.length < SCHEMA_LIMITS.ANNOUNCEMENT_TITLE_MIN || title.length > SCHEMA_LIMITS.ANNOUNCEMENT_TITLE_MAX) {
    return `Judul pengumuman harus antara ${SCHEMA_LIMITS.ANNOUNCEMENT_TITLE_MIN} hingga ${SCHEMA_LIMITS.ANNOUNCEMENT_TITLE_MAX} karakter.`;
  }
  if (content.length < SCHEMA_LIMITS.ANNOUNCEMENT_CONTENT_MIN || content.length > SCHEMA_LIMITS.ANNOUNCEMENT_CONTENT_MAX) {
    return `Isi pengumuman harus antara ${SCHEMA_LIMITS.ANNOUNCEMENT_CONTENT_MIN} hingga ${SCHEMA_LIMITS.ANNOUNCEMENT_CONTENT_MAX} karakter.`;
  }
  return null;
}

export function validateSuggestionInput(input: {
  subject: string;
  message: string;
}): string | null {
  const subject = input.subject.trim();
  const message = input.message.trim();
  if (subject.length < SCHEMA_LIMITS.SUGGESTION_SUBJECT_MIN || subject.length > SCHEMA_LIMITS.SUGGESTION_SUBJECT_MAX) {
    return `Subjek saran harus antara ${SCHEMA_LIMITS.SUGGESTION_SUBJECT_MIN} hingga ${SCHEMA_LIMITS.SUGGESTION_SUBJECT_MAX} karakter.`;
  }
  if (message.length < SCHEMA_LIMITS.SUGGESTION_MESSAGE_MIN || message.length > SCHEMA_LIMITS.SUGGESTION_MESSAGE_MAX) {
    return `Isi saran harus antara ${SCHEMA_LIMITS.SUGGESTION_MESSAGE_MIN} hingga ${SCHEMA_LIMITS.SUGGESTION_MESSAGE_MAX} karakter.`;
  }
  return null;
}

export function validateArticleInput(input: {
  title: string;
  category?: string;
  content: string;
  imageUrl?: string;
}): string | null {
  const title = input.title.trim();
  const content = input.content.trim();
  if (title.length < SCHEMA_LIMITS.ARTICLE_TITLE_MIN || title.length > SCHEMA_LIMITS.ARTICLE_TITLE_MAX) {
    return `Judul artikel harus antara ${SCHEMA_LIMITS.ARTICLE_TITLE_MIN} hingga ${SCHEMA_LIMITS.ARTICLE_TITLE_MAX} karakter.`;
  }
  if (input.category !== undefined) {
    const cat = input.category.trim();
    if (cat.length < SCHEMA_LIMITS.ARTICLE_CATEGORY_MIN || cat.length > SCHEMA_LIMITS.ARTICLE_CATEGORY_MAX) {
      return `Kategori artikel harus antara ${SCHEMA_LIMITS.ARTICLE_CATEGORY_MIN} hingga ${SCHEMA_LIMITS.ARTICLE_CATEGORY_MAX} karakter.`;
    }
  }
  if (content.length < SCHEMA_LIMITS.ARTICLE_CONTENT_MIN || content.length > SCHEMA_LIMITS.ARTICLE_CONTENT_MAX) {
    return `Isi artikel harus antara ${SCHEMA_LIMITS.ARTICLE_CONTENT_MIN} hingga ${SCHEMA_LIMITS.ARTICLE_CONTENT_MAX} karakter.`;
  }
  if (input.imageUrl && !isSafeImageUrl(input.imageUrl)) {
    return 'Gambar artikel harus berupa unggahan valid atau URL https://.';
  }
  return null;
}

export function validateLandingInput(input: {
  brandTitle: string;
  heroTitle: string;
  heroDescription: string;
  heroImageUrl?: string;
}): string | null {
  if (input.brandTitle.trim().length < 2) {
    return 'Nama portal/brand minimal 2 karakter.';
  }
  if (input.heroTitle.trim().length < 3) {
    return 'Judul utama halaman login minimal 3 karakter.';
  }
  if (input.heroDescription.trim().length < 5) {
    return 'Deskripsi sambutan minimal 5 karakter.';
  }
  if (input.heroImageUrl && !isSafeImageUrl(input.heroImageUrl)) {
    return 'Foto tampilan depan harus berupa unggahan gambar (JPG/PNG/WebP) atau tautan URL https:// yang valid.';
  }
  return null;
}

export function validatePdfWatermarkInput(input: {
  enabled: boolean;
  text: string;
  subtext: string;
  opacity: number;
  angle: number;
  fontSize: number;
  kopHeaderLine?: string;
  kopTitle?: string;
  kopSubLine?: string;
  exportPrimaryColor?: string;
  exportAccentColor?: string;
}): string | null {
  if (input.enabled && input.text.trim().length < 2) {
    return 'Teks watermark minimal 2 karakter saat watermark diaktifkan.';
  }
  if (input.text.trim().length > SCHEMA_LIMITS.WATERMARK_TEXT_MAX) {
    return `Teks watermark maksimal ${SCHEMA_LIMITS.WATERMARK_TEXT_MAX} karakter.`;
  }
  if (input.subtext.trim().length > SCHEMA_LIMITS.WATERMARK_SUBTEXT_MAX) {
    return `Subteks watermark maksimal ${SCHEMA_LIMITS.WATERMARK_SUBTEXT_MAX} karakter.`;
  }
  if (input.kopHeaderLine && input.kopHeaderLine.trim().length > SCHEMA_LIMITS.KOP_HEADER_MAX) {
    return `Baris atas kop maksimal ${SCHEMA_LIMITS.KOP_HEADER_MAX} karakter.`;
  }
  if (input.kopTitle && input.kopTitle.trim().length > SCHEMA_LIMITS.KOP_TITLE_MAX) {
    return `Judul utama kop maksimal ${SCHEMA_LIMITS.KOP_TITLE_MAX} karakter.`;
  }
  if (input.kopSubLine && input.kopSubLine.trim().length > SCHEMA_LIMITS.KOP_SUBLINE_MAX) {
    return `Subjudul kop maksimal ${SCHEMA_LIMITS.KOP_SUBLINE_MAX} karakter.`;
  }
  if (
    input.exportPrimaryColor !== undefined &&
    !SCHEMA_LIMITS.HEX_COLOR_PATTERN.test(input.exportPrimaryColor.trim())
  ) {
    return 'Warna utama ekspor PDF harus berupa kode warna hex yang valid (mis. #991B1B).';
  }
  if (
    input.exportAccentColor !== undefined &&
    !SCHEMA_LIMITS.HEX_COLOR_PATTERN.test(input.exportAccentColor.trim())
  ) {
    return 'Warna aksen ekspor PDF harus berupa kode warna hex yang valid (mis. #F59E0B).';
  }
  if (
    !Number.isFinite(input.opacity) ||
    input.opacity < SCHEMA_LIMITS.WATERMARK_OPACITY_MIN ||
    input.opacity > SCHEMA_LIMITS.WATERMARK_OPACITY_MAX
  ) {
    return 'Transparansi watermark harus antara 5% hingga 45%.';
  }
  if (
    !Number.isFinite(input.angle) ||
    input.angle < SCHEMA_LIMITS.WATERMARK_ANGLE_MIN ||
    input.angle > SCHEMA_LIMITS.WATERMARK_ANGLE_MAX
  ) {
    return 'Sudut kemiringan watermark harus antara -60° hingga 60°.';
  }
  if (
    !Number.isFinite(input.fontSize) ||
    input.fontSize < SCHEMA_LIMITS.WATERMARK_FONT_MIN ||
    input.fontSize > SCHEMA_LIMITS.WATERMARK_FONT_MAX
  ) {
    return 'Ukuran font watermark harus antara 20 hingga 72 pt.';
  }
  return null;
}
