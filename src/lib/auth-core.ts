import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// Pure helpers with no Next.js or database dependencies, so they can be
// unit tested with plain node. Session and cookie handling lives in auth.ts.

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };
const KEYLEN = 64;

/* ----------------------------- passwords ------------------------------ */

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, KEYLEN, SCRYPT_PARAMS);
  const { N, r, p } = SCRYPT_PARAMS;
  return `scrypt:${N}:${r}:${p}:${salt.toString("base64")}:${hash.toString("base64")}`;
}

export function verifyPassword(password: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const parts = stored.split(":");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) return false;
  try {
    const salt = Buffer.from(parts[4], "base64");
    const expected = Buffer.from(parts[5], "base64");
    if (expected.length === 0) return false;
    const actual = scryptSync(password, salt, expected.length, { N, r, p });
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/* ------------------------------- tokens -------------------------------- */

export function newSessionToken(): string {
  return randomBytes(32).toString("hex");
}

export function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/* --------------------------- login throttling -------------------------- */

const ATTEMPT_LIMIT = 10;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const attempts = new Map<string, { count: number; resetAt: number }>();

export function loginThrottled(key: string, limit = ATTEMPT_LIMIT): boolean {
  const hit = attempts.get(key);
  if (!hit || hit.resetAt < Date.now()) return false;
  return hit.count >= limit;
}

export function noteLoginFailure(key: string): void {
  const now = Date.now();
  const hit = attempts.get(key);
  if (!hit || hit.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + ATTEMPT_WINDOW_MS });
  } else {
    hit.count += 1;
  }
  // Keep the map from growing without bound.
  if (attempts.size > 1000) {
    for (const [k, v] of attempts) if (v.resetAt < now) attempts.delete(k);
  }
}

export function clearLoginFailures(key: string): void {
  attempts.delete(key);
}

/**
 * Best-effort client address for throttle keys. The LAST X-Forwarded-For
 * hop is the one appended by the platform's own proxy and is the only
 * one a client cannot choose; the leftmost values are attacker-supplied.
 * Throttle callers pair this with a global per-target key, so even a
 * spoofed or absent header cannot unlock unlimited guessing.
 */
export function clientIpKey(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (!xff) return "local";
  const hops = xff
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return hops[hops.length - 1] || "local";
}

/* ------------------------------ identifiers ---------------------------- */

export const USERNAME_RE = /^[a-z0-9._-]{3,24}$/;

export function normalizeUsername(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .toLowerCase();
}

// No 0/O/1/I so codes survive being read out loud.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function generateInviteCode(): string {
  const bytes = randomBytes(8);
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    if (i === 3) code += "-";
  }
  return code;
}

export function normalizeInviteCode(raw: unknown): string {
  const cleaned = String(raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  return cleaned.length === 8 ? `${cleaned.slice(0, 4)}-${cleaned.slice(4)}` : cleaned;
}
