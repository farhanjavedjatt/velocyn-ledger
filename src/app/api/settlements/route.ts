import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { toCents } from "@/lib/money";

export const runtime = "nodejs";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const from = Number(body.from_member);
  const to = Number(body.to_member);
  if (!from || !to || from === to) {
    return NextResponse.json({ error: "Pick two different members." }, { status: 400 });
  }

  const db = getDb();
  const fromRow = db.prepare("SELECT id FROM members WHERE id = ?").get(from);
  const toRow = db.prepare("SELECT id FROM members WHERE id = ?").get(to);
  if (!fromRow || !toRow) {
    return NextResponse.json({ error: "Member not found." }, { status: 400 });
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
        "INSERT INTO settlements (from_member, to_member, amount_cents, date, note) VALUES (?, ?, ?, ?, ?)"
      )
      .run(from, to, cents, date, note).lastInsertRowid
  );

  return NextResponse.json({ id }, { status: 201 });
}
