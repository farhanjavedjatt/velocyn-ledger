import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { toCents } from "@/lib/money";

export const runtime = "nodejs";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const RECURRING = new Set(["one_time", "monthly", "yearly"]);

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const description = String(body.description || "").trim();
  if (!description) {
    return NextResponse.json({ error: "Description is required." }, { status: 400 });
  }

  const date = body.date ? String(body.date) : null;
  if (date && !DATE_RE.test(date)) {
    return NextResponse.json({ error: "Date must be YYYY-MM-DD." }, { status: 400 });
  }

  const recurring = RECURRING.has(body.recurring) ? body.recurring : "one_time";
  const category = String(body.category || "Services").trim() || "Services";
  const notes = body.notes ? String(body.notes).trim() : null;

  let amount_cents: number | null = null;
  if (body.amount !== undefined && body.amount !== null && String(body.amount).trim() !== "") {
    amount_cents = toCents(body.amount);
    if (amount_cents == null || amount_cents <= 0) {
      return NextResponse.json({ error: "Amount must be a positive number." }, { status: 400 });
    }
  }

  const db = getDb();
  const expenseId = Number(
    db
      .prepare(
        "INSERT INTO expenses (date, category, description, recurring, amount_cents, notes) VALUES (?, ?, ?, ?, ?, ?)"
      )
      .run(date, category, description, recurring, amount_cents, notes).lastInsertRowid
  );

  // Optional: record who paid it right away (the common case).
  const ip = body.initial_payment;
  if (ip && ip.member_id && amount_cents != null) {
    const member = db.prepare("SELECT id FROM members WHERE id = ?").get(Number(ip.member_id));
    const payDate = ip.date && DATE_RE.test(String(ip.date)) ? String(ip.date) : date;
    if (member && payDate) {
      const payCents =
        ip.amount !== undefined && String(ip.amount).trim() !== ""
          ? toCents(ip.amount)
          : amount_cents;
      if (payCents != null && payCents > 0) {
        db.prepare(
          "INSERT INTO expense_payments (expense_id, member_id, amount_cents, date) VALUES (?, ?, ?, ?)"
        ).run(expenseId, Number(ip.member_id), payCents, payDate);
      }
    }
  }

  return NextResponse.json({ id: expenseId }, { status: 201 });
}
