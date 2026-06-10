"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import type { Summary } from "@/lib/types";
import { fmtUSD } from "@/lib/money";
import { Btn, inputCls, type Mutate } from "@/components/ui";

export default function TeamView({ s, mutate }: { s: Summary; mutate: Mutate }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  // Fronted totals and involvement, computed across the full history so
  // inactive members show correctly too.
  const stats = useMemo(() => {
    const paid = new Map<number, number>();
    const involved = new Set<number>();
    for (const e of s.expenses) {
      for (const p of e.payments) {
        paid.set(p.member_id, (paid.get(p.member_id) || 0) + p.amount_cents);
        involved.add(p.member_id);
      }
    }
    for (const x of s.settlements) {
      involved.add(x.from_member);
      involved.add(x.to_member);
    }
    return { paid, involved };
  }, [s.expenses, s.settlements]);

  async function addMember() {
    setBusy(true);
    const ok = await mutate("/api/members", "POST", { name });
    setBusy(false);
    if (ok) setName("");
  }

  async function setActive(id: number, active: boolean) {
    await mutate(`/api/members/${id}`, "PATCH", { active });
  }

  async function remove(id: number, memberName: string) {
    if (!window.confirm(`Remove ${memberName} from the team?`)) return;
    await mutate(`/api/members/${id}`, "DELETE");
  }

  return (
    <div className="max-w-2xl">
      <ul>
        {s.members.map((m) => (
          <li
            key={m.id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line py-3.5"
          >
            <div>
              <p className="font-extrabold text-navy">
                {m.name}
                {m.active === 0 ? (
                  <span className="ml-2 align-middle font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-ink/40">
                    inactive
                  </span>
                ) : null}
              </p>
              <p className="font-mono text-[11px] text-ink/55">fronted {fmtUSD(stats.paid.get(m.id) || 0)}</p>
            </div>
            <div className="flex items-center gap-2">
              {m.active === 1 ? (
                <Btn size="sm" variant="subtle" onClick={() => setActive(m.id, false)}>
                  Deactivate
                </Btn>
              ) : (
                <Btn size="sm" variant="ghost" onClick={() => setActive(m.id, true)}>
                  Activate
                </Btn>
              )}
              {!stats.involved.has(m.id) ? (
                <Btn size="sm" variant="danger" onClick={() => remove(m.id, m.name)}>
                  Remove
                </Btn>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-6 flex gap-2">
        <input
          className={inputCls}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && name.trim() !== "") addMember();
          }}
          placeholder="New member name"
        />
        <Btn onClick={addMember} disabled={busy || name.trim() === ""}>
          <Plus size={16} /> Add
        </Btn>
      </div>

      <p className="mt-6 font-mono text-[11px] leading-relaxed text-ink/50">
        Costs split equally across active members. A member with an outstanding balance has to settle
        before they can be deactivated. Members with recorded money cannot be removed, only deactivated.
      </p>
    </div>
  );
}
