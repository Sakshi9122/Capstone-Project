import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import type { DbClient } from '../db';
import type { AuthUser, UserRole, UserRow } from '../types';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

interface JwtPayload {
  sub: string;
  role: UserRole;
  email: string;
}

export function signAuthToken(user: Pick<AuthUser, 'id' | 'role' | 'email'>): string {
  return jwt.sign(
    { sub: user.id, role: user.role, email: user.email },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] }
  );
}

async function resolveUserFromHeader(
  db: DbClient,
  authHeader?: string
): Promise<AuthUser | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return null;
  }
  const decoded = jwt.verify(token, env.jwtSecret) as JwtPayload;
  const user = await db.queryOne<UserRow>(
    'SELECT id, name, email, role, department, is_active FROM users WHERE id = ?',
    [decoded.sub]
  );
  if (!user || Number(user.is_active) !== 1) {
    return null;
  }
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    department: user.department,
  };
}

export function createAuthMiddleware(db: DbClient) {
  const requireAuth = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = await resolveUserFromHeader(db, req.headers.authorization);
      if (!user) {
        res.status(401).json({ error: 'Authentication required. Please log in.' });
        return;
      }
      req.user = user;
      next();
    } catch {
      res.status(401).json({ error: 'Invalid or expired authentication token.' });
    }
  };

  const optionalAuth = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = await resolveUserFromHeader(db, req.headers.authorization);
      if (user) {
        req.user = user;
      }
    } catch {
      // Ignore invalid optional tokens on public endpoints
    }
    next();
  };

  return { requireAuth, optionalAuth };
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access denied. Required role: ${roles.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}
