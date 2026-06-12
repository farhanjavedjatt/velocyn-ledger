import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  clearLoginFailures,
  clientIpKey,
  createSession,
  loginThrottled,
  normalizeUsername,
  noteLoginFailure,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth";
import { logActivity } from "@/lib/activity";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const username = normalizeUsername(body?.username);
  const password = String(body?.password ?? "");
  if (!username || !password) {
    return NextResponse.json({ error: "Enter your username and password." }, { status: 400 });
  }

  // Two keys: per-source for the normal case, and a per-username key
  // with a wider limit that holds even when the source is spoofed.
  const ipKey = `${username}|${clientIpKey(req)}`;
  const userKey = `user|${username}`;
  if (loginThrottled(ipKey) || loginThrottled(userKey, 30)) {
    return NextResponse.json(
      { error: "Too many attempts. Wait a few minutes and try again." },
      { status: 429 }
    );
  }

  const row = getDb()
    .prepare("SELECT id, name, password_hash FROM members WHERE username = ?")
    .get(username) as { id: number; name: string; password_hash: string | null } | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    noteLoginFailure(ipKey);
    noteLoginFailure(userKey);
    return NextResponse.json({ error: "Wrong username or password." }, { status: 401 });
  }

  clearLoginFailures(ipKey);
  clearLoginFailures(userKey);
  const token = createSession(row.id, req.headers.get("user-agent"));
  await setSessionCookie(token);
  logActivity(row.id, "auth.login", "signed in");
  return NextResponse.json({ ok: true });
}
