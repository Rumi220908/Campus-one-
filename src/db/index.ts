import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzleNodePg, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite, PgliteDatabase } from 'drizzle-orm/pglite';
import { Pool } from 'pg';
import * as schema from './schema.ts';

export type AppDatabase = NodePgDatabase<typeof schema> | PgliteDatabase<typeof schema>;

declare global {
  var _campusPool: Pool | undefined;
  var _campusPglite: PGlite | undefined;
  var _campusDb: AppDatabase | undefined;
  var _campusDbMode: 'postgres' | 'pglite' | undefined;
}

const isTestEnv =
  process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

const INVALID_PLACEHOLDER_HOSTS = new Set([
  'base',
  'host',
  'hostname',
  'your-host',
  'db_host',
  'example.com',
  'my_database_url',
]);

export function isValidPostgresUrl(raw?: string): raw is string {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (!/^postgres(ql)?:\/\//i.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.trim().toLowerCase();
    if (!host || INVALID_PLACEHOLDER_HOSTS.has(host)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function createPgliteDb(): AppDatabase {
  if (!global._campusPglite) {
    if (isTestEnv) {
      global._campusPglite = new PGlite();
    } else {
      const dataDir = path.resolve(process.cwd(), '.pglite', 'campusone');
      fs.mkdirSync(dataDir, { recursive: true });
      global._campusPglite = new PGlite(dataDir);
    }
  }
  global._campusDbMode = 'pglite';
  global._campusDb = drizzlePglite(global._campusPglite, { schema });
  return global._campusDb;
}

export function createDb(): AppDatabase {
  if (global._campusDb) {
    return global._campusDb;
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!isTestEnv && isValidPostgresUrl(databaseUrl)) {
    if (!global._campusPool) {
      global._campusPool = new Pool({
        connectionString: databaseUrl,
        max: 10,
        connectionTimeoutMillis: 5000,
        ssl:
          databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1')
            ? false
            : { rejectUnauthorized: false },
      });
      global._campusPool.on('error', (err) => {
        console.error('Idle PostgreSQL pool error:', err);
      });
    }
    global._campusDbMode = 'postgres';
    global._campusDb = drizzleNodePg(global._campusPool, { schema });
    return global._campusDb;
  }

  return createPgliteDb();
}

export async function verifyOrFallbackDatabaseConnection(): Promise<'postgres' | 'pglite'> {
  createDb();
  if (isTestEnv) {
    return 'pglite';
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl && !isValidPostgresUrl(databaseUrl)) {
    console.warn(
      'Configured DATABASE_URL is not a valid PostgreSQL connection URL; using embedded PGlite instead.'
    );
    return global._campusDbMode ?? 'pglite';
  }

  if (global._campusDbMode === 'postgres' && global._campusPool) {
    try {
      await global._campusPool.query('SELECT 1');
      return 'postgres';
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      console.warn(
        `External PostgreSQL unavailable (${reason}); falling back to embedded PGlite.`
      );
      const oldPool = global._campusPool;
      global._campusPool = undefined;
      await oldPool.end().catch(() => {});
      createPgliteDb();
      return 'pglite';
    }
  }

  return global._campusDbMode ?? 'pglite';
}

export const db: AppDatabase = new Proxy({} as AppDatabase, {
  get(_target, prop) {
    const activeDb = createDb();
    const value = Reflect.get(activeDb, prop, activeDb);
    return typeof value === 'function' ? value.bind(activeDb) : value;
  },
});

export function getDbMode(): 'postgres' | 'pglite' {
  if (global._campusDbMode) {
    return global._campusDbMode;
  }
  const databaseUrl = process.env.DATABASE_URL?.trim();
  return !isTestEnv && isValidPostgresUrl(databaseUrl) ? 'postgres' : 'pglite';
}

export async function resetTestDatabase(): Promise<void> {
  if (!isTestEnv) {
    throw new Error('resetTestDatabase can only run in test environments');
  }
  global._campusDb = undefined;
  global._campusPglite = undefined;
  global._campusDbMode = undefined;
}
