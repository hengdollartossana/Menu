import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import type { AdminTelegram } from '@cafe/shared';
import { and, asc, eq } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { CafeClock } from '../common/cafe-clock.js';
import { safeEqual } from '../common/crypto.js';
import { AppError } from '../common/errors.js';
import { SettingsService } from '../common/settings.service.js';
import { DB, type Database } from '../db/database.js';
import { orders, staff } from '../db/schema.js';
import { OrdersService } from '../orders/orders.service.js';
import { decodeMove, decodePaid, orderMessage } from './order-message.js';
import { TelegramApi, TelegramError, type TelegramMessage, type TelegramUpdate, type TelegramUser } from './telegram-api.js';

const RETRY_SECONDS = [2, 10, 30, 120];
const CONNECT_MINUTES = 15;

@Injectable()
export class TelegramService implements OnApplicationBootstrap {
  private readonly log = new Logger(TelegramService.name);
  /** Work per order runs one after another, so a slow edit can't overwrite a newer one. */
  private readonly queues = new Map<string, Promise<void>>();
  private botUsername: string | null = null;

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly api: TelegramApi,
    private readonly orders: OrdersService,
    private readonly settings: SettingsService,
    private readonly clock: CafeClock,
  ) {
    orders.onChange((orderId) => void this.sync(orderId));
  }

  async onApplicationBootstrap() {
    if (!this.api.configured) {
      this.log.warn('TELEGRAM_BOT_TOKEN is not set, so orders show up only in the dashboard.');
      return;
    }
    for (const id of await this.orders.notInTelegram()) void this.sync(id);
  }

  /** Makes the group message match the order, sending it first if needed. Never throws. */
  sync(orderId: string): Promise<void> {
    if (!this.api.configured) return Promise.resolve();
    const work = (this.queues.get(orderId) ?? Promise.resolve()).then(async () => {
      for (let attempt = 0; ; attempt++) {
        try {
          return await this.sendOrEdit(orderId);
        } catch (error) {
          const tooOften = error instanceof TelegramError && error.status === 429;
          const temporary = !(error instanceof TelegramError) || error.status === 0 || error.status >= 500 || tooOften;
          const wait = RETRY_SECONDS[attempt];
          this.log.warn(`Order ${orderId}: ${String(error)}`);
          if (!temporary || wait === undefined) return;
          await sleep(Math.max(wait, (error as TelegramError).retryAfter ?? 0) * 1000, undefined, { ref: false });
        }
      }
    });
    this.queues.set(orderId, work);
    void work.finally(() => {
      if (this.queues.get(orderId) === work) this.queues.delete(orderId);
    });
    return work;
  }

  private async sendOrEdit(orderId: string) {
    const full = await this.orders.full({ id: orderId });
    const { order } = full;
    const message = orderMessage(full, this.clock);
    if (order.telegramMessageId && order.telegramChatId) {
      try {
        await this.api.call('editMessageText', {
          chat_id: order.telegramChatId, message_id: order.telegramMessageId, ...message,
        });
      } catch (error) {
        if (!(error instanceof TelegramError && error.message.includes('not modified'))) throw error;
      }
      return;
    }
    const { telegramChatId } = await this.settings.get();
    if (!telegramChatId) return;
    const sent = await this.toGroup((chatId) =>
      this.api.call<TelegramMessage>('sendMessage', { chat_id: chatId, ...message }), telegramChatId);
    await this.db
      .update(orders)
      .set({ telegramChatId: sent.chat.id, telegramMessageId: sent.message_id })
      .where(eq(orders.id, orderId));
  }

  /** Telegram gives a group a new id when it becomes a supergroup. Follow it once and carry on. */
  private async toGroup<T>(send: (chatId: number) => Promise<T>, chatId: number): Promise<T> {
    try {
      return await send(chatId);
    } catch (error) {
      if (!(error instanceof TelegramError && error.migrateToChatId)) throw error;
      await this.settings.update({ telegramChatId: error.migrateToChatId });
      return send(error.migrateToChatId);
    }
  }

  async handleUpdate(update: TelegramUpdate) {
    if (update.callback_query) return this.handleButton(update.callback_query);
    if (update.message) return this.handleMessage(update.message);
  }

  private async handleButton(query: NonNullable<TelegramUpdate['callback_query']>) {
    const answer = (text: string, alert = false) =>
      this.api
        .call('answerCallbackQuery', { callback_query_id: query.id, text, show_alert: alert })
        .catch((error) => this.log.warn(String(error))); // The button may be too old to answer. The move still counts.

    const { telegramChatId } = await this.settings.get();
    if (!telegramChatId || query.message?.chat.id !== telegramChatId)
      return answer('Orders can only be changed in the order group.', true);
    const [member] = await this.db
      .select()
      .from(staff)
      .where(and(eq(staff.telegramUserId, String(query.from.id)), eq(staff.approved, true)));
    if (!member) return answer("You're not on the staff list, so you can't change orders. Ask the admin to add you.", true);

    const paidNumber = decodePaid(query.data ?? '');
    if (paidNumber !== null) {
      let orderId: string | undefined;
      try {
        const { order } = await this.orders.full({ number: paidNumber });
        orderId = order.id;
        await this.orders.markPaid(order.id, 'STAFF', member.name);
        await answer(`Order #${paidNumber} is paid.`);
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        await answer(error.message, true);
        if (orderId) void this.sync(orderId);
      }
      return;
    }

    const move = decodeMove(query.data ?? '');
    if (!move) return answer('This button is no longer in use.', true);
    let orderId: string | undefined;
    try {
      const { order } = await this.orders.full({ number: move.number });
      orderId = order.id;
      await this.orders.move(order.id, move.from, move.to, 'STAFF', member.name);
      await answer(`Order #${move.number} is ${move.to.toLowerCase()}.`);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      await answer(error.message, true);
      if (orderId) void this.sync(orderId); // Someone pressed an outdated button, so refresh the message.
    }
  }

  private async handleMessage(message: TelegramMessage) {
    const { chat, from, text = '' } = message;
    const settings = await this.settings.get();
    if (message.migrate_to_chat_id && chat.id === settings.telegramChatId) {
      await this.settings.update({ telegramChatId: message.migrate_to_chat_id });
      return;
    }
    if (!from || (chat.type !== 'group' && chat.type !== 'supergroup')) return;
    // "/connect@my_bot CODE" is how Telegram writes commands in groups with several bots.
    const [, command, argument = ''] = /^\/(\w+)(?:@\w+)?(?:\s+(\S+))?/.exec(text) ?? [];
    const reply = (body: string) => this.api.call('sendMessage', { chat_id: chat.id, text: body });

    if (command === 'connect') {
      const { telegramConnectCode: code, telegramConnectExpiresAt: until } = settings;
      if (!code || !until || until < new Date() || !safeEqual(argument, code)) {
        await reply('That code is wrong or too old. Get a new one in the dashboard, on the Telegram page.');
        return;
      }
      await this.settings.update({
        telegramChatId: chat.id, telegramChatTitle: chat.title ?? 'Order group',
        telegramConnectCode: null, telegramConnectExpiresAt: null,
      });
      await reply('Connected. New orders will show up here.\nStaff: send /join so the admin can add you to the staff list.');
    } else if (command === 'join' && chat.id === settings.telegramChatId) {
      await this.requestToJoin(from);
      await reply(`Thanks, ${from.first_name}. The admin can now add you on the Telegram page of the dashboard.`);
    }
  }

  private async requestToJoin(user: TelegramUser) {
    const name = [user.first_name, user.last_name].filter(Boolean).join(' ').slice(0, 80);
    const username = user.username ?? null;
    await this.db
      .insert(staff)
      .values({ telegramUserId: String(user.id), name, username })
      .onConflictDoUpdate({ target: staff.telegramUserId, set: { username } });
  }

  // Dashboard

  async overview(): Promise<AdminTelegram> {
    const [settings, people] = await Promise.all([
      this.settings.get(),
      this.db.select().from(staff).orderBy(asc(staff.createdAt)),
    ]);
    const chatId = settings.telegramChatId;
    let members: number | null = null;
    if (this.api.configured) {
      this.botUsername ??= await this.api.call<TelegramUser>('getMe').then((me) => me.username ?? null, () => null);
      if (chatId) members = await this.api.call<number>('getChatMemberCount', { chat_id: chatId }).catch(() => null);
    }
    return {
      configured: this.api.configured,
      botUsername: this.botUsername,
      group: chatId ? { title: settings.telegramChatTitle ?? 'Order group', members } : null,
      staff: people.map(({ id, telegramUserId, name, username, approved }) => ({ id, telegramUserId, name, username, approved })),
    };
  }

  async newConnectCode() {
    const code = randomBytes(5).toString('hex').toUpperCase();
    await this.settings.update({
      telegramConnectCode: code,
      telegramConnectExpiresAt: new Date(Date.now() + CONNECT_MINUTES * 60_000),
    });
    return { command: `/connect ${code}`, minutes: CONNECT_MINUTES };
  }

  async sendTest() {
    const { telegramChatId } = await this.settings.get();
    if (!this.api.configured || !telegramChatId) throw new AppError('TELEGRAM_FAILED', 'Connect a group first.');
    try {
      await this.toGroup((chatId) =>
        this.api.call('sendMessage', { chat_id: chatId, text: 'Test message from the cafe dashboard. Orders will show up here.' }), telegramChatId);
    } catch (error) {
      this.log.warn(String(error));
      throw new AppError('TELEGRAM_FAILED', 'Telegram refused the message. Is the bot still in the group?');
    }
  }
}
