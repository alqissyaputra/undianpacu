import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User as FirebaseUser } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query } from 'firebase/firestore';
import {
  AdminStatusResponse,
  fetchAdminAuthStatus,
  fetchPublicPortalData,
  fetchSyncState,
  getAuthToken,
  isStaticDeployment,
  PublicPortalDataResponse,
  registerApiMutateHook,
  registerUnauthorizedHook,
  setAuthToken,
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
import { ensureFirestoreUserDoc } from '../lib/firestoreFallback';
import { BOOTSTRAPPED_ADMIN_EMAIL, UserProfile } from '../types/models';
import { useTheme } from './ThemeContext';

interface AuthContextValue {
  user: UserProfile | null;
  firebaseUser: FirebaseUser | null;
  emailVerified: boolean;
  profile: UserProfile | null;
  authReady: boolean;
  isAdmin: boolean;
  isApproved: boolean;
  hasPasswordProvider: boolean;
  syncVersion: number;
  adminStatus: AdminStatusResponse | null;
  publicPortal: PublicPortalDataResponse | null;
  publicLoading: boolean;
  refreshPublicPortal: () => Promise<void>;
  authError: string | null;
  authNotice: string | null;
  clearNotice: () => void;
  signingIn: boolean;
  signInWithGoogle: () => Promise<void>;
  syncProfile: (updated: UserProfile) => void;
  refreshAdminStatus: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { applyThemeSelection } = useTheme();
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncVersion, setSyncVersion] = useState(1);
  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);
  const [publicPortal, setPublicPortal] = useState<PublicPortalDataResponse | null>(null);
  const [publicLoading, setPublicLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const emailVerified = Boolean(firebaseUser?.emailVerified);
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
  const hasPasswordProvider = false;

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
    } catch {
      // Keep prior public portal snapshot
    } finally {
      setPublicLoading(false);
    }
  }, [applyThemeSelection]);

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
      setAuthError('Sesi Firebase berakhir atau tidak valid. Silakan masuk kembali.');
    });
    return () => {
      registerApiMutateHook(null);
      registerUnauthorizedHook(null);
    };
  }, []);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      setFirebaseUser(fbUser);

      if (!fbUser) {
        setAuthToken(null);
        setProfile(null);
        setAuthReady(true);
        return;
      }

      if (!fbUser.emailVerified) {
        setAuthToken(null);
        setProfile(null);
        setAuthReady(true);
        return;
      }

      try {
        const idToken = await fbUser.getIdToken();
        if (!active) return;
        setAuthToken(idToken);

        if (isStaticDeployment()) {
          const fsUser = await ensureFirestoreUserDoc();
          if (!active) return;
          setProfile(fsUser);
          setAuthError(null);
        } else {
          const synced = await fetchSyncState();
          if (!active) return;
          setProfile(synced.user);
          if (typeof synced.version === 'number') {
            setSyncVersion(synced.version);
          }
          setAuthError(null);
        }
      } catch (err) {
        if (!active) return;
        setAuthError(
          err instanceof Error ? err.message : 'Gagal memuat profil pengguna.'
        );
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
  }, []);

  // Static deployment: Firestore realtime listeners for user doc & live bracket updates
  useEffect(() => {
    if (!authReady || !firebaseUser?.uid || !emailVerified || !isStaticDeployment()) return;

    const userPath = `users/${firebaseUser.uid}`;
    const unsubUser = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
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
      query(collection(db, 'events'), limit(100)),
      () => {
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
      query(collection(db, 'matches'), limit(300)),
      () => {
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
  }, [authReady, firebaseUser?.uid, emailVerified, isApproved]);

  // Server mode: poll /api/sync while authenticated
  useEffect(() => {
    if (isStaticDeployment() || !firebaseUser?.uid || !emailVerified || !profile) return;

    let cancelled = false;
    const profileSignature = (u: UserProfile): string =>
      `${u.displayName}|${u.photoURL}|${u.department}|${u.phone}|${u.role}|${u.status}|${u.approvalStatus}|${u.points}|${u.updatedAt ?? ''}`;

    let lastSig = profileSignature(profile);
    let lastVer = syncVersion;

    const timer = setInterval(() => {
      if (!auth.currentUser && !getAuthToken()) return;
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
  }, [firebaseUser?.uid, emailVerified, profile?.uid]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setAuthNotice(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const syncProfile = useCallback((updated: UserProfile) => {
    setProfile(updated);
  }, []);

  const logout = useCallback(async () => {
    setAuthNotice(null);
    setAuthError(null);
    setAuthToken(null);
    setProfile(null);
    await signOut(auth).catch(() => {});
    await refreshAdminStatus();
  }, [refreshAdminStatus]);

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
        publicPortal,
        publicLoading,
        refreshPublicPortal,
        authError,
        authNotice,
        clearNotice,
        signingIn,
        signInWithGoogle,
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
