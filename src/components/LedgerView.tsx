"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import type { Entry, EntryKind } from "@/lib/types";
import { fmtDate, fmtPKR, fmtRate, fmtUSD, todayISO } from "@/lib/money";
import { Btn, Field, Modal, Stamp, inputCls } from "@/components/ui";
import { useLedger } from "@/components/ledger-context";
import MemberChip from "@/components/MemberChip";

const RECURRING_LABEL: Record<string, string> = {
  one_time: "one-time",
  monthly: "monthly",
  yearly: "yearly",
};

type Filter = "all" | EntryKind;

export default function LedgerView() {
  const { s, isAdmin, mutate } = useLedger();
  const [filter, setFilter] = useState<Filter>("all");
  const [expanded, setExpanded] = useState<number | null>(null);
  const [form, setForm] = useState<{ kind: EntryKind; entry: Entry | null } | null>(null);
  const [payFor, setPayFor] = useState<Entry | null>(null);
  const [rateBusy, setRateBusy] = useState<string | null>(null);

  const counts = useMemo(() => {
    let expense = 0;
    let income = 0;
    for (const e of s.entries) {
      if (e.kind === "income") income++;
      else expense++;
    }
    return { all: s.entries.length, expense, income };
  }, [s.entries]);

  const visible = filter === "all" ? s.entries : s.entries.filter((e) => e.kind === filter);

  async function getRate(date: string) {
    setRateBusy(date);
    await mutate("/api/rates", "POST", { date });
    setRateBusy(null);
  }

  async function removeEntry(e: Entry) {
    if (!window.confirm(`Delete "${e.description}" and its ${e.kind === "income" ? "receipt" : "payment"} history?`))
      return;
    await mutate(`/api/expenses/${e.id}`, "DELETE");
  }

  async function removePayment(id: number, kind: EntryKind) {
    if (!window.confirm(`Delete this ${kind === "income" ? "receipt" : "payment"} record?`)) return;
    await mutate(`/api/payments/${id}`, "DELETE");
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex items-center gap-1.5">
          {(
            [
              ["all", "All"],
              ["expense", "Expenses"],
              ["income", "Income"],
            ] as Array<[Filter, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setFilter(id)}
              className={`cursor-pointer rounded-[3px] border-2 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em] transition-colors ${
                filter === id
                  ? "border-navy bg-navy text-paper"
                  : "border-navy/25 text-ink/55 hover:border-navy/60 hover:text-navy"
              }`}
            >
              {label} <span className={filter === id ? "text-paper/70" : "text-coral"}>{counts[id]}</span>
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <Btn size="sm" onClick={() => setForm({ kind: "expense", entry: null })}>
            <Plus size={15} /> Expense
          </Btn>
          <Btn size="sm" variant="income" onClick={() => setForm({ kind: "income", entry: null })}>
            <Plus size={15} /> Income
          </Btn>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="mt-6 border-2 border-dashed border-navy/30 px-6 py-12 text-center">
          <p className="font-mono text-sm text-ink/55">
            {filter === "income"
              ? "No income on the books yet. May it come soon."
              : filter === "expense"
              ? "No expenses recorded."
              : "The book is empty. Add the first entry."}
          </p>
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b-2 border-navy text-left">
                <Th>Date</Th>
                <Th>Item</Th>
                <Th right>Amount</Th>
                <Th right className="hidden md:table-cell">
                  Rate
                </Th>
                <Th>Status</Th>
                <Th right className="hidden sm:table-cell">
                  By
                </Th>
                <Th> </Th>
              </tr>
            </thead>
            <tbody>
              {visible.map((e) => (
                <Row
                  key={e.id}
                  e={e}
                  isAdmin={isAdmin}
                  open={expanded === e.id}
                  onToggle={() => setExpanded(expanded === e.id ? null : e.id)}
                  onPay={() => setPayFor(e)}
                  onEdit={() => setForm({ kind: e.kind, entry: e })}
                  onDelete={() => removeEntry(e)}
                  onDeletePayment={(id) => removePayment(id, e.kind)}
                  onGetRate={getRate}
                  rateBusy={rateBusy}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {form ? (
        <EntryForm kind={form.kind} initial={form.entry} onClose={() => setForm(null)} />
      ) : null}
      {payFor ? <PaymentModal entry={payFor} onClose={() => setPayFor(null)} /> : null}
    </div>
  );
}

function Th({
  children,
  right = false,
  className = "",
}: {
  children: React.ReactNode;
  right?: boolean;
  className?: string;
}) {
  return (
    <th
      className={`py-2 pr-3 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-navy/70 ${
        right ? "text-right" : ""
      } ${className}`}
    >
      {children}
    </th>
  );
}

function Row({
  e,
  isAdmin,
  open,
  onToggle,
  onPay,
  onEdit,
  onDelete,
  onDeletePayment,
  onGetRate,
  rateBusy,
}: {
  e: Entry;
  isAdmin: boolean;
  open: boolean;
  onToggle: () => void;
  onPay: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onDeletePayment: (id: number) => void;
  onGetRate: (date: string) => void;
  rateBusy: string | null;
}) {
  const income = e.kind === "income";
  const remaining = e.amount_cents != null ? Math.max(0, e.amount_cents - e.paid_cents) : null;
  const payers = [...new Map(e.payments.map((p) => [p.member_id, p.member_name])).entries()];

  return (
    <>
      <tr
        onClick={onToggle}
        className="cursor-pointer border-b border-line transition-colors hover:bg-navy/[0.04]"
      >
        <td className="whitespace-nowrap py-3 pr-3 font-mono text-xs text-ink/75">
          {e.date ? fmtDate(e.date) : <span className="text-ink/40">no date</span>}
        </td>
        <td className="py-3 pr-3">
          <p className="font-bold text-navy">{e.description}</p>
          <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink/45">
            {income ? <span className="font-bold text-paid">income · </span> : null}
            {e.category} {"·"} {RECURRING_LABEL[e.recurring]}
          </p>
        </td>
        <td className="whitespace-nowrap py-3 pr-3 text-right font-mono">
          {e.amount_cents != null ? (
            <>
              <p className={`font-bold ${income ? "text-paid" : "text-ink"}`}>
                {income ? "+" : ""}
                {fmtUSD(e.amount_cents)}
              </p>
              <p className="text-[11px] text-ink/55">
                {e.pkr_amount != null ? fmtPKR(e.pkr_amount) : e.date ? "PKR pending" : ""}
              </p>
            </>
          ) : (
            <span className="font-mono text-xs text-ink/40">TBD</span>
          )}
        </td>
        <td className="hidden whitespace-nowrap py-3 pr-3 text-right font-mono text-xs md:table-cell">
          {e.effective_rate != null ? (
            <>
              <p className="text-ink/80">{"₨"}{fmtRate(e.effective_rate)}</p>
              <p className="text-[10px] text-ink/45">
                {e.rate_source === "manual"
                  ? "manual"
                  : e.rate_quote_date && e.rate_quote_date !== e.date
                  ? `mkt ${fmtDate(e.rate_quote_date)}`
                  : "market"}
              </p>
            </>
          ) : e.date && e.amount_cents != null ? (
            <button
              onClick={(ev) => {
                ev.stopPropagation();
                onGetRate(e.date as string);
              }}
              disabled={rateBusy === e.date}
              className="cursor-pointer font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-coral underline underline-offset-4 disabled:opacity-50"
            >
              {rateBusy === e.date ? "Fetching" : "Get rate"}
            </button>
          ) : (
            <span className="text-ink/30">{"·"}</span>
          )}
        </td>
        <td className="py-3 pr-3">
          <Stamp status={e.status} kind={e.kind} />
        </td>
        <td
          className="hidden whitespace-nowrap py-3 pr-3 text-right font-mono text-xs text-ink/70 sm:table-cell"
          onClick={(ev) => ev.stopPropagation()}
        >
          {e.paid_cents > 0 ? (
            e.status === "paid" && payers.length === 1 ? (
              <MemberChip id={payers[0][0]}>{payers[0][1]}</MemberChip>
            ) : e.status === "paid" ? (
              `${payers.length} ${income ? "receivers" : "payers"}`
            ) : (
              `${fmtUSD(e.paid_cents)} of ${e.amount_cents != null ? fmtUSD(e.amount_cents) : "TBD"}`
            )
          ) : (
            <span className="text-ink/30">{"·"}</span>
          )}
        </td>
        <td className="py-3 text-right">
          <ChevronDown
            size={16}
            className={`inline text-navy/40 transition-transform ${open ? "rotate-180" : ""}`}
          />
        </td>
      </tr>

      {open ? (
        <tr className="border-b border-line bg-paper-deep/40">
          <td colSpan={7} className="px-3 py-4 sm:px-4">
            {e.payments.length > 0 ? (
              <ul className="space-y-1.5">
                {e.payments.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 font-mono text-xs text-ink/80">
                    <span className="text-ink/50">{fmtDate(p.date)}</span>
                    <MemberChip id={p.member_id} className="font-bold text-navy">
                      {p.member_name}
                    </MemberChip>
                    <span className={`font-bold ${income ? "text-paid" : ""}`}>
                      {income ? "+" : ""}
                      {fmtUSD(p.amount_cents)}
                    </span>
                    {p.note ? <span className="text-ink/50">{p.note}</span> : null}
                    {isAdmin ? (
                      <button
                        onClick={() => onDeletePayment(p.id)}
                        aria-label={income ? "Delete receipt" : "Delete payment"}
                        className="cursor-pointer text-ink/35 hover:text-coral"
                      >
                        <Trash2 size={13} />
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="font-mono text-xs text-ink/50">
                {income ? "No money received yet." : "No payments recorded yet."}
              </p>
            )}

            {remaining != null && remaining > 0 ? (
              <p className="mt-2 font-mono text-xs font-bold text-coral">
                {income ? "Awaited" : "Remaining"} {fmtUSD(remaining)}
              </p>
            ) : null}
            {e.notes ? <p className="mt-2 text-xs text-ink/60">{e.notes}</p> : null}
            {e.created_by != null && e.created_by_name ? (
              <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.1em] text-ink/40">
                entered by{" "}
                <MemberChip id={e.created_by} className="text-ink/60">
                  {e.created_by_name}
                </MemberChip>
              </p>
            ) : null}

            <div className="mt-3 flex flex-wrap gap-2">
              <Btn size="sm" variant={income ? "income" : "primary"} onClick={onPay}>
                {income ? "Record money received" : "Record payment"}
              </Btn>
              <Btn size="sm" variant="ghost" onClick={onEdit}>
                Edit
              </Btn>
              {isAdmin ? (
                <Btn size="sm" variant="danger" onClick={onDelete}>
                  Delete
                </Btn>
              ) : null}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function EntryForm({
  kind,
  initial,
  onClose,
}: {
  kind: EntryKind;
  initial: Entry | null;
  onClose: () => void;
}) {
  const { s, mutate } = useLedger();
  const income = kind === "income";
  const defaultCategory = income ? "Client work" : "Services";

  const [description, setDescription] = useState(initial?.description ?? "");
  const [amount, setAmount] = useState(
    initial?.amount_cents != null ? (initial.amount_cents / 100).toFixed(2) : ""
  );
  const [date, setDate] = useState(initial?.date ?? todayISO());
  const [category, setCategory] = useState(initial?.category ?? defaultCategory);
  const [recurring, setRecurring] = useState(initial?.recurring ?? "one_time");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [payer, setPayer] = useState<string>("");
  const [fxRate, setFxRate] = useState(initial?.fx_rate != null ? String(initial.fx_rate) : "");
  const [busy, setBusy] = useState(false);

  const categories = useMemo(
    () => [
      ...new Set([
        defaultCategory,
        ...s.entries.filter((e) => e.kind === kind).map((e) => e.category),
      ]),
    ],
    [s.entries, kind, defaultCategory]
  );

  async function submit() {
    setBusy(true);
    const ok = initial
      ? await mutate(`/api/expenses/${initial.id}`, "PATCH", {
          description,
          amount: amount.trim() === "" ? null : amount,
          date: date || null,
          category,
          recurring,
          notes,
          fx_rate: fxRate.trim() === "" ? null : fxRate,
        })
      : await mutate("/api/expenses", "POST", {
          kind,
          description,
          amount: amount.trim() === "" ? null : amount,
          date: date || null,
          category,
          recurring,
          notes,
          initial_payment: payer ? { member_id: Number(payer) } : undefined,
        });
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Modal
      title={initial ? (income ? "Edit income" : "Edit expense") : income ? "Add income" : "Add expense"}
      onClose={onClose}
    >
      <div className="space-y-4">
        <Field label="Description">
          <input
            className={inputCls}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={income ? "Upwork milestone — Acme site" : "Upwork Agency Connects"}
            autoFocus
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount USD" hint={amount.trim() === "" ? "Leave blank if not known yet" : undefined}>
            <input
              className={inputCls}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
              placeholder="20.00"
            />
          </Field>
          <Field label={income ? "Income date" : "Purchase date"}>
            <input className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">
            <input
              className={inputCls}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              list={`vl-categories-${kind}`}
            />
            <datalist id={`vl-categories-${kind}`}>
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field label="Billing">
            <select className={inputCls} value={recurring} onChange={(e) => setRecurring(e.target.value as typeof recurring)}>
              <option value="one_time">One-time</option>
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </select>
          </Field>
        </div>

        {initial ? (
          <Field
            label="Rate override (PKR per USD)"
            hint="Blank uses the market rate from the entry date. Set this if the bank used a different rate."
          >
            <input
              className={inputCls}
              value={fxRate}
              onChange={(e) => setFxRate(e.target.value)}
              inputMode="decimal"
              placeholder={initial.effective_rate != null ? fmtRate(initial.effective_rate) : "283.50"}
            />
          </Field>
        ) : (
          <Field
            label={income ? "Received by (optional)" : "Paid by (optional)"}
            hint={
              amount.trim() === ""
                ? `Add an amount to record ${income ? "a receipt" : "a payment"} right away`
                : income
                ? "Records the full amount as received on the income date"
                : "Records a full payment dated to the purchase date"
            }
          >
            <select
              className={inputCls}
              value={payer}
              onChange={(e) => setPayer(e.target.value)}
              disabled={amount.trim() === ""}
            >
              <option value="">Nobody yet</option>
              {s.members
                .filter((m) => m.active === 1)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
            </select>
          </Field>
        )}

        <Field label="Notes">
          <textarea
            className={inputCls}
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Anything the team should know"
          />
        </Field>

        <div className="flex justify-end gap-2 pt-1">
          <Btn variant="ghost" onClick={onClose}>
            Cancel
          </Btn>
          <Btn variant={income ? "income" : "primary"} onClick={submit} disabled={busy || description.trim() === ""}>
            {initial ? "Save changes" : "Add to ledger"}
          </Btn>
        </div>
      </div>
    </Modal>
  );
}

function PaymentModal({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const { s, mutate } = useLedger();
  const income = entry.kind === "income";
  const remaining =
    entry.amount_cents != null ? Math.max(0, entry.amount_cents - entry.paid_cents) : null;
  const activeMembers = s.members.filter((m) => m.active === 1);

  const [memberId, setMemberId] = useState<string>(activeMembers[0] ? String(activeMembers[0].id) : "");
  const [amount, setAmount] = useState(remaining != null && remaining > 0 ? (remaining / 100).toFixed(2) : "");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    const ok = await mutate(`/api/expenses/${entry.id}/payments`, "POST", {
      member_id: Number(memberId),
      amount,
      date,
      note,
    });
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Modal title={income ? "Record money received" : "Record payment"} onClose={onClose}>
      <div className="space-y-4">
        <div className="border-2 border-line bg-white/40 px-3 py-2">
          <p className="font-bold text-navy">{entry.description}</p>
          <p className="font-mono text-[11px] text-ink/60">
            {entry.amount_cents != null
              ? `${fmtUSD(entry.amount_cents)} total · ${fmtUSD(entry.paid_cents)} ${
                  income ? "received" : "paid"
                } so far`
              : "Amount not set yet. This still counts toward the books."}
          </p>
        </div>

        <Field
          label={income ? "Who received it" : "Who paid"}
          hint={income ? "The member holding this money for the agency." : undefined}
        >
          <select className={inputCls} value={memberId} onChange={(e) => setMemberId(e.target.value)}>
            {activeMembers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Amount USD"
            hint={
              remaining != null && remaining > 0
                ? `${income ? "Awaited" : "Remaining"} ${fmtUSD(remaining)}. A smaller amount records an installment.`
                : undefined
            }
          >
            <input
              className={inputCls}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
              placeholder="10.00"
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
            placeholder={income ? "Client wire, first half" : "First installment"}
          />
        </Field>

        <div className="flex justify-end gap-2 pt-1">
          <Btn variant="ghost" onClick={onClose}>
            Cancel
          </Btn>
          <Btn
            variant={income ? "income" : "primary"}
            onClick={submit}
            disabled={busy || amount.trim() === "" || memberId === ""}
          >
            {income ? "Record receipt" : "Record payment"}
          </Btn>
        </div>
      </div>
    </Modal>
  );
}
