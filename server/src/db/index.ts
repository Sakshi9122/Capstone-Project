import fs from 'node:fs';
import path from 'node:path';
import { Pool, type PoolClient } from 'pg';
import { env } from '../config/env';

export type SqlParam = string | number | null | boolean;

export interface DbClient {
  dialect: 'sqlite' | 'postgres';
  query<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | null>;
  execute(sql: string, params?: SqlParam[]): Promise<{ changes: number }>;
  execRaw(sql: string): Promise<void>;
  transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

interface SqliteStatement {
  all(...params: SqlParam[]): unknown[];
  get(...params: SqlParam[]): unknown;
  run(...params: SqlParam[]): { changes: number | bigint };
}

interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close(): void;
}

function toPostgresSql(sql: string): string {
  let idx = 0;
  let inSingleQuote = false;
  let out = '';
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function toSqliteSql(sql: string): string {
  return sql.replace(/\s+FOR\s+UPDATE\b/gi, '');
}

function normalizeSqliteParams(params: SqlParam[]): SqlParam[] {
  return params.map((p) => (typeof p === 'boolean' ? (p ? 1 : 0) : p));
}

function createSqliteDb(sqlitePath: string): DbClient {
  if (sqlitePath !== ':memory:') {
    fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { DatabaseSync } = require('node:sqlite') as {
    DatabaseSync: new (location: string) => SqliteDatabase;
  };

  const db = new DatabaseSync(sqlitePath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  if (sqlitePath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  let txQueue: Promise<unknown> = Promise.resolve();

  const baseClient: DbClient = {
    dialect: 'sqlite',
    async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
      const stmt = db.prepare(toSqliteSql(sql));
      return stmt.all(...normalizeSqliteParams(params)) as T[];
    },
    async queryOne<T = Record<string, unknown>>(
      sql: string,
      params: SqlParam[] = []
    ): Promise<T | null> {
      const stmt = db.prepare(toSqliteSql(sql));
      const row = stmt.get(...normalizeSqliteParams(params));
      return (row as T | undefined) ?? null;
    },
    async execute(sql: string, params: SqlParam[] = []): Promise<{ changes: number }> {
      const stmt = db.prepare(toSqliteSql(sql));
      const info = stmt.run(...normalizeSqliteParams(params));
      return { changes: Number(info.changes) };
    },
    async execRaw(sql: string): Promise<void> {
      db.exec(sql);
    },
    async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      const run = txQueue.then(async () => {
        db.exec('BEGIN IMMEDIATE;');
        try {
          const result = await fn(baseClient);
          db.exec('COMMIT;');
          return result;
        } catch (err) {
          try {
            db.exec('ROLLBACK;');
          } catch {
            // ignore rollback error if already rolled back
          }
          throw err;
        }
      });
      txQueue = run.catch(() => undefined);
      return run;
    },
    async close(): Promise<void> {
      db.close();
    },
  };

  return baseClient;
}

function createPostgresClient(pool: Pool, client?: PoolClient): DbClient {
  const runner = client ?? pool;
  return {
    dialect: 'postgres',
    async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
      const res = await runner.query(toPostgresSql(sql), params);
      return res.rows as T[];
    },
    async queryOne<T = Record<string, unknown>>(
      sql: string,
      params: SqlParam[] = []
    ): Promise<T | null> {
      const res = await runner.query(toPostgresSql(sql), params);
      return (res.rows[0] as T | undefined) ?? null;
    },
    async execute(sql: string, params: SqlParam[] = []): Promise<{ changes: number }> {
      const res = await runner.query(toPostgresSql(sql), params);
      return { changes: res.rowCount ?? 0 };
    },
    async execRaw(sql: string): Promise<void> {
      await runner.query(sql);
    },
    async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      if (client) {
        return fn(this);
      }
      const conn = await pool.connect();
      try {
        await conn.query('BEGIN');
        const txClient = createPostgresClient(pool, conn);
        const result = await fn(txClient);
        await conn.query('COMMIT');
        return result;
      } catch (err) {
        await conn.query('ROLLBACK');
        throw err;
      } finally {
        conn.release();
      }
    },
    async close(): Promise<void> {
      if (!client) {
        await pool.end();
      }
    },
  };
}

export function createDb(overrideSqlitePath?: string): DbClient {
  if (!overrideSqlitePath && env.databaseUrl.startsWith('postgres')) {
    const pool = new Pool({
      connectionString: env.databaseUrl,
    });
    return createPostgresClient(pool);
  }
  return createSqliteDb(overrideSqlitePath ?? env.sqlitePath);
}
