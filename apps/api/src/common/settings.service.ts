import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DB, type Database } from '../db/database.js';
import { settings } from '../db/schema.js';

export type Settings = typeof settings.$inferSelect;

@Injectable()
export class SettingsService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async get(): Promise<Settings> {
    const [row] = await this.db.select().from(settings).where(eq(settings.id, 1));
    if (row) return row;
    await this.db.insert(settings).values({ id: 1 }).onConflictDoNothing();
    return this.get();
  }

  async update(patch: Partial<Omit<Settings, 'id'>>): Promise<Settings> {
    await this.get();
    const [row] = await this.db.update(settings).set(patch).where(eq(settings.id, 1)).returning();
    return row!;
  }
}
