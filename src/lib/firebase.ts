import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, initializeFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function initFirestoreClient() {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = initFirestoreClient();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

googleProvider.setCustomParameters({ prompt: 'select_account' });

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
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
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
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}
