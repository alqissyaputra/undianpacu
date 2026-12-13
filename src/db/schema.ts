import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
} from 'drizzle-orm/pg-core';
import type {
  EventBookingSlot,
  EventChampionEntry,
  EventGalleryItem,
  TukangMember,
} from '../types/models.ts';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  displayName: text('display_name').notNull().default('Pengguna'),
  email: text('email').notNull(),
  photoUrl: text('photo_url').notNull().default(''),
  department: text('department').notNull().default(''),
  phone: text('phone').notNull().default(''),
  role: text('role').notNull().default('user'),
  status: text('status').notNull().default('active'),
  approvalStatus: text('approval_status').notNull().default('pending'),
  points: integer('points').notNull().default(0),
  badges: jsonb('badges').$type<string[]>().notNull().default([]),
  passwordHash: text('password_hash').notNull().default(''),
  passwordResetRequestedAt: bigint('password_reset_requested_at', { mode: 'number' }),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const jalur = pgTable('jalur', {
  id: text('id').primaryKey(),
  namaJalur: text('nama_jalur').notNull(),
  desaAsal: text('desa_asal').notNull(),
  kecamatanAsal: text('kecamatan_asal').notNull(),
  kabupatenAsal: text('kabupaten_asal').notNull().default(''),
  alamatSingkat: text('alamat_singkat').notNull().default(''),
  fotoUrl: text('foto_url').notNull().default(''),
  daftarTukang: jsonb('daftar_tukang').$type<TukangMember[]>().notNull().default([]),
  totalPoints: integer('total_points').notNull().default(0),
  totalWins: integer('total_wins').notNull().default(0),
  totalEvents: integer('total_events').notNull().default(0),
  createdBy: text('created_by').notNull().default(''),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const jalurPhotos = pgTable('jalur_photos', {
  id: text('id').primaryKey(),
  jalurId: text('jalur_id')
    .notNull()
    .references(() => jalur.id, { onDelete: 'cascade' }),
  imageUrl: text('image_url').notNull(),
  caption: text('caption').notNull().default(''),
  uploadedBy: text('uploaded_by').notNull().default(''),
  uploadedByName: text('uploaded_by_name').notNull().default(''),
  approvalStatus: text('approval_status').notNull().default('approved'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

export const events = pgTable('events', {
  id: text('id').primaryKey(),
  namaIven: text('nama_iven').notNull(),
  lokasi: text('lokasi').notNull(),
  tanggalMulai: text('tanggal_mulai').notNull(),
  tanggalSelesai: text('tanggal_selesai').notNull().default(''),
  fotoUrl: text('foto_url').notNull().default(''),
  description: text('description').notNull().default(''),
  estimatedJalurCount: integer('estimated_jalur_count').notNull().default(0),
  bookingSlots: jsonb('booking_slots').$type<EventBookingSlot[]>().notNull().default([]),
  eventGallery: jsonb('event_gallery').$type<EventGalleryItem[]>().notNull().default([]),
  champions: jsonb('champions').$type<EventChampionEntry[]>().notNull().default([]),
  streamUrl: text('stream_url').notNull().default(''),
  winPoints: integer('win_points').notNull().default(10),
  status: text('status').notNull().default('Akan Datang'),
  currentRound: integer('current_round').notNull().default(1),
  participantIds: jsonb('participant_ids').$type<string[]>().notNull().default([]),
  championJalurId: text('champion_jalur_id').notNull().default(''),
  championJalurName: text('champion_jalur_name').notNull().default(''),
  predictionsClosed: boolean('predictions_closed').notNull().default(false),
  predictionsCloseAt: bigint('predictions_close_at', { mode: 'number' }),
  createdBy: text('created_by').notNull().default(''),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const rounds = pgTable('rounds', {
  id: text('id').primaryKey(),
  eventId: text('event_id')
    .notNull()
    .references(() => events.id, { onDelete: 'cascade' }),
  dayNumber: integer('day_number').notNull().default(1),
  roundNumber: integer('round_number').notNull(),
  roundName: text('round_name').notNull(),
  targetJalurCount: integer('target_jalur_count').notNull().default(0),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const matches = pgTable('matches', {
  id: text('id').primaryKey(),
  eventId: text('event_id')
    .notNull()
    .references(() => events.id, { onDelete: 'cascade' }),
  roundId: text('round_id')
    .notNull()
    .references(() => rounds.id, { onDelete: 'cascade' }),
  roundNumber: integer('round_number').notNull(),
  matchOrder: integer('match_order').notNull(),
  jalurKiriId: text('jalur_kiri_id').notNull().default(''),
  jalurKiriName: text('jalur_kiri_name').notNull().default(''),
  jalurKiriAsal: text('jalur_kiri_asal').notNull().default(''),
  jalurKananId: text('jalur_kanan_id').notNull().default(''),
  jalurKananName: text('jalur_kanan_name').notNull().default(''),
  jalurKananAsal: text('jalur_kanan_asal').notNull().default(''),
  isBay: boolean('is_bay').notNull().default(false),
  isRacing: boolean('is_racing').notNull().default(false),
  matchType: text('match_type').notNull().default('regular'),
  winnerSide: text('winner_side').notNull().default('none'),
  winnerJalurId: text('winner_jalur_id').notNull().default(''),
  winnerJalurName: text('winner_jalur_name').notNull().default(''),
  keterangan: text('keterangan').notNull().default(''),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const announcements = pgTable('announcements', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  content: text('content').notNull(),
  category: text('category').notNull().default('Umum'),
  authorId: text('author_id').notNull(),
  authorName: text('author_name').notNull(),
  published: boolean('published').notNull().default(true),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: text('id').primaryKey(),
  actorId: text('actor_id').notNull(),
  actorName: text('actor_name').notNull(),
  action: text('action').notNull(),
  targetId: text('target_id').notNull(),
  targetLabel: text('target_label').notNull(),
  details: text('details').notNull(),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

export const appSettings = pgTable('app_settings', {
  settingKey: text('setting_key').primaryKey(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  version: integer('version').notNull().default(1),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const suggestions = pgTable('suggestions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().default(''),
  userName: text('user_name').notNull().default('Pengguna'),
  userEmail: text('user_email').notNull().default(''),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  status: text('status').notNull().default('Baru'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const articles = pgTable('articles', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  category: text('category').notNull().default('Berita'),
  summary: text('summary').notNull().default(''),
  content: text('content').notNull(),
  imageUrl: text('image_url').notNull().default(''),
  authorId: text('author_id').notNull().default(''),
  authorName: text('author_name').notNull().default('Redaksi Undian Pacu'),
  published: boolean('published').notNull().default(true),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const predictions = pgTable('predictions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  userName: text('user_name').notNull(),
  eventId: text('event_id').notNull(),
  matchId: text('match_id').notNull(),
  predictedJalurId: text('predicted_jalur_id').notNull(),
  predictedJalurName: text('predicted_jalur_name').notNull(),
  status: text('status').notNull().default('pending'),
  pointsAwarded: integer('points_awarded').notNull().default(0),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
});

export const rewardRedemptions = pgTable('reward_redemptions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  userName: text('user_name').notNull(),
  rewardId: text('reward_id').notNull(),
  rewardTitle: text('reward_title').notNull(),
  costPoints: integer('cost_points').notNull(),
  status: text('status').notNull().default('Diproses'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

// Drizzle Relations
export const jalurRelations = relations(jalur, ({ many }) => ({
  photos: many(jalurPhotos),
}));

export const jalurPhotosRelations = relations(jalurPhotos, ({ one }) => ({
  jalur: one(jalur, {
    fields: [jalurPhotos.jalurId],
    references: [jalur.id],
  }),
}));

export const eventsRelations = relations(events, ({ many }) => ({
  rounds: many(rounds),
  matches: many(matches),
}));

export const roundsRelations = relations(rounds, ({ one, many }) => ({
  event: one(events, {
    fields: [rounds.eventId],
    references: [events.id],
  }),
  matches: many(matches),
}));

export const matchesRelations = relations(matches, ({ one }) => ({
  event: one(events, {
    fields: [matches.eventId],
    references: [events.id],
  }),
  round: one(rounds, {
    fields: [matches.roundId],
    references: [rounds.id],
  }),
}));
