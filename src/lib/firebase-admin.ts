import fs from 'node:fs';
import path from 'node:path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';

function resolveFirebaseProjectId(): string | null {
  const disabledEnv = (process.env.DISABLE_FIREBASE_AUTH || '').trim().toLowerCase();
  if (disabledEnv === 'true' || disabledEnv === '1') {
    return null;
  }

  const envProjectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  if (envProjectId && envProjectId !== 'remixed-project-id') {
    return envProjectId;
  }

  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) {
      return null;
    }
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    if (!parsed.projectId || parsed.projectId === 'remixed-project-id') {
      return null;
    }
    return parsed.projectId;
  } catch {
    return null;
  }
}

let cachedAdminAuth: Auth | null = null;
let initialized = false;

export function getFirebaseAdminAuth(): Auth | null {
  if (initialized) return cachedAdminAuth;
  initialized = true;

  const projectId = resolveFirebaseProjectId();
  if (!projectId) {
    cachedAdminAuth = null;
    return null;
  }

  try {
    const adminApp = getApps().length ? getApp() : initializeApp({ projectId });
    cachedAdminAuth = getAuth(adminApp);
  } catch (err) {
    console.warn(
      'Firebase Admin auth disabled (running in standalone Hostinger/SQL mode):',
      err instanceof Error ? err.message : String(err)
    );
    cachedAdminAuth = null;
  }
  return cachedAdminAuth;
}

export function isFirebaseAdminEnabled(): boolean {
  return Boolean(getFirebaseAdminAuth());
}

export const adminAuth: Auth | null = getFirebaseAdminAuth();
