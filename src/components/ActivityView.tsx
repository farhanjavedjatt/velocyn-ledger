"use client";

import { useEffect, useMemo, useState } from "react";
import type { ActivityRow } from "@/lib/types";
import { Avatar } from "./ui";
import MemberChip from "./MemberChip";

// sqlite stamps UTC "YYYY-MM-DD HH:MM:SS"; render in the viewer's zone.
function toLocal(createdAt: string): Date {
  return new Date(createdAt.replace(" ", "T") + "Z");
}

function dayLabel(d: Date): string {
  return d.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

function timeLabel(d: Date): string {
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function actionColor(action: string): string {
  if (action.includes("delete") || action.includes("remove")) return "bg-coral";
  if (action.includes("add") || action.includes("claim") || action.includes("setup")) return "bg-paid";
  if (action.startsWith("auth.")) return "bg-navy";
  return "bg-partial";
}

export default function ActivityView() {
  const [rows, setRows] = useState<ActivityRow[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/activity", { cache: "no-store" });
        if (!res.ok) throw new Error();
        const data = (await res.json()) as { activity: ActivityRow[] };
        if (alive) setRows(data.activity);
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const days = useMemo(() => {
    if (!rows) return [];
    const groups: Array<{ day: string; items: ActivityRow[] }> = [];
    for (const r of rows) {
      const day = dayLabel(toLocal(r.created_at));
      const last = groups[groups.length - 1];
      if (last && last.day === day) last.items.push(r);
      else groups.push({ day, items: [r] });
    }
    return groups;
  }, [rows]);

  if (failed) {
    return <p className="font-mono text-sm text-ink/55">The activity trail could not be loaded.</p>;
  }
  if (!rows) {
    return <p className="font-mono text-sm text-ink/50">Reading the trail</p>;
  }
  if (rows.length === 0) {
    return (
      <div className="border-2 border-dashed border-navy/30 px-6 py-12 text-center">
        <p className="font-mono text-sm text-ink/55">Nothing logged yet. It starts now.</p>
      </div>
    );
  }

  return (
    <div className="max-w-3xl">
      <p className="font-mono text-xs text-ink/55">
        Everything anyone does to the books, newest first. Deletes need an admin, but everyone can
        see them here.
      </p>
      <ul className="mt-4">
        {days.map((g) => (
          <li key={g.day}>
            <p className="mt-5 border-b-2 border-navy pb-1 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-navy/70 first:mt-0">
              {g.day}
            </p>
            <ul>
              {g.items.map((r) => (
                <li key={r.id} className="flex items-start gap-3 border-b border-line py-2.5">
                  <span
                    className={`mt-[7px] h-2 w-2 shrink-0 rounded-full ${actionColor(r.action)}`}
                    aria-hidden
                  />
                  {r.member_id != null && r.member_name ? (
                    <Avatar name={r.member_name} hue={r.avatar_hue ?? 0} size="sm" />
                  ) : null}
                  <p className="min-w-0 flex-1 text-sm leading-snug text-ink/85">
                    {r.member_id != null && r.member_name ? (
                      <MemberChip id={r.member_id} className="font-bold text-navy" />
                    ) : (
                      <span className="font-bold text-navy">{r.member_name ?? "Someone"}</span>
                    )}{" "}
                    {r.detail}
                  </p>
                  <span className="shrink-0 font-mono text-[10px] text-ink/40">
                    {timeLabel(toLocal(r.created_at))}
                  </span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
