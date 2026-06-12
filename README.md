# Velocyn Ledger

Shared expense and income ledger with a settlement board for the Velocyn Solutions team. Members-only, with per-member accounts and one admin-owned book. Built with Next.js 16, Tailwind 4, and the SQLite engine built into Node 22, so there are no native modules, no auth service, and no separate database to run.

## What it does

- Ledger of every agency expense and income item with category, billing cycle, and notes
- Automatic USD to PKR conversion using the market rate from the entry date, with the rate and PKR figure shown on each row
- Manual rate override per entry for when the bank charged something different
- Payments on an expense can be full, partial, or split across people; income receipts work the same way. The status stamps (Paid/Received, Partial, Pending) update from the records
- Settlement board: per-member balances, a who-owes-whom matrix with pairwise netting, and the fewest payments that clear the board. Income a member collects counts against their balance, so the board also distributes earnings
- Reimbursements between members, including part payments
- Member profiles with avatar color, email, and bank details. Hover (or tap) any name to see who they are, where their balance stands, and how to pay them, with copy buttons. Each member chooses whether to share their bank details
- Team management with equal splitting across active members
- Activity trail: every add, edit, delete, sign-in, and role change is logged with who did it, visible to the whole team

## Accounts and roles

- Sign-in is username + password. Passwords are hashed with scrypt from `node:crypto`; sessions live in SQLite behind an httpOnly cookie. No third-party auth service.
- On first run the ledger is unclaimed: the login page shows a one-time setup that claims the admin account (Farhan J). After that it never appears again.
- Everyone else joins with an invite code the admin issues from the Team tab. Re-issuing a code for a member resets their access (new username/password, old sessions revoked).
- Two roles. **Admins** can do everything: delete entries, payments, and settlement records, manage the team, grant and revoke admin. **Members** can read everything, add and edit entries, record payments and settlements, and manage their own profile — but cannot delete anything. The server enforces this on every route; the last admin can never be demoted or removed.
- Bank details are personal: a member who turns sharing off hides them from everyone, including admins.

## Run it locally

Requires Node 22.5 or newer.

```
npm install
npm run dev
```

The first run creates `data/ledger.db` seeded with the current ledger: the five items from the Google Sheet and all six members. An existing database upgrades itself in place (additive migrations tracked with `PRAGMA user_version`); no data is touched.

## Deploy on Railway

1. Push this folder to a GitHub repo, then in Railway create a new project from that repo. Or run `railway init` and `railway up` from this folder with the Railway CLI.
2. In the service settings add a Volume and mount it at `/data`.
3. Add an environment variable `DATABASE_PATH=/data/ledger.db`.
4. Generate a domain under Settings, then Networking.

The volume keeps the database across deploys. Without it the data resets on every redeploy. Railway sets `PORT` automatically and `next start` picks it up. The Node version comes from the `engines` field and `.node-version`. Session cookies are marked Secure in production, so serve over HTTPS (Railway domains are).

## Exchange rates

Rates come from the open fawazahmed0 exchange dataset (daily mid-market snapshots, no API key, two independent hosts). Each entry date is fetched once and cached in the database, so historical figures never drift. If a date has no snapshot the app walks back up to six days and shows the quote date it used. Future dates fall back to the latest rate. If the rate host is unreachable, the row shows a Get rate button to retry, and you can always set a manual rate by editing the entry.

## How settlement works

Every contribution is signed cash a member moved for the group: an expense payment is positive (they fronted money), an income receipt is negative (they collected agency money and hold it for everyone). Each member's share is the net total — spend minus income — divided by the number of active members, allocated to exact whole cents. The matrix nets each pair, so a debt only ever shows in one direction, and recorded reimbursements reduce it. Balances are derived from the matrix, which keeps the books summing to zero at all times. The math lives in `src/lib/settlement.ts` with its checks in `tests/settlement.test.ts`; auth primitives are covered in `tests/auth.test.ts`. Run both with:

```
node --experimental-strip-types tests/settlement.test.ts
node --experimental-strip-types tests/auth.test.ts
```
