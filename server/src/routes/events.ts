import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db';
import { createAuthMiddleware, requireRole } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';
import type { EventRow, EventStatus } from '../types';
import { buildCsv } from '../utils/csv';

const createEventSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(140),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(2000),
  category: z.string().trim().min(2).max(60),
  location: z.string().trim().min(2).max(160),
  startAt: z.string().datetime({ message: 'Valid ISO startAt datetime is required' }),
  endAt: z.string().datetime({ message: 'Valid ISO endAt datetime is required' }),
  capacity: z.coerce.number().int().min(1, 'Capacity must be at least 1').max(100000),
  status: z.enum(['DRAFT', 'PUBLISHED']).optional(),
});

const updateEventSchema = z.object({
  title: z.string().trim().min(3).max(140).optional(),
  description: z.string().trim().min(10).max(2000).optional(),
  category: z.string().trim().min(2).max(60).optional(),
  location: z.string().trim().min(2).max(160).optional(),
  startAt: z.string().datetime().optional(),
  endAt: z.string().datetime().optional(),
  capacity: z.coerce.number().int().min(1).max(100000).optional(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'CANCELLED']).optional(),
});

interface EventListRow extends EventRow {
  organiser_name: string;
  organiser_email: string;
  booked_count: number | string;
}

function mapEvent(row: EventListRow, myBookingMap?: Map<string, { id: string; bookingCode: string; status: string }>) {
  const bookedCount = Number(row.booked_count);
  const seatsRemaining = Math.max(0, row.capacity - bookedCount);
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    location: row.location,
    startAt: row.start_at,
    endAt: row.end_at,
    capacity: row.capacity,
    status: row.status,
    organiserId: row.organiser_id,
    organiserName: row.organiser_name,
    organiserEmail: row.organiser_email,
    bookedCount,
    seatsRemaining,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    myBooking: myBookingMap?.get(row.id) ?? null,
  };
}

export function createEventsRouter(db: DbClient): Router {
  const router = Router();
  const { requireAuth, optionalAuth } = createAuthMiddleware(db);

  function assertEventManagementAccess(
    user: { id: string; role: string },
    event: { organiser_id: string }
  ): void {
    if (user.role === 'SUPER_ADMIN') {
      return;
    }
    if (user.role === 'ORGANISER' && event.organiser_id === user.id) {
      return;
    }
    throw new HttpError(403, 'You do not have permission to manage this event.');
  }

  router.get('/', optionalAuth, async (req, res, next) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
      const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
      const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      const scope = typeof req.query.scope === 'string' ? req.query.scope.trim() : 'browse';

      const conditions: string[] = [];
      const params: Array<string | number> = [];

      if (scope === 'manage' && req.user) {
        if (req.user.role === 'ORGANISER') {
          conditions.push('e.organiser_id = ?');
          params.push(req.user.id);
        } else if (req.user.role === 'PARTICIPANT') {
          conditions.push("e.status = 'PUBLISHED'");
        }
      } else {
        conditions.push("e.status = 'PUBLISHED'");
      }

      if (statusFilter && ['DRAFT', 'PUBLISHED', 'CANCELLED'].includes(statusFilter)) {
        conditions.push('e.status = ?');
        params.push(statusFilter);
      }

      if (category && category !== 'ALL') {
        conditions.push('e.category = ?');
        params.push(category);
      }

      if (search) {
        conditions.push('(LOWER(e.title) LIKE ? OR LOWER(e.description) LIKE ? OR LOWER(e.location) LIKE ?)');
        const like = `%${search}%`;
        params.push(like, like, like);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const rows = await db.query<EventListRow>(
        `SELECT
           e.*,
           u.name AS organiser_name,
           u.email AS organiser_email,
           (SELECT COUNT(*) FROM bookings b WHERE b.event_id = e.id AND b.status IN ('CONFIRMED', 'ATTENDED')) AS booked_count
         FROM events e
         JOIN users u ON u.id = e.organiser_id
         ${whereClause}
         ORDER BY e.start_at ASC`,
        params
      );

      const myBookingMap = new Map<string, { id: string; bookingCode: string; status: string }>();
      if (req.user) {
        const myBookings = await db.query<{ id: string; event_id: string; booking_code: string; status: string }>(
          `SELECT id, event_id, booking_code, status
           FROM bookings
           WHERE user_id = ? AND status IN ('CONFIRMED', 'ATTENDED')`,
          [req.user.id]
        );
        for (const b of myBookings) {
          myBookingMap.set(b.event_id, {
            id: b.id,
            bookingCode: b.booking_code,
            status: b.status,
          });
        }
      }

      res.json({
        events: rows.map((r) => mapEvent(r, myBookingMap)),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', optionalAuth, async (req, res, next) => {
    try {
      const eventId = String(req.params.id);
      const row = await db.queryOne<EventListRow>(
        `SELECT
           e.*,
           u.name AS organiser_name,
           u.email AS organiser_email,
           (SELECT COUNT(*) FROM bookings b WHERE b.event_id = e.id AND b.status IN ('CONFIRMED', 'ATTENDED')) AS booked_count
         FROM events e
         JOIN users u ON u.id = e.organiser_id
         WHERE e.id = ?`,
        [eventId]
      );

      if (!row) {
        throw new HttpError(404, 'Event not found.');
      }

      if (row.status !== 'PUBLISHED') {
        if (
          !req.user ||
          (req.user.role !== 'SUPER_ADMIN' &&
            !(req.user.role === 'ORGANISER' && req.user.id === row.organiser_id))
        ) {
          throw new HttpError(404, 'Event not found.');
        }
      }

      const myBookingMap = new Map<string, { id: string; bookingCode: string; status: string }>();
      if (req.user) {
        const myBooking = await db.queryOne<{ id: string; event_id: string; booking_code: string; status: string }>(
          `SELECT id, event_id, booking_code, status
           FROM bookings
           WHERE user_id = ? AND event_id = ? AND status IN ('CONFIRMED', 'ATTENDED')`,
          [req.user.id, eventId]
        );
        if (myBooking) {
          myBookingMap.set(myBooking.event_id, {
            id: myBooking.id,
            bookingCode: myBooking.booking_code,
            status: myBooking.status,
          });
        }
      }

      res.json({ event: mapEvent(row, myBookingMap) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireAuth, requireRole('ORGANISER', 'SUPER_ADMIN'), async (req, res, next) => {
    try {
      const input = createEventSchema.parse(req.body);
      if (new Date(input.endAt).getTime() <= new Date(input.startAt).getTime()) {
        throw new HttpError(400, 'Event end time must be after start time.');
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const status: EventStatus = input.status ?? 'DRAFT';

      await db.execute(
        `INSERT INTO events (id, title, description, category, location, start_at, end_at, capacity, status, organiser_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          input.title,
          input.description,
          input.category,
          input.location,
          input.startAt,
          input.endAt,
          input.capacity,
          status,
          req.user!.id,
          now,
          now,
        ]
      );

      const created = await db.queryOne<EventListRow>(
        `SELECT e.*, u.name AS organiser_name, u.email AS organiser_email, 0 AS booked_count
         FROM events e JOIN users u ON u.id = e.organiser_id WHERE e.id = ?`,
        [id]
      );

      res.status(201).json({ event: mapEvent(created!) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', requireAuth, requireRole('ORGANISER', 'SUPER_ADMIN'), async (req, res, next) => {
    try {
      const input = updateEventSchema.parse(req.body);
      const eventId = String(req.params.id);

      const updated = await db.transaction(async (tx) => {
        const existing = await tx.queryOne<EventRow>(
          'SELECT * FROM events WHERE id = ? FOR UPDATE',
          [eventId]
        );
        if (!existing) {
          throw new HttpError(404, 'Event not found.');
        }
        assertEventManagementAccess(req.user!, existing);

        const nextStart = input.startAt ?? existing.start_at;
        const nextEnd = input.endAt ?? existing.end_at;
        if (new Date(nextEnd).getTime() <= new Date(nextStart).getTime()) {
          throw new HttpError(400, 'Event end time must be after start time.');
        }

        const countRow = await tx.queryOne<{ count: number | string }>(
          `SELECT COUNT(*) AS count FROM bookings WHERE event_id = ? AND status IN ('CONFIRMED', 'ATTENDED')`,
          [eventId]
        );
        const bookedCount = Number(countRow?.count ?? 0);
        const nextCapacity = input.capacity ?? existing.capacity;

        if (nextCapacity < bookedCount) {
          throw new HttpError(
            409,
            `Cannot reduce capacity to ${nextCapacity} because ${bookedCount} active registration(s) already exist.`
          );
        }

        const now = new Date().toISOString();
        const nextStatus = input.status ?? existing.status;

        await tx.execute(
          `UPDATE events
           SET title = ?, description = ?, category = ?, location = ?, start_at = ?, end_at = ?, capacity = ?, status = ?, updated_at = ?
           WHERE id = ?`,
          [
            input.title ?? existing.title,
            input.description ?? existing.description,
            input.category ?? existing.category,
            input.location ?? existing.location,
            nextStart,
            nextEnd,
            nextCapacity,
            nextStatus,
            now,
            eventId,
          ]
        );

        if (nextStatus === 'CANCELLED' && existing.status !== 'CANCELLED') {
          await tx.execute(
            `UPDATE bookings SET status = 'CANCELLED', cancelled_at = ? WHERE event_id = ? AND status = 'CONFIRMED'`,
            [now, eventId]
          );
        }

        return tx.queryOne<EventListRow>(
          `SELECT
             e.*,
             u.name AS organiser_name,
             u.email AS organiser_email,
             (SELECT COUNT(*) FROM bookings b WHERE b.event_id = e.id AND b.status IN ('CONFIRMED', 'ATTENDED')) AS booked_count
           FROM events e
           JOIN users u ON u.id = e.organiser_id
           WHERE e.id = ?`,
          [eventId]
        );
      });

      res.json({ event: mapEvent(updated!) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/publish', requireAuth, requireRole('ORGANISER', 'SUPER_ADMIN'), async (req, res, next) => {
    try {
      const eventId = String(req.params.id);
      const existing = await db.queryOne<EventRow>('SELECT * FROM events WHERE id = ?', [eventId]);
      if (!existing) {
        throw new HttpError(404, 'Event not found.');
      }
      assertEventManagementAccess(req.user!, existing);

      const now = new Date().toISOString();
      await db.execute("UPDATE events SET status = 'PUBLISHED', updated_at = ? WHERE id = ?", [
        now,
        eventId,
      ]);

      const updated = await db.queryOne<EventListRow>(
        `SELECT e.*, u.name AS organiser_name, u.email AS organiser_email,
          (SELECT COUNT(*) FROM bookings b WHERE b.event_id = e.id AND b.status IN ('CONFIRMED', 'ATTENDED')) AS booked_count
         FROM events e JOIN users u ON u.id = e.organiser_id WHERE e.id = ?`,
        [eventId]
      );
      res.json({ event: mapEvent(updated!) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/cancel', requireAuth, requireRole('ORGANISER', 'SUPER_ADMIN'), async (req, res, next) => {
    try {
      const eventId = String(req.params.id);
      const updated = await db.transaction(async (tx) => {
        const existing = await tx.queryOne<EventRow>(
          'SELECT * FROM events WHERE id = ? FOR UPDATE',
          [eventId]
        );
        if (!existing) {
          throw new HttpError(404, 'Event not found.');
        }
        assertEventManagementAccess(req.user!, existing);

        const now = new Date().toISOString();
        await tx.execute("UPDATE events SET status = 'CANCELLED', updated_at = ? WHERE id = ?", [
          now,
          eventId,
        ]);
        await tx.execute(
          `UPDATE bookings SET status = 'CANCELLED', cancelled_at = ? WHERE event_id = ? AND status = 'CONFIRMED'`,
          [now, eventId]
        );

        return tx.queryOne<EventListRow>(
          `SELECT e.*, u.name AS organiser_name, u.email AS organiser_email,
            (SELECT COUNT(*) FROM bookings b WHERE b.event_id = e.id AND b.status IN ('CONFIRMED', 'ATTENDED')) AS booked_count
           FROM events e JOIN users u ON u.id = e.organiser_id WHERE e.id = ?`,
          [eventId]
        );
      });

      res.json({ event: mapEvent(updated!) });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', requireAuth, requireRole('ORGANISER', 'SUPER_ADMIN'), async (req, res, next) => {
    try {
      const eventId = String(req.params.id);
      const existing = await db.queryOne<EventRow>('SELECT * FROM events WHERE id = ?', [eventId]);
      if (!existing) {
        throw new HttpError(404, 'Event not found.');
      }
      assertEventManagementAccess(req.user!, existing);

      const activeBookings = await db.queryOne<{ count: number | string }>(
        `SELECT COUNT(*) AS count FROM bookings WHERE event_id = ? AND status IN ('CONFIRMED', 'ATTENDED')`,
        [eventId]
      );
      if (Number(activeBookings?.count ?? 0) > 0) {
        throw new HttpError(
          409,
          'Cannot delete an event with active registrations. Cancel the event instead.'
        );
      }

      await db.execute('DELETE FROM events WHERE id = ?', [eventId]);
      res.json({ deleted: true, id: eventId });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/bookings', requireAuth, requireRole('ORGANISER', 'SUPER_ADMIN'), async (req, res, next) => {
    try {
      const eventId = String(req.params.id);
      const existing = await db.queryOne<EventRow>('SELECT * FROM events WHERE id = ?', [eventId]);
      if (!existing) {
        throw new HttpError(404, 'Event not found.');
      }
      assertEventManagementAccess(req.user!, existing);

      const rows = await db.query<{
        id: string;
        booking_code: string;
        status: string;
        notes: string | null;
        booked_at: string;
        cancelled_at: string | null;
        checked_in_at: string | null;
        user_id: string;
        participant_name: string;
        participant_email: string;
        participant_department: string | null;
      }>(
        `SELECT
           b.id,
           b.booking_code,
           b.status,
           b.notes,
           b.booked_at,
           b.cancelled_at,
           b.checked_in_at,
           u.id AS user_id,
           u.name AS participant_name,
           u.email AS participant_email,
           u.department AS participant_department
         FROM bookings b
         JOIN users u ON u.id = b.user_id
         WHERE b.event_id = ?
         ORDER BY b.booked_at DESC`,
        [eventId]
      );

      res.json({
        bookings: rows.map((r) => ({
          id: r.id,
          bookingCode: r.booking_code,
          status: r.status,
          notes: r.notes,
          bookedAt: r.booked_at,
          cancelledAt: r.cancelled_at,
          checkedInAt: r.checked_in_at,
          userId: r.user_id,
          participantName: r.participant_name,
          participantEmail: r.participant_email,
          participantDepartment: r.participant_department,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/bookings/export', requireAuth, requireRole('ORGANISER', 'SUPER_ADMIN'), async (req, res, next) => {
    try {
      const eventId = String(req.params.id);
      const existing = await db.queryOne<EventRow>('SELECT * FROM events WHERE id = ?', [eventId]);
      if (!existing) {
        throw new HttpError(404, 'Event not found.');
      }
      assertEventManagementAccess(req.user!, existing);

      const rows = await db.query<{
        booking_code: string;
        participant_name: string;
        participant_email: string;
        participant_department: string | null;
        status: string;
        notes: string | null;
        booked_at: string;
        checked_in_at: string | null;
        cancelled_at: string | null;
      }>(
        `SELECT
           b.booking_code,
           u.name AS participant_name,
           u.email AS participant_email,
           u.department AS participant_department,
           b.status,
           b.notes,
           b.booked_at,
           b.checked_in_at,
           b.cancelled_at
         FROM bookings b
         JOIN users u ON u.id = b.user_id
         WHERE b.event_id = ?
         ORDER BY b.booked_at ASC`,
        [eventId]
      );

      const csv = buildCsv(
        [
          'Booking Code',
          'Participant Name',
          'Email',
          'Department',
          'Status',
          'Notes',
          'Booked At',
          'Checked In At',
          'Cancelled At',
        ],
        rows.map((r) => [
          r.booking_code,
          r.participant_name,
          r.participant_email,
          r.participant_department,
          r.status,
          r.notes,
          r.booked_at,
          r.checked_in_at,
          r.cancelled_at,
        ])
      );

      const slug = existing.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${slug}-participants.csv"`);
      res.send(csv);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
