import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  AdminStatusResponse,
  changeOwnPassword,
  fetchAdminAuthStatus,
  registerApiMutateHook,
} from '../lib/apiService';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  mapFirebaseAuthError,
  OperationType,
  toMillis,
} from '../lib/firebase';
import { SCHEMA_LIMITS } from '../lib/validation';
import { BOOTSTRAPPED_ADMIN_EMAIL, UserProfile } from '../types/models';

interface AuthContextValue {
  user: UserProfile | null;
  firebaseUser: User | null;
  emailVerified: boolean;
  profile: UserProfile | null;
  authReady: boolean;
  isAdmin: boolean;
  isApproved: boolean;
  hasPasswordProvider: boolean;
  syncVersion: number;
  adminStatus: AdminStatusResponse | null;
  authError: string | null;
  authNotice: string | null;
  clearNotice: () => void;
  signingIn: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  bootstrapAdmin: (email: string, password: string) => Promise<void>;
  registerWithEmail: (displayName: string, email: string, password: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  reloadCurrentUser: () => Promise<boolean>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  syncProfile: (updated: UserProfile) => void;
  refreshAdminStatus: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapSnapshotToUserProfile(id: string, data: Record<string, unknown>): UserProfile {
  return {
    uid: typeof data.uid === 'string' && data.uid ? data.uid : id,
    displayName: typeof data.displayName === 'string' ? data.displayName : 'Pengguna',
    email: typeof data.email === 'string' ? data.email : '',
    photoURL: typeof data.photoURL === 'string' ? data.photoURL : '',
    department: typeof data.department === 'string' ? data.department : '',
    phone: typeof data.phone === 'string' ? data.phone : '',
    role: data.role === 'admin' ? 'admin' : 'user',
    status: data.status === 'suspended' ? 'suspended' : 'active',
    approvalStatus:
      data.approvalStatus === 'approved' || data.approvalStatus === 'rejected'
        ? data.approvalStatus
        : 'pending',
    passwordResetRequestedAt: toMillis(data.passwordResetRequestedAt),
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncVersion, setSyncVersion] = useState(1);
  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [verificationRefreshTick, setVerificationRefreshTick] = useState(0);

  const pendingDisplayNameRef = useRef<string | null>(null);

  const isBootstrapped = Boolean(
    (profile?.email || firebaseUser?.email) &&
      ((profile?.email || firebaseUser?.email || '').toLowerCase() ===
        BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase())
  );
  const isAdmin = Boolean(
    emailVerified && (isBootstrapped || profile?.role === 'admin')
  );
  const isApproved = Boolean(
    emailVerified &&
      profile &&
      profile.status === 'active' &&
      (isAdmin || profile.approvalStatus === 'approved')
  );
  const hasPasswordProvider = Boolean(
    firebaseUser?.providerData.some((provider) => provider.providerId === 'password')
  );

  const clearNotice = useCallback(() => {
    setAuthNotice(null);
    setAuthError(null);
  }, []);

  const refreshAdminStatus = useCallback(async () => {
    try {
      const status = await fetchAdminAuthStatus();
      setAdminStatus(status);
    } catch {
      // Ignore transient errors
    }
  }, []);

  useEffect(() => {
    void refreshAdminStatus();
  }, [refreshAdminStatus]);

  useEffect(() => {
    registerApiMutateHook((nextVer) => {
      setSyncVersion((prev) => (typeof nextVer === 'number' ? nextVer : prev + 1));
    });
    return () => registerApiMutateHook(null);
  }, []);

  // Firebase Auth state listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setEmailVerified(Boolean(user?.emailVerified));
      if (!user) {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Provision & subscribe to Firestore /users/{uid} once email is verified
  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser || !emailVerified) {
      if (!firebaseUser) {
        setProfile(null);
      }
      return;
    }

    let cancelled = false;
    let unsubscribeUserDoc: (() => void) | null = null;

    const initVerifiedProfile = async () => {
      try {
        // Refresh token so Firestore request.auth.token.email_verified is up to date
        await firebaseUser.getIdToken(true);
        if (cancelled) return;

        const userRef = doc(db, 'users', firebaseUser.uid);
        const snap = await getDoc(userRef);
        if (cancelled) return;

        const userEmail = firebaseUser.email || '';
        const isBootstrappedEmail =
          userEmail.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

        if (!snap.exists()) {
          const fallbackName = (
            pendingDisplayNameRef.current ||
            firebaseUser.displayName ||
            (userEmail ? userEmail.split('@')[0] : '') ||
            'Pengguna'
          )
            .trim()
            .slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX);

          if (isBootstrappedEmail) {
            await setDoc(doc(db, 'admins', firebaseUser.uid), {
              uid: firebaseUser.uid,
              email: userEmail,
              grantedBy: firebaseUser.uid,
              createdAt: serverTimestamp(),
            });
          }

          await setDoc(userRef, {
            uid: firebaseUser.uid,
            displayName: fallbackName || 'Pengguna',
            email: userEmail,
            photoURL: (firebaseUser.photoURL || '').slice(0, 500),
            department: '',
            phone: '',
            role: isBootstrappedEmail ? 'admin' : 'user',
            status: 'active',
            approvalStatus: isBootstrappedEmail ? 'approved' : 'pending',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          pendingDisplayNameRef.current = null;
        } else if (isBootstrappedEmail) {
          const adminRef = doc(db, 'admins', firebaseUser.uid);
          const adminSnap = await getDoc(adminRef);
          if (!adminSnap.exists()) {
            await setDoc(adminRef, {
              uid: firebaseUser.uid,
              email: userEmail,
              grantedBy: firebaseUser.uid,
              createdAt: serverTimestamp(),
            });
          }
          const existing = snap.data() as Record<string, unknown>;
          if (
            existing.role !== 'admin' ||
            existing.approvalStatus !== 'approved' ||
            existing.status !== 'active'
          ) {
            await updateDoc(userRef, {
              role: 'admin',
              approvalStatus: 'approved',
              status: 'active',
              updatedAt: serverTimestamp(),
            });
          }
        }

        if (cancelled) return;

        unsubscribeUserDoc = onSnapshot(
          userRef,
          (docSnap) => {
            if (docSnap.exists()) {
              const mapped = mapSnapshotToUserProfile(
                docSnap.id,
                docSnap.data() as Record<string, unknown>
              );
              setProfile(mapped);
              setSyncVersion((v) => v + 1);
            }
          },
          (error) => {
            try {
              handleFirestoreError(error, OperationType.GET, `users/${firebaseUser.uid}`);
            } catch {
              setAuthError('Gagal membaca profil akun dari server. Periksa izin akses Anda.');
            }
          }
        );
      } catch (err) {
        if (!cancelled) {
          try {
            handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}`);
          } catch {
            setAuthError(
              err instanceof Error
                ? err.message
                : 'Gagal menyiapkan profil akun di database.'
            );
          }
        }
      }
    };

    void initVerifiedProfile();

    return () => {
      cancelled = true;
      if (unsubscribeUserDoc) {
        unsubscribeUserDoc();
      }
    };
  }, [authReady, firebaseUser, emailVerified, verificationRefreshTick]);

  // Real-time match & event listener while approved so "Sedang Berpacu" and results update live
  useEffect(() => {
    if (!authReady || !firebaseUser || !emailVerified || !isApproved) return;

    let initialMatches = true;
    let initialEvents = true;

    const unsubMatches = onSnapshot(
      query(collection(db, 'matches'), limit(200)),
      () => {
        if (initialMatches) {
          initialMatches = false;
          return;
        }
        setSyncVersion((v) => v + 1);
      },
      () => {
        // Ignore transient snapshot errors; explicit fetches handle error reporting
      }
    );

    const unsubEvents = onSnapshot(
      query(collection(db, 'events'), limit(100)),
      () => {
        if (initialEvents) {
          initialEvents = false;
          return;
        }
        setSyncVersion((v) => v + 1);
      },
      () => {
        // Ignore transient snapshot errors
      }
    );

    return () => {
      unsubMatches();
      unsubEvents();
    };
  }, [authReady, firebaseUser, emailVerified, isApproved]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setAuthNotice(null);
    setSigningIn(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      setEmailVerified(Boolean(cred.user.emailVerified));
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    setAuthNotice(null);
    setSigningIn(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      setEmailVerified(Boolean(cred.user.emailVerified));
      if (!cred.user.emailVerified) {
        setAuthNotice(
          'Email Anda belum terverifikasi. Silakan buka tautan verifikasi di kotak masuk email Anda atau kirim ulang email verifikasi.'
        );
      }
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const bootstrapAdmin = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    setAuthNotice(null);
    setSigningIn(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      setEmailVerified(Boolean(cred.user.emailVerified));
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const registerWithEmail = useCallback(
    async (displayName: string, email: string, password: string) => {
      setAuthError(null);
      setAuthNotice(null);
      setSigningIn(true);
      try {
        const cleanName = displayName.trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
        if (!cleanName || cleanName.length < 2) {
          throw new Error('Nama lengkap minimal 2 karakter.');
        }
        pendingDisplayNameRef.current = cleanName;
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        try {
          await updateProfile(cred.user, { displayName: cleanName });
        } catch {
          // Non-fatal; fallback name ref still holds cleanName
        }
        await sendEmailVerification(cred.user);
        setEmailVerified(Boolean(cred.user.emailVerified));
        setAuthNotice(
          `Email verifikasi telah dikirim ke ${email.trim()}. Buka kotak masuk atau folder Spam, klik tautan verifikasi, lalu klik "Saya Sudah Verifikasi".`
        );
      } catch (err) {
        pendingDisplayNameRef.current = null;
        if (err instanceof Error && err.message.includes('Nama lengkap')) {
          setAuthError(err.message);
        } else {
          setAuthError(mapFirebaseAuthError(err));
        }
      } finally {
        setSigningIn(false);
      }
    },
    []
  );

  const resendVerificationEmail = useCallback(async () => {
    setAuthError(null);
    setAuthNotice(null);
    const current = auth.currentUser;
    if (!current) {
      setAuthError('Sesi pengguna tidak ditemukan. Silakan masuk kembali.');
      return;
    }
    setSigningIn(true);
    try {
      await sendEmailVerification(current);
      setAuthNotice(
        `Email verifikasi baru telah dikirim ke ${current.email}. Periksa kotak masuk atau folder Spam Anda.`
      );
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const reloadCurrentUser = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    const current = auth.currentUser;
    if (!current) {
      setAuthError('Sesi pengguna tidak ditemukan. Silakan masuk kembali.');
      return false;
    }
    setSigningIn(true);
    try {
      await reload(current);
      if (current.emailVerified) {
        await current.getIdToken(true);
        setEmailVerified(true);
        setVerificationRefreshTick((t) => t + 1);
        setAuthNotice(null);
        return true;
      }
      setEmailVerified(false);
      setAuthError(
        'Email belum terverifikasi. Klik tautan di email verifikasi Anda terlebih dahulu, lalu coba cek ulang.'
      );
      return false;
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
      return false;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    await changeOwnPassword(currentPassword, newPassword);
  }, []);

  const syncProfile = useCallback((updated: UserProfile) => {
    setProfile(updated);
  }, []);

  const logout = useCallback(async () => {
    setAuthNotice(null);
    setAuthError(null);
    pendingDisplayNameRef.current = null;
    try {
      await signOut(auth);
    } finally {
      setFirebaseUser(null);
      setEmailVerified(false);
      setProfile(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user: profile,
        firebaseUser,
        emailVerified,
        profile,
        authReady,
        isAdmin,
        isApproved,
        hasPasswordProvider,
        syncVersion,
        adminStatus,
        authError,
        authNotice,
        clearNotice,
        signingIn,
        signInWithGoogle,
        signInWithEmail,
        bootstrapAdmin,
        registerWithEmail,
        resendVerificationEmail,
        reloadCurrentUser,
        changePassword,
        syncProfile,
        refreshAdminStatus,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  }
  return ctx;
}
