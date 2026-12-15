import type { NextFunction, Request, Response } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { isPasswordSessionToken, verifyPasswordSessionToken } from '../lib/passwordAuth.ts';
import { getOrCreateUserDb, getUserByUidDb, type DbUserRecord } from '../db/users.ts';

export interface AuthRequest extends Request {
  dbUser?: DbUserRecord;
}

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'alkissaputra@gmail.com').trim().toLowerCase();

export function isBootstrappedAdminEmail(email: string): boolean {
  return email.trim().toLowerCase() === ADMIN_EMAIL;
}

export function isUserAdmin(u: Pick<DbUserRecord, 'email' | 'role' | 'status'>): boolean {
  return u.status === 'active' && (isBootstrappedAdminEmail(u.email) || u.role === 'admin');
}

export function isUserApproved(
  u: Pick<DbUserRecord, 'email' | 'role' | 'status' | 'approvalStatus'>
): boolean {
  return u.status === 'active' && (isUserAdmin(u) || u.approvalStatus === 'approved');
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi login diperlukan. Silakan masuk terlebih dahulu.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Sesi login diperlukan. Token kosong.' });
    return;
  }

  // Support local password-based Bearer tokens (Nama + Password)
  if (isPasswordSessionToken(token)) {
    const payload = verifyPasswordSessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Sesi login tidak valid atau telah berakhir. Silakan masuk kembali.' });
      return;
    }
    try {
      const dbUser = await getUserByUidDb(payload.sub);
      if (!dbUser) {
        res.status(401).json({ error: 'Akun tidak ditemukan atau telah dihapus. Silakan masuk kembali.' });
        return;
      }
      req.dbUser = dbUser;
      next();
    } catch (error) {
      console.error('Failed to verify password session user:', error);
      res.status(500).json({ error: 'Gagal memverifikasi sesi pengguna.' });
    }
    return;
  }

  // Fallback to Firebase ID Token (Google login) if enabled on this server
  if (!adminAuth) {
    res.status(401).json({
      error: 'Login Google/Firebase dinonaktifkan pada server ini. Silakan masuk dengan Nama & Kata Sandi.',
    });
    return;
  }

  let decodedToken;
  try {
    decodedToken = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Firebase ID token verification failed:', error);
    res.status(401).json({ error: 'Token sesi Firebase tidak valid atau telah berakhir. Silakan masuk kembali.' });
    return;
  }

  if (decodedToken.email_verified !== true) {
    res.status(403).json({
      error: 'Email akun Google Anda belum terverifikasi. Silakan verifikasi email sebelum mengakses portal.',
    });
    return;
  }

  try {
    const email = typeof decodedToken.email === 'string' ? decodedToken.email : '';
    const displayName =
      typeof decodedToken.name === 'string' && decodedToken.name.trim()
        ? decodedToken.name
        : email.split('@')[0] || 'Pengguna';
    const dbUser = await getOrCreateUserDb(decodedToken.uid, email, displayName, '');
    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Failed to sync Firebase user with Cloud SQL:', error);
    res.status(500).json({ error: 'Gagal menyinkronkan profil pengguna ke database.' });
  }
};

export const requireApproved = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  await requireAuth(req, res, () => {
    const u = req.dbUser;
    if (!u || !isUserApproved(u)) {
      res.status(403).json({
        error: 'Akun Anda belum mendapatkan persetujuan ACC Administrator atau sedang dinonaktifkan.',
      });
      return;
    }
    next();
  });
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  await requireAuth(req, res, () => {
    const u = req.dbUser;
    if (!u || !isUserAdmin(u)) {
      res.status(403).json({
        error: 'Akses ditolak. Diperlukan hak akses Administrator.',
      });
      return;
    }
    next();
  });
};
