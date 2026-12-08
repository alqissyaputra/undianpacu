import defaultHeroImg from '../assets/images/pacu_hero_crimson_gold_1796619009897.jpg';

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
  passwordResetRequestedAt?: number | null;
  createdAt: number | null;
  updatedAt: number | null;
}

export interface Jalur {
  id: string;
  namaJalur: string;
  desaAsal: string;
  kecamatanAsal: string;
  kabupatenAsal: string;
  alamatSingkat?: string;
  fotoUrl?: string;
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
  createdAt: number | null;
}

export type EventStatus = 'Akan Datang' | 'Berlangsung' | 'Selesai';

export interface PacuEvent {
  id: string;
  namaIven: string;
  lokasi: string;
  tanggalMulai: string;
  tanggalSelesai?: string;
  fotoUrl?: string;
  winPoints: number;
  status: EventStatus;
  currentRound: number;
  participantIds: string[];
  championJalurId: string;
  championJalurName: string;
  createdBy: string;
  createdAt: number | null;
  updatedAt: number | null;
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

export const DEFAULT_HERO_IMAGE_PATH = defaultHeroImg;

export const DEFAULT_LANDING_CONFIG: LandingConfig = {
  brandTitle: 'Undian Pacu',
  heroKicker: 'Sistem Undian Pacu Jalur · Bagan Gugur Real-Time · Klasemen Poin',
  heroTitle: 'Undian Pacu — Portal Resmi Iven & Jalur',
  heroDescription:
    'Pantau jadwal pertandingan Jalan Kiri dan Jalan Kanan secara real-time dengan sistem gugur, klasemen poin kemenangan lintas iven, serta profil lengkap desa, kecamatan, dan kabupaten setiap jalur.',
  noticeText: '',
  heroImageUrl: '',
  heroImageAlt: 'Perlombaan tradisional Pacu Jalur',
  showPhotoOverlay: true,
  heroOverlayKicker: 'Jalan Kiri vs Jalan Kanan · Sistem Gugur & Bay · Ranking Poin Jalur',
  heroOverlayText:
    'Pantau pasangan hilir tiap putaran, pemenang real-time, dan klasemen poin seluruh jalur dalam satu tempat.',
  showFeatureCards: true,
  card1Title: '01. Iven & Bagan Sistem Gugur',
  card1Description:
    'Menampilkan pasangan Jalan Kiri vs Jalan Kanan (atau Bay jika tanpa lawan), nama tiap putaran, serta hasil pemenang pertandingan secara real-time.',
  card2Title: '02. Profil Jalur & Ranking Poin',
  card2Description:
    'Menampilkan profil lengkap tiap jalur mulai dari nama jalur, desa, kecamatan, kabupaten asal, galeri foto, hingga peringkat poin akumulatif lintas iven.',
  card3Title: '03. Login Wajib Verifikasi ACC',
  card3Description:
    'Setiap akun baru wajib mendapat persetujuan ACC terlebih dahulu sebelum dapat mengakses data iven. Pengguna dapat mengatur profil, ubah nama, serta meminta reset kata sandi.',
  footerLeftText: 'Undian Pacu · Sistem Iven & Klasemen Jalur',
  footerRightText: 'Autentikasi Terverifikasi & Pembaruan Real-Time',
  updatedAt: null,
};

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
  exportPrimaryColor: '#991B1B',
  exportAccentColor: '#F59E0B',
  updatedAt: null,
};

