import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireActiveMember } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { fmtUSD, toCents } from "@/lib/money";

export const runtime = "nodejs";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const RECURRING = new Set(["one_time", "monthly", "yearly"]);

// Creates a ledger entry. kind: "expense" (default) or "income"; an
// income entry's payments are receipts of agency money.
export async function POST(req: Request) {
  const me = await requireActiveMember();
  if (me instanceof NextResponse) return me;

  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const kind = body.kind === "income" ? "income" : "expense";

  const description = String(body.description || "").trim();
  if (!description) {
    return NextResponse.json({ error: "Description is required." }, { status: 400 });
  }

  const date = body.date ? String(body.date) : null;
  if (date && !DATE_RE.test(date)) {
    return NextResponse.json({ error: "Date must be YYYY-MM-DD." }, { status: 400 });
  }

  const recurring = RECURRING.has(body.recurring) ? body.recurring : "one_time";
  const defaultCategory = kind === "income" ? "Client work" : "Services";
  const category = String(body.category || defaultCategory).trim() || defaultCategory;
  const notes = body.notes ? String(body.notes).trim() : null;

  let amount_cents: number | null = null;
  if (body.amount !== undefined && body.amount !== null && String(body.amount).trim() !== "") {
    amount_cents = toCents(body.amount);
    if (amount_cents == null || amount_cents <= 0) {
      return NextResponse.json({ error: "Amount must be a positive number." }, { status: 400 });
    }
  }

  const db = getDb();
  const entryId = Number(
    db
      .prepare(
        "INSERT INTO expenses (kind, date, category, description, recurring, amount_cents, notes, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
      )
      .run(kind, date, category, description, recurring, amount_cents, notes, me.id)
      .lastInsertRowid
  );

  // Optional: record who paid (or received) it right away, the common case.
  const ip = body.initial_payment;
  if (ip && ip.member_id && amount_cents != null) {
    const member = db
      .prepare("SELECT id FROM members WHERE id = ? AND active = 1")
      .get(Number(ip.member_id));
    const payDate = ip.date && DATE_RE.test(String(ip.date)) ? String(ip.date) : date;
    if (member && payDate) {
      const payCents =
        ip.amount !== undefined && String(ip.amount).trim() !== ""
          ? toCents(ip.amount)
          : amount_cents;
      if (payCents != null && payCents > 0) {
        db.prepare(
          "INSERT INTO expense_payments (expense_id, member_id, amount_cents, date, created_by) VALUES (?, ?, ?, ?, ?)"
        ).run(entryId, Number(ip.member_id), payCents, payDate, me.id);
      }
    }
  }

  logActivity(
    me.id,
    "entry.add",
    `added ${kind} “${description}” (${amount_cents != null ? fmtUSD(amount_cents) : "amount TBD"})`,
    "entry",
    entryId
  );
  return NextResponse.json({ id: entryId }, { status: 201 });
}
