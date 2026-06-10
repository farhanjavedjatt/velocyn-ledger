import { getDb } from "./db";

/**
 * Rates come from the open fawazahmed0/exchange-api dataset (mid-market,
 * daily snapshots, no key, no rate limit). Two independent hosts are
 * tried in order. Every successful lookup is cached in sqlite keyed by
 * the requested date, so a purchase keeps the rate of its day forever,
 * even if the upstream dataset moves.
 */

const HOSTS = [
  (d: string) => `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${d}/v1/currencies/usd.min.json`,
  (d: string) => `https://${d}.currency-api.pages.dev/v1/currencies/usd.min.json`,
];

const LATEST_KEY = "__latest__";
const LATEST_TTL_MS = 6 * 60 * 60 * 1000;

// Failed lookups are remembered briefly so an unreachable rate host
// cannot slow every page load. Manual retries bypass this.
const lastFail = new Map<string, number>();
const FAIL_TTL_MS = 5 * 60 * 1000;

function recentlyFailed(key: string): boolean {
  const t = lastFail.get(key);
  return t != null && Date.now() - t < FAIL_TTL_MS;
}

interface RateHit {
  rate: number;
  quote_date: string;
  source: string;
}

async function fetchUsdPkr(dateKey: string): Promise<RateHit | null> {
  for (const build of HOSTS) {
    try {
      const res = await fetch(build(dateKey), {
        cache: "no-store",
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { date?: string; usd?: Record<string, number> };
      const rate = json?.usd?.pkr;
      if (typeof rate === "number" && isFinite(rate) && rate > 0) {
        return {
          rate,
          quote_date: json.date || (dateKey === "latest" ? new Date().toISOString().slice(0, 10) : dateKey),
          source: "market",
        };
      }
    } catch {
      // try next host
    }
  }
  return null;
}

function addDays(iso: string, delta: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** Rate for a specific purchase date, cached. Walks back up to 6 days
 *  for dates the dataset has no snapshot for, and falls back to the
 *  latest rate for dates in the future or beyond the dataset. */
export async function getRateForDate(
  dateISO: string,
  deadlineMs?: number,
  force = false
): Promise<RateHit | null> {
  const db = getDb();
  const cached = db
    .prepare("SELECT rate, quote_date, source FROM fx_rates WHERE date = ?")
    .get(dateISO) as RateHit | undefined;
  if (cached) return cached;
  if (!force && recentlyFailed(dateISO)) return null;

  const today = new Date().toISOString().slice(0, 10);
  const deadline = deadlineMs ?? Date.now() + 15000;
  let hit: RateHit | null = null;

  if (dateISO >= today) {
    const latest = await getLatestRate();
    if (latest) hit = { ...latest, source: "market" };
  } else {
    let probe = dateISO;
    for (let i = 0; i <= 6 && !hit; i++) {
      if (Date.now() > deadline) break;
      hit = await fetchUsdPkr(probe);
      if (!hit) probe = addDays(probe, -1);
    }
  }

  if (hit) {
    lastFail.delete(dateISO);
    db.prepare(
      "INSERT OR REPLACE INTO fx_rates (date, rate, quote_date, source, fetched_at) VALUES (?, ?, ?, ?, datetime('now'))"
    ).run(dateISO, hit.rate, hit.quote_date, hit.source);
  } else {
    lastFail.set(dateISO, Date.now());
  }
  return hit;
}

/** Today's reference rate for the masthead, cached for six hours.
 *  Serves the stale value if the network is down. */
export async function getLatestRate(): Promise<RateHit | null> {
  const db = getDb();
  const row = db
    .prepare("SELECT rate, quote_date, source, fetched_at FROM fx_rates WHERE date = ?")
    .get(LATEST_KEY) as (RateHit & { fetched_at: string }) | undefined;

  if (row) {
    const age = Date.now() - new Date(row.fetched_at + "Z").getTime();
    if (age < LATEST_TTL_MS) return row;
  }
  if (recentlyFailed(LATEST_KEY)) return row ?? null;

  const fresh = await fetchUsdPkr("latest");
  if (fresh) {
    lastFail.delete(LATEST_KEY);
    db.prepare(
      "INSERT OR REPLACE INTO fx_rates (date, rate, quote_date, source, fetched_at) VALUES (?, ?, ?, ?, datetime('now'))"
    ).run(LATEST_KEY, fresh.rate, fresh.quote_date, fresh.source);
    return fresh;
  }
  lastFail.set(LATEST_KEY, Date.now());
  return row ?? null;
}

/** Best-effort backfill for expense dates with no cached rate, bounded
 *  by a time budget so the summary endpoint stays responsive. */
export async function backfillRates(dates: string[], budgetMs = 6000): Promise<void> {
  const deadline = Date.now() + budgetMs;
  for (const d of dates) {
    if (Date.now() > deadline) break;
    await getRateForDate(d, deadline);
  }
}
