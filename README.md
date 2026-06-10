# Velocyn Ledger

Shared expense ledger and settlement board for the Velocyn Solutions team. No accounts, one shared book. Built with Next.js 16, Tailwind 4, and the SQLite engine built into Node 22, so there are no native modules and no separate database service to run.

## What it does

- Ledger of every agency expense with category, billing cycle, and notes
- Automatic USD to PKR conversion using the market rate from the purchase date, with the rate and PKR figure shown on each row
- Manual rate override per expense for when the bank charged something different
- Payments on an expense can be full, partial, or split across people. The status stamps (Paid, Partial, Pending) update from the recorded payments
- Settlement board: per-member balances, a who-owes-whom matrix with pairwise netting, and the fewest payments that clear the board
- Reimbursements between members, including part payments
- Team management with equal splitting across active members

## Run it locally

Requires Node 22.5 or newer.

```
npm install
npm run dev
```

The first run creates `data/ledger.db` seeded with the current ledger: the five items from the Google Sheet and all six members.

## Deploy on Railway

1. Push this folder to a GitHub repo, then in Railway create a new project from that repo. Or run `railway init` and `railway up` from this folder with the Railway CLI.
2. In the service settings add a Volume and mount it at `/data`.
3. Add an environment variable `DATABASE_PATH=/data/ledger.db`.
4. Generate a domain under Settings, then Networking.

The volume keeps the database across deploys. Without it the data resets on every redeploy. Railway sets `PORT` automatically and `next start` picks it up. The Node version comes from the `engines` field and `.node-version`.

## Exchange rates

Rates come from the open fawazahmed0 exchange dataset (daily mid-market snapshots, no API key, two independent hosts). Each purchase date is fetched once and cached in the database, so historical figures never drift. If a date has no snapshot the app walks back up to six days and shows the quote date it used. Future dates fall back to the latest rate. If the rate host is unreachable, the row shows a Get rate button to retry, and you can always set a manual rate by editing the expense.

## How settlement works

Every payment is cash a member fronted for the group. Each member's share is the total divided by the number of active members. The matrix nets each pair, so a debt only ever shows in one direction, and recorded reimbursements reduce it. Balances are derived from the matrix, which keeps the books summing to zero at all times. The math lives in `src/lib/settlement.ts` with its checks in `tests/settlement.test.ts`, runnable with `node --experimental-strip-types tests/settlement.test.ts`.

## A note on access

There is no login by design. Anyone with the URL can read and edit the ledger, so share the link only with the team. If you ever want a lock, a single shared passcode in Next middleware is a small addition.
