import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { destroyMemberSessions, generateInviteCode, requireAdmin } from "@/lib/auth";
import { logActivity } from "@/lib/activity";

export const runtime = "nodejs";

// Issue (or re-issue) an invite code. For a member who already signed up
// this is a real access reset: their password stops working and every
// session dies right now, not when the code is eventually claimed.
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin();
  if (me instanceof NextResponse) return me;

  const { id } = await ctx.params;
  const db = getDb();
  const member = db
    .prepare("SELECT id, name, password_hash FROM members WHERE id = ?")
    .get(Number(id)) as { id: number; name: string; password_hash: string | null } | undefined;
  if (!member) return NextResponse.json({ error: "Member not found." }, { status: 404 });

  if (member.id === me.id) {
    return NextResponse.json(
      { error: "You cannot reset your own access. Change your password from your profile." },
      { status: 400 }
    );
  }

  let code = generateInviteCode();
  // The code space is huge, but collisions are cheap to dodge.
  while (db.prepare("SELECT id FROM members WHERE invite_code = ?").get(code)) {
    code = generateInviteCode();
  }
  db.prepare("UPDATE members SET invite_code = ?, password_hash = NULL WHERE id = ?").run(
    code,
    member.id
  );
  destroyMemberSessions(member.id);

  const wasClaimed = member.password_hash != null;
  logActivity(
    me.id,
    "member.invite",
    wasClaimed
      ? `reset access for ${member.name} and issued a new invite code`
      : `issued an invite code for ${member.name}`,
    "member",
    member.id
  );
  return NextResponse.json({ invite_code: code });
}
