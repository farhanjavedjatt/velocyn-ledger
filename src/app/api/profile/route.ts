import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireMember } from "@/lib/auth";
import { logActivity } from "@/lib/activity";

export const runtime = "nodejs";

const TEXT_FIELDS = [
  "email",
  "bank_name",
  "account_title",
  "account_number",
  "iban",
  "payment_note",
] as const;

function cleanText(v: unknown): string | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  return s.slice(0, 200);
}

// Members edit their own profile only. Admin tools for other members
// (rename, role, access) live under /api/members/[id].
export async function PATCH(req: Request) {
  const me = await requireMember();
  if (me instanceof NextResponse) return me;

  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

  const db = getDb();
  const sets: string[] = [];
  const vals: Array<string | number | null> = [];
  let renamedTo: string | null = null;

  if ("name" in body) {
    const name = String(body.name || "").trim();
    if (!name) return NextResponse.json({ error: "Name is required." }, { status: 400 });
    const dup = db
      .prepare("SELECT id FROM members WHERE name = ? COLLATE NOCASE AND id != ?")
      .get(name, me.id);
    if (dup) {
      return NextResponse.json({ error: "That name is already on the team." }, { status: 409 });
    }
    if (name !== me.name) renamedTo = name;
    sets.push("name = ?");
    vals.push(name.slice(0, 80));
  }

  for (const field of TEXT_FIELDS) {
    if (field in body) {
      sets.push(`${field} = ?`);
      vals.push(cleanText(body[field]));
    }
  }

  if ("avatar_hue" in body) {
    const hue = Number(body.avatar_hue);
    if (!Number.isInteger(hue) || hue < 0 || hue > 359) {
      return NextResponse.json({ error: "Pick a color." }, { status: 400 });
    }
    sets.push("avatar_hue = ?");
    vals.push(hue);
  }

  if ("share_bank_info" in body) {
    sets.push("share_bank_info = ?");
    vals.push(body.share_bank_info ? 1 : 0);
  }

  if (sets.length === 0) return NextResponse.json({ ok: true });

  db.prepare(`UPDATE members SET ${sets.join(", ")} WHERE id = ?`).run(...vals, me.id);

  logActivity(
    me.id,
    "profile.update",
    renamedTo ? `renamed themselves to “${renamedTo}”` : "updated their profile",
    "member",
    me.id
  );
  return NextResponse.json({ ok: true });
}
