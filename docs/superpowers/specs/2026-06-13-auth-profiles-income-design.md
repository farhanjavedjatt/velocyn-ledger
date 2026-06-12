# Velocyn Ledger: Accounts, Roles, Profiles, and Income

Date: 2026-06-13
Status: Approved for implementation (owner granted full design authority in the request)

## Goal

Turn the open shared ledger into a members-only book with per-member logins,
a single seeded admin (Farhan J) who can grant admin to others, member
profiles with optionally-shared bank details shown on hover, and income
tracking alongside expenses. Keep the zero-native-dependency philosophy
(node:sqlite, no auth service) and the existing paper-ledger aesthetic.

## Constraints

- Existing `data/ledger.db` holds real records. All schema changes are
  additive migrations; no data loss, no recreate.
- No new runtime dependencies. Password hashing uses `node:crypto` scrypt;
  sessions live in SQLite.
- The app stays a single-page client app backed by API routes. Page-level
  auth happens in a server component wrapper; every API route enforces
  authorization itself (UI hiding is not security).

## Authentication

- `members` gains `username`, `password_hash`, `role`, `invite_code`, and
  profile columns (below). Farhan J is migrated to `role = 'admin'`.
- Passwords: scrypt (N=16384, r=8, p=1), 16-byte salt, stored as
  `scrypt:N:r:p:salt:hash`. Verified with `timingSafeEqual`.
- Sessions: 32-byte random token in an httpOnly `vl_session` cookie
  (SameSite=Lax, Secure in production, 30-day sliding expiry). The DB
  stores only the SHA-256 of the token. Expired rows are pruned lazily.
- First run: if no member has a password, `/login` shows a one-time
  "claim the admin account" form (username + password) bound to the
  member with `role='admin'`. Once claimed it never shows again.
- Everyone else joins with an invite code: admin generates a code per
  member from the Team tab, shares it out of band; the member enters it
  on `/login`, picks a username and password, and the account is claimed.
  Re-issuing a code is also the admin "reset access" path.
- Logged-in members can change their own password.
- Login attempts are rate limited in memory (10 per 15 minutes per
  username+IP) to slow guessing.

## Authorization

- Roles: `admin` and `member`. Any number of admins; Farhan J is the
  first. Admins can promote and demote others. The last remaining admin
  cannot be demoted or deactivated, so the books always have an owner.
- Admin-only (server-enforced): every DELETE endpoint (expenses/income,
  payments/receipts, settlement records, members), adding members,
  activating/deactivating, role changes, invite codes.
- Any authenticated member: read everything, add and edit ledger entries,
  record payments/receipts and settlements, edit their own profile.
- Bank details are personal: only the member edits their own; when their
  "share bank details" toggle is off the server strips those fields from
  API responses for everyone but the member themself.

## Profiles and hover cards

Profile fields on `members`: `email`, `avatar_hue` (0-359, drives the
initials avatar), `bank_name`, `account_title`, `account_number`, `iban`,
`payment_note` (free text, e.g. "JazzCash 0300..."), `share_bank_info`
(default on). A profile modal lets each member edit their own details and
change their password.

A reusable `MemberChip` renders every member name in the app (payments,
balances, transfers, settlement history, team list, activity). Hover or
tap opens a profile card: avatar, name, role stamp, current balance
(gets back / owes / settled), and bank details with copy-to-clipboard
buttons when shared. Works on touch via tap; dismisses on tap-out/Escape.

## Income

Income reuses the entries machinery instead of a parallel table: the
`expenses` table gains `kind TEXT CHECK (kind IN ('expense','income'))
DEFAULT 'expense'`. An income entry has the same shape as an expense
(amount may be TBD, FX at the entry date, notes, recurring for
retainers); its "payments" rows are receipts: money a member personally
collected for the agency.

Settlement: a receipt is a negative front. `computeSettlement` takes a
signed contribution per member (expense payments positive, income
receipts negative); shares split `spend - income` equally, so a member
who collects income automatically owes the rest their cut, and the
existing matrix/transfer plan distributes it. All invariants (zero-sum,
net identity, one-cent spread, transfers clear the board) must keep
holding with negative inputs — covered by new test scenarios.

UI: the Ledger tab gets All / Expenses / Income filter pills, an "Add
income" button, green positive amounts for income, and Received /
Partial / Pending stamps. Header stats become: Spent, Earned, Share each
(of net), Unsettled, Committed.

## Audit log and attribution

New `activity_log` table: actor, action, entity, entity id, human detail,
timestamp. Logged: logins and claims, create/edit/delete on entries,
payments, settlements, members, role changes, invite issuance, profile
and password changes (never values). A new Activity tab shows the trail
to every member; deletes are admin-only but visible to all, which is the
accountability story for a partners' book. Ledger rows record
`created_by` and show "added by".

## Architecture

- `src/lib/db.ts`: `PRAGMA user_version` migrations; v1 baseline, v2 this
  feature set. Seeds `role='admin'` for Farhan J (fallback: lowest id).
- `src/lib/auth.ts`: hashing, session create/verify/destroy, cookie
  handling, `requireMember` / `requireAdmin` guards, rate limiter.
- `src/lib/activity.ts`: `logActivity` helper + reader.
- API: `/api/auth/{bootstrap,setup,login,claim,logout,password}`,
  `/api/me`, `/api/profile`, `/api/members/[id]` extended (role, name),
  `/api/members/[id]/invite`, `/api/activity`. Existing mutation routes
  gain guards; DELETEs require admin. `/api/summary` requires a session
  and strips private bank fields.
- Pages: `/login` (login + claim + first-run setup), `/` becomes a server
  component that verifies the session and renders the client `App` with
  the current member; logged-out users are redirected.
- Components: `App` (former page body + user menu), `LedgerView`
  (kind-aware), `MemberChip`/`ProfileCard`, `ProfileModal`,
  `ActivityView`, `TeamView` (roles, invites, admin controls), `ui.tsx`
  additions (Avatar, role stamp).

## Error handling

Unauthenticated API calls return 401 and the client redirects to
`/login`; forbidden actions return 403 with a plain-English message
surfaced in the existing notice bar. Invalid invite codes and login
failures return uniform messages that do not leak which part was wrong.

## Testing

- `tests/settlement.test.ts` extended: income receipts (single and
  split), income larger than spend (negative shares), mixed history with
  reimbursements — all existing invariants asserted on every scenario.
- `tests/auth.test.ts`: scrypt round-trip, tampered hash rejected,
  session token hashing.
- Migration verified against a copy of the live `data/ledger.db` (all
  rows intact, Farhan J admin, version bumped).
- End-to-end pass with a scratch database via the running dev server:
  first-run setup, login, member claim via invite, role grant, delete
  visibility and 403 enforcement for non-admins, income entry math,
  hover card bank details and privacy toggle.
