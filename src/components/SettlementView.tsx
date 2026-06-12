"use client";

import { useMemo, useState } from "react";
import { MoveRight, Trash2 } from "lucide-react";
import type { Transfer } from "@/lib/types";
import { fmtDate, fmtPKR, fmtUSD, todayISO, usdToPkr } from "@/lib/money";
import { Btn, Field, Modal, inputCls } from "@/components/ui";
import { useLedger } from "@/components/ledger-context";
import MemberChip from "@/components/MemberChip";

interface Prefill {
  from?: number;
  to?: number;
  amount?: string;
}

export default function SettlementView() {
  const { s, isAdmin, mutate } = useLedger();
  const [reimburse, setReimburse] = useState<Prefill | null>(null);
  const [hover, setHover] = useState<{ r: number; c: number } | null>(null);

  const cellMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of s.matrix) m.set(`${c.from_id}:${c.to_id}`, c.amount_cents);
    return m;
  }, [s.matrix]);

  const matrixMembers = s.balances;

  async function removeSettlement(id: number) {
    if (!window.confirm("Delete this payment record?")) return;
    await mutate(`/api/settlements/${id}`, "DELETE");
  }

  function openFromTransfer(t: Transfer) {
    setReimburse({ from: t.from_id, to: t.to_id, amount: (t.amount_cents / 100).toFixed(2) });
  }

  return (
    <div className="space-y-10">
      <section>
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-sm font-extrabold uppercase tracking-[0.12em] text-navy">To settle the books</h2>
          <Btn size="sm" variant="ghost" onClick={() => setReimburse({})}>
            Record a payment
          </Btn>
        </div>

        {s.transfers.length === 0 ? (
          <div className="mt-4 border-2 border-paid/50 bg-paid/5 px-6 py-10 text-center">
            <span className="stamp stamp-lg stamp-paid">All settled</span>
            <p className="mt-4 font-mono text-xs text-ink/55">Nobody owes anything right now.</p>
          </div>
        ) : (
          <>
            <p className="mt-1 font-mono text-[11px] text-ink/50">
              The fewest payments that clear the board. Hover a name for their bank details.
            </p>
            <ul className="mt-3 space-y-2">
              {s.transfers.map((t, i) => (
                <li
                  key={i}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-2 border-navy/30 bg-white/40 px-4 py-3"
                >
                  <span className="flex items-center gap-2 font-mono text-sm">
                    <MemberChip id={t.from_id} className="font-bold text-navy">
                      {t.from_name}
                    </MemberChip>
                    <MoveRight size={15} className="text-coral" />
                    <MemberChip id={t.to_id} className="font-bold text-navy">
                      {t.to_name}
                    </MemberChip>
                  </span>
                  <span className="flex items-center gap-4">
                    <span className="text-right">
                      <span className="block font-mono text-sm font-bold text-ink">
                        {fmtUSD(t.amount_cents)}
                      </span>
                      {s.rates.today != null ? (
                        <span className="block font-mono text-[10px] text-ink/50">
                          {"≈"} {fmtPKR(usdToPkr(t.amount_cents, s.rates.today))} today
                        </span>
                      ) : null}
                    </span>
                    <Btn size="sm" onClick={() => openFromTransfer(t)}>
                      Record
                    </Btn>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section>
        <h2 className="text-sm font-extrabold uppercase tracking-[0.12em] text-navy">Balances</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {s.balances.map((b) => (
            <div key={b.member_id} className="border-2 border-line bg-white/30 p-4">
              <p className="font-extrabold text-navy">
                <MemberChip id={b.member_id}>{b.name}</MemberChip>
              </p>
              {b.net_cents > 0 ? (
                <p className="mt-1 font-mono text-sm font-bold text-paid">gets back {fmtUSD(b.net_cents)}</p>
              ) : b.net_cents < 0 ? (
                <p className="mt-1 font-mono text-sm font-bold text-coral">owes {fmtUSD(-b.net_cents)}</p>
              ) : (
                <p className="mt-1 font-mono text-sm text-ink/45">settled</p>
              )}
              <p className="mt-1 font-mono text-[11px] text-ink/55">
                fronted {fmtUSD(b.paid_cents)}
                {b.collected_cents > 0 ? ` · collected ${fmtUSD(b.collected_cents)}` : ""}
                {` · share ${fmtUSD(b.share_cents)}`}
                {b.sent_cents > 0 ? ` · repaid ${fmtUSD(b.sent_cents)}` : ""}
                {b.received_cents > 0 ? ` · received ${fmtUSD(b.received_cents)}` : ""}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-sm font-extrabold uppercase tracking-[0.12em] text-navy">Who owes whom</h2>
        <p className="mt-1 font-mono text-[11px] text-ink/50">
          Read across a row: that member owes each column. Pairs are netted, so each debt shows once.
        </p>
        <div className="mt-3 overflow-x-auto" onMouseLeave={() => setHover(null)}>
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className="border-b-2 border-navy py-2 pr-3 text-left font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-navy/60">
                  owes {"↓"}
                </th>
                {matrixMembers.map((m) => (
                  <th
                    key={m.member_id}
                    className={`whitespace-nowrap border-b-2 border-navy px-2 py-2 text-right font-mono text-xs font-bold text-navy ${
                      hover && hover.c === m.member_id ? "bg-navy/[0.07]" : ""
                    }`}
                  >
                    {m.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrixMembers.map((row) => (
                <tr key={row.member_id} className="border-b border-line">
                  <td
                    className={`whitespace-nowrap py-2 pr-3 font-mono text-xs font-bold text-navy ${
                      hover && hover.r === row.member_id ? "bg-navy/[0.07]" : ""
                    }`}
                  >
                    <MemberChip id={row.member_id}>{row.name}</MemberChip>
                  </td>
                  {matrixMembers.map((col) => {
                    const cents = cellMap.get(`${row.member_id}:${col.member_id}`) ?? 0;
                    const lit = hover && (hover.r === row.member_id || hover.c === col.member_id);
                    return (
                      <td
                        key={col.member_id}
                        onMouseEnter={() => setHover({ r: row.member_id, c: col.member_id })}
                        className={`whitespace-nowrap px-2 py-2 text-right font-mono text-xs ${
                          lit ? "bg-navy/[0.07]" : ""
                        } ${cents > 0 ? "font-bold text-ink" : "text-ink/25"}`}
                      >
                        {cents > 0 ? fmtUSD(cents) : "·"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="text-sm font-extrabold uppercase tracking-[0.12em] text-navy">
          Payments recorded {s.settlements.length > 0 ? <span className="font-mono text-coral">{s.settlements.length}</span> : null}
        </h2>
        {s.settlements.length === 0 ? (
          <p className="mt-2 font-mono text-xs text-ink/50">
            Nothing recorded yet. Press Record on a suggested transfer when someone pays their share.
          </p>
        ) : (
          <ul className="mt-3 space-y-1.5">
            {s.settlements.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-ink/80">
                <span className="text-ink/50">{fmtDate(x.date)}</span>
                <span>
                  <MemberChip id={x.from_member} className="font-bold text-navy">
                    {x.from_name}
                  </MemberChip>{" "}
                  paid{" "}
                  <MemberChip id={x.to_member} className="font-bold text-navy">
                    {x.to_name}
                  </MemberChip>
                </span>
                <span className="font-bold">{fmtUSD(x.amount_cents)}</span>
                {x.note ? <span className="text-ink/50">{x.note}</span> : null}
                {isAdmin ? (
                  <button
                    onClick={() => removeSettlement(x.id)}
                    aria-label="Delete record"
                    className="cursor-pointer text-ink/35 hover:text-coral"
                  >
                    <Trash2 size={13} />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {reimburse ? <ReimburseModal prefill={reimburse} onClose={() => setReimburse(null)} /> : null}
    </div>
  );
}

function ReimburseModal({ prefill, onClose }: { prefill: Prefill; onClose: () => void }) {
  const { s, mutate } = useLedger();
  const active = s.members.filter((m) => m.active === 1);
  const [from, setFrom] = useState<string>(prefill.from ? String(prefill.from) : "");
  const [to, setTo] = useState<string>(prefill.to ? String(prefill.to) : "");
  const [amount, setAmount] = useState(prefill.amount ?? "");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const amountNum = parseFloat(amount);
  const pkrHint =
    s.rates.today != null && isFinite(amountNum) && amountNum > 0
      ? `≈ ${fmtPKR(usdToPkr(Math.round(amountNum * 100), s.rates.today))} at the current rate`
      : undefined;

  async function submit() {
    setBusy(true);
    const ok = await mutate("/api/settlements", "POST", {
      from_member: Number(from),
      to_member: Number(to),
      amount,
      date,
      note,
    });
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Modal title="Record a payment" onClose={onClose}>
      <div className="space-y-4">
        <p className="font-mono text-[11px] text-ink/55">
          A payment between members. Part of what someone owes works too, the balance updates either way.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="From">
            <select className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="">Pick</option>
              {active.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="To">
            <select className={inputCls} value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">Pick</option>
              {active.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount USD" hint={pkrHint}>
            <input
              className={inputCls}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
              placeholder="14.35"
            />
          </Field>
          <Field label="Date">
            <input className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>

        <Field label="Note">
          <input
            className={inputCls}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="JazzCash transfer"
          />
        </Field>

        <div className="flex justify-end gap-2 pt-1">
          <Btn variant="ghost" onClick={onClose}>
            Cancel
          </Btn>
          <Btn
            onClick={submit}
            disabled={busy || from === "" || to === "" || from === to || amount.trim() === ""}
          >
            Record payment
          </Btn>
        </div>
      </div>
    </Modal>
  );
}
