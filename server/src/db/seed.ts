import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { DbClient } from './index';

export async function seedDatabase(db: DbClient): Promise<void> {
  const existing = await db.queryOne<{ count: number | string }>(
    'SELECT COUNT(*) AS count FROM users'
  );
  if (Number(existing?.count ?? 0) > 0) {
    return;
  }

  const now = new Date().toISOString();
  const passwordHash = await bcrypt.hash('Password@123', 10);

  const adminId = crypto.randomUUID();
  const organiserId = crypto.randomUUID();
  const participant1Id = crypto.randomUUID();
  const participant2Id = crypto.randomUUID();

  const users = [
    {
      id: adminId,
      name: 'Aarav Mehta',
      email: 'admin@xyzevents.com',
      role: 'SUPER_ADMIN',
      department: 'Executive Operations',
    },
    {
      id: organiserId,
      name: 'Priya Nair',
      email: 'organiser@xyzevents.com',
      role: 'ORGANISER',
      department: 'Corporate Events',
    },
    {
      id: participant1Id,
      name: 'Rohan Sharma',
      email: 'participant@xyzevents.com',
      role: 'PARTICIPANT',
      department: 'Engineering',
    },
    {
      id: participant2Id,
      name: 'Sneha Iyer',
      email: 'sneha@xyzevents.com',
      role: 'PARTICIPANT',
      department: 'Product Design',
    },
  ];

  for (const u of users) {
    await db.execute(
      `INSERT INTO users (id, name, email, password_hash, role, department, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [u.id, u.name, u.email, passwordHash, u.role, u.department, now, now]
    );
  }

  const daysFromNow = (days: number, hour: number) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + days);
    d.setUTCHours(hour, 0, 0, 0);
    return d.toISOString();
  };

  const event1Id = crypto.randomUUID();
  const event2Id = crypto.randomUUID();
  const event3Id = crypto.randomUUID();
  const event4Id = crypto.randomUUID();

  const events = [
    {
      id: event1Id,
      title: 'Cloud & DevOps Summit 2027',
      description:
        'Hands-on architecture sessions covering Azure App Service, CI/CD automation with GitHub Actions, and cloud-native observability.',
      category: 'Conference',
      location: 'Bengaluru Convention Hall A',
      start_at: daysFromNow(14, 9),
      end_at: daysFromNow(14, 17),
      capacity: 40,
      status: 'PUBLISHED',
      organiser_id: organiserId,
    },
    {
      id: event2Id,
      title: 'Full-Stack Security & JWT Workshop',
      description:
        'Practical workshop on role-based access control, JWT lifecycle, API rate limiting, and preventing duplicate bookings at scale.',
      category: 'Workshop',
      location: 'Mumbai Tech Hub — Room 302',
      start_at: daysFromNow(21, 10),
      end_at: daysFromNow(21, 15),
      capacity: 15,
      status: 'PUBLISHED',
      organiser_id: organiserId,
    },
    {
      id: event3Id,
      title: 'Executive Leadership Roundtable',
      description:
        'Intimate closed-door roundtable for engineering and product leaders on scaling hybrid event operations.',
      category: 'Seminar',
      location: 'Virtual — Microsoft Teams Live',
      start_at: daysFromNow(7, 11),
      end_at: daysFromNow(7, 13),
      capacity: 2,
      status: 'PUBLISHED',
      organiser_id: adminId,
    },
    {
      id: event4Id,
      title: 'Annual Partner Expo (Draft)',
      description:
        'Upcoming partner showcase currently in planning. Speakers and venue logistics are being finalized.',
      category: 'Expo',
      location: 'Hyderabad HITEX Pavilion',
      start_at: daysFromNow(45, 9),
      end_at: daysFromNow(45, 18),
      capacity: 120,
      status: 'DRAFT',
      organiser_id: organiserId,
    },
  ];

  for (const e of events) {
    await db.execute(
      `INSERT INTO events (id, title, description, category, location, start_at, end_at, capacity, status, organiser_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        e.id,
        e.title,
        e.description,
        e.category,
        e.location,
        e.start_at,
        e.end_at,
        e.capacity,
        e.status,
        e.organiser_id,
        now,
        now,
      ]
    );
  }

  const bookings = [
    {
      id: crypto.randomUUID(),
      booking_code: 'XYZ-1001',
      event_id: event1Id,
      user_id: participant1Id,
      status: 'CONFIRMED',
      notes: 'Vegetarian lunch preference',
    },
    {
      id: crypto.randomUUID(),
      booking_code: 'XYZ-1002',
      event_id: event1Id,
      user_id: participant2Id,
      status: 'CONFIRMED',
      notes: null,
    },
    {
      id: crypto.randomUUID(),
      booking_code: 'XYZ-1003',
      event_id: event3Id,
      user_id: participant2Id,
      status: 'CONFIRMED',
      notes: 'Joining remotely',
    },
  ];

  for (const b of bookings) {
    await db.execute(
      `INSERT INTO bookings (id, booking_code, event_id, user_id, status, notes, booked_at, cancelled_at, checked_in_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL)`,
      [b.id, b.booking_code, b.event_id, b.user_id, b.status, b.notes, now]
    );
  }
}
