import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireActiveMember } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { fmtUSD, toCents } from "@/lib/money";

export const runtime = "nodejs";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const me = await requireActiveMember();
  if (me instanceof NextResponse) return me;

  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const db = getDb();
  const entry = db
    .prepare("SELECT id, kind, description, date FROM expenses WHERE id = ?")
    .get(Number(id)) as
    | { id: number; kind: string; description: string; date: string | null }
    | undefined;
  if (!entry) return NextResponse.json({ error: "Entry not found." }, { status: 404 });

  // Inactive members are outside the split, so money recorded against
  // them would silently vanish from the settlement board.
  const member = db
    .prepare("SELECT id, name FROM members WHERE id = ? AND active = 1")
    .get(Number(body.member_id)) as { id: number; name: string } | undefined;
  if (!member) {
    return NextResponse.json(
      { error: entry.kind === "income" ? "Pick an active member who received it." : "Pick an active member who paid." },
      { status: 400 }
    );
  }

  const cents = toCents(body.amount);
  if (cents == null || cents <= 0) {
    return NextResponse.json({ error: "Amount must be a positive number." }, { status: 400 });
  }

  const date = body.date && DATE_RE.test(String(body.date)) ? String(body.date) : entry.date;
  if (!date) {
    return NextResponse.json({ error: "Date is required." }, { status: 400 });
  }

  const note = body.note ? String(body.note).trim() : null;

  db.prepare(
    "INSERT INTO expense_payments (expense_id, member_id, amount_cents, date, note, created_by) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(entry.id, member.id, cents, date, note, me.id);

  logActivity(
    me.id,
    "payment.add",
    entry.kind === "income"
      ? `recorded ${member.name} receiving ${fmtUSD(cents)} on “${entry.description}”`
      : `recorded ${member.name} paying ${fmtUSD(cents)} on “${entry.description}”`,
    "entry",
    entry.id
  );
  return NextResponse.json({ ok: true }, { status: 201 });
}
