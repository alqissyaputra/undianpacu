import crypto from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { appSettings, users } from './schema.ts';

export type DbUserRecord = typeof users.$inferSelect;

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'alkissaputra@gmail.com').trim().toLowerCase();
const RESERVED_PUBLIC_NAMES = new Set(['admin', 'administrator', 'administrator utama']);

export async function getUserByUidDb(uid: string): Promise<DbUserRecord | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Database user lookup by uid failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getUserByEmailDb(email: string): Promise<DbUserRecord | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  try {
    const rows = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${normalized}`)
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Database user lookup by email failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function findUsersByIdentifierDb(identifier: string): Promise<DbUserRecord[]> {
  const normalized = identifier.trim().replace(/\s+/g, ' ').toLowerCase();
  if (!normalized) return [];
  try {
    return await db
      .select()
      .from(users)
      .where(
        sql`lower(trim(${users.displayName})) = ${normalized} OR lower(trim(${users.email})) = ${normalized}`
      );
  } catch (error) {
    console.error('Database user lookup by identifier failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function registerPasswordUserDb(
  displayName: string,
  passwordHash: string,
  phone = ''
): Promise<DbUserRecord> {
  const cleanName = displayName.trim().replace(/\s+/g, ' ').slice(0, 80);
  const cleanPhone = phone.trim().replace(/\s+/g, ' ').slice(0, 24);
  const normalized = cleanName.toLowerCase();
  if (!cleanName || cleanName.length < 2) {
    throw new Error('Nama pengguna minimal 2 karakter.');
  }
  if (RESERVED_PUBLIC_NAMES.has(normalized) || normalized === ADMIN_EMAIL) {
    throw new Error('Nama tersebut dicadangkan untuk sistem. Silakan gunakan nama lain.');
  }

  const existing = await findUsersByIdentifierDb(cleanName);
  if (existing.length > 0) {
    throw new Error(`Nama "${cleanName}" sudah terdaftar. Silakan pilih tab Masuk atau gunakan nama lain.`);
  }

  const slug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'pengguna';
  const rand = crypto.randomBytes(4).toString('hex');
  const uid = `pwd_${crypto.randomBytes(10).toString('hex')}`;
  const syntheticEmail = `pwd.${slug}.${rand}@akun.pacu`;
  const now = Date.now();

  const inserted = await db
    .insert(users)
    .values({
      uid,
      displayName: cleanName,
      email: syntheticEmail,
      photoUrl: '',
      department: '',
      phone: cleanPhone,
      role: 'user',
      status: 'active',
      approvalStatus: 'pending',
      points: 0,
      badges: [],
      passwordHash,
      passwordResetRequestedAt: null,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  if (!inserted[0]) {
    throw new Error('Pendaftaran akun gagal disimpan.');
  }
  return inserted[0];
}

export interface StoredAdminAuthConfig {
  claimed: boolean;
  passwordHash: string;
  adminName: string;
  claimedAt: number | null;
}

export async function getAdminAuthConfigDb(): Promise<StoredAdminAuthConfig> {
  const rows = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.settingKey, 'admin_auth'))
    .limit(1);
  const payload = rows[0]?.payload as Record<string, unknown> | undefined;
  if (!payload || typeof payload.passwordHash !== 'string' || !payload.passwordHash) {
    return {
      claimed: false,
      passwordHash: '',
      adminName: 'Administrator Utama',
      claimedAt: null,
    };
  }
  return {
    claimed: true,
    passwordHash: payload.passwordHash,
    adminName:
      typeof payload.adminName === 'string' && payload.adminName.trim()
        ? payload.adminName.trim().slice(0, 80)
        : 'Administrator Utama',
    claimedAt: typeof payload.claimedAt === 'number' ? payload.claimedAt : null,
  };
}

export async function saveAdminAuthPasswordDb(
  adminName: string,
  passwordHash: string,
  onlyIfUnclaimed = false
): Promise<boolean> {
  const now = Date.now();
  const cleanAdminName = adminName.trim().replace(/\s+/g, ' ').slice(0, 80) || 'Administrator Utama';

  if (onlyIfUnclaimed) {
    const existing = await getAdminAuthConfigDb();
    if (existing.claimed) return false;
  }

  await db
    .insert(appSettings)
    .values({
      settingKey: 'admin_auth',
      payload: {
        claimed: true,
        adminName: cleanAdminName,
        passwordHash,
        claimedAt: now,
      },
      version: 1,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: appSettings.settingKey,
      set: {
        payload: {
          claimed: true,
          adminName: cleanAdminName,
          passwordHash,
          claimedAt: now,
        },
        updatedAt: now,
      },
    });

  return true;
}

export async function ensureBootstrappedAdminUserDb(
  preferredName?: string,
  passwordHash?: string
): Promise<DbUserRecord> {
  const existing = await getUserByEmailDb(ADMIN_EMAIL);
  const now = Date.now();
  const cleanName =
    (preferredName || '').trim().replace(/\s+/g, ' ').slice(0, 80) || 'Administrator Utama';

  if (existing) {
    const updates: Partial<typeof users.$inferInsert> = {
      role: 'admin',
      status: 'active',
      approvalStatus: 'approved',
      updatedAt: now,
    };
    if (preferredName && cleanName) {
      updates.displayName = cleanName;
    }
    if (passwordHash) {
      updates.passwordHash = passwordHash;
      updates.passwordResetRequestedAt = null;
    }
    const updated = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, existing.id))
      .returning();
    return updated[0] || existing;
  }

  const uid = `admin_${crypto.randomBytes(10).toString('hex')}`;
  const inserted = await db
    .insert(users)
    .values({
      uid,
      displayName: cleanName,
      email: ADMIN_EMAIL,
      photoUrl: '',
      department: 'Panitia Undian Pacu',
      phone: '',
      role: 'admin',
      status: 'active',
      approvalStatus: 'approved',
      points: 0,
      badges: [],
      passwordHash: passwordHash || '',
      passwordResetRequestedAt: null,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  if (!inserted[0]) {
    throw new Error('Gagal membuat profil administrator utama.');
  }
  return inserted[0];
}

export async function getOrCreateUserDb(
  uid: string,
  email: string,
  displayName: string,
  _ignoredGooglePhotoUrl = ''
): Promise<DbUserRecord> {
  const now = Date.now();
  const normalizedEmail = email.trim().toLowerCase();
  const isBootstrappedAdmin = Boolean(normalizedEmail && normalizedEmail === ADMIN_EMAIL);
  const cleanName = displayName.trim().slice(0, 80) || (isBootstrappedAdmin ? 'Administrator Utama' : 'Pengguna');

  try {
    const existingByUid = await getUserByUidDb(uid);
    if (existingByUid) {
      const needsAdminUpgrade =
        isBootstrappedAdmin &&
        (existingByUid.role !== 'admin' ||
          existingByUid.status !== 'active' ||
          existingByUid.approvalStatus !== 'approved');
      const needsEmailSync =
        normalizedEmail && existingByUid.email.toLowerCase() !== normalizedEmail;

      if (needsAdminUpgrade || needsEmailSync) {
        const updated = await db
          .update(users)
          .set({
            email: normalizedEmail || existingByUid.email,
            role: isBootstrappedAdmin ? 'admin' : existingByUid.role,
            status: isBootstrappedAdmin ? 'active' : existingByUid.status,
            approvalStatus: isBootstrappedAdmin ? 'approved' : existingByUid.approvalStatus,
            updatedAt: now,
          })
          .where(eq(users.uid, uid))
          .returning();
        if (updated[0]) return updated[0];
      }
      return existingByUid;
    }

    if (normalizedEmail) {
      const existingByEmail = await getUserByEmailDb(normalizedEmail);
      if (existingByEmail) {
        const updated = await db
          .update(users)
          .set({
            uid,
            email: normalizedEmail,
            role: isBootstrappedAdmin ? 'admin' : existingByEmail.role,
            status: isBootstrappedAdmin ? 'active' : existingByEmail.status,
            approvalStatus: isBootstrappedAdmin ? 'approved' : existingByEmail.approvalStatus,
            updatedAt: now,
          })
          .where(eq(users.id, existingByEmail.id))
          .returning();
        if (updated[0]) return updated[0];
      }
    }

    // Requirement #1: Default profile photo is empty ('') unless added by admin
    const inserted = await db
      .insert(users)
      .values({
        uid,
        displayName: cleanName,
        email: normalizedEmail,
        photoUrl: '',
        department: isBootstrappedAdmin ? 'Panitia Undian Pacu' : '',
        phone: '',
        role: isBootstrappedAdmin ? 'admin' : 'user',
        status: 'active',
        approvalStatus: isBootstrappedAdmin ? 'approved' : 'pending',
        points: 0,
        badges: [],
        passwordHash: '',
        passwordResetRequestedAt: null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (!inserted[0]) {
      throw new Error('User insert failed.');
    }
    return inserted[0];
  } catch (error) {
    console.error('Database user sync failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
