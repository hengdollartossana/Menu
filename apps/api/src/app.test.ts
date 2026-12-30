/**
 * Runs the whole API against a real Postgres and a fake Telegram server.
 * TEST_DATABASE_URL is wiped on every run, so its name has to contain "test".
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { AdminOrder, AdminProduct, AdminTable, AdminTelegram, Menu, OrderView, Quote } from '@cafe/shared';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { eq, sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type pg from 'pg';
import sharp from 'sharp';
import { createApp } from './app.js';
import { hashPassword } from './common/crypto.js';
import { loadConfig } from './config.js';
import { type Database, openDatabase } from './db/database.js';
import { admins, cafeTables, categories, discounts, orders, products, settings } from './db/schema.js';

const url = process.env.TEST_DATABASE_URL ?? 'postgres://cafe:cafe@localhost:5432/cafe_test';
if (!new URL(url).pathname.includes('test')) throw new Error('TEST_DATABASE_URL must name a test database');

const SECRET = 'webhook-secret-for-the-tests';
const GROUP = -100123;
const CAFE = { lat: 11.5564, lng: 104.9282 };
const NEAR = { lat: 11.5566, lng: 104.9282 };
const FAR = { lat: 11.5672, lng: 104.9282 };

let app: NestExpressApplication;
let telegram: Server;
let db: Database;
let pool: pg.Pool;
let base: string;
let cookie = '';
const calls: { method: string; body: any }[] = [];
let telegramDown = false;
let ids: { latte: string; rice: string; soldOut: string; coffee: string; table: string; code5: string; code6: string };

async function api<T = any>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), cookie, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as T, res };
}
const webhook = (update: object, secret = SECRET) =>
  api('POST', '/telegram/webhook', { update_id: 1, ...update }, { 'x-telegram-bot-api-secret-token': secret });
const press = (data: string, userId = 1, chatId = GROUP) =>
  webhook({ callback_query: { id: 'q', from: { id: userId, first_name: 'X' }, data, message: { message_id: 1, chat: { id: chatId, type: 'supergroup' } } } });
const say = (text: string, from = { id: 1, first_name: 'Dara', username: 'dara_sok' }, chatId = GROUP) =>
  webhook({ message: { message_id: 1, chat: { id: chatId, type: 'supergroup', title: 'Cafe orders' }, from, text } });

const lastCall = (method: string) => calls.findLast((c) => c.method === method)?.body;
async function eventually(check: () => unknown) {
  for (let i = 0; i < 50; i++) {
    if (check()) return;
    await sleep(40);
  }
  assert.fail('Timed out');
}

const orderBody = (patch: object = {}) => ({
  requestId: randomUUID(),
  tableCode: ids.code5,
  lines: [{ productId: ids.latte, quantity: 2 }, { productId: ids.rice, quantity: 1 }],
  location: NEAR,
  customerName: 'Sokha <b>Chan</b>',
  phone: `0${Math.floor(10_000_000 + Math.random() * 89_999_999)}`,
  expectedTotalCents: 750,
  ...patch,
});
const placeOrder = async (patch: object = {}) => {
  const { status, body } = await api('POST', '/orders', orderBody(patch));
  assert.equal(status, 201, JSON.stringify(body));
  return body as { token: string; number: number };
};
const statusOf = async (token: string) => (await api<OrderView>('GET', `/orders/${token}`)).body.status;

before(async () => {
  telegram = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const method = req.url!.split('/').pop()!;
    const body = JSON.parse(raw || '{}');
    if (telegramDown) return void res.writeHead(502).end('{"ok":false,"description":"down"}');
    calls.push({ method, body });
    const result = {
      sendMessage: { message_id: 500 + calls.length, chat: { id: body.chat_id, type: 'supergroup' } },
      getMe: { id: 9, first_name: 'Bot', username: 'cafe_bot' },
      getChatMemberCount: 5,
    }[method] ?? true;
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, result }));
  });
  await new Promise<void>((done) => telegram.listen(0, '127.0.0.1', done));

  ({ db, pool } = openDatabase(url));
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`create schema public`);
  await migrate(db, { migrationsFolder: join(import.meta.dirname, '../drizzle') });

  await db.insert(settings).values({ id: 1, latitude: CAFE.lat, longitude: CAFE.lng });
  const [coffee] = await db.insert(categories).values({ nameEn: 'Coffee' }).returning();
  const items = await db
    .insert(products)
    .values([
      { categoryId: coffee!.id, nameEn: 'Iced latte', priceCents: 250 },
      { categoryId: coffee!.id, nameEn: 'Fried rice with egg', priceCents: 350 },
      { categoryId: coffee!.id, nameEn: 'Cappuccino', priceCents: 225, available: false },
    ])
    .returning();
  await db.insert(discounts).values([
    { name: 'On', type: 'PERCENT', value: 20, productId: items[0]!.id, startsOn: '2020-01-01', endsOn: '2099-01-01' },
    { name: 'Over', type: 'PERCENT', value: 90, startsOn: '2020-01-01', endsOn: '2020-01-02' },
    { name: 'Off', type: 'PERCENT', value: 90, startsOn: '2020-01-01', endsOn: '2099-01-02', active: false },
  ]);
  const tables = await db.insert(cafeTables).values([{ label: '5', code: 'code-five' }, { label: '6', code: 'code-six' }]).returning();
  await db.insert(admins).values({ email: 'admin@example.com', passwordHash: await hashPassword('correct horse') });
  ids = {
    latte: items[0]!.id, rice: items[1]!.id, soldOut: items[2]!.id, coffee: coffee!.id,
    table: tables[0]!.id, code5: 'code-five', code6: 'code-six',
  };

  app = await createApp(
    loadConfig({
      DATABASE_URL: url,
      AUTH_SECRET: 'x'.repeat(32),
      TELEGRAM_BOT_TOKEN: '9:token',
      TELEGRAM_WEBHOOK_SECRET: SECRET,
      TELEGRAM_API_URL: `http://127.0.0.1:${(telegram.address() as AddressInfo).port}`,
      LOCAL_UPLOAD_DIR: join(tmpdir(), `cafe-uploads-${randomUUID()}`),
    }),
    ['error'],
  );
  await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
});

after(async () => {
  await app?.close();
  await pool?.end();
  telegram?.close();
});

test('the dashboard needs a sign-in', async () => {
  for (const path of ['orders', 'products', 'categories', 'discounts', 'settings', 'tables', 'telegram', 'session'])
    assert.equal((await api('GET', `/admin/${path}`)).status, 401, path);
  assert.equal((await api('POST', '/admin/login', { email: 'admin@example.com', password: 'wrong' })).status, 401);
  assert.equal((await api('POST', '/admin/login', { email: 'nobody@example.com', password: 'wrong' })).status, 401);
  const { status, res } = await api('POST', '/admin/login', { email: 'Admin@example.com', password: 'correct horse' });
  assert.equal(status, 200);
  const set = res.headers.get('set-cookie')!;
  assert.match(set, /HttpOnly/);
  assert.match(set, /SameSite=Strict/);
  cookie = set.split(';')[0]!;
  assert.equal((await api('GET', '/admin/session')).body.email, 'admin@example.com');
});

test('connecting the group needs a fresh code, and staff need approval', async () => {
  const { body } = await api('POST', '/admin/telegram/connect-code');
  await say('/connect WRONG');
  assert.equal((await api<AdminTelegram>('GET', '/admin/telegram')).body.group, null);
  await say(body.command.replace('/connect', '/connect@cafe_bot'));
  await say(body.command, undefined, -999); // The code works once.
  await say('/join');
  const { body: view } = await api<AdminTelegram>('GET', '/admin/telegram');
  assert.deepEqual(view.group, { title: 'Cafe orders', members: 5 });
  assert.equal(view.staff.length, 1);
  assert.equal(view.staff[0]!.approved, false);
});

test('the menu shows discounted prices in both currencies', async () => {
  const { body } = await api<Menu>('GET', `/menu/${ids.code5}`);
  assert.equal(body.table.label, '5');
  const latte = body.products.find((p) => p.id === ids.latte)!;
  assert.deepEqual([latte.priceCents, latte.priceKhr, latte.discount?.originalCents], [200, 8000, 250]);
  assert.equal(body.products.find((p) => p.id === ids.rice)!.discount, null);
  assert.equal((await api('GET', '/menu/nope')).body.code, 'TABLE_NOT_FOUND');
});

test('the server prices the cart', async () => {
  const { body } = await api<Quote>('POST', '/quote', {
    lines: [{ productId: ids.latte, quantity: 2, priceCents: 1 }, { productId: ids.rice, quantity: 1 }, { productId: ids.soldOut, quantity: 1 }],
  });
  assert.deepEqual([body.subtotalCents, body.discountCents, body.totalCents, body.totalKhr], [850, 100, 750, 30_000]);
  assert.deepEqual(body.unavailableIds, [ids.soldOut]);
});

test('the zone is checked by the server', async () => {
  assert.equal((await api('POST', '/zone-check', NEAR)).body.inside, true);
  const far = (await api('POST', '/zone-check', FAR)).body;
  assert.equal(far.inside, false);
  assert.ok(Math.abs(far.distanceM - 1200) < 10);
  assert.equal((await api('POST', '/orders', orderBody({ location: FAR }))).body.code, 'OUTSIDE_ZONE');
  assert.equal((await api('POST', '/orders', orderBody({ location: undefined }))).body.code, 'INVALID_INPUT');
});

test('bad orders are refused', async () => {
  const code = async (patch: object) => (await api('POST', '/orders', orderBody(patch))).body.code;
  assert.equal(await code({ expectedTotalCents: 1 }), 'PRICE_CHANGED');
  assert.equal(await code({ lines: [{ productId: ids.soldOut, quantity: 1 }] }), 'ITEM_UNAVAILABLE');
  assert.equal(await code({ lines: [{ productId: ids.latte, quantity: -5 }] }), 'INVALID_INPUT');
  assert.equal(await code({ tableCode: 'nope' }), 'TABLE_NOT_FOUND');
  assert.equal(await code({ phone: 'abc' }), 'INVALID_INPUT');
});

test('a double tap places one order', async () => {
  const body = orderBody();
  const [a, b] = await Promise.all([api('POST', '/orders', body), api('POST', '/orders', body)]);
  assert.equal(a.body.token, b.body.token);
  const rows = await db.select().from(orders).where(eq(orders.requestId, body.requestId));
  assert.equal(rows.length, 1);
});

test('an order goes from Telegram approval to completed', async () => {
  const { token, number } = await placeOrder({ phone: '012 345 678' });
  await eventually(() => lastCall('sendMessage')?.text.includes(`#${number}`));
  const sent = lastCall('sendMessage');
  assert.equal(sent.chat_id, GROUP);
  assert.match(sent.text, /Table 5\nSokha &lt;b&gt;Chan&lt;\/b&gt;\n012 345 678/);
  assert.match(sent.text, /2 × Iced latte: \$5\.00\n20% off iced latte: −\$1\.00\n1 × Fried rice with egg: \$3\.50/);
  assert.match(sent.text, /Cash: \$7\.50 or 30,000 KHR/);
  const [approve, cancel] = sent.reply_markup.inline_keyboard[0];
  assert.deepEqual([approve.text, cancel.text], ['Approve', 'Cancel']);

  // Dara has asked to join but isn't approved yet.
  await press(approve.callback_data);
  assert.match(lastCall('answerCallbackQuery').text, /not on the staff list/);
  assert.equal(await statusOf(token), 'PENDING');

  await api('POST', '/admin/telegram/staff', { telegramUserId: '1', name: 'Dara' });
  assert.equal((await webhook({ callback_query: {} }, 'wrong-secret-wrong-secret')).status, 401);
  await press(approve.callback_data, 1, -555); // Right person, other chat.
  assert.equal(await statusOf(token), 'PENDING');

  await press(approve.callback_data);
  assert.equal(await statusOf(token), 'APPROVED');
  await eventually(() => /approved<\/b>\nApproved by Dara at \d\d:\d\d/.test(lastCall('editMessageText')?.text));

  await press(cancel.callback_data); // Made for a pending order.
  assert.match(lastCall('answerCallbackQuery').text, /already approved/);
  assert.equal(await statusOf(token), 'APPROVED');
  await press(`${number}:PENDING:COMPLETED`);
  await press(`${number}:APPROVED:COMPLETED`);
  assert.equal(await statusOf(token), 'APPROVED');

  await press(`${number}:APPROVED:COOKING`);
  await press(`${number}:COOKING:READY`);
  await press(`${number}:READY:COMPLETED`);
  const { body: view } = await api<OrderView>('GET', `/orders/${token}`);
  assert.equal(view.status, 'COMPLETED');
  assert.ok(view.approvedAt && view.cookingAt && view.readyAt);
  assert.ok(!JSON.stringify(view).includes('Sokha') && !JSON.stringify(view).includes('012'));
  await eventually(() => /Closed by Dara at .*\n[^]*Paid at \d\d:\d\d, taken by Dara$/.test(lastCall('editMessageText')?.text));
  assert.deepEqual(lastCall('editMessageText').reply_markup.inline_keyboard, []);
});

test('when two people press at once, one wins', async () => {
  const { token, number } = await placeOrder();
  const before = calls.length;
  await Promise.all([press(`${number}:PENDING:APPROVED`), press(`${number}:PENDING:CANCELLED`)]);
  const answers = calls.slice(before).filter((c) => c.method === 'answerCallbackQuery');
  assert.equal(answers.filter((c) => c.body.show_alert).length, 1);
  assert.ok(['APPROVED', 'CANCELLED'].includes(await statusOf(token)));
});

test('an unanswered order expires and can no longer be approved', async () => {
  const { token, number } = await placeOrder();
  await db.update(orders).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(orders.token, token));
  await press(`${number}:PENDING:APPROVED`);
  assert.match(lastCall('answerCallbackQuery').text, /already expired/);
  assert.equal(await statusOf(token), 'EXPIRED');
});

test('old orders keep their names and prices', async () => {
  const { token } = await placeOrder();
  const product = { categoryId: ids.coffee, nameEn: 'Renamed', priceCents: 999 };
  assert.equal((await api('PUT', `/admin/products/${ids.rice}`, product)).status, 200);
  const { body } = await api<OrderView>('GET', `/orders/${token}`);
  assert.deepEqual([body.items[1]!.nameEn, body.items[1]!.unitPriceCents, body.totalCents], ['Fried rice with egg', 350, 750]);
  await api('PUT', `/admin/products/${ids.rice}`, { ...product, nameEn: 'Fried rice with egg', priceCents: 350 });
});

test('finding an order needs the table and the phone number', async () => {
  const { token } = await placeOrder({ phone: '098 765 432', tableCode: ids.code6 });
  const find = (tableCode: string, phone: string) => api('POST', '/find-order', { tableCode, phone });
  assert.equal((await find(ids.code6, '+855 98 765 432')).body.token, token);
  assert.equal((await find(ids.code5, '098 765 432')).status, 404);
  for (let i = 0; i < 7; i++) assert.equal((await find(ids.code6, `0987654${10 + i}`)).status, 404);
  assert.equal((await find(ids.code6, '098 765 432')).status, 429);
});

test('one phone number cannot flood the cafe', async () => {
  const phone = '077111222';
  for (let i = 0; i < 3; i++) await placeOrder({ phone });
  assert.equal((await api('POST', '/orders', orderBody({ phone: '+855 77 111 222' }))).body.code, 'TOO_MANY_OPEN_ORDERS');
});

test('the customer’s note reaches the staff', async () => {
  assert.equal((await api('POST', '/orders', orderBody({ note: 'x'.repeat(201) }))).body.code, 'INVALID_INPUT');
  const { number } = await placeOrder({ note: '  No chili <b>please</b>  ' });
  await eventually(() => lastCall('sendMessage')?.text.includes(`#${number}`));
  assert.match(lastCall('sendMessage').text, /<b>Note:<\/b> No chili &lt;b&gt;please&lt;\/b&gt;\n/);
  const { number: plain } = await placeOrder();
  await eventually(() => lastCall('sendMessage')?.text.includes(`#${plain}`));
  assert.doesNotMatch(lastCall('sendMessage').text, /Note:/);
  const { body } = await api<{ orders: AdminOrder[] }>('GET', '/admin/orders');
  assert.equal(body.orders.find((o) => o.number === number)!.note, 'No chili <b>please</b>');
  assert.equal(body.orders.find((o) => o.number === plain)!.note, '');
});

test('drinks take one of their own sugar levels', async () => {
  const product = { categoryId: ids.coffee, nameEn: 'Lemon tea', priceCents: 150 };
  assert.equal((await api('POST', '/admin/products', { ...product, sugarLevels: [101] })).body.code, 'INVALID_INPUT');
  const { body: created } = await api<{ id: string }>('POST', '/admin/products', { ...product, sugarLevels: [75, 30, 50, 30] });
  const tea = created.id;
  const { body: list } = await api<AdminProduct[]>('GET', '/admin/products');
  assert.deepEqual(list.find((p) => p.id === tea)!.sugarLevels, [30, 50, 75]);
  assert.deepEqual((await api<Menu>('GET', `/menu/${ids.code5}`)).body.products.find((p) => p.id === tea)!.sugarLevels, [30, 50, 75]);

  // No level, a level the drink doesn't offer, or a level on food: not orderable.
  const quote = async (lines: object[]) => (await api<Quote>('POST', '/quote', { lines })).body;
  for (const line of [{ productId: tea, quantity: 1 }, { productId: tea, quantity: 1, sugar: 100 }, { productId: ids.rice, quantity: 1, sugar: 50 }])
    assert.equal((await quote([line])).unavailableIds.length, 1, JSON.stringify(line));
  // The same drink twice with different levels is two lines. Twice with the same level is refused.
  const two = await quote([{ productId: tea, quantity: 1, sugar: 30 }, { productId: tea, quantity: 2, sugar: 75 }]);
  assert.deepEqual(two.lines.map((l) => [l.sugar, l.quantity]), [[30, 1], [75, 2]]);
  assert.equal(two.totalCents, 450);
  const same = await api('POST', '/quote', { lines: [{ productId: tea, quantity: 1, sugar: 30 }, { productId: tea, quantity: 1, sugar: 30 }] });
  assert.equal(same.body.code, 'INVALID_INPUT');

  const { token, number } = await placeOrder({
    lines: [{ productId: tea, quantity: 1, sugar: 50 }, { productId: ids.rice, quantity: 1 }], expectedTotalCents: 500,
  });
  await eventually(() => lastCall('sendMessage')?.text.includes(`#${number}`));
  assert.match(lastCall('sendMessage').text, /1 × Lemon tea \(50% sugar\): \$1\.50\n1 × Fried rice with egg: \$3\.50/);
  assert.deepEqual((await api<OrderView>('GET', `/orders/${token}`)).body.items.map((i) => i.sugar), [50, null]);
  const { body } = await api<{ orders: AdminOrder[] }>('GET', '/admin/orders');
  assert.deepEqual(body.orders.find((o) => o.number === number)!.items.map((i) => i.sugar), [50, null]);
  await api('DELETE', `/admin/products/${tea}`);
});

test('sets hold products, sell while those do, and show what is in them', async () => {
  const { body: group } = await api<{ id: string }>('POST', '/admin/categories', { nameEn: 'Couple set', isSet: true });
  const set = { categoryId: group.id, nameEn: 'Lunch for two', priceCents: 900 };
  assert.equal((await api('POST', '/admin/products', set)).body.code, 'INVALID_INPUT');
  const { body: created } = await api<{ id: string }>('POST', '/admin/products', {
    ...set, includes: [{ productId: ids.rice, quantity: 2 }, { productId: ids.latte, quantity: 2 }],
  });
  const lunch = created.id;
  // No set of sets, and nothing in an ordinary product.
  assert.equal((await api('POST', '/admin/products', { ...set, includes: [{ productId: lunch, quantity: 1 }] })).body.code, 'INVALID_INPUT');
  const { body: plain } = await api<{ id: string }>('POST', '/admin/products', {
    categoryId: ids.coffee, nameEn: 'Mocha', priceCents: 200, includes: [{ productId: ids.rice, quantity: 1 }],
  });
  assert.deepEqual((await api<AdminProduct[]>('GET', '/admin/products')).body.find((p) => p.id === plain.id)!.includes, []);
  await api('DELETE', `/admin/products/${plain.id}`);
  // A product in a set can't be deleted, and a group with sets can't turn into a category.
  assert.equal((await api('DELETE', `/admin/products/${ids.rice}`)).body.code, 'IN_USE');
  assert.equal((await api('PUT', `/admin/categories/${group.id}`, { nameEn: 'Couple set', isSet: false })).body.code, 'IN_USE');

  const menu = async () => (await api<Menu>('GET', `/menu/${ids.code5}`)).body;
  const shown = await menu();
  assert.equal(shown.categories.find((c) => c.id === group.id)!.isSet, true);
  const inMenu = shown.products.find((p) => p.id === lunch)!;
  assert.deepEqual(inMenu.includes.map((i) => [i.nameEn, i.quantity]), [['Fried rice with egg', 2], ['Iced latte', 2]]);
  assert.equal(inMenu.available, true);

  const { token, number } = await placeOrder({ lines: [{ productId: lunch, quantity: 1 }], expectedTotalCents: 900 });
  await eventually(() => lastCall('sendMessage')?.text.includes(`#${number}`));
  assert.match(lastCall('sendMessage').text, /1 × Lunch for two: \$9\.00\n   2 × Fried rice with egg, 2 × Iced latte/);
  assert.deepEqual((await api<OrderView>('GET', `/orders/${token}`)).body.items[0]!.includes.map((i) => i.quantity), [2, 2]);

  // Sold out rice makes the set sold out too.
  await api('PATCH', `/admin/products/${ids.rice}`, { available: false });
  assert.equal((await menu()).products.find((p) => p.id === lunch)!.available, false);
  assert.deepEqual((await api<Quote>('POST', '/quote', { lines: [{ productId: lunch, quantity: 1 }] })).body.unavailableIds, [lunch]);
  await api('PATCH', `/admin/products/${ids.rice}`, { available: true });

  await api('DELETE', `/admin/products/${lunch}`);
  await api('DELETE', `/admin/categories/${group.id}`);
});

test('admins can move orders too, with a late cancel', async () => {
  const { number } = await placeOrder();
  const { body } = await api<{ orders: AdminOrder[] }>('GET', '/admin/orders');
  const order = body.orders.find((o) => o.number === number)!;
  const move = (from: string, to: string) => api('POST', `/admin/orders/${order.id}/move`, { from, to });
  assert.equal((await move('PENDING', 'READY')).body.code, 'STATUS_CHANGED');
  await move('PENDING', 'APPROVED');
  await move('APPROVED', 'COOKING');
  const { body: done } = await move('COOKING', 'CANCELLED');
  assert.equal(done.status, 'CANCELLED');
  assert.equal(done.events.length, 4);
  assert.deepEqual((await api('GET', '/admin/orders?day=2020-01-01')).body.orders, []);
});

test('staff mark an order paid before it is done, and tables show who still owes', async () => {
  const tables = async () => (await api<AdminTable[]>('GET', '/admin/tables')).body.find((t) => t.code === ids.code6)!;
  const before = (await tables()).busy;
  const { number } = await placeOrder({ tableCode: ids.code6 });
  await eventually(() => lastCall('sendMessage')?.text.includes(`#${number}`));
  const busy = (await tables()).busy!;
  assert.equal(busy.orders, (before?.orders ?? 0) + 1);
  assert.equal(busy.unpaidCents, (before?.unpaidCents ?? 0) + 750);

  // Not before the cafe takes the order.
  assert.match((await press(`${number}:PAID`), lastCall('answerCallbackQuery').text), /pending, so it can't be marked paid/);
  await press(`${number}:PENDING:APPROVED`);
  await eventually(() => lastCall('editMessageText')?.text.includes(`#${number} approved`));
  const approved = lastCall('editMessageText');
  assert.match(approved.text, /<b>Not paid yet<\/b>$/);
  assert.deepEqual(approved.reply_markup.inline_keyboard[1].map((b: { text: string }) => b.text), ['Mark paid']);

  await press(approved.reply_markup.inline_keyboard[1][0].callback_data);
  assert.match(lastCall('answerCallbackQuery').text, /is paid/);
  await press(`${number}:PAID`);
  assert.match(lastCall('answerCallbackQuery').text, /already paid/);
  await eventually(() => /Paid at \d\d:\d\d, taken by Dara$/.test(lastCall('editMessageText')?.text));
  assert.equal(lastCall('editMessageText').reply_markup.inline_keyboard.length, 1);
  assert.equal((await tables()).busy!.unpaidCents, before?.unpaidCents ?? 0);

  const { body } = await api<{ orders: AdminOrder[] }>('GET', '/admin/orders');
  const order = body.orders.find((o) => o.number === number)!;
  assert.deepEqual([order.paid!.actor, order.paid!.actorName], ['STAFF', 'Dara']);
  assert.equal((await api('POST', `/admin/orders/${order.id}/paid`)).body.code, 'STATUS_CHANGED');

  // Closing keeps who took the money.
  await press(`${number}:APPROVED:COOKING`);
  await press(`${number}:COOKING:READY`);
  await eventually(() => lastCall('editMessageText')?.text.includes(`#${number} ready`));
  assert.equal(lastCall('editMessageText').reply_markup.inline_keyboard[0][0].text, 'Done');
  const { body: done } = await api<AdminOrder>('POST', `/admin/orders/${order.id}/move`, { from: 'READY', to: 'COMPLETED' });
  assert.equal(done.paid!.at, order.paid!.at);
  assert.equal((await tables()).busy?.orders ?? 0, before?.orders ?? 0);
});

test('an order still goes through while Telegram is down', async () => {
  telegramDown = true;
  const { token, number } = await placeOrder();
  assert.equal(await statusOf(token), 'PENDING');
  telegramDown = false;
  for (let i = 0; i < 100 && !lastCall('sendMessage').text.includes(`#${number}`); i++) await sleep(50);
  assert.ok(lastCall('sendMessage').text.includes(`#${number}`));
});

test('pictures are re-encoded, and other files are refused', async () => {
  const upload = async (data: Buffer, type: string) => {
    const form = new FormData();
    form.append('image', new Blob([new Uint8Array(data)], { type }), 'x');
    const res = await fetch(`${base}/admin/products/${ids.latte}/image`, { method: 'POST', body: form, headers: { cookie } });
    return { status: res.status, body: (await res.json()) as any };
  };
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script>alert(1)</script></svg>');
  assert.equal((await upload(svg, 'image/png')).body.code, 'BAD_IMAGE');
  const png = await sharp({ create: { width: 20, height: 10, channels: 3, background: 'red' } }).png().toBuffer();
  const { body } = await upload(png, 'image/png');
  assert.match(body.imageUrl, /^\/api\/files\/.+\.webp$/);
  const file = await fetch(base + body.imageUrl.replace('/api', ''));
  assert.equal(file.headers.get('content-type'), 'image/webp');
  assert.equal((await fetch(`${base}/files/..%2f..%2fpackage.json`)).status, 404);
});

test('catalog and cafe rules', async () => {
  assert.equal((await api('DELETE', `/admin/categories/${ids.coffee}`)).body.code, 'IN_USE');
  assert.equal((await api('POST', '/admin/tables', { label: '5' })).body.code, 'IN_USE');
  const { body: list } = await api<AdminProduct[]>('GET', '/admin/products');
  assert.deepEqual(list.find((p) => p.id === ids.latte)!.discount, { type: 'PERCENT', value: 20 });

  const { body: table } = await api('POST', `/admin/tables/${ids.table}/new-code`);
  assert.equal((await api('GET', `/menu/${ids.code5}`)).status, 404);
  assert.equal((await api('GET', `/menu/${table.code}`)).status, 200);

  const { body: current } = await api('GET', '/admin/settings');
  await api('PUT', '/admin/settings', { ...current, acceptingOrders: false, khrPerUsd: 4100 });
  assert.equal((await api('POST', '/orders', orderBody({ tableCode: table.code }))).body.code, 'NOT_ACCEPTING_ORDERS');
});

test('signing out ends the session', async () => {
  await api('POST', '/admin/logout');
  assert.equal((await api('GET', '/admin/session')).status, 401);
});
