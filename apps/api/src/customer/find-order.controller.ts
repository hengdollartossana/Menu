import { Body, Controller, HttpCode, Inject, Post, Req } from '@nestjs/common';
import { findOrderSchema, normalizePhone } from '@cafe/shared';
import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Request } from 'express';
import { AppError } from '../common/errors.js';
import { RateLimiter } from '../common/rate-limiter.js';
import { valid } from '../common/zod.pipe.js';
import { DB, type Database } from '../db/database.js';
import { orders } from '../db/schema.js';
import { OrdersService } from '../orders/orders.service.js';

/**
 * "Find my order", for a customer whose browser forgot the order link.
 * Scanning the table's QR code is not enough: the phone number on the order has to match too.
 *
 * To remove the feature, delete this file and its line in app.module.ts, and in the web app
 * delete app/t/[code]/find and the FindOrderLink component.
 */
@Controller('find-order')
export class FindOrderController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly orders: OrdersService,
    private readonly limiter: RateLimiter,
  ) {}

  @Post()
  @HttpCode(200)
  async find(@Body(valid(findOrderSchema)) body: { tableCode: string; phone: string }, @Req() req: Request) {
    // The table limit is the one that stops somebody from guessing phone numbers.
    this.limiter.use(`find:ip:${req.ip}`, 60, 10);
    this.limiter.use(`find:table:${body.tableCode}`, 8, 10);
    const table = await this.orders.tableByCode(body.tableCode);
    const [order] = await this.db
      .select({ token: orders.token, number: orders.number })
      .from(orders)
      .where(
        and(
          eq(orders.tableId, table.id),
          eq(orders.phone, normalizePhone(body.phone)!),
          inArray(orders.status, ['PENDING', 'APPROVED', 'COOKING', 'READY']),
        ),
      )
      .orderBy(desc(orders.createdAt))
      .limit(1);
    if (!order) throw new AppError('NOT_FOUND', 'No open order for that table and phone number.');
    return order;
  }
}
