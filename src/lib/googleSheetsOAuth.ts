import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';

interface GoogleOAuthClientConfigShape {
  projectId?: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

const configGlobs = import.meta.glob('../../firebase-applet-config.json', { eager: true }) as Record<
  string,
  { default?: GoogleOAuthClientConfigShape } | GoogleOAuthClientConfigShape
>;

function resolveGoogleOAuthClientConfig(): GoogleOAuthClientConfigShape | null {
  const firstEntry = Object.values(configGlobs)[0];
  const raw =
    firstEntry && 'default' in firstEntry && firstEntry.default
      ? firstEntry.default
      : (firstEntry as GoogleOAuthClientConfigShape | undefined);

  if (!raw || !raw.projectId || raw.projectId === 'remixed-project-id' || !raw.apiKey) {
    return null;
  }
  return raw;
}

const loadedConfig = resolveGoogleOAuthClientConfig();

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let sheetsGoogleProviderInstance: GoogleAuthProvider | null = null;
let cachedSheetsAccessToken: string | null = null;

if (loadedConfig) {
  try {
    appInstance = getApps().length > 0 ? getApp() : initializeApp(loadedConfig);
    authInstance = getAuth(appInstance);
    sheetsGoogleProviderInstance = new GoogleAuthProvider();
    sheetsGoogleProviderInstance.addScope('https://www.googleapis.com/auth/spreadsheets');
    sheetsGoogleProviderInstance.setCustomParameters({ prompt: 'consent select_account' });
  } catch {
    appInstance = null;
    authInstance = null;
    sheetsGoogleProviderInstance = null;
  }
}

export const sheetsOAuthConfigReady = Boolean(loadedConfig && authInstance && sheetsGoogleProviderInstance);
export const googleSheetsAuth: Auth | null = authInstance;
export const sheetsGoogleProvider: GoogleAuthProvider | null = sheetsGoogleProviderInstance;

export function getSheetsAccessToken(): string | null {
  return cachedSheetsAccessToken;
}

export function setSheetsAccessToken(token: string | null): void {
  cachedSheetsAccessToken = token && token.trim() ? token.trim() : null;
}

export function mapGoogleSheetsAuthError(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error ? String((error as { code: unknown }).code) : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Jendela izin Google Sheets ditutup sebelum selesai.';
    case 'auth/popup-blocked':
      return 'Pop-up izin Google Sheets diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba lagi.';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'domain ini';
      return `Domain "${host}" belum terdaftar pada daftar domain OAuth Google yang diizinkan.`;
    }
    case 'auth/operation-not-allowed':
      return 'OAuth Google belum diaktifkan pada proyek Google Cloud.';
    case 'auth/invalid-credential':
    case 'auth/user-token-expired':
    case 'auth/requires-recent-login':
      return 'Sesi kredensial Google Sheets sudah berakhir. Silakan klik Hubungkan Google kembali.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan koneksi Google. Silakan tunggu beberapa saat lalu coba lagi.';
    case 'auth/network-request-failed':
      return 'Koneksi jaringan bermasalah. Periksa koneksi internet Anda.';
    case 'auth/internal-error':
      return 'Terjadi kendala internal pada jendela izin Google. Pastikan cookie pihak ketiga / pop-up tidak diblokir browser lalu coba lagi.';
    default:
      return error instanceof Error && error.message.trim()
        ? error.message
        : 'Gagal menghubungkan akun Google untuk Google Sheets.';
  }
}
