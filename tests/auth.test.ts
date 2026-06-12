import {
  hashPassword,
  verifyPassword,
  newSessionToken,
  tokenHash,
  generateInviteCode,
  normalizeInviteCode,
  normalizeUsername,
  USERNAME_RE,
  loginThrottled,
  noteLoginFailure,
  clearLoginFailures,
} from "../src/lib/auth-core.ts";

function assert(cond: boolean, label: string) {
  if (!cond) {
    console.error("FAIL:", label);
    process.exit(1);
  }
  console.log("ok:", label);
}

// Password round trip
{
  const h = hashPassword("correct horse battery staple");
  assert(h.startsWith("scrypt:16384:8:1:"), "hash carries its parameters");
  assert(verifyPassword("correct horse battery staple", h), "right password verifies");
  assert(!verifyPassword("correct horse battery stapl", h), "wrong password fails");
  assert(!verifyPassword("", h), "empty password fails");
  const h2 = hashPassword("correct horse battery staple");
  assert(h !== h2, "salting makes hashes unique");
  assert(verifyPassword("correct horse battery staple", h2), "second hash still verifies");
}

// Tampered or malformed stored values never verify and never throw
{
  const h = hashPassword("pw");
  const flipped = h.slice(0, -2) + (h.endsWith("a=") ? "b=" : "a=");
  assert(!verifyPassword("pw", flipped), "tampered hash rejected");
  for (const bad of [null, undefined, "", "plain", "scrypt:x:y:z:!:!", "bcrypt:10:abc:def"]) {
    assert(!verifyPassword("pw", bad as string | null | undefined), `malformed rejected: ${bad}`);
  }
}

// Session tokens
{
  const t = newSessionToken();
  assert(/^[0-9a-f]{64}$/.test(t), "token is 32 random bytes hex");
  assert(tokenHash(t) !== t && tokenHash(t).length === 64, "stored form is a sha256, not the token");
  assert(tokenHash(t) === tokenHash(t), "hash is deterministic");
}

// Invite codes
{
  const code = generateInviteCode();
  assert(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(code), `code is readable: ${code}`);
  assert(normalizeInviteCode(" ab cd-efgh ".replace("abcd", "ABCD")) === "ABCD-EFGH", "codes normalize loosely");
  assert(normalizeInviteCode(code.toLowerCase()) === code, "lowercase input matches");
}

// Usernames
{
  assert(normalizeUsername("  Farhan  ") === "farhan", "usernames lowercase and trim");
  assert(USERNAME_RE.test("farhan.j"), "dots allowed");
  assert(!USERNAME_RE.test("fj"), "too short rejected");
  assert(!USERNAME_RE.test("has space"), "spaces rejected");
  assert(!USERNAME_RE.test("Farhan"), "uppercase rejected after normalize step");
}

// Throttling
{
  const key = "test|local";
  clearLoginFailures(key);
  assert(!loginThrottled(key), "fresh key not throttled");
  for (let i = 0; i < 10; i++) noteLoginFailure(key);
  assert(loginThrottled(key), "throttles after ten failures");
  clearLoginFailures(key);
  assert(!loginThrottled(key), "success clears the counter");
}

console.log("all auth checks passed");
