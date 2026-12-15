import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';

interface FirebaseAppletConfigShape {
  projectId?: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

const configGlobs = import.meta.glob('../../firebase-applet-config.json', { eager: true }) as Record<
  string,
  { default?: FirebaseAppletConfigShape } | FirebaseAppletConfigShape
>;

function resolveClientFirebaseConfig(): FirebaseAppletConfigShape | null {
  if (import.meta.env.VITE_DISABLE_FIREBASE === 'true') {
    return null;
  }
  const firstEntry = Object.values(configGlobs)[0];
  const raw =
    firstEntry && 'default' in firstEntry && firstEntry.default
      ? firstEntry.default
      : (firstEntry as FirebaseAppletConfigShape | undefined);

  if (!raw || !raw.projectId || raw.projectId === 'remixed-project-id' || !raw.apiKey) {
    return null;
  }
  return raw;
}

const loadedConfig = resolveClientFirebaseConfig();

export const firebaseEnabled = Boolean(loadedConfig);
export const firebaseConfigInfo = {
  projectId: loadedConfig?.projectId || '',
  firestoreDatabaseId: loadedConfig?.firestoreDatabaseId || '(default)',
};

let app: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let authInstance: Auth | null = null;
let googleProviderInstance: GoogleAuthProvider | null = null;
let sheetsGoogleProviderInstance: GoogleAuthProvider | null = null;
let cachedSheetsAccessToken: string | null = null;

if (loadedConfig) {
  try {
    app = initializeApp(loadedConfig);
    if (loadedConfig.firestoreDatabaseId) {
      try {
        dbInstance = initializeFirestore(
          app,
          {
            experimentalForceLongPolling: true,
          },
          loadedConfig.firestoreDatabaseId
        );
      } catch {
        dbInstance = getFirestore(app, loadedConfig.firestoreDatabaseId);
      }
    } else {
      dbInstance = null;
    }
    authInstance = getAuth(app);
    googleProviderInstance = new GoogleAuthProvider();
    googleProviderInstance.setCustomParameters({ prompt: 'select_account' });

    sheetsGoogleProviderInstance = new GoogleAuthProvider();
    sheetsGoogleProviderInstance.addScope('https://www.googleapis.com/auth/spreadsheets');
    sheetsGoogleProviderInstance.setCustomParameters({ prompt: 'consent select_account' });
  } catch {
    app = null;
    dbInstance = null;
    authInstance = null;
    googleProviderInstance = null;
    sheetsGoogleProviderInstance = null;
  }
}

export const db: Firestore | null = dbInstance;
export const firestoreEnabled = Boolean(dbInstance);
export const auth: Auth | null = authInstance;
export const googleProvider: GoogleAuthProvider | null = googleProviderInstance;
export const sheetsGoogleProvider: GoogleAuthProvider | null = sheetsGoogleProviderInstance;

export function getSheetsAccessToken(): string | null {
  return cachedSheetsAccessToken;
}

export function setSheetsAccessToken(token: string | null): void {
  cachedSheetsAccessToken = token && token.trim() ? token.trim() : null;
}

export function requireFirestoreDb(): Firestore {
  if (!dbInstance) {
    throw new Error('Firebase Firestore tidak aktif pada mode Hostinger/Standalone.');
  }
  return dbInstance;
}

export function requireFirebaseAuth(): Auth {
  if (!authInstance) {
    throw new Error('Autentikasi Google/Firebase tidak aktif pada mode Hostinger/Standalone.');
  }
  return authInstance;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo: Array<{
      providerId?: string | null;
      displayName?: string | null;
      email?: string | null;
      photoUrl?: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const curUser = authInstance?.currentUser ?? null;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: curUser?.uid,
      email: curUser?.email,
      emailVerified: curUser?.emailVerified,
      isAnonymous: curUser?.isAnonymous,
      tenantId: curUser?.tenantId,
      providerInfo:
        curUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function toMillis(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: unknown }).toMillis === 'function') {
    try {
      return (val as { toMillis: () => number }).toMillis();
    } catch {
      return null;
    }
  }
  return null;
}

export function formatReadableFirebaseError(
  error: unknown,
  fallback = 'Terjadi kesalahan saat menghubungkan ke layanan Firebase.'
): string {
  if (!(error instanceof Error)) {
    return typeof error === 'string' && error.trim() ? error : fallback;
  }
  const raw = (error.message || '').trim();
  if (!raw) return fallback;
  if (raw.startsWith('{') && raw.includes('"error"')) {
    try {
      const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        if (/permission|insufficient/i.test(parsed.error)) {
          return `Akses database Firebase (${parsed.path || 'dokumen'}) ditolak oleh aturan keamanan. Jika Anda Administrator, silakan masuk ulang atau sinkronkan ulang data Firebase.`;
        }
        return parsed.error;
      }
    } catch {
      // Fall through to raw message
    }
  }
  if (/Missing or insufficient permissions/i.test(raw)) {
    return 'Akses database Firebase ditolak oleh aturan keamanan. Silakan masuk ulang atau hubungi Administrator.';
  }
  return raw;
}

export function mapFirebaseAuthError(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error ? String((error as { code: unknown }).code) : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Jendela login Google ditutup sebelum selesai.';
    case 'auth/popup-blocked':
      return 'Pop-up login Google diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba lagi.';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'domain ini';
      return `Domain "${host}" belum terdaftar di Firebase Authorized Domains. Tambahkan domain tersebut pada Firebase Console > Authentication > Settings.`;
    }
    case 'auth/operation-not-allowed':
      return 'Metode login Google belum diaktifkan pada proyek Firebase Authentication.';
    case 'auth/account-exists-with-different-credential':
      return 'Email ini sudah terdaftar dengan metode masuk berbeda.';
    case 'auth/invalid-credential':
    case 'auth/user-token-expired':
    case 'auth/requires-recent-login':
      return 'Sesi kredensial Google sudah berakhir. Silakan klik Masuk dengan Google kembali.';
    case 'auth/user-disabled':
      return 'Akun pengguna ini sedang dinonaktifkan.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan login. Silakan tunggu beberapa saat lalu coba lagi.';
    case 'auth/network-request-failed':
      return 'Koneksi jaringan bermasalah. Periksa koneksi internet Anda.';
    case 'auth/internal-error':
      return 'Terjadi kendala internal pada jendela autentikasi Google. Pastikan cookie pihak ketiga / pop-up tidak diblokir browser lalu coba lagi.';
    default:
      return formatReadableFirebaseError(error, 'Autentikasi Firebase gagal.');
  }
}

async function testConnection(): Promise<void> {
  if (!dbInstance) return;
  try {
    await getDocFromServer(doc(dbInstance, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined' && dbInstance) {
  void testConnection();
}
