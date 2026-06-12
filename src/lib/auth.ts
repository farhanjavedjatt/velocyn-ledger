import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getDb } from "./db";
import { newSessionToken, tokenHash } from "./auth-core";
import type { Role } from "./types";

export * from "./auth-core";

export const SESSION_COOKIE = "vl_session";
const SESSION_DAYS = 30;
const RENEW_BEFORE_DAYS = 25; // sliding window: extend once 5 days are used

/* ------------------------------ sessions ------------------------------ */

// sqlite's datetime('now') format, so string comparisons line up.
function sqlDate(msFromNow = 0): string {
  return new Date(Date.now() + msFromNow).toISOString().slice(0, 19).replace("T", " ");
}

export function createSession(memberId: number, userAgent?: string | null): string {
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE expires_at < datetime('now')").run();
  const token = newSessionToken();
  db.prepare(
    "INSERT INTO sessions (member_id, token_hash, expires_at, user_agent) VALUES (?, ?, ?, ?)"
  ).run(memberId, tokenHash(token), sqlDate(SESSION_DAYS * 86400_000), userAgent ?? null);
  return token;
}

export function destroySession(token: string): void {
  getDb().prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash(token));
}

export function destroyMemberSessions(memberId: number): void {
  getDb().prepare("DELETE FROM sessions WHERE member_id = ?").run(memberId);
}

export async function setSessionCookie(token: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
}

export interface SessionMember {
  id: number;
  name: string;
  role: Role;
  active: number;
  username: string | null;
  email: string | null;
  avatar_hue: number;
  share_bank_info: number;
  bank_name: string | null;
  account_title: string | null;
  account_number: string | null;
  iban: string | null;
  payment_note: string | null;
  created_at: string;
}

/** The member behind the request's session cookie, or null. */
export async function currentMember(): Promise<SessionMember | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const db = getDb();
  const row = db
    .prepare(
      `SELECT s.id AS session_id, s.expires_at,
              m.id, m.name, m.role, m.active, m.username, m.email, m.avatar_hue,
              m.share_bank_info, m.bank_name, m.account_title, m.account_number,
              m.iban, m.payment_note, m.created_at
       FROM sessions s JOIN members m ON m.id = s.member_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash(token)) as
    | (SessionMember & { session_id: number; expires_at: string })
    | undefined;
  if (!row) return null;

  if (row.expires_at <= sqlDate()) {
    db.prepare("DELETE FROM sessions WHERE id = ?").run(row.session_id);
    return null;
  }
  if (row.expires_at < sqlDate(RENEW_BEFORE_DAYS * 86400_000)) {
    db.prepare("UPDATE sessions SET expires_at = ? WHERE id = ?").run(
      sqlDate(SESSION_DAYS * 86400_000),
      row.session_id
    );
  }

  const { session_id: _sid, expires_at: _exp, ...member } = row;
  void _sid;
  void _exp;
  return member;
}

/* ------------------------------- guards ------------------------------- */

export function unauthorized(): NextResponse {
  return NextResponse.json({ error: "Sign in to use the ledger." }, { status: 401 });
}

export function forbidden(message = "Only an admin can do that."): NextResponse {
  return NextResponse.json({ error: message }, { status: 403 });
}

const INACTIVE_MSG = "Your account is inactive. An admin can reactivate you.";

/** Any signed-in member, active or not. Use for reads and self-management. */
export async function requireMember(): Promise<SessionMember | NextResponse> {
  const me = await currentMember();
  return me ?? unauthorized();
}

/** A signed-in, active member. Use for anything that writes to the books. */
export async function requireActiveMember(): Promise<SessionMember | NextResponse> {
  const me = await currentMember();
  if (!me) return unauthorized();
  if (me.active !== 1) return forbidden(INACTIVE_MSG);
  return me;
}

export async function requireAdmin(): Promise<SessionMember | NextResponse> {
  const me = await currentMember();
  if (!me) return unauthorized();
  if (me.role !== "admin") return forbidden();
  if (me.active !== 1) return forbidden(INACTIVE_MSG);
  return me;
}

/** True while nobody has set a password yet, i.e. the first-run state. */
export function needsFirstRunSetup(): boolean {
  const row = getDb()
    .prepare("SELECT COUNT(*) AS c FROM members WHERE password_hash IS NOT NULL")
    .get() as { c: number };
  return row.c === 0;
}
