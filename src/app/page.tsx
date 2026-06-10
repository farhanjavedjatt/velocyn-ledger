"use client";

import { useCallback, useEffect, useState } from "react";
import type { Summary } from "@/lib/types";
import { fmtPKR, fmtRate, fmtUSD, fmtDate } from "@/lib/money";
import LedgerView from "@/components/LedgerView";
import SettlementView from "@/components/SettlementView";
import TeamView from "@/components/TeamView";

type Tab = "ledger" | "settle" | "team";

export default function Home() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<Tab>("ledger");
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/summary", { cache: "no-store" });
      if (!res.ok) throw new Error();
      setSummary((await res.json()) as Summary);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const mutate = useCallback(
    async (path: string, method: string, body?: unknown): Promise<boolean> => {
      try {
        const res = await fetch(path, {
          method,
          headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        if (!res.ok) {
          const data = await res.json().catch(() => null);
          setNotice(data?.error || "That did not work. Try again.");
          return false;
        }
        await load();
        return true;
      } catch {
        setNotice("Network problem. Try again.");
        return false;
      }
    },
    [load]
  );

  const tabs: Array<{ id: Tab; label: string; badge?: string }> = [
    { id: "ledger", label: "Ledger", badge: summary ? String(summary.expenses.length) : undefined },
    {
      id: "settle",
      label: "Settle up",
      badge: summary && summary.transfers.length > 0 ? String(summary.transfers.length) : undefined,
    },
    { id: "team", label: "Team", badge: summary ? String(summary.members.length) : undefined },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
      <header className="pt-8">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pb-4">
          <div>
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.3em] text-coral">
              Velocyn Solutions
            </p>
            <h1 className="mt-1 text-4xl font-black uppercase tracking-tight text-navy sm:text-5xl">
              Agency Ledger
            </h1>
          </div>
          <div className="pb-1 text-right">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink/55">USD to PKR today</p>
            {summary?.rates.today ? (
              <>
                <p className="font-mono text-xl font-bold text-navy">{"\u20A8"}{fmtRate(summary.rates.today)}</p>
                {summary.rates.today_quote_date ? (
                  <p className="font-mono text-[10px] text-ink/45">quoted {fmtDate(summary.rates.today_quote_date)}</p>
                ) : null}
              </>
            ) : (
              <p className="font-mono text-sm text-ink/45">{loading ? "\u00B7\u00B7\u00B7" : "rate offline"}</p>
            )}
          </div>
        </div>
        <div className="rule-double" />
      </header>

      {notice ? (
        <div className="mt-4 flex items-center justify-between gap-3 border-2 border-coral bg-coral/10 px-4 py-2">
          <p className="font-mono text-xs text-ink">{notice}</p>
          <button
            onClick={() => setNotice(null)}
            className="cursor-pointer font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-coral"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {loading ? (
        <p className="mt-16 text-center font-mono text-sm text-ink/50">Opening the books</p>
      ) : failed || !summary ? (
        <div className="mt-16 text-center">
          <p className="font-mono text-sm text-ink/60">The ledger could not be loaded.</p>
          <button
            onClick={() => {
              setLoading(true);
              load();
            }}
            className="mt-3 cursor-pointer font-mono text-xs font-bold uppercase tracking-[0.14em] text-coral underline underline-offset-4"
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          <section className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4">
            <Stat
              label="Spent to date"
              value={fmtUSD(summary.totals.spent_cents)}
              sub={summary.totals.spent_pkr != null ? fmtPKR(summary.totals.spent_pkr) : "PKR pending rates"}
            />
            <Stat
              label="Share each"
              value={fmtUSD(summary.totals.share_cents)}
              sub={`split ${summary.totals.active_count} ways`}
              divided
            />
            <Stat
              label="Unsettled"
              value={fmtUSD(summary.totals.outstanding_cents)}
              sub="between the team"
              accent={summary.totals.outstanding_cents > 0}
              divided
            />
            <Stat
              label="Committed"
              value={fmtUSD(summary.totals.committed_cents)}
              sub="incl. unpaid items"
              divided
            />
          </section>

          <nav className="mt-9 flex gap-6 border-b-2 border-navy/20">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`-mb-[2px] cursor-pointer border-b-[3px] pb-2 text-sm font-extrabold uppercase tracking-[0.12em] transition-colors ${
                  tab === t.id ? "border-coral text-navy" : "border-transparent text-ink/40 hover:text-navy"
                }`}
              >
                {t.label}
                {t.badge ? <span className="ml-1.5 font-mono text-[10px] text-coral">{t.badge}</span> : null}
              </button>
            ))}
          </nav>

          <main className="mt-6">
            {tab === "ledger" ? <LedgerView s={summary} mutate={mutate} /> : null}
            {tab === "settle" ? <SettlementView s={summary} mutate={mutate} /> : null}
            {tab === "team" ? <TeamView s={summary} mutate={mutate} /> : null}
          </main>

          <footer className="mt-16 border-t border-line pt-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink/40">
              Velocyn Solutions internal ledger. Figures in USD, PKR at purchase-date rates.
            </p>
          </footer>
        </>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  sub,
  accent = false,
  divided = false,
}: {
  label: string;
  value: string;
  sub: string;
  accent?: boolean;
  divided?: boolean;
}) {
  return (
    <div className={divided ? "lg:border-l lg:border-line lg:pl-6" : ""}>
      <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-navy/70">{label}</p>
      <p className={`mt-1 font-mono text-2xl font-bold ${accent ? "text-coral" : "text-navy"}`}>{value}</p>
      <p className="font-mono text-[11px] text-ink/50">{sub}</p>
    </div>
  );
}
