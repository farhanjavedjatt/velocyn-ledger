import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAdmin, requireActiveMember } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { fmtUSD, toCents } from "@/lib/money";

export const runtime = "nodejs";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const RECURRING = new Set(["one_time", "monthly", "yearly"]);

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const me = await requireActiveMember();
  if (me instanceof NextResponse) return me;

  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const db = getDb();
  const existing = db
    .prepare("SELECT id, kind, description FROM expenses WHERE id = ?")
    .get(Number(id)) as { id: number; kind: string; description: string } | undefined;
  if (!existing) return NextResponse.json({ error: "Entry not found." }, { status: 404 });

  const sets: string[] = [];
  const vals: Array<string | number | null> = [];

  if ("description" in body) {
    const d = String(body.description || "").trim();
    if (!d) return NextResponse.json({ error: "Description is required." }, { status: 400 });
    sets.push("description = ?");
    vals.push(d);
  }
  if ("date" in body) {
    const date = body.date ? String(body.date) : null;
    if (date && !DATE_RE.test(date)) {
      return NextResponse.json({ error: "Date must be YYYY-MM-DD." }, { status: 400 });
    }
    sets.push("date = ?");
    vals.push(date);
  }
  if ("category" in body) {
    const fallback = existing.kind === "income" ? "Client work" : "Services";
    sets.push("category = ?");
    vals.push(String(body.category || fallback).trim() || fallback);
  }
  if ("recurring" in body && RECURRING.has(body.recurring)) {
    sets.push("recurring = ?");
    vals.push(body.recurring);
  }
  if ("notes" in body) {
    sets.push("notes = ?");
    vals.push(body.notes ? String(body.notes).trim() : null);
  }
  if ("amount" in body) {
    if (body.amount === null || String(body.amount).trim() === "") {
      sets.push("amount_cents = ?");
      vals.push(null);
    } else {
      const cents = toCents(body.amount);
      if (cents == null || cents <= 0) {
        return NextResponse.json({ error: "Amount must be a positive number." }, { status: 400 });
      }
      sets.push("amount_cents = ?");
      vals.push(cents);
    }
  }
  if ("fx_rate" in body) {
    if (body.fx_rate === null || String(body.fx_rate).trim() === "") {
      sets.push("fx_rate = ?", "fx_source = ?");
      vals.push(null, null);
    } else {
      const r = parseFloat(String(body.fx_rate));
      if (!isFinite(r) || r <= 0) {
        return NextResponse.json({ error: "Rate must be a positive number." }, { status: 400 });
      }
      sets.push("fx_rate = ?", "fx_source = ?");
      vals.push(r, "manual");
    }
  }

  if (sets.length === 0) return NextResponse.json({ ok: true });

  db.prepare(`UPDATE expenses SET ${sets.join(", ")} WHERE id = ?`).run(...vals, Number(id));
  logActivity(
    me.id,
    "entry.edit",
    `edited ${existing.kind} “${existing.description}”`,
    "entry",
    existing.id
  );
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin();
  if (me instanceof NextResponse) return me;

  const { id } = await ctx.params;
  const db = getDb();
  const existing = db
    .prepare("SELECT id, kind, description, amount_cents FROM expenses WHERE id = ?")
    .get(Number(id)) as
    | { id: number; kind: string; description: string; amount_cents: number | null }
    | undefined;
  if (!existing) return NextResponse.json({ error: "Entry not found." }, { status: 404 });

  const payments = (
    db.prepare("SELECT COUNT(*) AS c FROM expense_payments WHERE expense_id = ?").get(existing.id) as {
      c: number;
    }
  ).c;

  db.prepare("DELETE FROM expenses WHERE id = ?").run(existing.id);
  logActivity(
    me.id,
    "entry.delete",
    `deleted ${existing.kind} “${existing.description}” (${
      existing.amount_cents != null ? fmtUSD(existing.amount_cents) : "amount TBD"
    })${payments > 0 ? ` and ${payments} ${payments === 1 ? "record" : "records"}` : ""}`,
    "entry",
    existing.id
  );
  return NextResponse.json({ ok: true });
}
