import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { toCents } from "@/lib/money";

export const runtime = "nodejs";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const db = getDb();
  const expense = db.prepare("SELECT id, date FROM expenses WHERE id = ?").get(Number(id)) as
    | { id: number; date: string | null }
    | undefined;
  if (!expense) return NextResponse.json({ error: "Expense not found." }, { status: 404 });

  const member = db.prepare("SELECT id FROM members WHERE id = ?").get(Number(body.member_id));
  if (!member) return NextResponse.json({ error: "Pick who paid." }, { status: 400 });

  const cents = toCents(body.amount);
  if (cents == null || cents <= 0) {
    return NextResponse.json({ error: "Amount must be a positive number." }, { status: 400 });
  }

  const date = body.date && DATE_RE.test(String(body.date)) ? String(body.date) : expense.date;
  if (!date) {
    return NextResponse.json({ error: "Payment date is required." }, { status: 400 });
  }

  const note = body.note ? String(body.note).trim() : null;

  db.prepare(
    "INSERT INTO expense_payments (expense_id, member_id, amount_cents, date, note) VALUES (?, ?, ?, ?, ?)"
  ).run(expense.id, Number(body.member_id), cents, date, note);

  return NextResponse.json({ ok: true }, { status: 201 });
}
