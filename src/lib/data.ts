import { getDb } from "./db";
import { backfillRates, getLatestRate } from "./fx";
import { computeSettlement } from "./settlement";
import { usdToPkr } from "./money";
import type { SessionMember } from "./auth";
import type { Entry, EntryStatus, Member, Payment, Settlement, Summary } from "./types";

interface MemberRow extends Omit<Member, "claimed" | "invite_code"> {
  password_hash: string | null;
  invite_code: string | null;
}

/**
 * What one member is allowed to see of another. Bank details disappear
 * unless the member shares them (you always see your own); invite codes
 * are for admins only; password hashes never leave the server.
 */
function publicMember(m: MemberRow, viewer: SessionMember): Member {
  const showBank = viewer.id === m.id || m.share_bank_info === 1;
  return {
    id: m.id,
    name: m.name,
    active: m.active,
    created_at: m.created_at,
    role: m.role,
    username: m.username,
    claimed: m.password_hash != null ? 1 : 0,
    email: m.email,
    avatar_hue: m.avatar_hue ?? 0,
    share_bank_info: m.share_bank_info,
    bank_name: showBank ? m.bank_name : null,
    account_title: showBank ? m.account_title : null,
    account_number: showBank ? m.account_number : null,
    iban: showBank ? m.iban : null,
    payment_note: showBank ? m.payment_note : null,
    invite_code: viewer.role === "admin" ? m.invite_code : null,
  };
}

export async function getSummary(viewer: SessionMember): Promise<Summary> {
  const db = getDb();

  const memberRows = db
    .prepare(
      `SELECT id, name, active, created_at, role, username, password_hash, invite_code,
              email, avatar_hue, share_bank_info, bank_name, account_title, account_number,
              iban, payment_note
       FROM members ORDER BY id`
    )
    .all() as unknown as MemberRow[];
  const members = memberRows.map((m) => publicMember(m, viewer));
  const me = members.find((m) => m.id === viewer.id);

  const entryRows = db
    .prepare(
      `SELECT e.id, e.kind, e.date, e.category, e.description, e.recurring, e.amount_cents,
              e.fx_rate, e.fx_source, e.notes, e.created_by, c.name AS created_by_name
       FROM expenses e LEFT JOIN members c ON c.id = e.created_by
       ORDER BY (e.date IS NULL) DESC, e.date DESC, e.id DESC`
    )
    .all() as unknown as Array<
    Omit<
      Entry,
      "payments" | "paid_cents" | "status" | "effective_rate" | "rate_quote_date" | "rate_source" | "pkr_amount"
    >
  >;

  const paymentRows = db
    .prepare(
      `SELECT p.id, p.expense_id, p.member_id, m.name AS member_name, p.amount_cents, p.date, p.note
       FROM expense_payments p JOIN members m ON m.id = p.member_id
       ORDER BY p.date, p.id`
    )
    .all() as unknown as Payment[];

  const settlements = db
    .prepare(
      `SELECT s.id, s.from_member, mf.name AS from_name, s.to_member, mt.name AS to_name,
              s.amount_cents, s.date, s.note
       FROM settlements s
       JOIN members mf ON mf.id = s.from_member
       JOIN members mt ON mt.id = s.to_member
       ORDER BY s.date DESC, s.id DESC`
    )
    .all() as unknown as Settlement[];

  // Backfill market rates for any entry date we have not seen yet.
  const datedEntries = entryRows.filter((e) => e.date);
  const knownRates = new Set(
    (db.prepare("SELECT date FROM fx_rates").all() as Array<{ date: string }>).map((r) => r.date)
  );
  const missingDates = [...new Set(datedEntries.map((e) => e.date as string))].filter(
    (d) => !knownRates.has(d)
  );
  if (missingDates.length > 0) {
    await backfillRates(missingDates);
  }

  const rateMap = new Map(
    (
      db.prepare("SELECT date, rate, quote_date, source FROM fx_rates").all() as Array<{
        date: string;
        rate: number;
        quote_date: string;
        source: string;
      }>
    ).map((r) => [r.date, r])
  );

  const paymentsByEntry = new Map<number, Payment[]>();
  for (const p of paymentRows) {
    const list = paymentsByEntry.get(p.expense_id) || [];
    list.push(p);
    paymentsByEntry.set(p.expense_id, list);
  }

  const stillMissing: string[] = [];
  const entries: Entry[] = entryRows.map((e) => {
    const payments = paymentsByEntry.get(e.id) || [];
    const paid_cents = payments.reduce((a, p) => a + p.amount_cents, 0);
    let status: EntryStatus = "pending";
    if (e.amount_cents != null && e.amount_cents > 0) {
      if (paid_cents >= e.amount_cents) status = "paid";
      else if (paid_cents > 0) status = "partial";
    } else if (paid_cents > 0) {
      // Money has moved on an item whose price is not set yet.
      status = "partial";
    }

    const market = e.date ? rateMap.get(e.date) : undefined;
    const effective_rate = e.fx_rate ?? market?.rate ?? null;
    if (e.date && e.amount_cents != null && effective_rate == null) {
      stillMissing.push(e.date);
    }

    return {
      ...e,
      payments,
      paid_cents,
      status,
      effective_rate,
      rate_quote_date: e.fx_rate != null ? e.date : market?.quote_date ?? null,
      rate_source: e.fx_rate != null ? "manual" : market ? market.source : null,
      pkr_amount:
        e.amount_cents != null && effective_rate != null
          ? usdToPkr(e.amount_cents, effective_rate)
          : null,
    };
  });

  // Expense payments are money fronted (+); income receipts are agency
  // money a member holds for the group (-). The settlement splits the net.
  const kindByEntry = new Map(entryRows.map((e) => [e.id, e.kind]));
  const contributions = paymentRows.map((p) => ({
    member_id: p.member_id,
    amount_cents: kindByEntry.get(p.expense_id) === "income" ? -p.amount_cents : p.amount_cents,
  }));

  const activeMembers = members.filter((m) => m.active === 1);
  const { balances, matrix, transfers, share_cents } = computeSettlement(
    activeMembers.map((m) => ({ id: m.id, name: m.name })),
    contributions,
    settlements.map((s) => ({
      from_member: s.from_member,
      to_member: s.to_member,
      amount_cents: s.amount_cents,
    }))
  );

  let spent_cents = 0;
  let earned_cents = 0;
  for (const p of paymentRows) {
    if (kindByEntry.get(p.expense_id) === "income") earned_cents += p.amount_cents;
    else spent_cents += p.amount_cents;
  }

  // An item with no amount set can still have real money paid on it, so
  // committed takes whichever is larger per entry. It can never be
  // smaller than the cash already moved.
  let committed_cents = 0;
  let expected_income_cents = 0;
  for (const e of entries) {
    const v = Math.max(e.amount_cents ?? 0, e.paid_cents);
    if (e.kind === "income") expected_income_cents += v;
    else committed_cents += v;
  }

  const outstanding_cents = balances.reduce((a, b) => a + Math.max(0, b.net_cents), 0);

  let spent_pkr: number | null = 0;
  let earned_pkr: number | null = 0;
  for (const e of entries) {
    if (e.amount_cents == null) continue;
    if (e.kind === "income") {
      if (earned_pkr == null) continue;
      earned_pkr = e.pkr_amount == null ? null : earned_pkr + e.pkr_amount;
    } else {
      if (spent_pkr == null) continue;
      spent_pkr = e.pkr_amount == null ? null : spent_pkr + e.pkr_amount;
    }
  }

  const latest = await getLatestRate();

  return {
    me: me!,
    members,
    entries,
    settlements,
    totals: {
      spent_cents,
      earned_cents,
      committed_cents,
      expected_income_cents,
      outstanding_cents,
      spent_pkr,
      earned_pkr,
      share_cents,
      active_count: activeMembers.length,
    },
    balances,
    matrix,
    transfers,
    rates: { today: latest?.rate ?? null, today_quote_date: latest?.quote_date ?? null },
    missing_rates: [...new Set(stillMissing)],
  };
}
