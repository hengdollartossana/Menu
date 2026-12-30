import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { type AdminOrder, formatPhone, orderMoveSchema, type OrderStatus } from '@cafe/shared';
import { desc, sql } from 'drizzle-orm';
import { z } from 'zod';
import { CafeClock } from '../common/cafe-clock.js';
import { valid } from '../common/zod.pipe.js';
import { DB, type Database } from '../db/database.js';
import { orders } from '../db/schema.js';
import { type FullOrder, OrdersService } from '../orders/orders.service.js';
import { AdminGuard } from './auth.js';

const daySchema = z.iso.date().optional();

@Controller('admin/orders')
@UseGuards(AdminGuard)
export class AdminOrdersController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly orders: OrdersService,
    private readonly clock: CafeClock,
  ) {}

  /** All orders of one day at the cafe, today by default. */
  @Get()
  async list(@Query('day', valid(daySchema)) day: string | undefined): Promise<{ day: string; today: string; orders: AdminOrder[] }> {
    const today = this.clock.today();
    const wanted = day ?? today;
    const tz = this.clock.timeZone;
    const rows = await this.db
      .select()
      .from(orders)
      .where(
        sql`${orders.createdAt} >= (${wanted}::date)::timestamp at time zone ${tz}
        and ${orders.createdAt} < (${wanted}::date + 1)::timestamp at time zone ${tz}`,
      )
      .orderBy(desc(orders.createdAt))
      .limit(1000);
    return { day: wanted, today, orders: (await this.orders.withDetails(rows)).map(toAdminOrder) };
  }

  /** The same moves as the Telegram buttons, for when Telegram is down, plus a late cancel. */
  @Post(':id/move')
  @HttpCode(200)
  async move(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(valid(orderMoveSchema)) body: { from: OrderStatus; to: OrderStatus },
  ): Promise<AdminOrder> {
    await this.orders.move(id, body.from, body.to, 'ADMIN', null);
    return toAdminOrder(await this.orders.full({ id }));
  }

  @Post(':id/paid')
  @HttpCode(200)
  async paid(@Param('id', ParseUUIDPipe) id: string): Promise<AdminOrder> {
    await this.orders.markPaid(id, 'ADMIN', null);
    return toAdminOrder(await this.orders.full({ id }));
  }
}

export function toAdminOrder({ order, items, events }: FullOrder): AdminOrder {
  return {
    id: order.id,
    number: order.number,
    status: order.status,
    tableLabel: order.tableLabel,
    customerName: order.customerName,
    phone: formatPhone(order.phone),
    note: order.note,
    telegramName: order.telegramName,
    distanceM: order.distanceM,
    createdAt: order.createdAt.toISOString(),
    totalCents: order.totalCents,
    totalKhr: order.totalKhr,
    inTelegram: order.telegramMessageId !== null,
    paid: order.paidAt ? { at: order.paidAt.toISOString(), actor: order.paidActor ?? 'ADMIN', actorName: order.paidBy } : null,
    items: items.map((i) => ({
      nameEn: i.nameEn,
      quantity: i.quantity,
      sugar: i.sugar,
      includes: i.includes,
      lineCents: i.unitPriceCents * i.quantity,
      discountCents: i.discountCents,
      discount: i.discountType && i.discountValue ? { type: i.discountType, value: i.discountValue } : null,
    })),
    events: events.map((e) => ({ status: e.status, actor: e.actor, actorName: e.actorName, at: e.at.toISOString() })),
  };
}
