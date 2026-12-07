import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  AdminStatusResponse,
  bootstrapAdminPassword,
  changeOwnPassword,
  fetchAdminAuthStatus,
  fetchSyncState,
  loginWithCredentials,
  registerApiMutateHook,
  registerUserAccount,
  setApiSessionToken,
} from '../lib/apiService';
import { BOOTSTRAPPED_ADMIN_EMAIL, UserProfile } from '../types/models';

interface AuthContextValue {
  user: UserProfile | null;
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
  signInWithEmail: (email: string, password: string) => Promise<void>;
  bootstrapAdmin: (email: string, password: string) => Promise<void>;
  registerWithEmail: (displayName: string, email: string, password: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  syncProfile: (updated: UserProfile) => void;
  refreshAdminStatus: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncVersion, setSyncVersion] = useState(1);
  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const isBootstrapped = Boolean(
    profile?.email && profile.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  );
  const isAdmin = Boolean(isBootstrapped || profile?.role === 'admin');
  const isApproved = Boolean(profile && profile.status === 'active' && (isAdmin || profile.approvalStatus === 'approved'));

  const clearNotice = useCallback(() => {
    setAuthNotice(null);
    setAuthError(null);
  }, []);

  const refreshAdminStatus = useCallback(async () => {
    try {
      const status = await fetchAdminAuthStatus();
      setAdminStatus(status);
    } catch {
      // Ignore transient network errors during status check
    }
  }, []);

  useEffect(() => {
    void refreshAdminStatus().finally(() => {
      setAuthReady(true);
    });
  }, [refreshAdminStatus]);

  useEffect(() => {
    registerApiMutateHook((nextVer) => {
      setSyncVersion((prev) => (typeof nextVer === 'number' ? nextVer : prev + 1));
    });
    return () => registerApiMutateHook(null);
  }, []);

  // Periodic sync while authenticated so ACC approvals & real-time match results update smoothly
  useEffect(() => {
    if (!profile) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetchSyncState();
        setProfile(res.user);
        setSyncVersion((prev) => (res.version !== prev ? res.version : prev));
      } catch {
        // Keep current session if transient poll fails
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [profile?.uid]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    setAuthNotice(null);
    setSigningIn(true);
    try {
      const res = await loginWithCredentials(email.trim(), password);
      setApiSessionToken(res.token);
      setProfile(res.user);
      setSyncVersion(res.version);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setSigningIn(false);
    }
  }, []);

  const bootstrapAdmin = useCallback(
    async (email: string, password: string) => {
      setAuthError(null);
      setAuthNotice(null);
      setSigningIn(true);
      try {
        const res = await bootstrapAdminPassword(email.trim(), password);
        setApiSessionToken(res.token);
        setProfile(res.user);
        setSyncVersion(res.version);
        await refreshAdminStatus();
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Gagal mengaktifkan akun administrator.');
      } finally {
        setSigningIn(false);
      }
    },
    [refreshAdminStatus]
  );

  const registerWithEmail = useCallback(
    async (displayName: string, email: string, password: string) => {
      setAuthError(null);
      setAuthNotice(null);
      setSigningIn(true);
      try {
        const res = await registerUserAccount(displayName.trim(), email.trim(), password);
        setApiSessionToken(res.token);
        setProfile(res.user);
        setSyncVersion(res.version);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Gagal mendaftarkan akun.');
      } finally {
        setSigningIn(false);
      }
    },
    []
  );

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    await changeOwnPassword(currentPassword, newPassword);
  }, []);

  const syncProfile = useCallback((updated: UserProfile) => {
    setProfile(updated);
  }, []);

  const logout = useCallback(async () => {
    setApiSessionToken(null);
    setProfile(null);
    setAuthNotice(null);
    setAuthError(null);
    await refreshAdminStatus();
  }, [refreshAdminStatus]);

  return (
    <AuthContext.Provider
      value={{
        user: profile,
        profile,
        authReady,
        isAdmin,
        isApproved,
        hasPasswordProvider: true,
        syncVersion,
        adminStatus,
        authError,
        authNotice,
        clearNotice,
        signingIn,
        signInWithEmail,
        bootstrapAdmin,
        registerWithEmail,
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
