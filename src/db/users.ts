import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

export type DbUserRecord = typeof users.$inferSelect;

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'alkissaputra@gmail.com').trim().toLowerCase();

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
