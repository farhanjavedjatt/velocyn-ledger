import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  USERNAME_RE,
  createSession,
  hashPassword,
  needsFirstRunSetup,
  normalizeUsername,
  setSessionCookie,
} from "@/lib/auth";
import { logActivity } from "@/lib/activity";

export const runtime = "nodejs";

// One-time first-run claim of the admin account. Available only while no
// member on the ledger has a password.
export async function POST(req: Request) {
  if (!needsFirstRunSetup()) {
    return NextResponse.json({ error: "Setup is already done. Sign in instead." }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const username = normalizeUsername(body?.username);
  const password = String(body?.password ?? "");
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
  const admin = db
    .prepare("SELECT id, name FROM members WHERE role = 'admin' ORDER BY id LIMIT 1")
    .get() as { id: number; name: string } | undefined;
  if (!admin) {
    return NextResponse.json({ error: "No admin account exists to claim." }, { status: 500 });
  }

  db.prepare(
    "UPDATE members SET username = ?, password_hash = ?, invite_code = NULL WHERE id = ?"
  ).run(username, hashPassword(password), admin.id);

  const token = createSession(admin.id, req.headers.get("user-agent"));
  await setSessionCookie(token);
  logActivity(admin.id, "auth.setup", "claimed the admin account and locked the ledger");
  return NextResponse.json({ ok: true });
}
