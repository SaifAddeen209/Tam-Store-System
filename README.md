# متجر تم | Tam store

Arabic and English store for digital subscriptions. Customers pay from local wallets in Yemen and the Gulf, send a picture of the transfer receipt, and the team reviews it by hand.

Built with Next.js, Postgres on Supabase, and Vercel.

## Run it on your machine

You need Node 22 and Postgres 16.

```bash
npm install
cp .env.example .env.local      # then set DATABASE_URL, ORDER_LINK_SECRET and CREDENTIALS_KEY
export DATABASE_URL=postgres://postgres@localhost:5433/tam
npm run db:demo                 # creates the tables and adds EXAMPLE prices and wallets
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm test` | Rules and database tests. They erase the database in `TEST_DATABASE_URL`, whose name must end in `_test`. |
| `npm run e2e` | Buys, reviews, delivers, moves and renews in a real browser, on phone and desktop sizes. Needs the example data. |
| `npm run staff:first -- name@example.com "Name"` | Creates the first manager and prints a one-time link to choose a password. Add everyone else from the panel. |
| `npm run lint`, `npm run typecheck` | Code checks. |
| `npm run db:migrate` | Applies `supabase/migrations` without example data. Use this one for the live store. |

## Admin panel

The panel is at `/admin`, in Arabic. Its logic lives in `src/lib/admin`, and every action checks the person's role again on the server.

| Role | Can do |
| --- | --- |
| Manager | Everything, including prices, wallets, staff, reports and the log |
| Payment reviewer | Accept or refuse receipts. Never sees account passwords |
| Activator | Activate orders, manage shared accounts and renewals. Never sees receipts |

- An end date belongs to the customer (`subscriptions.ends_at`), not to the account. Moving someone never changes it.
- Account passwords are encrypted with `CREDENTIALS_KEY`. Each time staff read one, it goes to the log.
- A customer hears of a review or a move one minute later, so staff can undo it first.

### Notifications

Messages wait in the `outbox` table and `/api/cron` sends them. Call it every minute with the header `Authorization: Bearer <CRON_SECRET>`, for example from Supabase Cron. Without it, reminders and late alerts do not go out.

After setting the Telegram variables, point the bot at the store once:

```bash
curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -d "url=https://YOUR-DOMAIN/api/telegram" -d "secret_token=$TELEGRAM_WEBHOOK_SECRET"
```

## Good to know

- **This repository is public.** Never commit keys, wallet numbers, real prices, account credentials or customer data. They belong in environment variables or the database.
- Prices are stored in Saudi riyals. Each order copies the exchange rates when it is made and keeps them for 24 hours.
- An order's address holds a signed secret (`src/lib/links.ts`). Whoever has the link can see the order, so changing `ORDER_LINK_SECRET` breaks links already sent.
- The catalogue is cached for 5 minutes (`src/lib/catalog.ts`), so visitors do not reach the database. Changes from the admin panel show at once. After changing the database by hand, wait 5 minutes.
- Every table has row level security with no policies. Only the server reads and writes them.
