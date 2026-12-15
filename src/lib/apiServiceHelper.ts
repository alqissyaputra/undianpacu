import { auth } from './firebase';

let localVersion = 1;
let sessionToken: string | null = null;
let runtimeBackendUnavailable = false;
let onMutateHook: ((version?: number) => void) | null = null;
let onUnauthorizedHook: (() => void) | null = null;
let onAdminMutateHook: (() => void) | null = null;
let onBackendUnavailableHook: (() => void) | null = null;

const STATIC_HOST_SUFFIXES = [
  '.github.io',
  '.pages.dev',
  '.web.app',
  '.firebaseapp.com',
  '.netlify.app',
  '.vercel.app',
];

export class BackendUnavailableError extends Error {
  readonly isBackendUnavailable = true;

  constructor(message = 'Layanan server API tidak tersedia pada mode statis.') {
    super(message);
    this.name = 'BackendUnavailableError';
  }
}

export function isBackendUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  if (err instanceof BackendUnavailableError) return true;
  return (err as { isBackendUnavailable?: unknown }).isBackendUnavailable === true;
}

export function markBackendUnavailable(): void {
  if (!runtimeBackendUnavailable) {
    runtimeBackendUnavailable = true;
    onBackendUnavailableHook?.();
  }
}

export function registerBackendUnavailableHook(hook: (() => void) | null): void {
  onBackendUnavailableHook = hook;
}

export function isStaticDeployment(): boolean {
  if (runtimeBackendUnavailable) return true;
  if (typeof window === 'undefined') return false;
  const hostname = window.location.hostname.toLowerCase();
  return STATIC_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix));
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
  if (auth?.currentUser) {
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
      throw new Error('Sesi login diperlukan. Silakan masuk terlebih dahulu.');
    }
    headers.Authorization = `Bearer ${token}`;
  }

  const doFetch = async (): Promise<Response> =>
    fetch(path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

  let res: Response;
  try {
    res = await doFetch();
    if (res.status === 502 || res.status === 503) {
      await new Promise((r) => setTimeout(r, 450));
      res = await doFetch();
    }
  } catch {
    try {
      await new Promise((r) => setTimeout(r, 450));
      res = await doFetch();
    } catch {
      throw new BackendUnavailableError('Tidak dapat terhubung ke server API.');
    }
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isJson = contentType.includes('application/json');
  const payload = isJson
    ? ((await res.json().catch(() => null)) as
        | ({ error?: string; message?: string; version?: number } & Record<string, unknown>)
        | null)
    : null;

  const CORE_STATIC_MISSING_PREFIXES = [
    '/api/sync',
    '/api/auth/',
    '/api/public/portal',
    '/api/portal-data',
    '/api/watermark',
    '/api/head-to-head',
    '/api/suggestions/',
    '/api/predictions',
    '/api/rewards/',
    '/api/admin/overview',
  ];

  const isCoreRoute404 =
    res.status === 404 &&
    (!isJson || CORE_STATIC_MISSING_PREFIXES.some((prefix) => path.startsWith(prefix)));

  const staticHostMissingApi =
    res.status === 405 ||
    res.status === 501 ||
    isCoreRoute404 ||
    (res.ok && !isJson);

  if (staticHostMissingApi) {
    markBackendUnavailable();
    throw new BackendUnavailableError(
      `Endpoint server API tidak tersedia pada host ini (${res.status}).`
    );
  }

  if (res.status >= 502 && !isJson) {
    throw new BackendUnavailableError(
      `Server API sedang memulai ulang (${res.status}).`
    );
  }

  if (res.status === 401 && withAuth && onUnauthorizedHook) {
    sessionToken = null;
    onUnauthorizedHook();
  }

  if (!res.ok) {
    throw new Error(
      payload?.error || payload?.message || `Permintaan ke server gagal (${res.status}).`
    );
  }

  if (
    method !== 'GET' &&
    !path.startsWith('/api/admin/google-sheets/token') &&
    !path.startsWith('/api/admin/apps-script/')
  ) {
    notifyDataMutated(typeof payload?.version === 'number' ? payload.version : undefined);
    if (path.startsWith('/api/admin/') && onAdminMutateHook) {
      onAdminMutateHook();
    }
  }

  return (payload ?? {}) as T;
}
