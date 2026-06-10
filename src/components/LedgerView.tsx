"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import type { Expense, Summary } from "@/lib/types";
import { fmtDate, fmtPKR, fmtRate, fmtUSD, todayISO } from "@/lib/money";
import { Btn, Field, Modal, Stamp, inputCls, type Mutate } from "@/components/ui";

const RECURRING_LABEL: Record<string, string> = {
  one_time: "one-time",
  monthly: "monthly",
  yearly: "yearly",
};

export default function LedgerView({ s, mutate }: { s: Summary; mutate: Mutate }) {
  const [expanded, setExpanded] = useState<number | null>(null);
  const [form, setForm] = useState<"new" | Expense | null>(null);
  const [payFor, setPayFor] = useState<Expense | null>(null);
  const [rateBusy, setRateBusy] = useState<string | null>(null);

  async function getRate(date: string) {
    setRateBusy(date);
    await mutate("/api/rates", "POST", { date });
    setRateBusy(null);
  }

  async function removeExpense(e: Expense) {
    if (!window.confirm(`Delete "${e.description}" and its payment history?`)) return;
    await mutate(`/api/expenses/${e.id}`, "DELETE");
  }

  async function removePayment(id: number) {
    if (!window.confirm("Delete this payment record?")) return;
    await mutate(`/api/payments/${id}`, "DELETE");
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <p className="font-mono text-xs text-ink/55">
          {s.expenses.length} {s.expenses.length === 1 ? "item" : "items"} on the books
        </p>
        <Btn onClick={() => setForm("new")}>
          <Plus size={16} /> Add expense
        </Btn>
      </div>

      {s.expenses.length === 0 ? (
        <div className="mt-6 border-2 border-dashed border-navy/30 px-6 py-12 text-center">
          <p className="font-mono text-sm text-ink/55">The book is empty. Add the first expense.</p>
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
                  Paid
                </Th>
                <Th> </Th>
              </tr>
            </thead>
            <tbody>
              {s.expenses.map((e) => (
                <Row
                  key={e.id}
                  e={e}
                  open={expanded === e.id}
                  onToggle={() => setExpanded(expanded === e.id ? null : e.id)}
                  onPay={() => setPayFor(e)}
                  onEdit={() => setForm(e)}
                  onDelete={() => removeExpense(e)}
                  onDeletePayment={removePayment}
                  onGetRate={getRate}
                  rateBusy={rateBusy}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {form ? (
        <ExpenseForm s={s} initial={form === "new" ? null : form} onClose={() => setForm(null)} mutate={mutate} />
      ) : null}
      {payFor ? <PaymentModal s={s} expense={payFor} onClose={() => setPayFor(null)} mutate={mutate} /> : null}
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
  open,
  onToggle,
  onPay,
  onEdit,
  onDelete,
  onDeletePayment,
  onGetRate,
  rateBusy,
}: {
  e: Expense;
  open: boolean;
  onToggle: () => void;
  onPay: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onDeletePayment: (id: number) => void;
  onGetRate: (date: string) => void;
  rateBusy: string | null;
}) {
  const remaining = e.amount_cents != null ? Math.max(0, e.amount_cents - e.paid_cents) : null;
  const payers = [...new Set(e.payments.map((p) => p.member_name))];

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
            {e.category} {"\u00B7"} {RECURRING_LABEL[e.recurring]}
          </p>
        </td>
        <td className="whitespace-nowrap py-3 pr-3 text-right font-mono">
          {e.amount_cents != null ? (
            <>
              <p className="font-bold text-ink">{fmtUSD(e.amount_cents)}</p>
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
              <p className="text-ink/80">{"\u20A8"}{fmtRate(e.effective_rate)}</p>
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
            <span className="text-ink/30">{"\u00B7"}</span>
          )}
        </td>
        <td className="py-3 pr-3">
          <Stamp status={e.status} />
        </td>
        <td className="hidden whitespace-nowrap py-3 pr-3 text-right font-mono text-xs text-ink/70 sm:table-cell">
          {e.paid_cents > 0 ? (
            e.status === "paid" ? (
              payers.length === 1 ? (
                payers[0]
              ) : (
                `${payers.length} payers`
              )
            ) : (
              `${fmtUSD(e.paid_cents)} of ${e.amount_cents != null ? fmtUSD(e.amount_cents) : "TBD"}`
            )
          ) : (
            <span className="text-ink/30">{"\u00B7"}</span>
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
                    <span className="font-bold text-navy">{p.member_name}</span>
                    <span className="font-bold">{fmtUSD(p.amount_cents)}</span>
                    {p.note ? <span className="text-ink/50">{p.note}</span> : null}
                    <button
                      onClick={() => onDeletePayment(p.id)}
                      aria-label="Delete payment"
                      className="cursor-pointer text-ink/35 hover:text-coral"
                    >
                      <Trash2 size={13} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="font-mono text-xs text-ink/50">No payments recorded yet.</p>
            )}

            {remaining != null && remaining > 0 ? (
              <p className="mt-2 font-mono text-xs font-bold text-coral">Remaining {fmtUSD(remaining)}</p>
            ) : null}
            {e.notes ? <p className="mt-2 text-xs text-ink/60">{e.notes}</p> : null}

            <div className="mt-3 flex flex-wrap gap-2">
              <Btn size="sm" onClick={onPay}>
                Record payment
              </Btn>
              <Btn size="sm" variant="ghost" onClick={onEdit}>
                Edit
              </Btn>
              <Btn size="sm" variant="danger" onClick={onDelete}>
                Delete
              </Btn>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function ExpenseForm({
  s,
  initial,
  onClose,
  mutate,
}: {
  s: Summary;
  initial: Expense | null;
  onClose: () => void;
  mutate: Mutate;
}) {
  const [description, setDescription] = useState(initial?.description ?? "");
  const [amount, setAmount] = useState(
    initial?.amount_cents != null ? (initial.amount_cents / 100).toFixed(2) : ""
  );
  const [date, setDate] = useState(initial?.date ?? todayISO());
  const [category, setCategory] = useState(initial?.category ?? "Services");
  const [recurring, setRecurring] = useState(initial?.recurring ?? "one_time");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [payer, setPayer] = useState<string>("");
  const [fxRate, setFxRate] = useState(initial?.fx_rate != null ? String(initial.fx_rate) : "");
  const [busy, setBusy] = useState(false);

  const categories = useMemo(
    () => [...new Set(["Services", ...s.expenses.map((e) => e.category)])],
    [s.expenses]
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
    <Modal title={initial ? "Edit expense" : "Add expense"} onClose={onClose}>
      <div className="space-y-4">
        <Field label="Description">
          <input
            className={inputCls}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Upwork Agency Connects"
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
          <Field label="Purchase date">
            <input className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">
            <input
              className={inputCls}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              list="vl-categories"
            />
            <datalist id="vl-categories">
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
            hint="Blank uses the market rate from the purchase date. Set this if your bank charged a different rate."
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
            label="Paid by (optional)"
            hint={
              amount.trim() === ""
                ? "Add an amount to record a payment right away"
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
          <Btn onClick={submit} disabled={busy || description.trim() === ""}>
            {initial ? "Save changes" : "Add to ledger"}
          </Btn>
        </div>
      </div>
    </Modal>
  );
}

function PaymentModal({
  s,
  expense,
  onClose,
  mutate,
}: {
  s: Summary;
  expense: Expense;
  onClose: () => void;
  mutate: Mutate;
}) {
  const remaining =
    expense.amount_cents != null ? Math.max(0, expense.amount_cents - expense.paid_cents) : null;
  const activeMembers = s.members.filter((m) => m.active === 1);

  const [memberId, setMemberId] = useState<string>(activeMembers[0] ? String(activeMembers[0].id) : "");
  const [amount, setAmount] = useState(remaining != null && remaining > 0 ? (remaining / 100).toFixed(2) : "");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    const ok = await mutate(`/api/expenses/${expense.id}/payments`, "POST", {
      member_id: Number(memberId),
      amount,
      date,
      note,
    });
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Modal title="Record payment" onClose={onClose}>
      <div className="space-y-4">
        <div className="border-2 border-line bg-white/40 px-3 py-2">
          <p className="font-bold text-navy">{expense.description}</p>
          <p className="font-mono text-[11px] text-ink/60">
            {expense.amount_cents != null
              ? `${fmtUSD(expense.amount_cents)} total \u00B7 ${fmtUSD(expense.paid_cents)} paid so far`
              : "Amount not set yet. This payment still counts toward the books."}
          </p>
        </div>

        <Field label="Who paid">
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
                ? `Remaining ${fmtUSD(remaining)}. A smaller amount records an installment.`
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
          <Field label="Payment date">
            <input className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>

        <Field label="Note">
          <input
            className={inputCls}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="First installment"
          />
        </Field>

        <div className="flex justify-end gap-2 pt-1">
          <Btn variant="ghost" onClick={onClose}>
            Cancel
          </Btn>
          <Btn onClick={submit} disabled={busy || amount.trim() === "" || memberId === ""}>
            Record payment
          </Btn>
        </div>
      </div>
    </Modal>
  );
}
