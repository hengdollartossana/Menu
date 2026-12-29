import { createInterface } from 'node:readline/promises';
import { hashPassword } from '../common/crypto.js';
import { openDatabase } from '../db/database.js';
import { admins } from '../db/schema.js';

const email = process.argv[2]?.toLowerCase();
if (!email?.includes('@')) throw new Error('Usage: pnpm admin:create you@example.com');
let password = process.env.ADMIN_PASSWORD;
if (!password) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  password = await prompt.question('Password (at least 10 characters, shown while you type): ');
  prompt.close();
}
if (password.length < 10) throw new Error('Use at least 10 characters.');

const { db, pool } = openDatabase(process.env.DATABASE_URL!);
const passwordHash = await hashPassword(password);
await db.insert(admins).values({ email, passwordHash }).onConflictDoUpdate({ target: admins.email, set: { passwordHash } });
await pool.end();
console.log(`${email} can sign in at /admin.`);
