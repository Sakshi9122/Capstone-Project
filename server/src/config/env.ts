import 'dotenv/config';
import path from 'node:path';

const isAzureLinux = Boolean(process.env.WEBSITE_INSTANCE_ID && process.platform === 'linux');

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET || 'xyz-events-dev-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  databaseUrl: process.env.DATABASE_URL?.trim() || '',
  sqlitePath:
    process.env.SQLITE_PATH?.trim() ||
    (isAzureLinux
      ? '/home/data/xyz-events.db'
      : path.resolve(__dirname, '../../data/xyz-events.db')),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
};
