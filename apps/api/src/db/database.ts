import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

export type Database = NodePgDatabase<typeof schema>;
export const DB = Symbol('DB');

export function openDatabase(url: string): { db: Database; pool: pg.Pool } {
  // Idle clients are dropped so Neon can scale to zero when the cafe is closed.
  const pool = new pg.Pool({ connectionString: url, max: 10, idleTimeoutMillis: 30_000 });
  // Neon closes idle connections. Without a listener that would crash the process.
  pool.on('error', (error) => console.warn(`Idle database connection closed: ${error.message}`));
  return { db: drizzle(pool, { schema }), pool };
}
