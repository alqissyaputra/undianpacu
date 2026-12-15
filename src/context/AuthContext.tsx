import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query } from 'firebase/firestore';
import {
  AdminStatusResponse,
  bootstrapAdminPassword,
  clearAdminSheetsOAuthToken,
  fetchAdminAuthStatus,
  fetchAdminSheetsOAuthToken,
  fetchPublicPortalData,
  fetchSyncState,
  getAuthToken,
  isBackendUnavailableError,
  isStaticDeployment,
  loginAdminWithPassword,
  loginWithNamePassword,
  markBackendUnavailable,
  PasswordAuthResponse,
  PublicPortalDataResponse,
  registerAdminMutateHook,
  registerApiMutateHook,
  registerBackendUnavailableHook,
  registerUnauthorizedHook,
  registerWithNamePassword,
  saveAdminSheetsOAuthToken,
  setAuthToken,
} from '../lib/apiService';
import {
  auth,
  db,
  firebaseEnabled,
  formatReadableFirebaseError,
  getSheetsAccessToken,
  googleProvider,
  handleFirestoreError,
  mapFirebaseAuthError,
  OperationType,
  setSheetsAccessToken,
  sheetsGoogleProvider,
  toMillis,
} from '../lib/firebase';
import { ensureFirestoreUserDoc } from '../lib/firestoreFallback';
import {
  autoSyncMissingFirebaseDataIfNeeded,
  resetAutoSyncGuard,
  scheduleAdminBackgroundFirebaseSync,
} from '../lib/firebaseSync';
import { trackFirestoreRealtimeUnits } from '../lib/firestoreUsageTracker';
import { BOOTSTRAPPED_ADMIN_EMAIL, UserProfile } from '../types/models';
import { useTheme } from './ThemeContext';

export type AuthMethod = 'google' | 'password' | null;

interface AuthContextValue {
  user: UserProfile | null;
  firebaseUser: FirebaseUser | null;
  authMethod: AuthMethod;
  emailVerified: boolean;
  profile: UserProfile | null;
  authReady: boolean;
  isAdmin: boolean;
  isApproved: boolean;
  hasPasswordProvider: boolean;
  googleSignInEnabled: boolean;
  firebaseClientEnabled: boolean;
  sheetsOAuthEnabled: boolean;
  syncVersion: number;
  adminStatus: AdminStatusResponse | null;
  publicPortal: PublicPortalDataResponse | null;
  publicLoading: boolean;
  refreshPublicPortal: () => Promise<void>;
  authError: string | null;
  authNotice: string | null;
  clearNotice: () => void;
  signingIn: boolean;
  sheetsAccessToken: string | null;
  connectGoogleSheets: () => Promise<string>;
  clearSheetsAccessToken: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithPassword: (displayName: string, password: string) => Promise<void>;
  registerWithPassword: (displayName: string, password: string, phone: string) => Promise<void>;
  bootstrapAdminWithPassword: (displayName: string, password: string) => Promise<void>;
  signInAdminWithPassword: (displayName: string, password: string) => Promise<void>;
  retryAuthSync: () => Promise<void>;
  syncProfile: (updated: UserProfile) => void;
  refreshAdminStatus: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { applyThemeSelection, applyJalurTypography, setDefaultJalurPhotoUrl } = useTheme();
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authMethod, setAuthMethod] = useState<AuthMethod>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [staticFallbackMode, setStaticFallbackMode] = useState(() => isStaticDeployment());
  const [syncVersion, setSyncVersion] = useState(1);
  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);
  const [publicPortal, setPublicPortal] = useState<PublicPortalDataResponse | null>(null);
  const [publicLoading, setPublicLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [sheetsAccessToken, setSheetsAccessTokenState] = useState<string | null>(() =>
    getSheetsAccessToken()
  );
  const connectingSheetsForWorkspaceRef = useRef(false);

  const emailVerified = Boolean(authMethod === 'password' || firebaseUser?.emailVerified);
  const isBootstrapped = Boolean(
    profile?.email &&
      profile.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  );
  const isAdmin = Boolean(
    emailVerified &&
      profile &&
      profile.status === 'active' &&
      (isBootstrapped || profile.role === 'admin')
  );
  const isApproved = Boolean(
    emailVerified &&
      profile &&
      profile.status === 'active' &&
      (isAdmin || profile.approvalStatus === 'approved')
  );
  const hasPasswordProvider = true;
  const googleSignInEnabled = Boolean(
    firebaseEnabled && auth && googleProvider && adminStatus?.firebaseAuthEnabled !== false
  );
  const firebaseClientEnabled = Boolean(firebaseEnabled && db && auth);
  const sheetsOAuthEnabled = Boolean(firebaseEnabled && auth && sheetsGoogleProvider);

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

  const refreshPublicPortal = useCallback(async () => {
    try {
      const data = await fetchPublicPortalData();
      setPublicPortal(data);
      if (data.themeConfig?.presetId) {
        applyThemeSelection(data.themeConfig.presetId, data.themeConfig.customColors);
      }
      if (data.portalSettings) {
        applyJalurTypography(
          data.portalSettings.jalurFontFamily || 'bricolage',
          data.portalSettings.jalurFontScale ?? 100,
          Boolean(data.portalSettings.jalurUseAlphabetOnly),
          data.portalSettings.jalurTextTransform || 'none'
        );
        setDefaultJalurPhotoUrl(data.portalSettings.defaultJalurPhotoUrl || '');
      }
    } catch {
      // Keep prior public portal snapshot
    } finally {
      setPublicLoading(false);
    }
  }, [applyThemeSelection, applyJalurTypography, setDefaultJalurPhotoUrl]);

  useEffect(() => {
    void refreshAdminStatus();
  }, [refreshAdminStatus]);

  useEffect(() => {
    void refreshPublicPortal();
  }, [refreshPublicPortal, syncVersion]);

  useEffect(() => {
    registerApiMutateHook((nextVer) => {
      setSyncVersion((prev) => (typeof nextVer === 'number' ? nextVer : prev + 1));
    });
    registerUnauthorizedHook(() => {
      setAuthMethod(null);
      setProfile(null);
      setAuthError('Sesi login berakhir atau tidak valid. Silakan masuk kembali.');
    });
    registerAdminMutateHook(() => {
      if (firebaseEnabled && db && auth?.currentUser) {
        scheduleAdminBackgroundFirebaseSync(1200);
      }
    });
    registerBackendUnavailableHook(() => {
      setStaticFallbackMode(true);
    });
    return () => {
      registerApiMutateHook(null);
      registerUnauthorizedHook(null);
      registerAdminMutateHook(null);
      registerBackendUnavailableHook(null);
    };
  }, []);

  const synchronizeAuthenticatedUser = useCallback(
    async (fbUser: FirebaseUser, forceRefreshToken = false): Promise<void> => {
      const idToken = await fbUser.getIdToken(forceRefreshToken);
      setAuthToken(idToken);
      setAuthMethod('google');

      if (isStaticDeployment()) {
        setStaticFallbackMode(true);
        const fsUser = await ensureFirestoreUserDoc();
        setProfile(fsUser);
        setAuthError(null);
        return;
      }

      const isUnavailable = (err: unknown): boolean =>
        isBackendUnavailableError(err) ||
        (err instanceof Error && /\((404|405|502|503)\)/.test(err.message));

      let synced: { user: UserProfile; version: number };
      try {
        synced = await fetchSyncState();
      } catch (firstErr) {
        if (isStaticDeployment()) {
          setStaticFallbackMode(true);
          const fsUser = await ensureFirestoreUserDoc();
          setProfile(fsUser);
          setAuthError(null);
          return;
        }
        const freshToken = await fbUser.getIdToken(true);
        setAuthToken(freshToken);
        try {
          synced = await fetchSyncState();
        } catch (secondErr) {
          if (isUnavailable(secondErr) || isUnavailable(firstErr)) {
            setStaticFallbackMode(true);
            const fsUser = await ensureFirestoreUserDoc();
            setProfile(fsUser);
            setAuthError(null);
            return;
          }
          throw secondErr;
        }
      }

      setProfile(synced.user);
      if (typeof synced.version === 'number') {
        setSyncVersion(synced.version);
      }
      setAuthError(null);

      const isAdminAccount =
        synced.user.role === 'admin' ||
        synced.user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

      if (db) {
        if (isAdminAccount) {
          try {
            await ensureFirestoreUserDoc(synced.user);
            void autoSyncMissingFirebaseDataIfNeeded();
          } catch {
            // Ignore temporary client Firestore failure
          }
        } else {
          void ensureFirestoreUserDoc(synced.user).catch(() => {});
        }
      }
    },
    []
  );

  // Subscribe to Firebase Auth state (Google login when enabled)
  useEffect(() => {
    if (!firebaseEnabled || !auth) {
      setAuthReady(true);
      return;
    }

    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      if (connectingSheetsForWorkspaceRef.current) {
        return;
      }
      setFirebaseUser(fbUser);

      // Do not clobber an active local Name+Password session when Firebase Auth has no user
      const activeToken = getAuthToken();
      if (!fbUser && activeToken && activeToken.startsWith('pwd.')) {
        setAuthReady(true);
        return;
      }

      if (!fbUser) {
        setSheetsAccessToken(null);
        setSheetsAccessTokenState(null);
        setAuthToken(null);
        setAuthMethod(null);
        setProfile(null);
        setAuthError(null);
        setAuthReady(true);
        return;
      }

      if (!fbUser.emailVerified) {
        setAuthToken(null);
        setAuthMethod('google');
        setProfile(null);
        setAuthReady(true);
        return;
      }

      try {
        await synchronizeAuthenticatedUser(fbUser, false);
      } catch (err) {
        if (!active) return;
        setAuthError(formatReadableFirebaseError(err, 'Gagal memuat profil pengguna.'));
      } finally {
        if (active) {
          setAuthReady(true);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [synchronizeAuthenticatedUser]);

  // Static deployment: Firestore realtime listeners for Google user doc & live bracket updates
  useEffect(() => {
    const isStatic = staticFallbackMode || isStaticDeployment();
    if (!db || !authReady || !firebaseUser?.uid || authMethod !== 'google' || !firebaseUser.emailVerified || !isStatic) {
      return;
    }

    const firestoreDb = db;
    const userPath = `users/${firebaseUser.uid}`;
    const unsubUser = onSnapshot(
      doc(firestoreDb, 'users', firebaseUser.uid),
      (snap) => {
        trackFirestoreRealtimeUnits(1);
        if (!snap.exists()) return;
        const d = snap.data() as Record<string, unknown>;
        setProfile({
          uid: typeof d.uid === 'string' ? d.uid : snap.id,
          displayName: typeof d.displayName === 'string' ? d.displayName : 'Pengguna',
          email: typeof d.email === 'string' ? d.email : '',
          photoURL: typeof d.photoURL === 'string' ? d.photoURL : '',
          department: typeof d.department === 'string' ? d.department : '',
          phone: typeof d.phone === 'string' ? d.phone : '',
          role: d.role === 'admin' ? 'admin' : 'user',
          status: d.status === 'suspended' ? 'suspended' : 'active',
          approvalStatus:
            d.approvalStatus === 'approved' || d.approvalStatus === 'rejected'
              ? d.approvalStatus
              : 'pending',
          points: typeof d.points === 'number' ? d.points : 0,
          badges: Array.isArray(d.badges)
            ? d.badges.filter((b): b is string => typeof b === 'string')
            : [],
          passwordResetRequestedAt: null,
          createdAt: toMillis(d.createdAt),
          updatedAt: toMillis(d.updatedAt),
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, userPath);
      }
    );

    if (!isApproved) {
      return () => {
        unsubUser();
      };
    }

    let firstEventsSnap = true;
    const unsubEvents = onSnapshot(
      query(collection(firestoreDb, 'events'), limit(100)),
      (snap) => {
        trackFirestoreRealtimeUnits(Math.max(1, snap.docChanges().length));
        if (firstEventsSnap) {
          firstEventsSnap = false;
          return;
        }
        setSyncVersion((v) => v + 1);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'events');
      }
    );

    let firstMatchesSnap = true;
    const unsubMatches = onSnapshot(
      query(collection(firestoreDb, 'matches'), limit(300)),
      (snap) => {
        trackFirestoreRealtimeUnits(Math.max(1, snap.docChanges().length));
        if (firstMatchesSnap) {
          firstMatchesSnap = false;
          return;
        }
        setSyncVersion((v) => v + 1);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'matches');
      }
    );

    return () => {
      unsubUser();
      unsubEvents();
      unsubMatches();
    };
  }, [authReady, authMethod, firebaseUser?.uid, firebaseUser?.emailVerified, isApproved, staticFallbackMode]);

  // Server mode: poll /api/sync while authenticated (works for BOTH Google & Name+Password sessions)
  useEffect(() => {
    if (staticFallbackMode || isStaticDeployment() || !profile) return;

    let cancelled = false;
    const profileSignature = (u: UserProfile): string =>
      `${u.displayName}|${u.photoURL}|${u.department}|${u.phone}|${u.role}|${u.status}|${u.approvalStatus}|${u.points}|${u.updatedAt ?? ''}`;

    let lastSig = profileSignature(profile);
    let lastVer = syncVersion;

    const timer = setInterval(() => {
      if (!auth?.currentUser && !getAuthToken()) return;
      void fetchSyncState()
        .then((latest) => {
          if (cancelled) return;
          const nextSig = profileSignature(latest.user);
          if (nextSig !== lastSig) {
            lastSig = nextSig;
            setProfile(latest.user);
          }
          if (typeof latest.version === 'number' && latest.version !== lastVer) {
            lastVer = latest.version;
            setSyncVersion(latest.version);
          }
        })
        .catch(() => {
          // Ignore transient polling errors
        });
    }, 3000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [profile?.uid, authMethod, staticFallbackMode]);

  const applyPasswordAuthResult = useCallback(
    async (res: PasswordAuthResponse, noticeText?: string) => {
      if (auth) {
        await signOut(auth).catch(() => {});
      }
      setFirebaseUser(null);
      setAuthToken(res.token);
      setAuthMethod('password');
      setProfile(res.user);
      if (typeof res.version === 'number') {
        setSyncVersion(res.version);
      }
      setAuthError(null);
      if (noticeText) {
        setAuthNotice(noticeText);
      }
      setAuthReady(true);
      await refreshAdminStatus();
    },
    [refreshAdminStatus]
  );

  const signInWithPassword = useCallback(
    async (displayName: string, password: string) => {
      setAuthError(null);
      setAuthNotice(null);
      setSigningIn(true);
      try {
        const res = await loginWithNamePassword(displayName, password);
        await applyPasswordAuthResult(res);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Gagal masuk dengan nama dan kata sandi.');
      } finally {
        setSigningIn(false);
      }
    },
    [applyPasswordAuthResult]
  );

  const registerWithPassword = useCallback(
    async (displayName: string, password: string, phone: string) => {
      setAuthError(null);
      setAuthNotice(null);
      setSigningIn(true);
      try {
        const res = await registerWithNamePassword(displayName, password, phone);
        await applyPasswordAuthResult(
          res,
          'Akun berhasil dibuat. Menunggu persetujuan (ACC) Administrator untuk akses penuh.'
        );
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Gagal mendaftarkan akun baru.');
      } finally {
        setSigningIn(false);
      }
    },
    [applyPasswordAuthResult]
  );

  const bootstrapAdminWithPassword = useCallback(
    async (displayName: string, password: string) => {
      setAuthError(null);
      setAuthNotice(null);
      setSigningIn(true);
      try {
        const res = await bootstrapAdminPassword(displayName, password);
        await applyPasswordAuthResult(res);
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : 'Gagal mengaktifkan kata sandi administrator.'
        );
      } finally {
        setSigningIn(false);
      }
    },
    [applyPasswordAuthResult]
  );

  const signInAdminWithPassword = useCallback(
    async (displayName: string, password: string) => {
      setAuthError(null);
      setAuthNotice(null);
      setSigningIn(true);
      try {
        const res = await loginAdminWithPassword(displayName, password);
        await applyPasswordAuthResult(res);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Gagal masuk ke panel administrator.');
      } finally {
        setSigningIn(false);
      }
    },
    [applyPasswordAuthResult]
  );

  // Hydrate or clear Admin-only Google Sheets token from server (never stored in browser localStorage/sessionStorage)
  useEffect(() => {
    if (!authReady) return;
    if (!isAdmin) {
      setSheetsAccessToken(null);
      setSheetsAccessTokenState(null);
      return;
    }
    if (staticFallbackMode || isStaticDeployment()) return;

    let cancelled = false;
    void fetchAdminSheetsOAuthToken()
      .then((res) => {
        if (cancelled) return;
        if (res.accessToken) {
          setSheetsAccessToken(res.accessToken);
          setSheetsAccessTokenState(res.accessToken);
        }
      })
      .catch(() => {
        // Ignore transient errors
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, isAdmin, profile?.uid, staticFallbackMode]);

  const clearSheetsAccessToken = useCallback(() => {
    setSheetsAccessToken(null);
    setSheetsAccessTokenState(null);
    if (isAdmin && getAuthToken()) {
      void clearAdminSheetsOAuthToken();
    }
  }, [isAdmin]);

  const connectGoogleSheets = useCallback(async (): Promise<string> => {
    if (!isAdmin) {
      throw new Error('Koneksi Google Sheets hanya diaktifkan untuk Administrator.');
    }
    if (!firebaseEnabled || !auth || !sheetsGoogleProvider) {
      throw new Error('Koneksi Google Sheets tidak aktif pada konfigurasi client saat ini.');
    }
    const wasPasswordSession =
      authMethod === 'password' && Boolean(getAuthToken()?.startsWith('pwd.'));
    connectingSheetsForWorkspaceRef.current = wasPasswordSession;
    try {
      const result = await signInWithPopup(auth, sheetsGoogleProvider);
      const oauthCred = GoogleAuthProvider.credentialFromResult(result);
      const token = oauthCred?.accessToken || '';
      if (!token) {
        throw new Error(
          'Token akses Google Sheets tidak diperoleh dari jendela Google. Pastikan izin Google Sheets dicentang lalu coba lagi.'
        );
      }
      setSheetsAccessToken(token);
      setSheetsAccessTokenState(token);
      if (!staticFallbackMode && !isStaticDeployment()) {
        await saveAdminSheetsOAuthToken(token).catch(() => {});
      }
      if (wasPasswordSession) {
        await signOut(auth).catch(() => {});
      }
      return token;
    } catch (err) {
      if (err instanceof Error && !('code' in err)) {
        throw err;
      }
      throw new Error(mapFirebaseAuthError(err));
    } finally {
      connectingSheetsForWorkspaceRef.current = false;
    }
  }, [isAdmin, authMethod, staticFallbackMode]);

  const signInWithGoogle = useCallback(async () => {
    if (!firebaseEnabled || !auth || !googleProvider) {
      setAuthError('Login Google/Firebase dinonaktifkan pada mode Hostinger. Silakan masuk menggunakan Nama dan Kata Sandi.');
      return;
    }
    setAuthError(null);
    setAuthNotice(null);
    setSigningIn(true);
    try {
      const credential = await signInWithPopup(auth, googleProvider);
      if (credential.user && credential.user.emailVerified) {
        await synchronizeAuthenticatedUser(credential.user, true);
      }
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setAuthError(`${mapped} Anda juga dapat langsung masuk menggunakan Nama dan Kata Sandi.`);
    } finally {
      setSigningIn(false);
    }
  }, [synchronizeAuthenticatedUser]);

  const retryAuthSync = useCallback(async () => {
    if (authMethod === 'password' && getAuthToken()) {
      setAuthError(null);
      try {
        const latest = await fetchSyncState();
        setProfile(latest.user);
        setSyncVersion(latest.version);
      } catch (err) {
        if (isBackendUnavailableError(err)) {
          setAuthError('Server backend tidak tersedia pada host statis ini.');
        } else {
          setAuthError(err instanceof Error ? err.message : 'Gagal menyinkronkan profil pengguna.');
        }
      }
      return;
    }

    const cur = auth?.currentUser;
    if (!cur) {
      setAuthError(null);
      return;
    }
    setAuthError(null);
    try {
      await cur.reload().catch(() => {});
      await synchronizeAuthenticatedUser(cur, true);
    } catch (err) {
      setAuthError(formatReadableFirebaseError(err, 'Gagal menyinkronkan profil pengguna.'));
    }
  }, [authMethod, synchronizeAuthenticatedUser]);

  const syncProfile = useCallback((updated: UserProfile) => {
    setProfile(updated);
  }, []);

  const logout = useCallback(async () => {
    resetAutoSyncGuard();
    if (isAdmin && getAuthToken()) {
      await clearAdminSheetsOAuthToken();
    }
    setSheetsAccessToken(null);
    setSheetsAccessTokenState(null);
    setAuthNotice(null);
    setAuthError(null);
    setAuthToken(null);
    setAuthMethod(null);
    setProfile(null);
    if (auth) {
      await signOut(auth).catch(() => {});
    }
    await refreshAdminStatus();
  }, [isAdmin, refreshAdminStatus]);

  return (
    <AuthContext.Provider
      value={{
        user: profile,
        firebaseUser,
        authMethod,
        emailVerified,
        profile,
        authReady,
        isAdmin,
        isApproved,
        hasPasswordProvider,
        googleSignInEnabled,
        firebaseClientEnabled,
        sheetsOAuthEnabled,
        syncVersion,
        adminStatus,
        publicPortal,
        publicLoading,
        refreshPublicPortal,
        authError,
        authNotice,
        clearNotice,
        signingIn,
        sheetsAccessToken,
        connectGoogleSheets,
        clearSheetsAccessToken,
        signInWithGoogle,
        signInWithPassword,
        registerWithPassword,
        bootstrapAdminWithPassword,
        signInAdminWithPassword,
        retryAuthSync,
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
