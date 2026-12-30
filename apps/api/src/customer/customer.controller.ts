import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req } from '@nestjs/common';
import {
  createOrderSchema, type CreateOrderInput, type CartLine, type CustomerIdentity, locationSchema, type LatLng,
  type Menu, type OrderStatus, type OrderView, type Quote, quoteSchema, type ZoneCheck,
} from '@cafe/shared';
import { asc } from 'drizzle-orm';
import type { Request } from 'express';
import { RateLimiter } from '../common/rate-limiter.js';
import { SettingsService } from '../common/settings.service.js';
import { valid } from '../common/zod.pipe.js';
import { CONFIG, type Config } from '../config.js';
import { DB, type Database } from '../db/database.js';
import { categories, products } from '../db/schema.js';
import { type FullOrder, OrdersService } from '../orders/orders.service.js';
import { PricingService } from '../orders/pricing.service.js';
import { StorageService } from '../storage/storage.service.js';
import { CustomerSession } from './customer-session.js';

@Controller()
export class CustomerController {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(CONFIG) private readonly config: Config,
    private readonly settings: SettingsService,
    private readonly orders: OrdersService,
    private readonly pricing: PricingService,
    private readonly storage: StorageService,
    private readonly limiter: RateLimiter,
    private readonly session: CustomerSession,
  ) {}

  @Get('health')
  health() {
    return { ok: true };
  }

  @Get('menu/:tableCode')
  async menu(@Param('tableCode') tableCode: string): Promise<Menu> {
    const [table, settings, cats, items, running, sets] = await Promise.all([
      this.orders.tableByCode(tableCode),
      this.settings.get(),
      this.db.select().from(categories).orderBy(asc(categories.position), asc(categories.createdAt)),
      this.db.select().from(products).orderBy(asc(products.createdAt)),
      this.pricing.runningDiscounts(),
      this.pricing.setContents(),
    ]);
    const used = new Set(items.map((p) => p.categoryId));
    return {
      table: { label: table.label },
      acceptingOrders: settings.acceptingOrders,
      categories: cats.filter((c) => used.has(c.id)).map(({ id, nameEn, nameKm, isSet }) => ({ id, nameEn, nameKm, isSet })),
      products: items.map((p) => {
        const includes = sets.get(p.id) ?? [];
        return {
        id: p.id,
        categoryId: p.categoryId,
        nameEn: p.nameEn,
        nameKm: p.nameKm,
        descriptionEn: p.descriptionEn,
        descriptionKm: p.descriptionKm,
        imageUrl: this.storage.url(p.imageKey),
        // A set sells only while everything in it does.
        available: p.available && includes.every((i) => i.available),
        sugarLevels: p.sugarLevels,
        includes: includes.map(({ nameEn, nameKm, quantity, imageKey }) => ({
          nameEn, nameKm, quantity, imageUrl: this.storage.url(imageKey),
        })),
        ...this.pricing.tag(p, running, settings.khrPerUsd),
        };
      }),
    };
  }

  @Post('zone-check')
  @HttpCode(200)
  async zone(@Body(valid(locationSchema)) location: LatLng, @Req() req: Request): Promise<ZoneCheck> {
    this.limiter.use(`zone:${req.ip}`, 300, 10);
    return this.orders.checkZone(await this.settings.get(), location);
  }

  @Post('quote')
  @HttpCode(200)
  async quote(@Body(valid(quoteSchema)) body: { lines: CartLine[] }): Promise<Quote> {
    const { khrPerUsd } = await this.settings.get();
    return this.pricing.quote(body.lines, khrPerUsd);
  }

  @Get('me')
  me(@Req() req: Request): CustomerIdentity {
    return {
      telegramLogin: Boolean(this.config.TELEGRAM_LOGIN_CLIENT_ID && this.config.TELEGRAM_LOGIN_CLIENT_SECRET),
      telegramName: this.session.read(req)?.name ?? null,
    };
  }

  @Post('orders')
  async create(@Body(valid(createOrderSchema)) input: CreateOrderInput, @Req() req: Request) {
    this.limiter.use(`order:ip:${req.ip}`, 120, 10);
    this.limiter.use(`order:table:${input.tableCode}`, 20, 10);
    const order = await this.orders.create(input, this.session.read(req));
    return { token: order.token, number: order.number };
  }

  @Get('orders/:token')
  async order(@Param('token') token: string): Promise<OrderView> {
    const [full, settings] = await Promise.all([this.orders.full({ token }), this.settings.get()]);
    return toOrderView(full, settings.cafePhone);
  }
}

/** Leaves out the name and phone on purpose, since the link may be shared or left open on a phone. */
function toOrderView({ order, items, events }: FullOrder, cafePhone: string): OrderView {
  const at = (status: OrderStatus) => events.find((e) => e.status === status)?.at.toISOString() ?? null;
  return {
    number: order.number,
    tableLabel: order.tableLabel,
    status: order.status,
    createdAt: order.createdAt.toISOString(),
    expiresAt: order.expiresAt.toISOString(),
    expireMinutes: Math.round((order.expiresAt.getTime() - order.createdAt.getTime()) / 60_000),
    approvedAt: at('APPROVED'),
    cookingAt: at('COOKING'),
    readyAt: at('READY'),
    cafePhone,
    items: items.map((i) => ({
      productId: i.productId ?? '',
      nameEn: i.nameEn,
      nameKm: i.nameKm,
      quantity: i.quantity,
      sugar: i.sugar,
      includes: i.includes,
      unitPriceCents: i.unitPriceCents,
      lineCents: i.unitPriceCents * i.quantity,
      discountCents: i.discountCents,
      discount: i.discountType && i.discountValue ? { type: i.discountType, value: i.discountValue } : null,
    })),
    totalCents: order.totalCents,
    totalKhr: order.totalKhr,
  };
}
