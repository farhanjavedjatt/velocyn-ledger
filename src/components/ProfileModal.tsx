"use client";

import { useState } from "react";
import { useLedger } from "./ledger-context";
import { Avatar, Btn, Field, Modal, inputCls } from "./ui";

const HUES = [0, 25, 51, 80, 110, 137, 165, 190, 215, 245, 274, 305, 330];

export default function ProfileModal({
  initialSection = "profile",
  onClose,
}: {
  initialSection?: "profile" | "password";
  onClose: () => void;
}) {
  const { me, mutate } = useLedger();

  const [name, setName] = useState(me.name);
  const [email, setEmail] = useState(me.email ?? "");
  const [hue, setHue] = useState(me.avatar_hue);
  const [bankName, setBankName] = useState(me.bank_name ?? "");
  const [accountTitle, setAccountTitle] = useState(me.account_title ?? "");
  const [accountNumber, setAccountNumber] = useState(me.account_number ?? "");
  const [iban, setIban] = useState(me.iban ?? "");
  const [paymentNote, setPaymentNote] = useState(me.payment_note ?? "");
  const [share, setShare] = useState(me.share_bank_info === 1);
  const [busy, setBusy] = useState(false);

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwDone, setPwDone] = useState(false);

  async function save() {
    setBusy(true);
    const ok = await mutate("/api/profile", "PATCH", {
      name,
      email,
      avatar_hue: hue,
      bank_name: bankName,
      account_title: accountTitle,
      account_number: accountNumber,
      iban,
      payment_note: paymentNote,
      share_bank_info: share,
    });
    setBusy(false);
    if (ok) onClose();
  }

  async function changePassword() {
    setPwError(null);
    setPwDone(false);
    if (next !== confirm) {
      setPwError("New passwords do not match.");
      return;
    }
    setPwBusy(true);
    try {
      const res = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current, next }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setPwError(data?.error || "That did not work. Try again.");
      } else {
        setPwDone(true);
        setCurrent("");
        setNext("");
        setConfirm("");
      }
    } catch {
      setPwError("Network problem. Try again.");
    } finally {
      setPwBusy(false);
    }
  }

  return (
    <Modal title="My profile" onClose={onClose} wide>
      <div className="space-y-6">
        <section className="space-y-4">
          <div className="flex items-center gap-4">
            <Avatar name={name || me.name} hue={hue} size="lg" />
            <div className="flex flex-wrap gap-1.5">
              {HUES.map((h) => (
                <button
                  key={h}
                  aria-label={`Color ${h}`}
                  onClick={() => setHue(h)}
                  className={`h-6 w-6 cursor-pointer rounded-[3px] border-2 ${
                    hue === h ? "border-ink" : "border-ink/20"
                  }`}
                  style={{ backgroundColor: `hsl(${h} 60% 78%)` }}
                />
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Display name">
              <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Email (optional)">
              <input
                className={inputCls}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@velocyn.com"
              />
            </Field>
          </div>
          {me.username ? (
            <p className="font-mono text-[11px] text-ink/50">
              Signed in as <span className="font-bold text-navy">@{me.username}</span>
            </p>
          ) : null}
        </section>

        <section className="space-y-4 border-t-2 border-line pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-navy">
              Payment details
            </h3>
            <label className="flex cursor-pointer items-center gap-2 font-mono text-[11px] text-ink/70">
              <input
                type="checkbox"
                checked={share}
                onChange={(e) => setShare(e.target.checked)}
                className="h-4 w-4 accent-[#1e6f50]"
              />
              Show to the team
            </label>
          </div>
          <p className="font-mono text-[11px] leading-relaxed text-ink/50">
            Shown on your profile card so members can settle up with you. Turn sharing off and only
            you can see them.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Bank">
              <input
                className={inputCls}
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="Meezan Bank"
              />
            </Field>
            <Field label="Account title">
              <input
                className={inputCls}
                value={accountTitle}
                onChange={(e) => setAccountTitle(e.target.value)}
                placeholder="Farhan Javed"
              />
            </Field>
            <Field label="Account number">
              <input
                className={inputCls}
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder="0123 4567 8901"
              />
            </Field>
            <Field label="IBAN">
              <input
                className={inputCls}
                value={iban}
                onChange={(e) => setIban(e.target.value)}
                placeholder="PK00MEZN0000000000000000"
              />
            </Field>
          </div>
          <Field label="Other ways to pay" hint="JazzCash, Easypaisa, Wise — anything goes.">
            <input
              className={inputCls}
              value={paymentNote}
              onChange={(e) => setPaymentNote(e.target.value)}
              placeholder="JazzCash 0300 1234567"
            />
          </Field>
          <div className="flex justify-end">
            <Btn onClick={save} disabled={busy || name.trim() === ""}>
              {busy ? "Saving" : "Save profile"}
            </Btn>
          </div>
        </section>

        <section className="space-y-4 border-t-2 border-line pt-5">
          <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-navy">
            Change password
          </h3>
          {pwError ? (
            <p className="border-2 border-coral bg-coral/10 px-3 py-2 font-mono text-xs text-ink">
              {pwError}
            </p>
          ) : null}
          {pwDone ? (
            <p className="border-2 border-paid bg-paid/10 px-3 py-2 font-mono text-xs text-ink">
              Password changed. Other devices were signed out.
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Current">
              <input
                className={inputCls}
                type="password"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                autoComplete="current-password"
                autoFocus={initialSection === "password"}
              />
            </Field>
            <Field label="New" hint="At least 8 characters.">
              <input
                className={inputCls}
                type="password"
                value={next}
                onChange={(e) => setNext(e.target.value)}
                autoComplete="new-password"
              />
            </Field>
            <Field label="Repeat new">
              <input
                className={inputCls}
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="new-password"
              />
            </Field>
          </div>
          <div className="flex justify-end">
            <Btn
              variant="ghost"
              onClick={changePassword}
              disabled={pwBusy || current === "" || next === "" || confirm === ""}
            >
              {pwBusy ? "Changing" : "Change password"}
            </Btn>
          </div>
        </section>
      </div>
    </Modal>
  );
}
