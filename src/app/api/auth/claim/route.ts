import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  USERNAME_RE,
  clientIpKey,
  createSession,
  destroyMemberSessions,
  hashPassword,
  loginThrottled,
  normalizeInviteCode,
  normalizeUsername,
  noteLoginFailure,
  clearLoginFailures,
  setSessionCookie,
} from "@/lib/auth";
import { logActivity } from "@/lib/activity";

export const runtime = "nodejs";

// Claim an account with an invite code from the admin: pick a username
// and password. Also the reset path when an admin re-issues a code.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const code = normalizeInviteCode(body?.code);
  const username = normalizeUsername(body?.username);
  const password = String(body?.password ?? "");

  // Per-source key plus a global cap on invite guessing that holds even
  // when the source header is spoofed. The code space is ~31^8, so a
  // bounded global rate makes guessing hopeless.
  const ipKey = `invite|${clientIpKey(req)}`;
  const globalKey = "invite|global";
  if (loginThrottled(ipKey) || loginThrottled(globalKey, 100)) {
    return NextResponse.json(
      { error: "Too many attempts. Wait a few minutes and try again." },
      { status: 429 }
    );
  }

  if (!code) {
    return NextResponse.json({ error: "Enter your invite code." }, { status: 400 });
  }
  if (!USERNAME_RE.test(username)) {
    return NextResponse.json(
      { error: "Username must be 3-24 characters: letters, numbers, dots, dashes." },
      { status: 400 }
    );
  }
  if (password.length < 8) {
    return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
  }

  const db = getDb();
  const member = db
    .prepare("SELECT id, name, username FROM members WHERE invite_code = ?")
    .get(code) as { id: number; name: string; username: string | null } | undefined;
  if (!member) {
    noteLoginFailure(ipKey);
    noteLoginFailure(globalKey);
    return NextResponse.json({ error: "That invite code is not valid." }, { status: 400 });
  }

  const taken = db
    .prepare("SELECT id FROM members WHERE username = ? AND id != ?")
    .get(username, member.id);
  if (taken) {
    return NextResponse.json({ error: "That username is taken. Pick another." }, { status: 409 });
  }

  db.prepare(
    "UPDATE members SET username = ?, password_hash = ?, invite_code = NULL WHERE id = ?"
  ).run(username, hashPassword(password), member.id);

  clearLoginFailures(ipKey);
  // A re-issued code is a credential reset: older sessions die with it.
  destroyMemberSessions(member.id);
  const token = createSession(member.id, req.headers.get("user-agent"));
  await setSessionCookie(token);
  logActivity(member.id, "auth.claim", "claimed their account with an invite code");
  return NextResponse.json({ ok: true });
}
