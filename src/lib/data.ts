import { getDb } from "./db";
import { backfillRates, getLatestRate } from "./fx";
import { computeSettlement } from "./settlement";
import { usdToPkr } from "./money";
import type { Expense, ExpenseStatus, Member, Payment, Settlement, Summary } from "./types";

export async function getSummary(): Promise<Summary> {
  const db = getDb();

  const members = db
    .prepare("SELECT id, name, active, created_at FROM members ORDER BY id")
    .all() as unknown as Member[];

  const expenseRows = db
    .prepare(
      `SELECT id, date, category, description, recurring, amount_cents, fx_rate, fx_source, notes, created_at
       FROM expenses
       ORDER BY (date IS NULL) DESC, date DESC, id DESC`
    )
    .all() as unknown as Array<Omit<Expense, "payments" | "paid_cents" | "status" | "effective_rate" | "rate_quote_date" | "rate_source" | "pkr_amount">>;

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

  // Backfill market rates for any expense date we have not seen yet.
  const datedExpenses = expenseRows.filter((e) => e.date);
  const knownRates = new Set(
    (db.prepare("SELECT date FROM fx_rates").all() as Array<{ date: string }>).map((r) => r.date)
  );
  const missingDates = [...new Set(datedExpenses.map((e) => e.date as string))].filter(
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

  const paymentsByExpense = new Map<number, Payment[]>();
  for (const p of paymentRows) {
    const list = paymentsByExpense.get(p.expense_id) || [];
    list.push(p);
    paymentsByExpense.set(p.expense_id, list);
  }

  const stillMissing: string[] = [];
  const expenses: Expense[] = expenseRows.map((e) => {
    const payments = paymentsByExpense.get(e.id) || [];
    const paid_cents = payments.reduce((a, p) => a + p.amount_cents, 0);
    let status: ExpenseStatus = "pending";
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

  const activeMembers = members.filter((m) => m.active === 1);
  const { balances, matrix, transfers, share_cents } = computeSettlement(
    activeMembers.map((m) => ({ id: m.id, name: m.name })),
    paymentRows.map((p) => ({ member_id: p.member_id, amount_cents: p.amount_cents })),
    settlements.map((s) => ({
      from_member: s.from_member,
      to_member: s.to_member,
      amount_cents: s.amount_cents,
    }))
  );

  const spent_cents = paymentRows.reduce((a, p) => a + p.amount_cents, 0);
  // An item with no amount set can still have real money paid on it, so
  // committed takes whichever is larger per expense. It can never be
  // smaller than spent.
  const committed_cents = expenses.reduce(
    (a, e) => a + Math.max(e.amount_cents ?? 0, e.paid_cents),
    0
  );
  const outstanding_cents = balances.reduce((a, b) => a + Math.max(0, b.net_cents), 0);

  let spent_pkr: number | null = 0;
  for (const e of expenses) {
    if (e.amount_cents == null) continue;
    if (e.pkr_amount == null) {
      spent_pkr = null;
      break;
    }
    spent_pkr += e.pkr_amount;
  }

  const latest = await getLatestRate();

  return {
    members,
    expenses,
    settlements,
    totals: {
      spent_cents,
      committed_cents,
      outstanding_cents,
      spent_pkr,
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
