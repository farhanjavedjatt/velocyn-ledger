import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { computeSettlement } from "@/lib/settlement";

export const runtime = "nodejs";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  if (!body || typeof body.active !== "boolean") {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const db = getDb();
  const member = db.prepare("SELECT id, active FROM members WHERE id = ?").get(Number(id)) as
    | { id: number; active: number }
    | undefined;
  if (!member) return NextResponse.json({ error: "Member not found." }, { status: 404 });

  if (!body.active) {
    const active = db.prepare("SELECT id, name FROM members WHERE active = 1").all() as Array<{
      id: number;
      name: string;
    }>;
    if (active.length <= 1) {
      return NextResponse.json({ error: "At least one member must stay active." }, { status: 400 });
    }
    const payments = db
      .prepare("SELECT member_id, amount_cents FROM expense_payments")
      .all() as Array<{ member_id: number; amount_cents: number }>;
    const settlements = db
      .prepare("SELECT from_member, to_member, amount_cents FROM settlements")
      .all() as Array<{ from_member: number; to_member: number; amount_cents: number }>;
    const { balances } = computeSettlement(active, payments, settlements);
    const bal = balances.find((b) => b.member_id === member.id);
    if (bal && bal.net_cents !== 0) {
      return NextResponse.json(
        { error: "Settle this member's balance before deactivating them." },
        { status: 400 }
      );
    }
  }

  db.prepare("UPDATE members SET active = ? WHERE id = ?").run(body.active ? 1 : 0, member.id);
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const db = getDb();
  const mid = Number(id);

  const used =
    (db.prepare("SELECT COUNT(*) AS c FROM expense_payments WHERE member_id = ?").get(mid) as { c: number }).c +
    (db
      .prepare("SELECT COUNT(*) AS c FROM settlements WHERE from_member = ? OR to_member = ?")
      .get(mid, mid) as { c: number }).c;

  if (used > 0) {
    return NextResponse.json(
      { error: "This member has recorded money. Deactivate them instead of removing." },
      { status: 400 }
    );
  }

  const res = db.prepare("DELETE FROM members WHERE id = ?").run(mid);
  if (res.changes === 0) {
    return NextResponse.json({ error: "Member not found." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
