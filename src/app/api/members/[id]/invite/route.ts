import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { generateInviteCode, requireAdmin } from "@/lib/auth";
import { logActivity } from "@/lib/activity";

export const runtime = "nodejs";

// Issue (or re-issue) an invite code. Claiming it sets fresh credentials,
// so this doubles as the "reset access" path for a locked-out member.
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin();
  if (me instanceof NextResponse) return me;

  const { id } = await ctx.params;
  const db = getDb();
  const member = db.prepare("SELECT id, name FROM members WHERE id = ?").get(Number(id)) as
    | { id: number; name: string }
    | undefined;
  if (!member) return NextResponse.json({ error: "Member not found." }, { status: 404 });

  let code = generateInviteCode();
  // The unique-ish space is huge, but collisions are cheap to dodge.
  while (db.prepare("SELECT id FROM members WHERE invite_code = ?").get(code)) {
    code = generateInviteCode();
  }
  db.prepare("UPDATE members SET invite_code = ? WHERE id = ?").run(code, member.id);

  logActivity(
    me.id,
    "member.invite",
    `issued an invite code for ${member.name}`,
    "member",
    member.id
  );
  return NextResponse.json({ invite_code: code });
}
