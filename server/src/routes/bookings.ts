import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db';
import { createAuthMiddleware, requireRole } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';
import type { BookingRow, EventRow } from '../types';

const createBookingSchema = z.object({
  eventId: z.string().min(1, 'eventId is required'),
  notes: z.string().trim().max(300).optional(),
});

function generateBookingCode(): string {
  const code = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `XYZ-${code}`;
}

export function createBookingsRouter(db: DbClient): Router {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get('/my', async (req, res, next) => {
    try {
      const rows = await db.query<{
        id: string;
        booking_code: string;
        event_id: string;
        status: string;
        notes: string | null;
        booked_at: string;
        cancelled_at: string | null;
        checked_in_at: string | null;
        event_title: string;
        event_category: string;
        event_location: string;
        event_start_at: string;
        event_end_at: string;
        event_status: string;
        event_capacity: number;
      }>(
        `SELECT
           b.id,
           b.booking_code,
           b.event_id,
           b.status,
           b.notes,
           b.booked_at,
           b.cancelled_at,
           b.checked_in_at,
           e.title AS event_title,
           e.category AS event_category,
           e.location AS event_location,
           e.start_at AS event_start_at,
           e.end_at AS event_end_at,
           e.status AS event_status,
           e.capacity AS event_capacity
         FROM bookings b
         JOIN events e ON e.id = b.event_id
         WHERE b.user_id = ?
         ORDER BY b.booked_at DESC`,
        [req.user!.id]
      );

      res.json({
        bookings: rows.map((r) => ({
          id: r.id,
          bookingCode: r.booking_code,
          eventId: r.event_id,
          status: r.status,
          notes: r.notes,
          bookedAt: r.booked_at,
          cancelledAt: r.cancelled_at,
          checkedInAt: r.checked_in_at,
          event: {
            id: r.event_id,
            title: r.event_title,
            category: r.event_category,
            location: r.event_location,
            startAt: r.event_start_at,
            endAt: r.event_end_at,
            status: r.event_status,
            capacity: r.event_capacity,
          },
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const input = createBookingSchema.parse(req.body);
      const userId = req.user!.id;

      const created = await db.transaction(async (tx) => {
        const event = await tx.queryOne<EventRow>(
          'SELECT id, title, category, location, start_at, end_at, capacity, status FROM events WHERE id = ? FOR UPDATE',
          [input.eventId]
        );
        if (!event) {
          throw new HttpError(404, 'Event not found.');
        }

        if (event.status !== 'PUBLISHED') {
          throw new HttpError(400, 'This event is not open for registration.');
        }

        const existingBooking = await tx.queryOne<{ id: string }>(
          `SELECT id FROM bookings
           WHERE event_id = ? AND user_id = ? AND status IN ('CONFIRMED', 'ATTENDED')`,
          [input.eventId, userId]
        );
        if (existingBooking) {
          throw new HttpError(
            409,
            'You are already registered for this event. Duplicate registrations are not allowed.'
          );
        }

        const countRow = await tx.queryOne<{ count: number | string }>(
          `SELECT COUNT(*) AS count FROM bookings
           WHERE event_id = ? AND status IN ('CONFIRMED', 'ATTENDED')`,
          [input.eventId]
        );
        const bookedCount = Number(countRow?.count ?? 0);

        if (bookedCount >= event.capacity) {
          throw new HttpError(409, 'Event is at full capacity. No seats remaining.');
        }

        const bookingId = crypto.randomUUID();
        const bookingCode = generateBookingCode();
        const now = new Date().toISOString();

        await tx.execute(
          `INSERT INTO bookings (id, booking_code, event_id, user_id, status, notes, booked_at, cancelled_at, checked_in_at)
           VALUES (?, ?, ?, ?, 'CONFIRMED', ?, ?, NULL, NULL)`,
          [bookingId, bookingCode, input.eventId, userId, input.notes || null, now]
        );

        return {
          id: bookingId,
          bookingCode,
          eventId: event.id,
          status: 'CONFIRMED' as const,
          notes: input.notes || null,
          bookedAt: now,
          cancelledAt: null,
          checkedInAt: null,
          event: {
            id: event.id,
            title: event.title,
            category: event.category,
            location: event.location,
            startAt: event.start_at,
            endAt: event.end_at,
            status: event.status,
            capacity: event.capacity,
          },
        };
      });

      res.status(201).json({ booking: created });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/cancel', async (req, res, next) => {
    try {
      const bookingId = String(req.params.id);

      const updated = await db.transaction(async (tx) => {
        const booking = await tx.queryOne<BookingRow & { organiser_id: string }>(
          `SELECT b.*, e.organiser_id
           FROM bookings b
           JOIN events e ON e.id = b.event_id
           WHERE b.id = ? FOR UPDATE`,
          [bookingId]
        );

        if (!booking) {
          throw new HttpError(404, 'Booking not found.');
        }

        const isOwner = booking.user_id === req.user!.id;
        const isSuperAdmin = req.user!.role === 'SUPER_ADMIN';
        const isEventOrganiser =
          req.user!.role === 'ORGANISER' && booking.organiser_id === req.user!.id;

        if (!isOwner && !isSuperAdmin && !isEventOrganiser) {
          throw new HttpError(403, 'You do not have permission to cancel this booking.');
        }

        if (booking.status === 'CANCELLED') {
          throw new HttpError(400, 'This booking is already cancelled.');
        }

        if (booking.status === 'ATTENDED') {
          throw new HttpError(400, 'Cannot cancel a booking that has already been checked in.');
        }

        const now = new Date().toISOString();
        await tx.execute(
          `UPDATE bookings SET status = 'CANCELLED', cancelled_at = ? WHERE id = ?`,
          [now, bookingId]
        );

        return {
          id: booking.id,
          bookingCode: booking.booking_code,
          status: 'CANCELLED' as const,
          cancelledAt: now,
        };
      });

      res.json({ booking: updated });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/:id/checkin',
    requireRole('ORGANISER', 'SUPER_ADMIN'),
    async (req, res, next) => {
      try {
        const bookingId = String(req.params.id);
        const booking = await db.queryOne<BookingRow & { organiser_id: string }>(
          `SELECT b.*, e.organiser_id
           FROM bookings b
           JOIN events e ON e.id = b.event_id
           WHERE b.id = ?`,
          [bookingId]
        );

        if (!booking) {
          throw new HttpError(404, 'Booking not found.');
        }

        if (req.user!.role !== 'SUPER_ADMIN' && booking.organiser_id !== req.user!.id) {
          throw new HttpError(403, 'You do not have permission to check in participants for this event.');
        }

        if (booking.status === 'CANCELLED') {
          throw new HttpError(400, 'Cannot check in a cancelled booking.');
        }

        if (booking.status === 'ATTENDED') {
          res.json({
            booking: {
              id: booking.id,
              bookingCode: booking.booking_code,
              status: booking.status,
              checkedInAt: booking.checked_in_at,
            },
          });
          return;
        }

        const now = new Date().toISOString();
        await db.execute(
          `UPDATE bookings SET status = 'ATTENDED', checked_in_at = ? WHERE id = ?`,
          [now, bookingId]
        );

        res.json({
          booking: {
            id: booking.id,
            bookingCode: booking.booking_code,
            status: 'ATTENDED',
            checkedInAt: now,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
