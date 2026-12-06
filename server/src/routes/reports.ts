import { Router } from 'express';
import type { DbClient } from '../db';
import { createAuthMiddleware, requireRole } from '../middleware/auth';
import { buildCsv } from '../utils/csv';

interface EventReportRow {
  id: string;
  title: string;
  category: string;
  location: string;
  status: string;
  start_at: string;
  capacity: number;
  organiser_name: string;
  confirmed_count: number | string;
  attended_count: number | string;
  cancelled_count: number | string;
}

export function createReportsRouter(db: DbClient): Router {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(db);

  router.use(requireAuth, requireRole('ORGANISER', 'SUPER_ADMIN'));

  async function loadEventReportRows(userId: string, role: string): Promise<EventReportRow[]> {
    const isAdmin = role === 'SUPER_ADMIN';
    const whereClause = isAdmin ? '' : 'WHERE e.organiser_id = ?';
    const params = isAdmin ? [] : [userId];

    return db.query<EventReportRow>(
      `SELECT
         e.id,
         e.title,
         e.category,
         e.location,
         e.status,
         e.start_at,
         e.capacity,
         u.name AS organiser_name,
         (SELECT COUNT(*) FROM bookings b WHERE b.event_id = e.id AND b.status = 'CONFIRMED') AS confirmed_count,
         (SELECT COUNT(*) FROM bookings b WHERE b.event_id = e.id AND b.status = 'ATTENDED') AS attended_count,
         (SELECT COUNT(*) FROM bookings b WHERE b.event_id = e.id AND b.status = 'CANCELLED') AS cancelled_count
       FROM events e
       JOIN users u ON u.id = e.organiser_id
       ${whereClause}
       ORDER BY e.start_at ASC`,
      params
    );
  }

  router.get('/overview', async (req, res, next) => {
    try {
      const isAdmin = req.user!.role === 'SUPER_ADMIN';
      const eventRows = await loadEventReportRows(req.user!.id, req.user!.role);

      let publishedEvents = 0;
      let draftEvents = 0;
      let cancelledEvents = 0;
      let totalCapacity = 0;
      let totalConfirmedBookings = 0;
      let totalAttendedBookings = 0;
      let totalCancelledBookings = 0;

      const categoryMap = new Map<
        string,
        { category: string; eventCount: number; capacity: number; activeBookings: number }
      >();

      const eventsBreakdown = eventRows.map((e) => {
        const confirmedCount = Number(e.confirmed_count);
        const attendedCount = Number(e.attended_count);
        const cancelledCount = Number(e.cancelled_count);
        const activeCount = confirmedCount + attendedCount;
        const seatsRemaining = Math.max(0, e.capacity - activeCount);
        const utilizationPct =
          e.capacity > 0 ? Math.round((activeCount / e.capacity) * 100) : 0;

        if (e.status === 'PUBLISHED') {
          publishedEvents += 1;
          totalCapacity += e.capacity;
        } else if (e.status === 'DRAFT') {
          draftEvents += 1;
        } else if (e.status === 'CANCELLED') {
          cancelledEvents += 1;
        }

        totalConfirmedBookings += confirmedCount;
        totalAttendedBookings += attendedCount;
        totalCancelledBookings += cancelledCount;

        const cat = categoryMap.get(e.category) ?? {
          category: e.category,
          eventCount: 0,
          capacity: 0,
          activeBookings: 0,
        };
        cat.eventCount += 1;
        if (e.status === 'PUBLISHED') {
          cat.capacity += e.capacity;
        }
        cat.activeBookings += activeCount;
        categoryMap.set(e.category, cat);

        return {
          id: e.id,
          title: e.title,
          category: e.category,
          location: e.location,
          status: e.status,
          startAt: e.start_at,
          organiserName: e.organiser_name,
          capacity: e.capacity,
          confirmedCount,
          attendedCount,
          activeCount,
          cancelledCount,
          seatsRemaining,
          utilizationPct,
        };
      });

      const activeTotal = totalConfirmedBookings + totalAttendedBookings;
      const overallUtilizationPct =
        totalCapacity > 0 ? Math.round((activeTotal / totalCapacity) * 100) : 0;

      let totalUsers = 0;
      if (isAdmin) {
        const uRow = await db.queryOne<{ count: number | string }>(
          'SELECT COUNT(*) AS count FROM users'
        );
        totalUsers = Number(uRow?.count ?? 0);
      }

      const recentBookings = await db.query<{
        id: string;
        booking_code: string;
        status: string;
        booked_at: string;
        participant_name: string;
        participant_email: string;
        event_title: string;
      }>(
        `SELECT
           b.id,
           b.booking_code,
           b.status,
           b.booked_at,
           u.name AS participant_name,
           u.email AS participant_email,
           e.title AS event_title
         FROM bookings b
         JOIN users u ON u.id = b.user_id
         JOIN events e ON e.id = b.event_id
         ${isAdmin ? '' : 'WHERE e.organiser_id = ?'}
         ORDER BY b.booked_at DESC
         LIMIT 10`,
        isAdmin ? [] : [req.user!.id]
      );

      res.json({
        summary: {
          totalEvents: eventRows.length,
          publishedEvents,
          draftEvents,
          cancelledEvents,
          totalCapacity,
          totalActiveBookings: activeTotal,
          totalConfirmedBookings,
          totalAttendedBookings,
          totalCancelledBookings,
          overallUtilizationPct,
          totalUsers,
        },
        eventsBreakdown,
        categoryBreakdown: Array.from(categoryMap.values()),
        recentBookings: recentBookings.map((b) => ({
          id: b.id,
          bookingCode: b.booking_code,
          status: b.status,
          bookedAt: b.booked_at,
          participantName: b.participant_name,
          participantEmail: b.participant_email,
          eventTitle: b.event_title,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/export', async (req, res, next) => {
    try {
      const eventRows = await loadEventReportRows(req.user!.id, req.user!.role);

      const csv = buildCsv(
        [
          'Event Title',
          'Category',
          'Location',
          'Status',
          'Start Date (UTC)',
          'Organiser',
          'Capacity',
          'Active Registrations',
          'Confirmed',
          'Attended',
          'Cancelled',
          'Seats Remaining',
          'Utilization %',
        ],
        eventRows.map((e) => {
          const confirmed = Number(e.confirmed_count);
          const attended = Number(e.attended_count);
          const cancelled = Number(e.cancelled_count);
          const active = confirmed + attended;
          const remaining = Math.max(0, e.capacity - active);
          const util = e.capacity > 0 ? Math.round((active / e.capacity) * 100) : 0;
          return [
            e.title,
            e.category,
            e.location,
            e.status,
            e.start_at,
            e.organiser_name,
            e.capacity,
            active,
            confirmed,
            attended,
            cancelled,
            remaining,
            `${util}%`,
          ];
        })
      );

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="xyz-events-report.csv"');
      res.send(csv);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
