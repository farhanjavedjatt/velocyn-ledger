"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Plus, RotateCcw, Shield, ShieldOff, Ticket } from "lucide-react";
import { fmtUSD } from "@/lib/money";
import { Avatar, Btn, RoleStamp, inputCls } from "@/components/ui";
import { useLedger } from "@/components/ledger-context";
import MemberChip from "@/components/MemberChip";

export default function TeamView() {
  const { s, me, isAdmin, mutate, reload, notify } = useLedger();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [newInvite, setNewInvite] = useState<{ name: string; code: string } | null>(null);

  // Fronted/collected totals and involvement, computed across the full
  // history so inactive members show correctly too.
  const stats = useMemo(() => {
    const fronted = new Map<number, number>();
    const collected = new Map<number, number>();
    const involved = new Set<number>();
    for (const e of s.entries) {
      for (const p of e.payments) {
        const map = e.kind === "income" ? collected : fronted;
        map.set(p.member_id, (map.get(p.member_id) || 0) + p.amount_cents);
        involved.add(p.member_id);
      }
    }
    for (const x of s.settlements) {
      involved.add(x.from_member);
      involved.add(x.to_member);
    }
    return { fronted, collected, involved };
  }, [s.entries, s.settlements]);

  const adminCount = s.members.filter((m) => m.role === "admin").length;

  async function addMember() {
    setBusy(true);
    try {
      const res = await fetch("/api/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.invite_code) {
        setNewInvite({ name: name.trim(), code: data.invite_code });
        setName("");
        await reload();
      } else {
        notify(data?.error || "That did not work. Try again.");
      }
    } catch {
      notify("Network problem. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function setActive(id: number, active: boolean) {
    await mutate(`/api/members/${id}`, "PATCH", { active });
  }

  async function setRole(id: number, role: "admin" | "member", memberName: string) {
    const verb = role === "admin" ? `Make ${memberName} an admin?` : `Remove admin from ${memberName}?`;
    if (!window.confirm(verb)) return;
    await mutate(`/api/members/${id}`, "PATCH", { role });
  }

  async function remove(id: number, memberName: string) {
    if (!window.confirm(`Remove ${memberName} from the team?`)) return;
    await mutate(`/api/members/${id}`, "DELETE");
  }

  async function issueInvite(id: number, memberName: string, reset: boolean) {
    if (
      reset &&
      !window.confirm(
        `Issue a new invite code for ${memberName}? Their current sign-in keeps working until the new code is used.`
      )
    )
      return;
    await mutate(`/api/members/${id}/invite`, "POST");
  }

  return (
    <div className="max-w-3xl">
      {newInvite ? (
        <div className="mb-5 border-2 border-paid bg-paid/10 px-4 py-3">
          <p className="font-mono text-xs text-ink">
            <span className="font-bold text-navy">{newInvite.name}</span> is on the team. Share this
            invite code with them privately:
          </p>
          <p className="mt-1.5 flex items-center gap-2">
            <span className="font-mono text-lg font-bold tracking-[0.2em] text-navy">{newInvite.code}</span>
            <CopyBtn value={newInvite.code} />
            <button
              onClick={() => setNewInvite(null)}
              className="ml-auto cursor-pointer font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-ink/45 hover:text-navy"
            >
              Dismiss
            </button>
          </p>
        </div>
      ) : null}

      <ul>
        {s.members.map((m) => {
          const fronted = stats.fronted.get(m.id) || 0;
          const collected = stats.collected.get(m.id) || 0;
          return (
            <li
              key={m.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line py-3.5"
            >
              <div className="flex min-w-0 items-center gap-3">
                <Avatar name={m.name} hue={m.avatar_hue} size="md" />
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-1.5 font-extrabold text-navy">
                    <MemberChip id={m.id}>{m.name}</MemberChip>
                    {m.role === "admin" ? <RoleStamp /> : null}
                    {m.id === me.id ? (
                      <span className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-coral">
                        you
                      </span>
                    ) : null}
                    {m.active === 0 ? (
                      <span className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-ink/40">
                        inactive
                      </span>
                    ) : null}
                    {m.claimed === 0 ? (
                      <span className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-partial">
                        not signed up
                      </span>
                    ) : null}
                  </p>
                  <p className="font-mono text-[11px] text-ink/55">
                    {m.username ? `@${m.username} · ` : ""}
                    fronted {fmtUSD(fronted)}
                    {collected > 0 ? ` · collected ${fmtUSD(collected)}` : ""}
                  </p>
                  {isAdmin && m.invite_code ? (
                    <p className="mt-1 flex items-center gap-2 font-mono text-[11px]">
                      <Ticket size={12} className="text-partial" />
                      <span className="font-bold tracking-[0.14em] text-navy">{m.invite_code}</span>
                      <CopyBtn value={m.invite_code} />
                      {m.claimed === 1 ? (
                        <span className="text-ink/45">pending reset</span>
                      ) : (
                        <span className="text-ink/45">share to sign up</span>
                      )}
                    </p>
                  ) : null}
                </div>
              </div>

              {isAdmin ? (
                <div className="flex flex-wrap items-center gap-2">
                  {m.role === "admin" ? (
                    adminCount > 1 ? (
                      <Btn size="sm" variant="subtle" onClick={() => setRole(m.id, "member", m.name)}>
                        <ShieldOff size={13} /> Remove admin
                      </Btn>
                    ) : null
                  ) : (
                    <Btn size="sm" variant="subtle" onClick={() => setRole(m.id, "admin", m.name)}>
                      <Shield size={13} /> Make admin
                    </Btn>
                  )}
                  {m.claimed === 1 && !m.invite_code ? (
                    <Btn size="sm" variant="subtle" onClick={() => issueInvite(m.id, m.name, true)}>
                      <RotateCcw size={13} /> Reset access
                    </Btn>
                  ) : null}
                  {m.claimed === 0 && !m.invite_code ? (
                    <Btn size="sm" variant="subtle" onClick={() => issueInvite(m.id, m.name, false)}>
                      <Ticket size={13} /> New invite
                    </Btn>
                  ) : null}
                  {m.active === 1 ? (
                    <Btn size="sm" variant="subtle" onClick={() => setActive(m.id, false)}>
                      Deactivate
                    </Btn>
                  ) : (
                    <Btn size="sm" variant="ghost" onClick={() => setActive(m.id, true)}>
                      Activate
                    </Btn>
                  )}
                  {!stats.involved.has(m.id) && m.id !== me.id ? (
                    <Btn size="sm" variant="danger" onClick={() => remove(m.id, m.name)}>
                      Remove
                    </Btn>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      {isAdmin ? (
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
      ) : null}

      <p className="mt-6 font-mono text-[11px] leading-relaxed text-ink/50">
        Costs split equally across active members; income a member collects counts against their
        balance the same way.
        {isAdmin
          ? " New members sign up with their invite code. A member with an outstanding balance has to settle before deactivation, and members with recorded money can only be deactivated, not removed."
          : " Hover any name for their profile and payment details. Only admins can change the team or delete records."}
      </p>
    </div>
  );
}

function CopyBtn({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      aria-label="Copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          // clipboard unavailable
        }
      }}
      className={`cursor-pointer ${copied ? "text-paid" : "text-ink/35 hover:text-navy"}`}
    >
      {copied ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}
