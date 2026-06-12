import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { generateInviteCode, requireAdmin } from "@/lib/auth";
import { logActivity } from "@/lib/activity";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const me = await requireAdmin();
  if (me instanceof NextResponse) return me;

  const body = await req.json().catch(() => null);
  const name = String(body?.name || "").trim();
  if (!name) return NextResponse.json({ error: "Name is required." }, { status: 400 });

  const db = getDb();
  const dup = db.prepare("SELECT id FROM members WHERE name = ? COLLATE NOCASE").get(name);
  if (dup) return NextResponse.json({ error: "That name is already on the team." }, { status: 409 });

  let code = generateInviteCode();
  while (db.prepare("SELECT id FROM members WHERE invite_code = ?").get(code)) {
    code = generateInviteCode();
  }

  const id = Number(
    db.prepare("INSERT INTO members (name, invite_code) VALUES (?, ?)").run(name, code)
      .lastInsertRowid
  );
  db.prepare("UPDATE members SET avatar_hue = ? WHERE id = ?").run((id * 137) % 360, id);

  logActivity(me.id, "member.add", `added ${name} to the team`, "member", id);
  return NextResponse.json({ id, invite_code: code }, { status: 201 });
}
