# متجر تم | Tam store

Arabic and English store for digital subscriptions. Customers pay from local wallets in Yemen and the Gulf, send a picture of the transfer receipt, and the team reviews it by hand.

Built with Next.js, Postgres on Supabase, and Vercel.

## Run it on your machine

You need Node 22 and Postgres 16.

```bash
npm install
cp .env.example .env.local      # then set DATABASE_URL and ORDER_LINK_SECRET
export DATABASE_URL=postgres://postgres@localhost:5433/tam
npm run db:demo                 # creates the tables and adds EXAMPLE prices and wallets
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm test` | Rules and database tests. They erase the database in `TEST_DATABASE_URL`, whose name must end in `_test`. |
| `npm run e2e` | Buys a subscription in a real browser, on phone and desktop sizes. Needs the example data. |
| `npm run lint`, `npm run typecheck` | Code checks. |
| `npm run db:migrate` | Applies `supabase/migrations` without example data. Use this one for the live store. |

## Good to know

- **This repository is public.** Never commit keys, wallet numbers, real prices, account credentials or customer data. They belong in environment variables or the database.
- Prices are stored in Saudi riyals. Each order copies the exchange rates when it is made and keeps them for 24 hours.
- An order's address holds a signed secret (`src/lib/links.ts`). Whoever has the link can see the order, so changing `ORDER_LINK_SECRET` breaks links already sent.
- Public pages are cached for 5 minutes (`src/lib/catalog.ts`), so visitors do not reach the database. Call `updateTag("catalog")` after changing products, prices or rates.
- Every table has row level security with no policies. Only the server reads and writes them.
