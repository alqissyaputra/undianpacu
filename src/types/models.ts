export type UserRole = 'admin' | 'user';
export type AccountStatus = 'active' | 'suspended';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'alkissaputra@gmail.com';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  department: string;
  phone: string;
  role: UserRole;
  status: AccountStatus;
  approvalStatus: ApprovalStatus;
  points: number;
  badges: string[];
  passwordResetRequestedAt?: number | null;
  createdAt: number | null;
  updatedAt: number | null;
}

export interface TukangMember {
  nama: string;
  peran: string;
}

export interface Jalur {
  id: string;
  namaJalur: string;
  desaAsal: string;
  kecamatanAsal: string;
  kabupatenAsal: string;
  alamatSingkat?: string;
  fotoUrl?: string;
  daftarTukang?: TukangMember[];
  totalPoints: number;
  totalWins: number;
  totalEvents: number;
  createdBy: string;
  createdAt: number | null;
  updatedAt: number | null;
}

export interface JalurPhoto {
  id: string;
  jalurId: string;
  imageUrl: string;
  caption: string;
  uploadedBy: string;
  uploadedByName?: string;
  approvalStatus?: ApprovalStatus;
  createdAt: number | null;
}

export type EventStatus = 'Akan Datang' | 'Berlangsung' | 'Selesai';

export interface EventBookingSlot {
  id: string;
  label: string;
  catatan?: string;
}

export interface EventGalleryItem {
  id: string;
  imageUrl: string;
  caption: string;
}

export interface EventChampionEntry {
  rank: number;
  jalurId: string;
  jalurName: string;
  hadiah?: string;
}

export interface PacuEvent {
  id: string;
  namaIven: string;
  lokasi: string;
  tanggalMulai: string;
  tanggalSelesai?: string;
  fotoUrl?: string;
  description?: string;
  estimatedJalurCount?: number;
  bookingSlots?: EventBookingSlot[];
  eventGallery?: EventGalleryItem[];
  champions?: EventChampionEntry[];
  streamUrl?: string;
  winPoints: number;
  status: EventStatus;
  currentRound: number;
  participantIds: string[];
  championJalurId: string;
  championJalurName: string;
  predictionsClosed?: boolean;
  predictionsCloseAt?: number | null;
  createdBy: string;
  createdAt: number | null;
  updatedAt: number | null;
}

export interface EventPredictionStatus {
  isOpen: boolean;
  reason: 'open' | 'manual' | 'expired' | 'event_finished' | 'event_missing';
  label: string;
}

export function getEventPredictionStatus(
  event?: Pick<PacuEvent, 'status' | 'predictionsClosed' | 'predictionsCloseAt'> | null,
  nowMs = Date.now()
): EventPredictionStatus {
  if (!event) {
    return {
      isOpen: false,
      reason: 'event_missing',
      label: 'Iven tidak ditemukan',
    };
  }
  if (event.status === 'Selesai') {
    return {
      isOpen: false,
      reason: 'event_finished',
      label: 'Iven telah selesai',
    };
  }
  if (event.predictionsClosed) {
    return {
      isOpen: false,
      reason: 'manual',
      label: 'Tebak pemenang ditutup oleh Admin',
    };
  }
  const closeAt =
    typeof event.predictionsCloseAt === 'number' &&
    Number.isFinite(event.predictionsCloseAt) &&
    event.predictionsCloseAt > 0
      ? event.predictionsCloseAt
      : null;
  if (closeAt !== null && nowMs >= closeAt) {
    return {
      isOpen: false,
      reason: 'expired',
      label: 'Waktu tebak pemenang telah berakhir',
    };
  }
  return {
    isOpen: true,
    reason: 'open',
    label: closeAt ? 'Terbuka (batas waktu aktif)' : 'Tebak pemenang terbuka',
  };
}

export interface PacuRound {
  id: string;
  eventId: string;
  dayNumber: number;
  roundNumber: number;
  roundName: string;
  targetJalurCount?: number;
  createdAt: number | null;
  updatedAt: number | null;
}

export type WinnerSide = 'kiri' | 'kanan' | 'bay' | 'none';
export type MatchType =
  | 'regular'
  | 'final_segitiga'
  | 'perebutan_juara_2'
  | 'perebutan_juara_3_4'
  | 'perebutan_juara_3_4_cabut_undi';

export interface PacuMatch {
  id: string;
  eventId: string;
  roundId: string;
  roundNumber: number;
  matchOrder: number;
  jalurKiriId: string;
  jalurKiriName: string;
  jalurKiriAsal: string;
  jalurKananId: string;
  jalurKananName: string;
  jalurKananAsal: string;
  isBay: boolean;
  isRacing?: boolean;
  matchType?: MatchType;
  winnerSide: WinnerSide;
  winnerJalurId: string;
  winnerJalurName: string;
  keterangan: string;
  createdAt: number | null;
  updatedAt: number | null;
}

export type AnnouncementCategory = 'Umum' | 'Keamanan' | 'Pemeliharaan' | 'Kebijakan';

export interface Announcement {
  id: string;
  title: string;
  content: string;
  category: AnnouncementCategory;
  authorId: string;
  authorName: string;
  published: boolean;
  createdAt: number | null;
  updatedAt: number | null;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  targetId: string;
  targetLabel: string;
  details: string;
  createdAt: number | null;
}

export type SuggestionStatus = 'Baru' | 'Dibaca' | 'Selesai';

export interface Suggestion {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  subject: string;
  message: string;
  status: SuggestionStatus;
  createdAt: number | null;
  updatedAt: number | null;
}

export const DEFAULT_ARTICLE_CATEGORIES: string[] = [
  'Berita',
  'Opini',
  'Sejarah/Budaya',
];

export type ArticleCategory = string;

export interface Article {
  id: string;
  title: string;
  category: ArticleCategory;
  summary: string;
  content: string;
  imageUrl: string;
  authorId: string;
  authorName: string;
  published: boolean;
  createdAt: number | null;
  updatedAt: number | null;
}

export type PredictionStatus = 'pending' | 'won' | 'lost';

export interface Prediction {
  id: string;
  userId: string;
  userName: string;
  eventId: string;
  matchId: string;
  predictedJalurId: string;
  predictedJalurName: string;
  status: PredictionStatus;
  pointsAwarded: number;
  createdAt: number | null;
  updatedAt: number | null;
}

export interface RewardItem {
  id: string;
  title: string;
  description: string;
  costPoints: number;
  badgeIcon: string;
}

export interface RewardRedemption {
  id: string;
  userId: string;
  userName: string;
  rewardId: string;
  rewardTitle: string;
  costPoints: number;
  status: string;
  createdAt: number | null;
}

export interface SponsorItem {
  id: string;
  name: string;
  tier: 'utama' | 'pendukung';
  tagline: string;
  imageUrl: string;
  linkUrl?: string;
}

export interface SponsorConfig {
  enabled: boolean;
  bannerTitle: string;
  bannerSubtitle: string;
  sponsors: SponsorItem[];
  updatedAt: number | null;
}

export const THEME_PRESET_IDS = [
  'navy-gold',
  'crimson-gold',
  'emerald-cream',
  'royal-teal',
  'slate-amber',
  'kuantan-indigo',
  'maroon-bronze',
  'ocean-cyan',
  'forest-lime',
  'sunset-orange',
  'purple-gold',
  'plum-rose',
  'cobalt-sky',
  'olive-amber',
  'terracotta-sand',
  'midnight-violet',
  'pine-mint',
  'sapphire-coral',
  'espresso-gold',
  'charcoal-emerald',
  'magenta-amber',
  'azure-orange',
  'jade-gold',
  'burgundy-silver',
  'graphite-cyan',
  'custom',
] as const;

export type ThemePresetId = (typeof THEME_PRESET_IDS)[number];

export const JALUR_FONT_FAMILIES = [
  'bricolage',
  'jakarta',
  'outfit',
  'oswald',
  'barlow',
  'playfair',
  'cinzel',
] as const;

export type JalurFontFamilyId = (typeof JALUR_FONT_FAMILIES)[number];

export const JALUR_TEXT_TRANSFORMS = [
  'none',
  'uppercase',
  'capitalize',
  'lowercase',
] as const;

export type JalurTextTransform = (typeof JALUR_TEXT_TRANSFORMS)[number];

export interface CustomThemeColors {
  primary: string;
  accent: string;
  pageBg?: string;
  darkPageBg?: string;
}

export interface ThemeConfig {
  presetId: ThemePresetId;
  customColors?: CustomThemeColors;
  updatedAt: number | null;
}

export const DEFAULT_TUKANG_CATEGORIES: string[] = [
  'Togak Luan',
  'Tukang Tari',
  'Tukang Concang',
  'Tukang Timbo',
  'Tukang Kemudi',
  'Tukang Kayuh',
  'Ketua Jalur',
  'Official',
];

export interface PortalSettingsConfig {
  publicEventsEnabled: boolean;
  heroCtaPrimaryText: string;
  heroCtaSecondaryText: string;
  heroCtaLiveText: string;
  nextEventTitleOverride?: string;
  nextEventDateOverride?: string;
  // Tukang / Kru Jalur customization
  tukangSectionTitle: string;
  tukangUnitLabel: string;
  tukangEmptyText: string;
  tukangCategories: string[];
  articleCategories: string[];
  // Navbar & Drawer menu labels
  navBerandaLabel: string;
  navKompetisiLabel: string;
  navEventsLabel: string;
  navLiveLabel: string;
  navDataCenterLabel: string;
  navJalurLabel: string;
  navPoinLabel: string;
  navH2hLabel: string;
  navHallOfFameLabel: string;
  navMediaLabel: string;
  navMediaSubLabel: string;
  navCommunityLabel: string;
  navSaranLabel: string;
  navTebakCtaLabel: string;
  // Beranda section titles & KPI labels
  nextEventBadgeLabel: string;
  kpiEventLabel: string;
  kpiJalurLabel: string;
  kpiJalurSubLabel: string;
  kpiMatchLabel: string;
  kpiUserLabel: string;
  kpiUserSubLabel: string;
  insightSectionTitle: string;
  insightSectionSubtitle: string;
  upcomingEventsSectionTitle: string;
  finishedEventsSectionTitle: string;
  leaderboardSectionTitle: string;
  mediaSectionTitle: string;
  // Subpage headers & subtitles
  eventsPageTitle: string;
  eventsPageSubtitle: string;
  livePageTitle: string;
  livePageSubtitle: string;
  jalurDirPageTitle: string;
  jalurDirPageSubtitle: string;
  poinPageTitle: string;
  poinPageSubtitle: string;
  h2hPageTitle: string;
  h2hPageSubtitle: string;
  hallOfFamePageTitle: string;
  hallOfFamePageSubtitle: string;
  mediaPageTitle: string;
  mediaPageSubtitle: string;
  communityPageTitle: string;
  communityPageSubtitle: string;
  saranPageTitle: string;
  saranPageSubtitle: string;
  profilePageTitle: string;
  profilePageSubtitle: string;
  // Event workspace sub-menu labels
  eventTabInfoLabel: string;
  eventTabPesertaLabel: string;
  eventTabUndianLabel: string;
  eventTabStatistikLabel: string;
  eventTabPrestasiLabel: string;
  eventTabCetakLabel: string;
  // Jalur profile detail section titles
  jalurNextMatchSectionTitle: string;
  jalurWinsSectionTitle: string;
  jalurHistorySectionTitle: string;
  jalurGallerySectionTitle: string;
  // Jalur name display typography
  jalurFontFamily: JalurFontFamilyId;
  jalurFontScale: number;
  jalurUseAlphabetOnly: boolean;
  jalurTextTransform: JalurTextTransform;
  defaultJalurPhotoUrl?: string;
  updatedAt: number | null;
}

export interface LandingConfig {
  brandTitle: string;
  heroKicker: string;
  heroTitle: string;
  heroDescription: string;
  noticeText: string;
  heroImageUrl: string;
  heroImageAlt: string;
  showPhotoOverlay: boolean;
  heroOverlayKicker: string;
  heroOverlayText: string;
  showFeatureCards: boolean;
  card1Title: string;
  card1Description: string;
  card2Title: string;
  card2Description: string;
  card3Title: string;
  card3Description: string;
  footerLeftText: string;
  footerRightText: string;
  updatedAt: number | null;
}

export const DEFAULT_LANDING_CONFIG: LandingConfig = {
  brandTitle: 'Undian Pacu',
  heroKicker: 'Portal Data & Kompetisi Pacu Jalur Nasional · Real-Time Match Center',
  heroTitle: 'Undian Pacu — Portal Resmi Iven & Statistik Jalur',
  heroDescription:
    'Pantau jadwal hilir Jalan Kiri vs Jalan Kanan secara real-time, klasemen poin kemenangan lintas tepian, statistik jalan, rekor Head-to-Head, hingga komunitas tebak pemenang.',
  noticeText: '',
  heroImageUrl: '',
  heroImageAlt: 'Perlombaan tradisional Pacu Jalur',
  showPhotoOverlay: true,
  heroOverlayKicker: 'Jalan Kiri vs Jalan Kanan · Sistem Gugur & Final Segitiga',
  heroOverlayText:
    'Ikuti undian tiap putaran, hasil juara otomatis, dan peringkat jalur secara langsung.',
  showFeatureCards: true,
  card1Title: '01. Iven & Bagan Sistem Gugur',
  card1Description:
    'Menampilkan pasangan Jalan Kiri vs Jalan Kanan, slot booking peserta, putaran Final Segitiga, dan statistik jalan real-time.',
  card2Title: '02. Profil Jalur, Tukang & Prestasi',
  card2Description:
    'Menampilkan profil lengkap tiap jalur, daftar nama tukang, riwayat hilir tabel, lawan selanjutnya, dan trofi juara tiap iven.',
  card3Title: '03. Komunitas Tebak Pemenang & Media',
  card3Description:
    'Prediksi jalannya laga, kumpulkan poin klasemen komunitas, baca liputan budaya, dan kirim saran langsung ke panitia.',
  footerLeftText: 'Undian Pacu · Portal Resmi Iven & Data Statistik Pacu Jalur',
  footerRightText: 'Data Terverifikasi · Real-Time Competition Center',
  updatedAt: null,
};

export const DEFAULT_SPONSOR_CONFIG: SponsorConfig = {
  enabled: true,
  bannerTitle: 'Didukung Oleh Mitra Resmi Festival Pacu Jalur',
  bannerSubtitle: 'Sinergi pelestarian budaya dan sportivitas tepian sungai Nusantara',
  sponsors: [
    {
      id: 'sp_utama_1',
      name: 'Bank Riau Kepri Syariah',
      tier: 'utama',
      tagline: 'Sponsor Utama · Mitra Kemajuan Ekonomi Daerah & Budaya Sungai',
      imageUrl: '/src/assets/images/event_banner_crimson_gold_1796619011390.jpg',
    },
    {
      id: 'sp_pendukung_1',
      name: 'Dinas Pariwisata & Kebudayaan',
      tier: 'pendukung',
      tagline: 'Pelestarian Tradisi Pacu Jalur Kuantan Singingi',
      imageUrl: '/src/assets/images/jalur_boat_crimson_gold_1796619012461.jpg',
    },
    {
      id: 'sp_pendukung_2',
      name: 'Forum Pemuda Tepian Narosa',
      tier: 'pendukung',
      tagline: 'Komunitas Dokumentasi & Statistik Pacu Jalur',
      imageUrl: '/src/assets/images/event_pacu_banner_1796617677098.jpg',
    },
  ],
  updatedAt: null,
};

export const DEFAULT_CUSTOM_THEME_COLORS: CustomThemeColors = {
  primary: '#1E3A8A',
  accent: '#F59E0B',
  pageBg: '#F8FAFC',
  darkPageBg: '#070D19',
};

export const DEFAULT_THEME_CONFIG: ThemeConfig = {
  presetId: 'navy-gold',
  customColors: DEFAULT_CUSTOM_THEME_COLORS,
  updatedAt: null,
};

export const DEFAULT_PORTAL_SETTINGS: PortalSettingsConfig = {
  publicEventsEnabled: true,
  heroCtaPrimaryText: 'Lihat Event',
  heroCtaSecondaryText: 'Hasil Terkini',
  heroCtaLiveText: 'Live Center',
  nextEventTitleOverride: '',
  nextEventDateOverride: '',
  tukangSectionTitle: 'Daftar Nama Tukang',
  tukangUnitLabel: 'Tukang',
  tukangEmptyText: 'Daftar nama tukang belum ditambahkan oleh Administrator.',
  tukangCategories: DEFAULT_TUKANG_CATEGORIES,
  articleCategories: DEFAULT_ARTICLE_CATEGORIES,
  navBerandaLabel: 'Beranda',
  navKompetisiLabel: 'Kompetisi',
  navEventsLabel: 'Jadwal, Iven & Bagan Undian',
  navLiveLabel: 'Live Center & Timeline',
  navDataCenterLabel: 'Data Center',
  navJalurLabel: 'Profil Jalur & Daftar Tukang',
  navPoinLabel: 'Poin Jalur & Klasemen Statistik',
  navH2hLabel: 'Head to Head (H2H)',
  navHallOfFameLabel: 'Hall of Fame & Arsip Juara',
  navMediaLabel: 'Media',
  navMediaSubLabel: 'Artikel, Galeri & Pengumuman',
  navCommunityLabel: 'Community',
  navSaranLabel: 'Saran',
  navTebakCtaLabel: 'Tebak Pemenang',
  nextEventBadgeLabel: 'Event Berikutnya',
  kpiEventLabel: 'Total Event',
  kpiJalurLabel: 'Total Jalur Terdaftar',
  kpiJalurSubLabel: 'Peserta lintas kabupaten',
  kpiMatchLabel: 'Total Pertandingan',
  kpiUserLabel: 'Total Anggota Komunitas',
  kpiUserSubLabel: 'Pengguna terdaftar',
  insightSectionTitle: 'Race Insight Hari Ini',
  insightSectionSubtitle:
    'Ringkasan laga aktif, jalur unggulan, indikator momentum, dan akurasi tebakan komunitas',
  upcomingEventsSectionTitle: 'Event yang Akan & Sedang Dilaksanakan',
  finishedEventsSectionTitle: 'Rekapan Event yang Telah Dilaksanakan',
  leaderboardSectionTitle: 'Top 5 Leaderboard Prediksi',
  mediaSectionTitle: 'Media & Artikel Pacu Jalur',
  eventsPageTitle: 'Jadwal & Iven Pacu Jalur',
  eventsPageSubtitle:
    'Pilih iven untuk membuka halaman lengkap berisi Info Event, Peserta & Booking, Bagan Undian, Statistik Jalan, Prestasi, dan Cetak Undian.',
  livePageTitle: 'Live Center & Timeline Pertandingan',
  livePageSubtitle:
    'Pantau siaran langsung, hilir yang sedang berpacu di tepian sungai, dan lini masa hasil terbaru.',
  jalurDirPageTitle: 'Direktori Profil Jalur',
  jalurDirPageSubtitle:
    'Klik kartu atau nama jalur untuk membuka halaman profil lengkap beserta daftar personel/tukang, lawan selanjutnya, riwayat laga, prestasi juara, dan galeri foto.',
  poinPageTitle: 'Poin Jalur & Pusat Statistik',
  poinPageSubtitle:
    'Klasemen poin kemenangan, rating ELO jalur, rasio kemenangan, dan statistik partisipasi lintas tepian. Klik nama jalur untuk melihat profilnya.',
  h2hPageTitle: 'Head to Head Jalur',
  h2hPageSubtitle:
    'Tekan kolom pencarian untuk melihat langsung rekomendasi 5 jalur sesuai pencarian, lalu bandingkan riwayat pertemuan di bagan undian.',
  hallOfFamePageTitle: 'Hall of Fame & Arsip Juara Iven',
  hallOfFamePageSubtitle:
    'Rekor sepanjang masa jalur berprestasi dan arsip historis juara tiap iven yang telah dilaksanakan.',
  mediaPageTitle: 'Media Center & Informasi',
  mediaPageSubtitle:
    'Liputan berita pacu jalur, opini & sejarah budaya, galeri foto jalur terverifikasi, serta pengumuman panitia.',
  communityPageTitle: 'Komunitas Tebak Pemenang & Reward',
  communityPageSubtitle:
    'Tebak pemenang hilir yang belum berpacu, raih +10 poin tiap tebakan benar, buka lencana prestasi, dan tukarkan poin di katalog reward.',
  saranPageTitle: 'Kirim Saran & Masukan ke Admin',
  saranPageSubtitle:
    'Sampaikan masukan, koreksi data jalur/tukang, atau usulan fitur langsung kepada Administrator portal.',
  profilePageTitle: 'Profil Akun Saya',
  profilePageSubtitle:
    'Kelola nama tampilan, asal daerah/komunitas, dan kontak Anda. Foto profil diatur secara khusus oleh Administrator.',
  eventTabInfoLabel: 'a. Info Event',
  eventTabPesertaLabel: 'b. Peserta',
  eventTabUndianLabel: 'c. Undian',
  eventTabStatistikLabel: 'd. Statistik Jalan',
  eventTabPrestasiLabel: 'e. Prestasi',
  eventTabCetakLabel: 'f. Cetak Undian',
  jalurNextMatchSectionTitle: 'Lawan Selanjutnya di Undian',
  jalurWinsSectionTitle: 'Iven yang Pernah Dimenangkan',
  jalurHistorySectionTitle: 'Riwayat Pertandingan Jalur',
  jalurGallerySectionTitle: 'Galeri Foto Jalur',
  jalurFontFamily: 'bricolage',
  jalurFontScale: 100,
  jalurUseAlphabetOnly: false,
  jalurTextTransform: 'none',
  defaultJalurPhotoUrl: '',
  updatedAt: null,
};

function cleanPortalString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function cleanPortalImageUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 180000) return '';
  if (/^https?:\/\/\S+$/i.test(trimmed)) return trimmed.length <= 1500 ? trimmed : '';
  if (/^\/src\/assets\/[a-zA-Z0-9_./-]+$/.test(trimmed)) return trimmed.length <= 500 ? trimmed : '';
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return trimmed;
  return '';
}

function cleanPortalCategories(
  raw: unknown,
  fallback: string[] = DEFAULT_TUKANG_CATEGORIES,
  minLen = 1
): string[] {
  if (!Array.isArray(raw)) return [...fallback];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, 60);
    if (trimmed.length < minLen) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
    if (out.length >= 30) break;
  }
  return out.length > 0 ? out : [...fallback];
}

export function normalizePortalSettingsConfig(
  raw?: Partial<PortalSettingsConfig> | null
): PortalSettingsConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_PORTAL_SETTINGS;
  const pick = (v: unknown, max: number, fallback: string) =>
    cleanPortalString(v, max) || fallback;

  return {
    publicEventsEnabled:
      typeof src.publicEventsEnabled === 'boolean'
        ? src.publicEventsEnabled
        : d.publicEventsEnabled,
    heroCtaPrimaryText: pick(src.heroCtaPrimaryText, 40, d.heroCtaPrimaryText),
    heroCtaSecondaryText: pick(src.heroCtaSecondaryText, 40, d.heroCtaSecondaryText),
    heroCtaLiveText: pick(src.heroCtaLiveText, 40, d.heroCtaLiveText),
    nextEventTitleOverride: cleanPortalString(src.nextEventTitleOverride ?? '', 120),
    nextEventDateOverride: cleanPortalString(src.nextEventDateOverride ?? '', 30),
    tukangSectionTitle: pick(src.tukangSectionTitle, 80, d.tukangSectionTitle),
    tukangUnitLabel: pick(src.tukangUnitLabel, 40, d.tukangUnitLabel),
    tukangEmptyText: pick(src.tukangEmptyText, 240, d.tukangEmptyText),
    tukangCategories: cleanPortalCategories(src.tukangCategories, DEFAULT_TUKANG_CATEGORIES, 1),
    articleCategories: cleanPortalCategories(src.articleCategories, DEFAULT_ARTICLE_CATEGORIES, 2),
    navBerandaLabel: pick(src.navBerandaLabel, 40, d.navBerandaLabel),
    navKompetisiLabel: pick(src.navKompetisiLabel, 40, d.navKompetisiLabel),
    navEventsLabel: pick(src.navEventsLabel, 80, d.navEventsLabel),
    navLiveLabel: pick(src.navLiveLabel, 80, d.navLiveLabel),
    navDataCenterLabel: pick(src.navDataCenterLabel, 40, d.navDataCenterLabel),
    navJalurLabel: pick(src.navJalurLabel, 80, d.navJalurLabel),
    navPoinLabel: pick(src.navPoinLabel, 80, d.navPoinLabel),
    navH2hLabel: pick(src.navH2hLabel, 80, d.navH2hLabel),
    navHallOfFameLabel: pick(src.navHallOfFameLabel, 80, d.navHallOfFameLabel),
    navMediaLabel: pick(src.navMediaLabel, 40, d.navMediaLabel),
    navMediaSubLabel: pick(src.navMediaSubLabel, 80, d.navMediaSubLabel),
    navCommunityLabel: pick(src.navCommunityLabel, 40, d.navCommunityLabel),
    navSaranLabel: pick(src.navSaranLabel, 40, d.navSaranLabel),
    navTebakCtaLabel: pick(src.navTebakCtaLabel, 40, d.navTebakCtaLabel),
    nextEventBadgeLabel: pick(src.nextEventBadgeLabel, 60, d.nextEventBadgeLabel),
    kpiEventLabel: pick(src.kpiEventLabel, 60, d.kpiEventLabel),
    kpiJalurLabel: pick(src.kpiJalurLabel, 60, d.kpiJalurLabel),
    kpiJalurSubLabel: pick(src.kpiJalurSubLabel, 100, d.kpiJalurSubLabel),
    kpiMatchLabel: pick(src.kpiMatchLabel, 60, d.kpiMatchLabel),
    kpiUserLabel: pick(src.kpiUserLabel, 60, d.kpiUserLabel),
    kpiUserSubLabel: pick(src.kpiUserSubLabel, 100, d.kpiUserSubLabel),
    insightSectionTitle: pick(src.insightSectionTitle, 100, d.insightSectionTitle),
    insightSectionSubtitle: pick(src.insightSectionSubtitle, 240, d.insightSectionSubtitle),
    upcomingEventsSectionTitle: pick(
      src.upcomingEventsSectionTitle,
      120,
      d.upcomingEventsSectionTitle
    ),
    finishedEventsSectionTitle: pick(
      src.finishedEventsSectionTitle,
      120,
      d.finishedEventsSectionTitle
    ),
    leaderboardSectionTitle: pick(src.leaderboardSectionTitle, 100, d.leaderboardSectionTitle),
    mediaSectionTitle: pick(src.mediaSectionTitle, 100, d.mediaSectionTitle),
    eventsPageTitle: pick(src.eventsPageTitle, 100, d.eventsPageTitle),
    eventsPageSubtitle: pick(src.eventsPageSubtitle, 260, d.eventsPageSubtitle),
    livePageTitle: pick(src.livePageTitle, 100, d.livePageTitle),
    livePageSubtitle: pick(src.livePageSubtitle, 260, d.livePageSubtitle),
    jalurDirPageTitle: pick(src.jalurDirPageTitle, 100, d.jalurDirPageTitle),
    jalurDirPageSubtitle: pick(src.jalurDirPageSubtitle, 260, d.jalurDirPageSubtitle),
    poinPageTitle: pick(src.poinPageTitle, 100, d.poinPageTitle),
    poinPageSubtitle: pick(src.poinPageSubtitle, 260, d.poinPageSubtitle),
    h2hPageTitle: pick(src.h2hPageTitle, 100, d.h2hPageTitle),
    h2hPageSubtitle: pick(src.h2hPageSubtitle, 260, d.h2hPageSubtitle),
    hallOfFamePageTitle: pick(src.hallOfFamePageTitle, 100, d.hallOfFamePageTitle),
    hallOfFamePageSubtitle: pick(src.hallOfFamePageSubtitle, 260, d.hallOfFamePageSubtitle),
    mediaPageTitle: pick(src.mediaPageTitle, 100, d.mediaPageTitle),
    mediaPageSubtitle: pick(src.mediaPageSubtitle, 260, d.mediaPageSubtitle),
    communityPageTitle: pick(src.communityPageTitle, 100, d.communityPageTitle),
    communityPageSubtitle: pick(src.communityPageSubtitle, 260, d.communityPageSubtitle),
    saranPageTitle: pick(src.saranPageTitle, 100, d.saranPageTitle),
    saranPageSubtitle: pick(src.saranPageSubtitle, 260, d.saranPageSubtitle),
    profilePageTitle: pick(src.profilePageTitle, 100, d.profilePageTitle),
    profilePageSubtitle: pick(src.profilePageSubtitle, 260, d.profilePageSubtitle),
    eventTabInfoLabel: pick(src.eventTabInfoLabel, 50, d.eventTabInfoLabel),
    eventTabPesertaLabel: pick(src.eventTabPesertaLabel, 50, d.eventTabPesertaLabel),
    eventTabUndianLabel: pick(src.eventTabUndianLabel, 50, d.eventTabUndianLabel),
    eventTabStatistikLabel: pick(src.eventTabStatistikLabel, 50, d.eventTabStatistikLabel),
    eventTabPrestasiLabel: pick(src.eventTabPrestasiLabel, 50, d.eventTabPrestasiLabel),
    eventTabCetakLabel: pick(src.eventTabCetakLabel, 50, d.eventTabCetakLabel),
    jalurNextMatchSectionTitle: pick(
      src.jalurNextMatchSectionTitle,
      100,
      d.jalurNextMatchSectionTitle
    ),
    jalurWinsSectionTitle: pick(src.jalurWinsSectionTitle, 100, d.jalurWinsSectionTitle),
    jalurHistorySectionTitle: pick(src.jalurHistorySectionTitle, 100, d.jalurHistorySectionTitle),
    jalurGallerySectionTitle: pick(src.jalurGallerySectionTitle, 100, d.jalurGallerySectionTitle),
    jalurFontFamily:
      typeof src.jalurFontFamily === 'string' &&
      (JALUR_FONT_FAMILIES as readonly string[]).includes(src.jalurFontFamily)
        ? (src.jalurFontFamily as JalurFontFamilyId)
        : d.jalurFontFamily,
    jalurFontScale:
      typeof src.jalurFontScale === 'number' && Number.isFinite(src.jalurFontScale)
        ? Math.max(80, Math.min(150, Math.round(src.jalurFontScale)))
        : d.jalurFontScale,
    jalurUseAlphabetOnly:
      typeof src.jalurUseAlphabetOnly === 'boolean'
        ? src.jalurUseAlphabetOnly
        : d.jalurUseAlphabetOnly,
    jalurTextTransform:
      typeof src.jalurTextTransform === 'string' &&
      (JALUR_TEXT_TRANSFORMS as readonly string[]).includes(src.jalurTextTransform)
        ? (src.jalurTextTransform as JalurTextTransform)
        : d.jalurTextTransform,
    defaultJalurPhotoUrl: cleanPortalImageUrl(src.defaultJalurPhotoUrl),
    updatedAt: typeof src.updatedAt === 'number' ? src.updatedAt : null,
  };
}

export const DEFAULT_REWARD_CATALOG: RewardItem[] = [
  {
    id: 'rw_jersey',
    title: 'Jersey Resmi Komunitas Pacu Jalur',
    description: 'Kaos edisi khusus pecinta pacu jalur dengan bordir emas.',
    costPoints: 150,
    badgeIcon: 'award',
  },
  {
    id: 'rw_badge_vip',
    title: 'Lencana Suporter Emas Tepian',
    description: 'Lencana eksklusif yang tampil di profil & papan peringkat prediksi.',
    costPoints: 80,
    badgeIcon: 'star',
  },
  {
    id: 'rw_voucher',
    title: 'Merchandise Souvenir Miniatur Jalur',
    description: 'Miniatur ukiran perahu jalur khas Kuantan Singingi.',
    costPoints: 300,
    badgeIcon: 'trophy',
  },
];

export type PdfWatermarkColor = 'red' | 'amber' | 'slate' | 'black';
export type PdfWatermarkLayout = 'diagonal' | 'tiled';

export interface PdfWatermarkConfig {
  enabled: boolean;
  text: string;
  subtext: string;
  color: PdfWatermarkColor;
  opacity: number;
  angle: number;
  fontSize: number;
  layout: PdfWatermarkLayout;
  kopHeaderLine: string;
  kopTitle: string;
  kopSubLine: string;
  exportPrimaryColor: string;
  exportAccentColor: string;
  updatedAt: number | null;
}

export const DEFAULT_PDF_WATERMARK_CONFIG: PdfWatermarkConfig = {
  enabled: true,
  text: 'UNDIAN PACU RESMI',
  subtext: 'Dokumen Jadwal & Hasil Aduan Pacu',
  color: 'red',
  opacity: 0.14,
  angle: -32,
  fontSize: 42,
  layout: 'diagonal',
  kopHeaderLine: 'PANITIA PELAKSANA FESTIVAL PACU JALUR',
  kopTitle: '',
  kopSubLine: '',
  exportPrimaryColor: '#1E3A8A',
  exportAccentColor: '#D97706',
  updatedAt: null,
};

export interface DatabaseTableStat {
  table: string;
  label: string;
  rowCount: number;
  sizeBytes: number;
}

export interface LargeDocumentWarning {
  collection: string;
  id: string;
  label: string;
  sizeBytes: number;
}

export interface DatabaseQuotaReport {
  engine: string;
  databaseName: string;
  totalBytes: number;
  userTablesBytes: number;
  totalRows: number;
  estimatedBackupBytes: number;
  largestDoc: LargeDocumentWarning | null;
  largeDocsCount: number;
  largeDocs: LargeDocumentWarning[];
  tables: DatabaseTableStat[];
  checkedAt: number;
}

export interface DatabaseRestoreResult {
  restoredAt: number;
  counts: {
    appSettings: number;
    users: number;
    jalur: number;
    jalurPhotos: number;
    events: number;
    rounds: number;
    matches: number;
    announcements: number;
    articles: number;
    suggestions: number;
    predictions: number;
    rewardRedemptions: number;
  };
}

export interface DatabaseBackupPayload {
  version: number;
  users: UserProfile[];
  jalur: Jalur[];
  jalurPhotos: JalurPhoto[];
  events: PacuEvent[];
  rounds: PacuRound[];
  matches: PacuMatch[];
  announcements: Announcement[];
  suggestions: Suggestion[];
  articles: Article[];
  predictions: Prediction[];
  rewardRedemptions: RewardRedemption[];
  auditLogs: AuditLog[];
  appSettings: {
    landing: LandingConfig;
    watermark: PdfWatermarkConfig;
    sponsor: SponsorConfig;
    theme: ThemeConfig;
    portal: PortalSettingsConfig;
  };
}


