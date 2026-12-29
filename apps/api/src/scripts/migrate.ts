import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { join } from 'node:path';
import { openDatabase } from '../db/database.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');
const { db, pool } = openDatabase(url);
await migrate(db, { migrationsFolder: join(import.meta.dirname, '../../drizzle') });
await pool.end();
console.log('Database is up to date.');
