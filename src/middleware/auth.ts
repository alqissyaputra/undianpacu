import type { NextFunction, Request, Response } from 'express';
import { isPasswordSessionToken, verifyPasswordSessionToken } from '../lib/passwordAuth.ts';
import { getUserByUidDb, type DbUserRecord } from '../db/users.ts';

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

export async function resolveOptionalAuthUser(
  req: AuthRequest
): Promise<DbUserRecord | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || !isPasswordSessionToken(token)) {
    return null;
  }
  const payload = verifyPasswordSessionToken(token);
  if (!payload) {
    return null;
  }
  try {
    const dbUser = await getUserByUidDb(payload.sub);
    if (dbUser) {
      req.dbUser = dbUser;
    }
    return dbUser;
  } catch {
    return null;
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Akses ditolak. Silakan masuk ke akun Anda terlebih dahulu.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Token sesi kosong. Silakan masuk kembali.' });
    return;
  }

  if (!isPasswordSessionToken(token)) {
    res.status(401).json({
      error: 'Login hanya menggunakan Nama & Kata Sandi dari database. Silakan masuk kembali.',
    });
    return;
  }

  const payload = verifyPasswordSessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesi telah berakhir. Silakan masuk kembali.' });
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


