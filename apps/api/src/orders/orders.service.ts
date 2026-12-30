import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import {
  type Actor, type CreateOrderInput, distanceMeters, formatDistance, nextStatuses, normalizePhone, type OrderStatus, PAYABLE_STATUSES,
} from '@cafe/shared';
import { and, asc, count, desc, eq, gt, inArray, isNull, lte, sql } from 'drizzle-orm';
import { randomToken } from '../common/crypto.js';
import { AppError } from '../common/errors.js';
import { type Settings, SettingsService } from '../common/settings.service.js';
import { DB, type Database } from '../db/database.js';
import { cafeTables, orderEvents, orderItems, orders } from '../db/schema.js';
import { PricingService } from './pricing.service.js';

export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;
export type OrderEvent = typeof orderEvents.$inferSelect;
export interface FullOrder {
  order: Order;
  items: OrderItem[];
  events: OrderEvent[];
}
export interface Customer {
  telegramUserId: string;
  name: string;
}

const MAX_WAITING_PER_PHONE = 3;

@Injectable()
export class OrdersService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger(OrdersService.name);
  private readonly listeners: ((orderId: string) => void)[] = [];
  private readonly timers = new Map<string, NodeJS.Timeout>();

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly settings: SettingsService,
    private readonly pricing: PricingService,
  ) {}

  /** Called after an order is created or moves to another status. */
  onChange(listener: (orderId: string) => void) {
    this.listeners.push(listener);
  }

  checkZone(settings: Settings, location: { lat: number; lng: number }) {
    if (settings.latitude === null || settings.longitude === null)
      throw new AppError('NOT_ACCEPTING_ORDERS', 'The cafe has not set its location yet.');
    const distanceM = distanceMeters(location, { lat: settings.latitude, lng: settings.longitude });
    return { inside: distanceM <= settings.radiusM, distanceM, radiusM: settings.radiusM };
  }

  async tableByCode(code: string) {
    const [table] = await this.db.select().from(cafeTables).where(eq(cafeTables.code, code));
    if (!table) throw new AppError('TABLE_NOT_FOUND', 'This QR code is no longer in use.');
    return table;
  }

  async create(input: CreateOrderInput, customer: Customer | null): Promise<Order> {
    const repeated = await this.byRequestId(input.requestId);
    if (repeated) return repeated;

    const [settings, table] = await Promise.all([this.settings.get(), this.tableByCode(input.tableCode)]);
    if (!settings.acceptingOrders) throw new AppError('NOT_ACCEPTING_ORDERS', 'The cafe is not taking orders right now.');
    const zone = this.checkZone(settings, input.location);
    if (!zone.inside) throw new AppError('OUTSIDE_ZONE', `You are ${formatDistance(zone.distanceM)} from the cafe.`);

    const phone = normalizePhone(input.phone)!;
    const [waiting] = await this.db
      .select({ n: count() })
      .from(orders)
      .where(and(eq(orders.phone, phone), eq(orders.status, 'PENDING'), gt(orders.expiresAt, new Date())));
    if (waiting!.n >= MAX_WAITING_PER_PHONE)
      throw new AppError('TOO_MANY_OPEN_ORDERS', 'You already have orders waiting for the cafe.');

    const quote = await this.pricing.quote(input.lines, settings.khrPerUsd);
    if (quote.unavailableIds.length) throw new AppError('ITEM_UNAVAILABLE', 'Something in the cart just sold out.');
    if (quote.totalCents !== input.expectedTotalCents)
      throw new AppError('PRICE_CHANGED', 'A price changed. Check the new total.');

    const now = new Date();
    const created = await this.db.transaction(async (tx) => {
      const [order] = await tx
        .insert(orders)
        .values({
          token: randomToken(),
          requestId: input.requestId,
          tableId: table.id,
          tableLabel: table.label,
          customerName: input.customerName,
          phone,
          note: input.note,
          telegramUserId: customer?.telegramUserId,
          telegramName: customer?.name,
          locale: input.locale,
          distanceM: zone.distanceM,
          subtotalCents: quote.subtotalCents,
          discountCents: quote.discountCents,
          totalCents: quote.totalCents,
          khrPerUsd: settings.khrPerUsd,
          totalKhr: quote.totalKhr,
          createdAt: now,
          expiresAt: new Date(now.getTime() + settings.expireMinutes * 60_000),
        })
        .onConflictDoNothing({ target: orders.requestId })
        .returning();
      if (!order) return null;
      await tx.insert(orderItems).values(
        quote.lines.map((line, position) => ({
          orderId: order.id,
          position,
          productId: line.productId,
          nameEn: line.nameEn,
          nameKm: line.nameKm,
          unitPriceCents: line.unitPriceCents,
          quantity: line.quantity,
          sugar: line.sugar,
          includes: line.includes,
          discountType: line.discount?.type,
          discountValue: line.discount?.value,
          discountCents: line.discountCents,
        })),
      );
      await tx.insert(orderEvents).values({ orderId: order.id, status: 'PENDING', actor: 'CUSTOMER', at: now });
      return order;
    });
    // Null when the same request arrived twice at the same moment and the other one won.
    if (!created) return (await this.byRequestId(input.requestId))!;

    this.expireLater(created);
    this.notify(created.id);
    return created;
  }

  /**
   * The only way a status changes. The WHERE clause carries the expected previous status, so when
   * two people press at once exactly one of them wins.
   */
  async move(orderId: string, from: OrderStatus, to: OrderStatus, actor: Actor, actorName: string | null) {
    if (!nextStatuses(from, actor).includes(to))
      throw new AppError('STATUS_CHANGED', `An order can't go from ${from} to ${to}.`);
    const now = new Date();
    const moved = await this.db.transaction(async (tx) => {
      const [order] = await tx
        .update(orders)
        .set(
          // Closing an order as done means the cash was taken, if nobody marked it paid before.
          to === 'COMPLETED'
            ? {
              status: to,
              paidAt: sql`coalesce(${orders.paidAt}, ${now})`,
              paidActor: sql`coalesce(${orders.paidActor}, ${actor}::actor_type)`,
              paidBy: sql`case when ${orders.paidAt} is null then ${actorName}::text else ${orders.paidBy} end`,
            }
            : { status: to },
        )
        .where(
          and(
            eq(orders.id, orderId),
            eq(orders.status, from),
            to === 'EXPIRED' ? lte(orders.expiresAt, now) : undefined,
            from === 'PENDING' && to !== 'EXPIRED' ? gt(orders.expiresAt, now) : undefined,
          ),
        )
        .returning();
      if (order) await tx.insert(orderEvents).values({ orderId, status: to, actor, actorName, at: now });
      return order;
    });
    if (!moved) {
      if (to !== 'EXPIRED') await this.expireIfDue(orderId);
      const [current] = await this.db.select({ status: orders.status }).from(orders).where(eq(orders.id, orderId));
      if (!current) throw new AppError('NOT_FOUND', 'No such order');
      throw new AppError('STATUS_CHANGED', `This order is already ${current.status.toLowerCase()}.`);
    }
    clearTimeout(this.timers.get(orderId));
    this.timers.delete(orderId);
    this.notify(orderId);
    return moved;
  }

  /** Marks that the customer paid, before the order is closed. Only one press counts. */
  async markPaid(orderId: string, actor: Actor, actorName: string | null) {
    const [paid] = await this.db
      .update(orders)
      .set({ paidAt: new Date(), paidActor: actor, paidBy: actorName })
      .where(and(eq(orders.id, orderId), isNull(orders.paidAt), inArray(orders.status, [...PAYABLE_STATUSES])))
      .returning();
    if (!paid) {
      const [current] = await this.db.select().from(orders).where(eq(orders.id, orderId));
      if (!current) throw new AppError('NOT_FOUND', 'No such order');
      if (current.paidAt) throw new AppError('STATUS_CHANGED', `Order #${current.number} is already paid.`);
      throw new AppError('STATUS_CHANGED', `Order #${current.number} is ${current.status.toLowerCase()}, so it can't be marked paid.`);
    }
    this.notify(orderId);
    return paid;
  }

  async full(where: { id: string } | { token: string } | { number: number }): Promise<FullOrder> {
    const condition =
      'id' in where ? eq(orders.id, where.id) : 'token' in where ? eq(orders.token, where.token) : eq(orders.number, where.number);
    let [order] = await this.db.select().from(orders).where(condition);
    if (!order) throw new AppError('NOT_FOUND', 'No such order');
    if (order.status === 'PENDING' && order.expiresAt <= new Date()) {
      await this.expireIfDue(order.id);
      [order] = await this.db.select().from(orders).where(eq(orders.id, order.id));
    }
    const [full] = await this.withDetails([order!]);
    return full!;
  }

  async withDetails(list: Order[]): Promise<FullOrder[]> {
    if (!list.length) return [];
    const ids = list.map((o) => o.id);
    const [items, events] = await Promise.all([
      this.db.select().from(orderItems).where(inArray(orderItems.orderId, ids)).orderBy(asc(orderItems.position)),
      this.db.select().from(orderEvents).where(inArray(orderEvents.orderId, ids)).orderBy(asc(orderEvents.at)),
    ]);
    const itemsOf = Map.groupBy(items, (i) => i.orderId);
    const eventsOf = Map.groupBy(events, (e) => e.orderId);
    return list.map((order) => ({ order, items: itemsOf.get(order.id) ?? [], events: eventsOf.get(order.id) ?? [] }));
  }

  /** Open orders that never reached the staff group, for example because Telegram was down. */
  async notInTelegram(): Promise<string[]> {
    const rows = await this.db
      .select({ id: orders.id })
      .from(orders)
      .where(and(isNull(orders.telegramMessageId), inArray(orders.status, ['PENDING', 'APPROVED', 'COOKING', 'READY'])))
      .orderBy(desc(orders.createdAt))
      .limit(50);
    return rows.map((r) => r.id).reverse();
  }

  async onApplicationBootstrap() {
    const pending = await this.db.select().from(orders).where(eq(orders.status, 'PENDING'));
    pending.forEach((order) => this.expireLater(order));
  }

  onModuleDestroy() {
    this.timers.forEach((timer) => clearTimeout(timer));
  }

  /**
   * One timer per waiting order instead of polling the table, which would keep Neon awake all day.
   * Reads and moves also check the deadline, so a missed timer never lets a late order through.
   */
  private expireLater(order: Order) {
    const delay = Math.max(0, order.expiresAt.getTime() - Date.now()) + 250;
    const timer = setTimeout(() => {
      this.timers.delete(order.id);
      this.expireIfDue(order.id).catch((error) => {
        this.log.warn(`Couldn't expire order ${order.number}, trying again in a minute: ${String(error)}`);
        this.expireLater({ ...order, expiresAt: new Date(Date.now() + 60_000) });
      });
    }, delay).unref();
    this.timers.set(order.id, timer);
  }

  private async expireIfDue(orderId: string) {
    try {
      await this.move(orderId, 'PENDING', 'EXPIRED', 'SYSTEM', null);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
    }
  }

  private async byRequestId(requestId: string) {
    const [order] = await this.db.select().from(orders).where(eq(orders.requestId, requestId));
    return order;
  }

  private notify(orderId: string) {
    for (const listener of this.listeners) listener(orderId);
  }
}
