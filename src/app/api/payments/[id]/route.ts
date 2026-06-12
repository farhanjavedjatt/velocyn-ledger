import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { fmtUSD } from "@/lib/money";

export const runtime = "nodejs";

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin();
  if (me instanceof NextResponse) return me;

  const { id } = await ctx.params;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT p.id, p.amount_cents, m.name AS member_name, e.kind, e.description
       FROM expense_payments p
       JOIN members m ON m.id = p.member_id
       JOIN expenses e ON e.id = p.expense_id
       WHERE p.id = ?`
    )
    .get(Number(id)) as
    | { id: number; amount_cents: number; member_name: string; kind: string; description: string }
    | undefined;
  if (!row) return NextResponse.json({ error: "Payment not found." }, { status: 404 });

  db.prepare("DELETE FROM expense_payments WHERE id = ?").run(row.id);
  logActivity(
    me.id,
    "payment.delete",
    `deleted ${row.kind === "income" ? "receipt" : "payment"} of ${fmtUSD(row.amount_cents)} by ${
      row.member_name
    } on “${row.description}”`,
    "payment",
    row.id
  );
  return NextResponse.json({ ok: true });
}
