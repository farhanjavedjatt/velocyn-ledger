import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import {
  SESSION_COOKIE,
  hashPassword,
  requireMember,
  tokenHash,
  verifyPassword,
} from "@/lib/auth";
import { logActivity } from "@/lib/activity";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const me = await requireMember();
  if (me instanceof NextResponse) return me;

  const body = await req.json().catch(() => null);
  const current = String(body?.current ?? "");
  const next = String(body?.next ?? "");
  if (next.length < 8) {
    return NextResponse.json(
      { error: "New password must be at least 8 characters." },
      { status: 400 }
    );
  }

  const db = getDb();
  const row = db.prepare("SELECT password_hash FROM members WHERE id = ?").get(me.id) as
    | { password_hash: string | null }
    | undefined;
  if (!row || !verifyPassword(current, row.password_hash)) {
    return NextResponse.json({ error: "Current password is wrong." }, { status: 400 });
  }

  db.prepare("UPDATE members SET password_hash = ? WHERE id = ?").run(hashPassword(next), me.id);

  // Keep this session, sign out everywhere else.
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    db.prepare("DELETE FROM sessions WHERE member_id = ? AND token_hash != ?").run(
      me.id,
      tokenHash(token)
    );
  }

  logActivity(me.id, "auth.password", "changed their password");
  return NextResponse.json({ ok: true });
}
