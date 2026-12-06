import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import type { DbClient } from '../db';
import { createAuthMiddleware, signAuthToken } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';
import type { UserRow } from '../types';

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
  department: z.string().trim().max(80).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

export function createAuthRouter(db: DbClient): Router {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(db);

  router.post('/register', async (req, res, next) => {
    try {
      const input = registerSchema.parse(req.body);
      const existing = await db.queryOne<{ id: string }>(
        'SELECT id FROM users WHERE email = ?',
        [input.email]
      );
      if (existing) {
        throw new HttpError(409, 'An account with this email already exists.');
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const passwordHash = await bcrypt.hash(input.password, 10);

      await db.execute(
        `INSERT INTO users (id, name, email, password_hash, role, department, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'PARTICIPANT', ?, 1, ?, ?)`,
        [id, input.name, input.email, passwordHash, input.department || null, now, now]
      );

      const user = {
        id,
        name: input.name,
        email: input.email,
        role: 'PARTICIPANT' as const,
        department: input.department || null,
      };

      const token = signAuthToken(user);
      res.status(201).json({ token, user });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const input = loginSchema.parse(req.body);
      const user = await db.queryOne<UserRow>(
        'SELECT id, name, email, password_hash, role, department, is_active FROM users WHERE email = ?',
        [input.email]
      );

      if (!user) {
        throw new HttpError(401, 'Invalid email or password.');
      }

      if (Number(user.is_active) !== 1) {
        throw new HttpError(403, 'Your account has been deactivated. Contact a Super Admin.');
      }

      const validPassword = await bcrypt.compare(input.password, user.password_hash);
      if (!validPassword) {
        throw new HttpError(401, 'Invalid email or password.');
      }

      const authUser = {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        department: user.department,
      };

      const token = signAuthToken(authUser);
      res.json({ token, user: authUser });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}
