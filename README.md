# Cafe QR ordering

Customers scan the QR code on their table, share their location, order, and pay in cash. Staff approve
orders with buttons in a Telegram group. The dashboard at `/admin` manages the menu, discounts, tables,
orders and settings.

| Folder | What it is |
| --- | --- |
| `apps/web` | Next.js: customer menu (`/t/{table code}`), order page (`/o/{order token}`), dashboard (`/admin`) |
| `apps/api` | NestJS: prices, zone check, orders, Telegram webhook, dashboard API |
| `packages/shared` | Rules both sides use: money, discounts, distance, order statuses, request schemas |

The browser only talks to the web app, which passes `/api/*` on to the NestJS server.

## Run it on your computer

You need Node 22.12 or newer, pnpm 10 and a Postgres database (local, or a Neon branch).

```sh
pnpm install
cp apps/api/.env.example apps/api/.env   # then set DATABASE_URL and AUTH_SECRET
pnpm db:migrate
pnpm db:seed                             # sample menu, prints a table link to open
pnpm admin:create you@example.com
pnpm dev                                 # http://localhost:3000 and http://localhost:3000/admin
```

The sample cafe is in Phnom Penh, so you will be outside its area. In the dashboard open **Settings**,
press **Use my current location** and save. Browsers only share a location on `localhost` or `https`, so
testing from a phone needs an https tunnel.

## Telegram staff group

1. Create a bot with [@BotFather](https://t.me/BotFather). Set `TELEGRAM_BOT_TOKEN` and
   `TELEGRAM_WEBHOOK_SECRET` for the API and restart it.
2. With `PUBLIC_WEB_URL` set to the public https address, run `pnpm telegram:webhook`.
3. In the dashboard open **Telegram**, press **Connect a group**, and send the command it shows in the group.
4. Staff send `/join` in the group. Approve them on the same page. Nobody else can press the buttons.

Without a bot everything still works from the dashboard. Orders that couldn't be sent to Telegram are
marked there.

**Log in with Telegram** at checkout is optional and hidden until `TELEGRAM_LOGIN_CLIENT_ID` and
`TELEGRAM_LOGIN_CLIENT_SECRET` are set. Get them in BotFather under Bot Settings, Login Widget, and allow
the redirect `{PUBLIC_WEB_URL}/api/auth/telegram/callback`.

## Going live

- Build with `pnpm build`. Start with `pnpm --filter @cafe/api start` and `pnpm --filter @cafe/web start`.
- Set `API_URL` for the web app **when it builds**. See `apps/web/.env.example`.
- Set `STORAGE_DRIVER=s3` and the `S3_*` variables (Cloudflare R2, AWS S3, or similar). `local` storage
  loses pictures on hosts without a permanent disk.
- Run **one** API process that stays on. Expiry timers and rate limits live in its memory.
- Set `TRUST_PROXY_HOPS` to the number of proxies in front of the API, or rate limits see the wrong address.
- Skip `db:seed`, or replace the sample menu.
- Print the QR codes from **Tables** on the public address. They contain the address you are on.

## Rules worth knowing

- **Money** is stored as integers. USD cents are the source of truth. KHR uses the rate in Settings,
  rounded to the nearest 100, and each order keeps the rate it was made with.
- **Prices and distance** are worked out on the server, again at the moment the order is placed. If the total
  changed since the customer saw it, the order is refused and the new total is shown.
- **Discounts** don't stack. The one that saves the customer most wins.
- **Statuses** change only from the expected previous one, in a single SQL update, so two people pressing
  at once can't both win. Allowed moves are in `packages/shared/src/status.ts`.
- **Location** comes from the phone and can be faked. It keeps honest customers in range, and staff
  approval is the real check. Only the distance is stored.
- **Khmer texts** (`apps/web/lib/i18n.ts` and the sample menu) were written by Claude and need a check by a
  native speaker.

## Checks

```sh
pnpm typecheck
TEST_DATABASE_URL=postgres://cafe:cafe@localhost:5432/cafe_test pnpm test
```

The API tests need their own Postgres database, which they empty. They use a fake Telegram server.
