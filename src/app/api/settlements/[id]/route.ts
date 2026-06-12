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
      `SELECT s.id, s.amount_cents, mf.name AS from_name, mt.name AS to_name
       FROM settlements s
       JOIN members mf ON mf.id = s.from_member
       JOIN members mt ON mt.id = s.to_member
       WHERE s.id = ?`
    )
    .get(Number(id)) as
    | { id: number; amount_cents: number; from_name: string; to_name: string }
    | undefined;
  if (!row) return NextResponse.json({ error: "Record not found." }, { status: 404 });

  db.prepare("DELETE FROM settlements WHERE id = ?").run(row.id);
  logActivity(
    me.id,
    "settlement.delete",
    `deleted the record of ${row.from_name} paying ${row.to_name} ${fmtUSD(row.amount_cents)}`,
    "settlement",
    row.id
  );
  return NextResponse.json({ ok: true });
}
