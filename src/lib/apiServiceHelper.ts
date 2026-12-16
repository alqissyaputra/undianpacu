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
      throw new Error('Tidak dapat terhubung ke server online. Periksa koneksi internet Anda.');
    }
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isJson = contentType.includes('application/json');
  const payload = isJson
    ? ((await res.json().catch(() => null)) as
        | ({ error?: string; message?: string; version?: number } & Record<string, unknown>)
        | null)
    : null;

  if (!isJson && (res.status === 404 || res.status === 405 || res.status === 501 || res.ok)) {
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
