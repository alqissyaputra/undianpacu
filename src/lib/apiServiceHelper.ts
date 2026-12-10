import { auth } from './firebase';

let localVersion = 1;
let sessionToken: string | null = null;
let onMutateHook: ((version?: number) => void) | null = null;
let onUnauthorizedHook: (() => void) | null = null;
let onAdminMutateHook: (() => void) | null = null;

export function isStaticDeployment(): boolean {
  if (typeof window === 'undefined') return false;
  const hostname = window.location.hostname.toLowerCase();
  return hostname.endsWith('.github.io') || hostname.endsWith('.pages.dev');
}

export function setAuthToken(token: string | null): void {
  sessionToken = token && token.trim() ? token.trim() : null;
}

export function getAuthToken(): string | null {
  return sessionToken;
}

export function getLocalVersion(): number {
  return localVersion;
}

export function registerApiMutateHook(hook: ((version?: number) => void) | null): void {
  onMutateHook = hook;
}

export function registerUnauthorizedHook(hook: (() => void) | null): void {
  onUnauthorizedHook = hook;
}

export function registerAdminMutateHook(hook: (() => void) | null): void {
  onAdminMutateHook = hook;
}

export function notifyDataMutated(nextVersion?: number): void {
  if (typeof nextVersion === 'number' && Number.isFinite(nextVersion)) {
    localVersion = Math.max(localVersion, nextVersion);
  } else {
    localVersion += 1;
  }
  if (onMutateHook) {
    onMutateHook(localVersion);
  }
}

export async function resolveBearerToken(): Promise<string | null> {
  if (sessionToken && sessionToken.startsWith('pwd.')) {
    return sessionToken;
  }
  if (auth.currentUser) {
    try {
      const fresh = await auth.currentUser.getIdToken();
      if (fresh) {
        sessionToken = fresh;
        return fresh;
      }
    } catch {
      // Fall back to cached token if getIdToken temporarily fails
    }
  }
  return sessionToken;
}

export async function sqlApiRequestRaw<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  withAuth = true
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (withAuth) {
    const token = await resolveBearerToken();
    if (!token) {
      throw new Error('Sesi login Firebase diperlukan.');
    }
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const payload = (await res.json().catch(() => null)) as
    | ({ error?: string; message?: string; version?: number } & Record<string, unknown>)
    | null;

  if (res.status === 401 && withAuth && onUnauthorizedHook) {
    sessionToken = null;
    onUnauthorizedHook();
  }

  if (!res.ok) {
    throw new Error(
      payload?.error || payload?.message || `Permintaan ke server gagal (${res.status}).`
    );
  }

  if (method !== 'GET') {
    notifyDataMutated(typeof payload?.version === 'number' ? payload.version : undefined);
    if (path.startsWith('/api/admin/') && onAdminMutateHook) {
      onAdminMutateHook();
    }
  }

  return (payload ?? {}) as T;
}
