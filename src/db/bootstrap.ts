import { createPool } from './index.ts';

let schemaEnsured = false;

export async function ensureDatabaseSchemaDb(): Promise<void> {
  if (schemaEnsured) return;
  const pool = createPool();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      uid TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL DEFAULT 'Pengguna',
      email TEXT NOT NULL,
      photo_url TEXT NOT NULL DEFAULT '',
      department TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'user',
      status TEXT NOT NULL DEFAULT 'active',
      approval_status TEXT NOT NULL DEFAULT 'pending',
      points INTEGER NOT NULL DEFAULT 0,
      badges JSONB NOT NULL DEFAULT '[]'::jsonb,
      password_hash TEXT NOT NULL DEFAULT '',
      password_reset_requested_at BIGINT,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS jalur (
      id TEXT PRIMARY KEY,
      nama_jalur TEXT NOT NULL,
      desa_asal TEXT NOT NULL,
      kecamatan_asal TEXT NOT NULL,
      kabupaten_asal TEXT NOT NULL DEFAULT '',
      alamat_singkat TEXT NOT NULL DEFAULT '',
      foto_url TEXT NOT NULL DEFAULT '',
      daftar_tukang JSONB NOT NULL DEFAULT '[]'::jsonb,
      total_points INTEGER NOT NULL DEFAULT 0,
      total_wins INTEGER NOT NULL DEFAULT 0,
      total_events INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL DEFAULT '',
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS jalur_photos (
      id TEXT PRIMARY KEY,
      jalur_id TEXT NOT NULL REFERENCES jalur(id) ON DELETE CASCADE,
      image_url TEXT NOT NULL,
      caption TEXT NOT NULL DEFAULT '',
      uploaded_by TEXT NOT NULL DEFAULT '',
      uploaded_by_name TEXT NOT NULL DEFAULT '',
      approval_status TEXT NOT NULL DEFAULT 'approved',
      created_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      nama_iven TEXT NOT NULL,
      lokasi TEXT NOT NULL,
      tanggal_mulai TEXT NOT NULL,
      tanggal_selesai TEXT NOT NULL DEFAULT '',
      foto_url TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      estimated_jalur_count INTEGER NOT NULL DEFAULT 0,
      booking_slots JSONB NOT NULL DEFAULT '[]'::jsonb,
      event_gallery JSONB NOT NULL DEFAULT '[]'::jsonb,
      champions JSONB NOT NULL DEFAULT '[]'::jsonb,
      stream_url TEXT NOT NULL DEFAULT '',
      win_points INTEGER NOT NULL DEFAULT 10,
      status TEXT NOT NULL DEFAULT 'Akan Datang',
      current_round INTEGER NOT NULL DEFAULT 1,
      participant_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
      champion_jalur_id TEXT NOT NULL DEFAULT '',
      champion_jalur_name TEXT NOT NULL DEFAULT '',
      predictions_closed BOOLEAN NOT NULL DEFAULT false,
      predictions_close_at BIGINT,
      created_by TEXT NOT NULL DEFAULT '',
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rounds (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      day_number INTEGER NOT NULL DEFAULT 1,
      round_number INTEGER NOT NULL,
      round_name TEXT NOT NULL,
      target_jalur_count INTEGER NOT NULL DEFAULT 0,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      round_id TEXT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
      round_number INTEGER NOT NULL,
      match_order INTEGER NOT NULL,
      jalur_kiri_id TEXT NOT NULL DEFAULT '',
      jalur_kiri_name TEXT NOT NULL DEFAULT '',
      jalur_kiri_asal TEXT NOT NULL DEFAULT '',
      jalur_kanan_id TEXT NOT NULL DEFAULT '',
      jalur_kanan_name TEXT NOT NULL DEFAULT '',
      jalur_kanan_asal TEXT NOT NULL DEFAULT '',
      is_bay BOOLEAN NOT NULL DEFAULT false,
      is_racing BOOLEAN NOT NULL DEFAULT false,
      match_type TEXT NOT NULL DEFAULT 'regular',
      winner_side TEXT NOT NULL DEFAULT 'none',
      winner_jalur_id TEXT NOT NULL DEFAULT '',
      winner_jalur_name TEXT NOT NULL DEFAULT '',
      keterangan TEXT NOT NULL DEFAULT '',
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Umum',
      author_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      published BOOLEAN NOT NULL DEFAULT true,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      action TEXT NOT NULL,
      target_id TEXT NOT NULL,
      target_label TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      setting_key TEXT PRIMARY KEY,
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      version INTEGER NOT NULL DEFAULT 1,
      updated_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS suggestions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT '',
      user_name TEXT NOT NULL DEFAULT 'Pengguna',
      user_email TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Baru',
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS articles (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Berita',
      summary TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      image_url TEXT NOT NULL DEFAULT '',
      author_id TEXT NOT NULL DEFAULT '',
      author_name TEXT NOT NULL DEFAULT 'Redaksi Undian Pacu',
      published BOOLEAN NOT NULL DEFAULT true,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS predictions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      event_id TEXT NOT NULL,
      match_id TEXT NOT NULL,
      predicted_jalur_id TEXT NOT NULL,
      predicted_jalur_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      points_awarded INTEGER NOT NULL DEFAULT 0,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reward_redemptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      reward_id TEXT NOT NULL,
      reward_title TEXT NOT NULL,
      cost_points INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'Diproses',
      created_at BIGINT NOT NULL
    );

    ALTER TABLE events ADD COLUMN IF NOT EXISTS predictions_closed BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE events ADD COLUMN IF NOT EXISTS predictions_close_at BIGINT;

    CREATE INDEX IF NOT EXISTS idx_rounds_event_id ON rounds(event_id);
    CREATE INDEX IF NOT EXISTS idx_matches_event_id ON matches(event_id);
    CREATE INDEX IF NOT EXISTS idx_matches_round_id ON matches(round_id);
    CREATE INDEX IF NOT EXISTS idx_jalur_photos_jalur_id ON jalur_photos(jalur_id);
    CREATE INDEX IF NOT EXISTS idx_predictions_event_id ON predictions(event_id);
    CREATE INDEX IF NOT EXISTS idx_predictions_user_id ON predictions(user_id);
  `);

  schemaEnsured = true;
}
