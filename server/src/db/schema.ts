import type { DbClient } from './index';

export async function initializeSchema(db: DbClient): Promise<void> {
  await db.execRaw(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('SUPER_ADMIN', 'ORGANISER', 'PARTICIPANT')),
      department TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      location TEXT NOT NULL,
      start_at TEXT NOT NULL,
      end_at TEXT NOT NULL,
      capacity INTEGER NOT NULL CHECK (capacity > 0),
      status TEXT NOT NULL CHECK (status IN ('DRAFT', 'PUBLISHED', 'CANCELLED')),
      organiser_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      booking_code TEXT NOT NULL UNIQUE,
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('CONFIRMED', 'CANCELLED', 'ATTENDED')),
      notes TEXT,
      booked_at TEXT NOT NULL,
      cancelled_at TEXT,
      checked_in_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_events_status_start ON events (status, start_at);
    CREATE INDEX IF NOT EXISTS idx_events_organiser ON events (organiser_id);
    CREATE INDEX IF NOT EXISTS idx_bookings_event_status ON bookings (event_id, status);
    CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings (user_id, booked_at);
  `);

  // Partial unique index prevents duplicate active bookings per (event_id, user_id) at the DB layer.
  await db.execRaw(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_booking
    ON bookings (event_id, user_id)
    WHERE status IN ('CONFIRMED', 'ATTENDED');
  `);
}
