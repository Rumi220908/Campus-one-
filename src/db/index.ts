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
}

const isTestEnv =
  process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

export function createDb(): AppDatabase {
  if (global._campusDb) {
    return global._campusDb;
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl && !isTestEnv) {
    if (!global._campusPool) {
      global._campusPool = new Pool({
        connectionString: databaseUrl,
        max: 10,
        connectionTimeoutMillis: 15000,
        ssl:
          databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1')
            ? false
            : { rejectUnauthorized: false },
      });
      global._campusPool.on('error', (err) => {
        console.error('Idle PostgreSQL pool error:', err);
      });
    }
    global._campusDb = drizzleNodePg(global._campusPool, { schema });
    return global._campusDb;
  }

  if (!global._campusPglite) {
    if (isTestEnv) {
      global._campusPglite = new PGlite();
    } else {
      const dataDir = path.resolve(process.cwd(), '.pglite', 'campusone');
      fs.mkdirSync(dataDir, { recursive: true });
      global._campusPglite = new PGlite(dataDir);
    }
  }
  global._campusDb = drizzlePglite(global._campusPglite, { schema });
  return global._campusDb;
}

export const db: AppDatabase = createDb();

export function getDbMode(): 'postgres' | 'pglite' {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  return databaseUrl && !isTestEnv ? 'postgres' : 'pglite';
}

export async function resetTestDatabase(): Promise<void> {
  if (!isTestEnv) {
    throw new Error('resetTestDatabase can only run in test environments');
  }
  global._campusDb = undefined;
  global._campusPglite = undefined;
}
