import crypto from 'node:crypto';

const RUNTIME_SESSION_SECRET =
  (process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

const TOKEN_PREFIX = 'pwd.';
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface PasswordTokenPayload {
  sub: string;
  name: string;
  iat: number;
  exp: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash || !storedHash.includes(':')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const expected = Buffer.from(keyHex, 'hex');
    const actual = crypto.scryptSync(password, salt, 64);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function verifyConstantTimePlaintext(candidate: string, secret: string): boolean {
  if (!candidate || !secret) return false;
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(secret).digest();
  return crypto.timingSafeEqual(a, b);
}

export function issuePasswordSessionToken(uid: string, displayName: string): string {
  const now = Date.now();
  const payload: PasswordTokenPayload = {
    sub: uid,
    name: displayName,
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${TOKEN_PREFIX}${encodedPayload}.${signature}`;
}

export function isPasswordSessionToken(token: string): boolean {
  return token.startsWith(TOKEN_PREFIX);
}

export function verifyPasswordSessionToken(token: string): PasswordTokenPayload | null {
  if (!token.startsWith(TOKEN_PREFIX)) return null;
  const body = token.slice(TOKEN_PREFIX.length);
  const dotIdx = body.indexOf('.');
  if (dotIdx <= 0) return null;
  const encodedPayload = body.slice(0, dotIdx);
  const providedSig = body.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', RUNTIME_SESSION_SECRET)
      .update(encodedPayload)
      .digest('base64url');
    const sigA = Buffer.from(providedSig, 'utf8');
    const sigB = Buffer.from(expectedSig, 'utf8');
    if (sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB)) {
      return null;
    }

    const decoded = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as Partial<PasswordTokenPayload>;
    if (
      typeof decoded.sub !== 'string' ||
      !decoded.sub ||
      typeof decoded.exp !== 'number' ||
      decoded.exp <= Date.now()
    ) {
      return null;
    }
    return {
      sub: decoded.sub,
      name: typeof decoded.name === 'string' ? decoded.name : 'Pengguna',
      iat: typeof decoded.iat === 'number' ? decoded.iat : Date.now(),
      exp: decoded.exp,
    };
  } catch {
    return null;
  }
}

const attemptStore = new Map<string, { count: number; resetAt: number }>();

export function checkAuthRateLimit(key: string, maxAttempts = 20, windowMs = 5 * 60 * 1000): boolean {
  const now = Date.now();
  const entry = attemptStore.get(key);
  if (!entry || entry.resetAt <= now) {
    attemptStore.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxAttempts) {
    return false;
  }
  entry.count += 1;
  return true;
}

const TOKEN_ENC_KEY = crypto
  .createHmac('sha256', RUNTIME_SESSION_SECRET)
  .update('admin-google-sheets-oauth-token')
  .digest();

export function encryptServerSecretPayload(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', TOKEN_ENC_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptServerSecretPayload(encoded: string): string | null {
  const parts = encoded.split('.');
  if (parts.length !== 3) return null;
  const [ivStr, tagStr, dataStr] = parts;
  if (!ivStr || !tagStr || !dataStr) return null;
  try {
    const iv = Buffer.from(ivStr, 'base64url');
    const tag = Buffer.from(tagStr, 'base64url');
    const data = Buffer.from(dataStr, 'base64url');
    if (iv.length !== 12 || tag.length !== 16) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', TOKEN_ENC_KEY, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
