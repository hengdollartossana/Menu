import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import {
  type AdminSettings, type AdminTable, type AdminTelegram, type SettingsInput, settingsSchema, type StaffInput, staffSchema,
  tableSchema, OPEN_STATUSES,
} from '@cafe/shared';
import { and, asc, count, eq, inArray, isNotNull, min, sql } from 'drizzle-orm';
import { randomToken } from '../common/crypto.js';
import { AppError } from '../common/errors.js';
import { type Settings, SettingsService } from '../common/settings.service.js';
import { valid } from '../common/zod.pipe.js';
import { DB, type Database } from '../db/database.js';
import { cafeTables, orders, staff } from '../db/schema.js';
import { TelegramService } from '../telegram/telegram.service.js';
import { AdminGuard } from './auth.js';

const newCode = () => randomToken(9);

@Controller('admin')
@UseGuards(AdminGuard)
export class CafeController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly settings: SettingsService,
    private readonly telegram: TelegramService,
  ) {}

  @Get('settings')
  async getSettings(): Promise<AdminSettings> {
    return toAdminSettings(await this.settings.get());
  }

  @Put('settings')
  async saveSettings(@Body(valid(settingsSchema)) body: SettingsInput): Promise<AdminSettings> {
    return toAdminSettings(await this.settings.update(body));
  }

  // Tables

  @Get('tables')
  async listTables(): Promise<AdminTable[]> {
    const [rows, open] = await Promise.all([
      this.db.select().from(cafeTables).orderBy(asc(cafeTables.createdAt)),
      this.db
        .select({
          tableId: orders.tableId,
          orders: count(),
          since: min(orders.createdAt),
          unpaidCents: sql<number>`coalesce(sum(${orders.totalCents}) filter (where ${orders.paidAt} is null), 0)::int`,
          unpaidKhr: sql<number>`coalesce(sum(${orders.totalKhr}) filter (where ${orders.paidAt} is null), 0)::int`,
        })
        .from(orders)
        .where(and(isNotNull(orders.tableId), inArray(orders.status, [...OPEN_STATUSES]), sql`not (${orders.status} = 'PENDING' and ${orders.expiresAt} <= now())`))
        .groupBy(orders.tableId),
    ]);
    const busy = new Map(open.map((o) => [o.tableId, o]));
    return rows
      .map(({ id, label, code }): AdminTable => {
        const b = busy.get(id);
        return {
          id, label, code,
          busy: b ? { orders: b.orders, since: b.since!.toISOString(), unpaidCents: b.unpaidCents, unpaidKhr: b.unpaidKhr } : null,
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }));
  }

  @Post('tables')
  async addTable(@Body(valid(tableSchema)) body: { label: string }): Promise<AdminTable> {
    const [row] = await this.db
      .insert(cafeTables)
      .values({ label: body.label, code: newCode() })
      .onConflictDoNothing({ target: cafeTables.label })
      .returning();
    if (!row) throw new AppError('IN_USE', `There is already a table ${body.label}.`);
    return { id: row.id, label: row.label, code: row.code, busy: null };
  }

  @Post('tables/:id/new-code')
  async replaceCode(@Param('id', ParseUUIDPipe) id: string): Promise<AdminTable> {
    const [row] = await this.db.update(cafeTables).set({ code: newCode() }).where(eq(cafeTables.id, id)).returning();
    if (!row) throw new AppError('NOT_FOUND', 'It may have been deleted already.');
    return { id: row.id, label: row.label, code: row.code, busy: null };
  }

  @Delete('tables/:id')
  async deleteTable(@Param('id', ParseUUIDPipe) id: string) {
    await this.db.delete(cafeTables).where(eq(cafeTables.id, id));
    return { ok: true };
  }

  // Telegram

  @Get('telegram')
  getTelegram(): Promise<AdminTelegram> {
    return this.telegram.overview();
  }

  @Post('telegram/connect-code')
  connectCode() {
    return this.telegram.newConnectCode();
  }

  @Post('telegram/test')
  @HttpCode(200)
  async test() {
    await this.telegram.sendTest();
    return { ok: true };
  }

  @Post('telegram/staff')
  async addStaff(@Body(valid(staffSchema)) body: StaffInput) {
    const [row] = await this.db
      .insert(staff)
      .values({ ...body, approved: true })
      .onConflictDoUpdate({ target: staff.telegramUserId, set: { name: body.name, approved: true } })
      .returning({ id: staff.id });
    return row;
  }

  @Delete('telegram/staff/:id')
  async removeStaff(@Param('id', ParseUUIDPipe) id: string) {
    await this.db.delete(staff).where(eq(staff.id, id));
    return { ok: true };
  }
}

function toAdminSettings(s: Settings): AdminSettings {
  const { latitude, longitude, radiusM, khrPerUsd, expireMinutes, acceptingOrders, cafePhone } = s;
  return { latitude, longitude, radiusM, khrPerUsd, expireMinutes, acceptingOrders, cafePhone };
}
