import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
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
  isLocalFallbackToken,
  isStaticDeployment,
  loginAdminWithPassword,
  loginWithNamePassword,
  PasswordAuthResponse,
  PublicPortalDataResponse,
  registerApiMutateHook,
  registerBackendRecoveredHook,
  registerBackendUnavailableHook,
  registerUnauthorizedHook,
  registerWithNamePassword,
  saveAdminSheetsOAuthToken,
  setAuthToken,
} from '../lib/apiService';
import {
  auth,
  firebaseEnabled,
  getSheetsAccessToken,
  mapFirebaseAuthError,
  setSheetsAccessToken,
  sheetsGoogleProvider,
} from '../lib/firebase';
import { BOOTSTRAPPED_ADMIN_EMAIL, UserProfile } from '../types/models';
import { useTheme } from './ThemeContext';

export type AuthMethod = 'password' | null;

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
  const [authMethod, setAuthMethod] = useState<AuthMethod>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(true);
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

  const firebaseUser: FirebaseUser | null = null;
  const emailVerified = Boolean(authMethod === 'password');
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
  const googleSignInEnabled = false;
  const firebaseClientEnabled = false;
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

  // Clear any residual client-side Firebase Auth session on startup; login uses DB password only
  useEffect(() => {
    if (auth) {
      void signOut(auth).catch(() => {});
    }
    setAuthReady(true);
  }, []);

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
    registerBackendUnavailableHook(() => {
      setStaticFallbackMode(true);
    });
    registerBackendRecoveredHook(() => {
      setStaticFallbackMode(false);
    });
    return () => {
      registerApiMutateHook(null);
      registerUnauthorizedHook(null);
      registerBackendUnavailableHook(null);
      registerBackendRecoveredHook(null);
    };
  }, []);

  // Poll /api/sync while authenticated with database password session
  useEffect(() => {
    if (staticFallbackMode || isStaticDeployment() || !profile) return;

    let cancelled = false;
    const profileSignature = (u: UserProfile): string =>
      `${u.displayName}|${u.photoURL}|${u.department}|${u.phone}|${u.role}|${u.status}|${u.approvalStatus}|${u.points}|${u.updatedAt ?? ''}`;

    let lastSig = profileSignature(profile);
    let lastVer = syncVersion;

    const timer = setInterval(() => {
      if (!getAuthToken()) return;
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
      setStaticFallbackMode(isLocalFallbackToken(res.token));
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

  // Admin-only helper for creating/updating the Google Sheets database via OAuth without affecting portal login
  const connectGoogleSheets = useCallback(async (): Promise<string> => {
    if (!isAdmin) {
      throw new Error('Koneksi Google Sheets hanya diaktifkan untuk Administrator.');
    }
    if (!firebaseEnabled || !auth || !sheetsGoogleProvider) {
      throw new Error('Koneksi Google Sheets tidak aktif pada konfigurasi client saat ini.');
    }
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
      return token;
    } catch (err) {
      if (err instanceof Error && !('code' in err)) {
        throw err;
      }
      throw new Error(mapFirebaseAuthError(err));
    } finally {
      await signOut(auth).catch(() => {});
    }
  }, [isAdmin, staticFallbackMode]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(
      'Login menggunakan akun Google/Firebase dinonaktifkan. Silakan masuk memakai Nama dan Kata Sandi yang terdaftar di database.'
    );
  }, []);

  const retryAuthSync = useCallback(async () => {
    const token = getAuthToken();
    if (authMethod === 'password' && token) {
      if (isLocalFallbackToken(token)) {
        setAuthError(null);
        return;
      }
      setAuthError(null);
      try {
        const latest = await fetchSyncState();
        setProfile(latest.user);
        setSyncVersion(latest.version);
      } catch (err) {
        if (isBackendUnavailableError(err)) {
          setAuthError(null);
        } else {
          setAuthError(err instanceof Error ? err.message : 'Gagal menyinkronkan profil pengguna.');
        }
      }
      return;
    }
    setAuthError(null);
  }, [authMethod]);

  const syncProfile = useCallback((updated: UserProfile) => {
    setProfile(updated);
  }, []);

  const logout = useCallback(async () => {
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
