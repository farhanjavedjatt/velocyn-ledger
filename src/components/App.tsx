"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, KeyRound, LogOut, UserPen } from "lucide-react";
import type { Summary } from "@/lib/types";
import { fmtPKR, fmtRate, fmtUSD, fmtDate } from "@/lib/money";
import { LedgerProvider } from "@/components/ledger-context";
import LedgerView from "@/components/LedgerView";
import SettlementView from "@/components/SettlementView";
import TeamView from "@/components/TeamView";
import ActivityView from "@/components/ActivityView";
import ProfileModal from "@/components/ProfileModal";
import { Avatar, RoleStamp } from "@/components/ui";

type Tab = "ledger" | "settle" | "team" | "activity";

export interface InitialMe {
  id: number;
  name: string;
  role: string;
  avatar_hue: number;
}

export default function App({ initialMe }: { initialMe: InitialMe }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<Tab>("ledger");
  const [notice, setNotice] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState<"profile" | "password" | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/summary", { cache: "no-store" });
      if (res.status === 401) {
        window.location.href = "/login";
        return;
      }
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
    // Initial data fetch; every setState inside happens after an await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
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
        if (res.status === 401) {
          window.location.href = "/login";
          return false;
        }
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

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    window.location.href = "/login";
  }

  const me = summary?.me;
  const headerName = me?.name ?? initialMe.name;
  const headerHue = me?.avatar_hue ?? initialMe.avatar_hue;
  const headerRole = me?.role ?? initialMe.role;

  const tabs: Array<{ id: Tab; label: string; badge?: string }> = [
    {
      id: "ledger",
      label: "Ledger",
      badge: summary ? String(summary.entries.length) : undefined,
    },
    {
      id: "settle",
      label: "Settle up",
      badge: summary && summary.transfers.length > 0 ? String(summary.transfers.length) : undefined,
    },
    { id: "team", label: "Team", badge: summary ? String(summary.members.length) : undefined },
    { id: "activity", label: "Activity" },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
      <header className="pt-6">
        <div className="flex justify-end">
          <UserMenu
            name={headerName}
            hue={headerHue}
            isAdmin={headerRole === "admin"}
            onProfile={() => setProfileOpen("profile")}
            onPassword={() => setProfileOpen("password")}
            onLogout={logout}
          />
        </div>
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
                <p className="font-mono text-xl font-bold text-navy">{"₨"}{fmtRate(summary.rates.today)}</p>
                {summary.rates.today_quote_date ? (
                  <p className="font-mono text-[10px] text-ink/45">quoted {fmtDate(summary.rates.today_quote_date)}</p>
                ) : null}
              </>
            ) : (
              <p className="font-mono text-sm text-ink/45">{loading ? "···" : "rate offline"}</p>
            )}
          </div>
        </div>
        <div className="rule-double" />
      </header>

      {notice ? (
        // Fixed and above modal overlays (z-50), so errors raised from a
        // form inside a modal are still visible and dismissable.
        <div className="fixed left-1/2 top-4 z-[70] flex w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 items-center justify-between gap-3 border-2 border-coral bg-paper px-4 py-2 shadow-[4px_4px_0_0_rgba(11,11,11,0.45)]">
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
      ) : failed || !summary || !me ? (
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
        <LedgerProvider
          value={{ s: summary, me, isAdmin: me.role === "admin", mutate, reload: load, notify: setNotice }}
        >
          <section className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-5">
            <Stat
              label="Spent to date"
              value={fmtUSD(summary.totals.spent_cents)}
              sub={summary.totals.spent_pkr != null ? fmtPKR(summary.totals.spent_pkr) : "PKR pending rates"}
            />
            <Stat
              label="Earned"
              value={fmtUSD(summary.totals.earned_cents)}
              sub={
                summary.totals.earned_cents > 0
                  ? summary.totals.earned_pkr != null
                    ? fmtPKR(summary.totals.earned_pkr)
                    : "PKR pending rates"
                  : "no income yet"
              }
              positive={summary.totals.earned_cents > 0}
              divided
            />
            <Stat
              label="Share each"
              value={fmtUSD(Math.abs(summary.totals.share_cents))}
              sub={
                summary.totals.share_cents >= 0
                  ? `of net spend, ${summary.totals.active_count} ways`
                  : `surplus each, ${summary.totals.active_count} ways`
              }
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

          <nav className="mt-9 flex gap-6 overflow-x-auto border-b-2 border-navy/20">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`-mb-[2px] cursor-pointer whitespace-nowrap border-b-[3px] pb-2 text-sm font-extrabold uppercase tracking-[0.12em] transition-colors ${
                  tab === t.id ? "border-coral text-navy" : "border-transparent text-ink/40 hover:text-navy"
                }`}
              >
                {t.label}
                {t.badge ? <span className="ml-1.5 font-mono text-[10px] text-coral">{t.badge}</span> : null}
              </button>
            ))}
          </nav>

          <main className="mt-6">
            {tab === "ledger" ? <LedgerView /> : null}
            {tab === "settle" ? <SettlementView /> : null}
            {tab === "team" ? <TeamView /> : null}
            {tab === "activity" ? <ActivityView /> : null}
          </main>

          <footer className="mt-16 border-t border-line pt-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink/40">
              Velocyn Solutions internal ledger. Members only. Figures in USD, PKR at purchase-date rates.
            </p>
          </footer>

          {profileOpen ? (
            <ProfileModal
              initialSection={profileOpen}
              onClose={() => setProfileOpen(null)}
            />
          ) : null}
        </LedgerProvider>
      )}
    </div>
  );
}

function UserMenu({
  name,
  hue,
  isAdmin,
  onProfile,
  onPassword,
  onLogout,
}: {
  name: string;
  hue: number;
  isAdmin: boolean;
  onProfile: () => void;
  onPassword: () => void;
  onLogout: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="flex cursor-pointer items-center gap-2 border-2 border-transparent px-2 py-1 hover:border-navy/30"
      >
        <Avatar name={name} hue={hue} size="sm" />
        <span className="text-sm font-extrabold text-navy">{name}</span>
        {isAdmin ? <RoleStamp /> : null}
        <ChevronDown size={14} className={`text-navy/50 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? (
        <div className="absolute right-0 top-full z-40 mt-1 w-48 border-2 border-navy bg-paper shadow-[4px_4px_0_0_rgba(27,45,94,0.3)]">
          <MenuItem
            icon={<UserPen size={14} />}
            label="My profile"
            onClick={() => {
              setOpen(false);
              onProfile();
            }}
          />
          <MenuItem
            icon={<KeyRound size={14} />}
            label="Change password"
            onClick={() => {
              setOpen(false);
              onPassword();
            }}
          />
          <div className="border-t border-line" />
          <MenuItem icon={<LogOut size={14} />} label="Sign out" onClick={onLogout} danger />
        </div>
      ) : null}
    </div>
  );
}

function MenuItem({
  icon,
  label,
  onClick,
  danger = false,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left font-mono text-xs font-bold uppercase tracking-[0.1em] transition-colors ${
        danger ? "text-coral hover:bg-coral/10" : "text-navy hover:bg-navy/5"
      }`}
    >
      {icon} {label}
    </button>
  );
}

function Stat({
  label,
  value,
  sub,
  accent = false,
  positive = false,
  divided = false,
}: {
  label: string;
  value: string;
  sub: string;
  accent?: boolean;
  positive?: boolean;
  divided?: boolean;
}) {
  return (
    <div className={divided ? "lg:border-l lg:border-line lg:pl-6" : ""}>
      <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-navy/70">{label}</p>
      <p
        className={`mt-1 font-mono text-2xl font-bold ${
          accent ? "text-coral" : positive ? "text-paid" : "text-navy"
        }`}
      >
        {value}
      </p>
      <p className="font-mono text-[11px] text-ink/50">{sub}</p>
    </div>
  );
}
