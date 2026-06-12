import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireActiveMember } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { fmtUSD, toCents } from "@/lib/money";

export const runtime = "nodejs";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function POST(req: Request) {
  const me = await requireActiveMember();
  if (me instanceof NextResponse) return me;

  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const from = Number(body.from_member);
  const to = Number(body.to_member);
  if (!from || !to || from === to) {
    return NextResponse.json({ error: "Pick two different members." }, { status: 400 });
  }

  // Inactive members are outside the split, so a payment touching one
  // would silently vanish from the settlement board.
  const db = getDb();
  const fromRow = db.prepare("SELECT id, name FROM members WHERE id = ? AND active = 1").get(from) as
    | { id: number; name: string }
    | undefined;
  const toRow = db.prepare("SELECT id, name FROM members WHERE id = ? AND active = 1").get(to) as
    | { id: number; name: string }
    | undefined;
  if (!fromRow || !toRow) {
    return NextResponse.json({ error: "Pick two active members." }, { status: 400 });
  }

  const cents = toCents(body.amount);
  if (cents == null || cents <= 0) {
    return NextResponse.json({ error: "Amount must be a positive number." }, { status: 400 });
  }

  const date = body.date && DATE_RE.test(String(body.date)) ? String(body.date) : null;
  if (!date) return NextResponse.json({ error: "Date is required." }, { status: 400 });

  const note = body.note ? String(body.note).trim() : null;

  const id = Number(
    db
      .prepare(
        "INSERT INTO settlements (from_member, to_member, amount_cents, date, note, created_by) VALUES (?, ?, ?, ?, ?, ?)"
      )
      .run(from, to, cents, date, note, me.id).lastInsertRowid
  );

  logActivity(
    me.id,
    "settlement.add",
    `recorded ${fromRow.name} paying ${toRow.name} ${fmtUSD(cents)}`,
    "settlement",
    id
  );
  return NextResponse.json({ id }, { status: 201 });
}
