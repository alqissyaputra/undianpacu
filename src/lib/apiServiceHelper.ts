let localVersion = 1;
let sessionToken: string | null = null;
let onMutateHook: ((version?: number) => void) | null = null;
let onUnauthorizedHook: (() => void) | null = null;
let onAdminMutateHook: (() => void) | null = null;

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

export function hasLiveServerToken(): boolean {
  return Boolean(sessionToken && sessionToken.startsWith('pwd.'));
}

export async function resolveBearerToken(): Promise<string | null> {
  if (sessionToken && sessionToken.startsWith('pwd.')) {
    return sessionToken;
  }
  return null;
}

function getConfiguredApiBaseUrl(): string {
  const raw =
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_API_BASE_URL || '';
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '';
}

export function resolveApiUrl(path: string): string {
  if (!path.startsWith('/')) return path;
  const base = getConfiguredApiBaseUrl();
  return base ? `${base}${path}` : path;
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
      onUnauthorizedHook?.();
      throw new Error('Sesi akun belum aktif atau telah berakhir. Silakan masuk kembali.');
    }
    headers.Authorization = `Bearer ${token}`;
  }

  const targetUrl = resolveApiUrl(path);
  const doFetch = async (): Promise<Response> =>
    fetch(targetUrl, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

  const retryDelays = [650, 1400, 2400];
  let res: Response | null = null;
  let lastNetworkErr: unknown = null;

  for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
    try {
      res = await doFetch();
      lastNetworkErr = null;
      if (
        (res.status === 502 || res.status === 503 || res.status === 504) &&
        attempt < retryDelays.length
      ) {
        await new Promise((r) => setTimeout(r, retryDelays[attempt]));
        continue;
      }
      break;
    } catch (err) {
      lastNetworkErr = err;
      if (attempt < retryDelays.length) {
        await new Promise((r) => setTimeout(r, retryDelays[attempt]));
        continue;
      }
    }
  }

  if (!res) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error(
        'Koneksi internet perangkat Anda sedang terputus. Periksa Wi-Fi atau data seluler Anda lalu coba lagi.'
      );
    }
    const detail =
      lastNetworkErr instanceof Error && lastNetworkErr.message
        ? ` (${lastNetworkErr.message})`
        : '';
    throw new Error(
      `Tidak dapat terhubung ke server online. Pastikan koneksi internet stabil dan tunggu beberapa detik jika server baru saja dimulai ulang${detail}.`
    );
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isJson = contentType.includes('application/json');
  const payload = isJson
    ? ((await res.json().catch(() => null)) as
        | ({ error?: string; message?: string; version?: number } & Record<string, unknown>)
        | null)
    : null;

  if (!isJson && (res.status === 404 || res.status === 405 || res.status === 501 || res.ok)) {
    const base = getConfiguredApiBaseUrl();
    if (res.status === 405 || res.status === 404) {
      throw new Error(
        base
          ? `Server API di ${base} tidak merespons endpoint ini (${res.status}). Pastikan server backend Node.js sedang berjalan.`
          : `Alamat web ini hanya menyajikan file statis tanpa backend API Node.js (HTTP ${res.status}). Buka aplikasi melalui URL server Node.js/Cloud Run aktif atau atur VITE_API_BASE_URL ke URL backend online.`
      );
    }
    throw new Error(`Endpoint server online tidak merespons dengan format JSON (${res.status}).`);
  }

  if (res.status >= 502 && !isJson) {
    throw new Error(`Server online sedang memulai ulang (${res.status}). Silakan coba sebentar lagi.`);
  }

  if (res.status === 401 && withAuth === true && onUnauthorizedHook) {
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
