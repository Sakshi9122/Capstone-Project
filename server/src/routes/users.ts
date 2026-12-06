import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db';
import { createAuthMiddleware, requireRole } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';
import type { UserRow } from '../types';

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(8).max(100),
  role: z.enum(['SUPER_ADMIN', 'ORGANISER', 'PARTICIPANT']),
  department: z.string().trim().max(80).optional(),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  role: z.enum(['SUPER_ADMIN', 'ORGANISER', 'PARTICIPANT']).optional(),
  department: z.string().trim().max(80).nullable().optional(),
  isActive: z.boolean().optional(),
});

export function createUsersRouter(db: DbClient): Router {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(db);

  router.use(requireAuth, requireRole('SUPER_ADMIN'));

  router.get('/', async (_req, res, next) => {
    try {
      const rows = await db.query<{
        id: string;
        name: string;
        email: string;
        role: string;
        department: string | null;
        is_active: number;
        created_at: string;
        events_count: number | string;
        bookings_count: number | string;
      }>(
        `SELECT
           u.id,
           u.name,
           u.email,
           u.role,
           u.department,
           u.is_active,
           u.created_at,
           (SELECT COUNT(*) FROM events e WHERE e.organiser_id = u.id) AS events_count,
           (SELECT COUNT(*) FROM bookings b WHERE b.user_id = u.id AND b.status IN ('CONFIRMED', 'ATTENDED')) AS bookings_count
         FROM users u
         ORDER BY u.created_at DESC`
      );

      res.json({
        users: rows.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          department: u.department,
          isActive: Number(u.is_active) === 1,
          createdAt: u.created_at,
          eventsCount: Number(u.events_count),
          bookingsCount: Number(u.bookings_count),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const input = createUserSchema.parse(req.body);
      const existing = await db.queryOne<{ id: string }>(
        'SELECT id FROM users WHERE email = ?',
        [input.email]
      );
      if (existing) {
        throw new HttpError(409, 'A user with this email already exists.');
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const passwordHash = await bcrypt.hash(input.password, 10);

      await db.execute(
        `INSERT INTO users (id, name, email, password_hash, role, department, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          id,
          input.name,
          input.email,
          passwordHash,
          input.role,
          input.department || null,
          now,
          now,
        ]
      );

      res.status(201).json({
        user: {
          id,
          name: input.name,
          email: input.email,
          role: input.role,
          department: input.department || null,
          isActive: true,
          createdAt: now,
          eventsCount: 0,
          bookingsCount: 0,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const input = updateUserSchema.parse(req.body);
      const targetId = String(req.params.id);

      const target = await db.queryOne<UserRow>(
        'SELECT id, name, email, role, department, is_active, created_at FROM users WHERE id = ?',
        [targetId]
      );
      if (!target) {
        throw new HttpError(404, 'User not found.');
      }

      if (targetId === req.user!.id) {
        if (input.isActive === false) {
          throw new HttpError(400, 'You cannot deactivate your own Super Admin account.');
        }
        if (input.role && input.role !== 'SUPER_ADMIN') {
          throw new HttpError(400, 'You cannot downgrade your own Super Admin role.');
        }
      }

      const nextName = input.name ?? target.name;
      const nextRole = input.role ?? target.role;
      const nextDept =
        input.department !== undefined ? input.department : target.department;
      const nextActive =
        input.isActive !== undefined ? (input.isActive ? 1 : 0) : Number(target.is_active);
      const now = new Date().toISOString();

      await db.execute(
        `UPDATE users SET name = ?, role = ?, department = ?, is_active = ?, updated_at = ? WHERE id = ?`,
        [nextName, nextRole, nextDept, nextActive, now, targetId]
      );

      res.json({
        user: {
          id: target.id,
          name: nextName,
          email: target.email,
          role: nextRole,
          department: nextDept,
          isActive: nextActive === 1,
          createdAt: target.created_at,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
