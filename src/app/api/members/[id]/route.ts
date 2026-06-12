import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { computeSettlement } from "@/lib/settlement";

export const runtime = "nodejs";

function signedContributions(db: ReturnType<typeof getDb>) {
  return (
    db
      .prepare(
        `SELECT p.member_id,
                CASE WHEN e.kind = 'income' THEN -p.amount_cents ELSE p.amount_cents END AS amount_cents
         FROM expense_payments p JOIN expenses e ON e.id = p.expense_id`
      )
      .all() as Array<{ member_id: number; amount_cents: number }>
  );
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin();
  if (me instanceof NextResponse) return me;

  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const db = getDb();
  const member = db
    .prepare("SELECT id, name, active, role FROM members WHERE id = ?")
    .get(Number(id)) as { id: number; name: string; active: number; role: string } | undefined;
  if (!member) return NextResponse.json({ error: "Member not found." }, { status: 404 });

  if ("active" in body) {
    if (typeof body.active !== "boolean") {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }
    if (!body.active) {
      const active = db.prepare("SELECT id, name FROM members WHERE active = 1").all() as Array<{
        id: number;
        name: string;
      }>;
      if (active.length <= 1) {
        return NextResponse.json(
          { error: "At least one member must stay active." },
          { status: 400 }
        );
      }
      const settlements = db
        .prepare("SELECT from_member, to_member, amount_cents FROM settlements")
        .all() as Array<{ from_member: number; to_member: number; amount_cents: number }>;
      const { balances } = computeSettlement(active, signedContributions(db), settlements);
      const bal = balances.find((b) => b.member_id === member.id);
      if (bal && bal.net_cents !== 0) {
        return NextResponse.json(
          { error: "Settle this member's balance before deactivating them." },
          { status: 400 }
        );
      }
    }
    db.prepare("UPDATE members SET active = ? WHERE id = ?").run(body.active ? 1 : 0, member.id);
    logActivity(
      me.id,
      "member.active",
      `${body.active ? "activated" : "deactivated"} ${member.name}`,
      "member",
      member.id
    );
  }

  if ("role" in body) {
    const role = body.role === "admin" ? "admin" : body.role === "member" ? "member" : null;
    if (!role) return NextResponse.json({ error: "Invalid role." }, { status: 400 });
    if (role !== member.role) {
      if (member.role === "admin") {
        const admins = db
          .prepare("SELECT COUNT(*) AS c FROM members WHERE role = 'admin'")
          .get() as { c: number };
        if (admins.c <= 1) {
          return NextResponse.json(
            { error: "The ledger needs at least one admin." },
            { status: 400 }
          );
        }
      }
      db.prepare("UPDATE members SET role = ? WHERE id = ?").run(role, member.id);
      logActivity(
        me.id,
        "member.role",
        role === "admin" ? `made ${member.name} an admin` : `removed admin from ${member.name}`,
        "member",
        member.id
      );
    }
  }

  if ("name" in body) {
    const name = String(body.name || "").trim();
    if (!name) return NextResponse.json({ error: "Name is required." }, { status: 400 });
    const dup = db
      .prepare("SELECT id FROM members WHERE name = ? COLLATE NOCASE AND id != ?")
      .get(name, member.id);
    if (dup) {
      return NextResponse.json({ error: "That name is already on the team." }, { status: 409 });
    }
    if (name !== member.name) {
      db.prepare("UPDATE members SET name = ? WHERE id = ?").run(name.slice(0, 80), member.id);
      logActivity(
        me.id,
        "member.rename",
        `renamed ${member.name} to “${name}”`,
        "member",
        member.id
      );
    }
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin();
  if (me instanceof NextResponse) return me;

  const { id } = await ctx.params;
  const db = getDb();
  const mid = Number(id);

  if (mid === me.id) {
    return NextResponse.json(
      { error: "You cannot remove yourself. Ask another admin." },
      { status: 400 }
    );
  }

  const member = db.prepare("SELECT id, name FROM members WHERE id = ?").get(mid) as
    | { id: number; name: string }
    | undefined;
  if (!member) return NextResponse.json({ error: "Member not found." }, { status: 404 });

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

  // The member may still be referenced as the creator of records that
  // belong to other people's money. Attribution moves to the activity
  // log (which stores names in plain text); the rows themselves stay.
  db.exec("BEGIN");
  try {
    db.prepare("UPDATE expenses SET created_by = NULL WHERE created_by = ?").run(mid);
    db.prepare("UPDATE expense_payments SET created_by = NULL WHERE created_by = ?").run(mid);
    db.prepare("UPDATE settlements SET created_by = NULL WHERE created_by = ?").run(mid);
    db.prepare("DELETE FROM members WHERE id = ?").run(mid);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  logActivity(me.id, "member.remove", `removed ${member.name} from the team`, "member", mid);
  return NextResponse.json({ ok: true });
}
