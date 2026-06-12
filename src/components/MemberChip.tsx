"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, EyeOff, Landmark } from "lucide-react";
import { useLedger } from "./ledger-context";
import { Avatar, RoleStamp } from "./ui";
import { fmtUSD } from "@/lib/money";

const CARD_W = 300;
const CARD_EST_H = 320;

/**
 * Every member name in the app renders through this. Hover (or tap, on
 * touch) opens the member's profile card: who they are, where their
 * balance stands, and the payment details they chose to share.
 */
export default function MemberChip({
  id,
  className = "",
  children,
}: {
  id: number;
  className?: string;
  children?: ReactNode;
}) {
  const { s } = useLedger();
  const member = s.members.find((m) => m.id === id);

  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; above: boolean }>({
    top: 0,
    left: 0,
    above: false,
  });
  const triggerRef = useRef<HTMLSpanElement>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const place = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left, window.innerWidth - CARD_W - 8));
    const above = r.bottom + CARD_EST_H > window.innerHeight && r.top > CARD_EST_H;
    setPos({ top: above ? r.top - 8 : r.bottom + 8, left, above });
  }, []);

  const show = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    place();
    setOpen(true);
  }, [place]);

  const scheduleShow = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    openTimer.current = setTimeout(show, 150);
  }, [show]);

  const scheduleHide = useCallback(() => {
    if (openTimer.current) clearTimeout(openTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), 250);
  }, []);

  const cancelHide = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onScroll = () => setOpen(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  useEffect(
    () => () => {
      if (openTimer.current) clearTimeout(openTimer.current);
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    []
  );

  if (!member) return <span className={className}>{children}</span>;

  return (
    <>
      <span
        ref={triggerRef}
        tabIndex={0}
        onMouseEnter={scheduleShow}
        onMouseLeave={scheduleHide}
        onFocus={show}
        onBlur={scheduleHide}
        onClick={(e) => {
          e.stopPropagation();
          if (open) setOpen(false);
          else show();
        }}
        className={`cursor-pointer underline decoration-dotted decoration-navy/40 underline-offset-2 hover:decoration-coral focus:outline-none focus-visible:decoration-coral ${className}`}
      >
        {children ?? member.name}
      </span>
      {open
        ? createPortal(
            <ProfileCard
              memberId={member.id}
              pos={pos}
              onEnter={cancelHide}
              onLeave={scheduleHide}
            />,
            document.body
          )
        : null}
    </>
  );
}

function ProfileCard({
  memberId,
  pos,
  onEnter,
  onLeave,
}: {
  memberId: number;
  pos: { top: number; left: number; above: boolean };
  onEnter: () => void;
  onLeave: () => void;
}) {
  const { s, me } = useLedger();
  const m = s.members.find((x) => x.id === memberId);
  if (!m) return null;

  const bal = s.balances.find((b) => b.member_id === m.id);
  const bank: Array<[string, string]> = [];
  if (m.bank_name) bank.push(["Bank", m.bank_name]);
  if (m.account_title) bank.push(["Title", m.account_title]);
  if (m.account_number) bank.push(["Account", m.account_number]);
  if (m.iban) bank.push(["IBAN", m.iban]);
  if (m.payment_note) bank.push(["Note", m.payment_note]);
  const isSelf = me.id === m.id;
  const bankHidden = m.share_bank_info === 0 && !isSelf;

  return (
    <div
      role="tooltip"
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onClick={(e) => e.stopPropagation()}
      className="fixed z-[60] border-2 border-navy bg-paper shadow-[5px_5px_0_0_rgba(27,45,94,0.35)]"
      style={{
        top: pos.top,
        left: pos.left,
        width: CARD_W,
        transform: pos.above ? "translateY(-100%)" : undefined,
      }}
    >
      <div className="flex items-start gap-3 border-b border-line px-4 py-3">
        <Avatar name={m.name} hue={m.avatar_hue} size="lg" />
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-1.5 font-extrabold leading-tight text-navy">
            <span className="truncate">{m.name}</span>
            {m.role === "admin" ? <RoleStamp /> : null}
          </p>
          <p className="font-mono text-[10px] text-ink/50">
            {m.username ? `@${m.username}` : "account not claimed yet"}
            {m.active === 0 ? " · inactive" : ""}
            {isSelf ? " · you" : ""}
          </p>
          {bal ? (
            <p className="mt-1 font-mono text-[11px] font-bold">
              {bal.net_cents > 0 ? (
                <span className="text-paid">gets back {fmtUSD(bal.net_cents)}</span>
              ) : bal.net_cents < 0 ? (
                <span className="text-coral">owes {fmtUSD(-bal.net_cents)}</span>
              ) : (
                <span className="text-ink/50">all settled</span>
              )}
            </p>
          ) : null}
        </div>
      </div>

      <div className="px-4 py-3">
        <p className="mb-2 flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.18em] text-navy/60">
          <Landmark size={11} /> Settle with {isSelf ? "you" : "them"}
        </p>
        {bankHidden ? (
          <p className="flex items-center gap-2 font-mono text-[11px] text-ink/50">
            <EyeOff size={13} /> Keeps payment details private.
          </p>
        ) : bank.length === 0 ? (
          <p className="font-mono text-[11px] text-ink/50">No payment details added yet.</p>
        ) : (
          <ul className="space-y-1.5">
            {bank.map(([label, value]) => (
              <CopyRow key={label} label={label} value={value} />
            ))}
          </ul>
        )}
        {isSelf && m.share_bank_info === 0 ? (
          <p className="mt-2 font-mono text-[10px] text-ink/45">
            Only you can see this. Sharing is off in your profile.
          </p>
        ) : null}
      </div>
    </div>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <li className="flex items-center gap-2 font-mono text-[11px]">
      <span className="w-14 shrink-0 text-[9px] font-bold uppercase tracking-[0.12em] text-ink/45">
        {label}
      </span>
      <span className="min-w-0 flex-1 truncate text-ink/85" title={value}>
        {value}
      </span>
      <button
        aria-label={`Copy ${label}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            // clipboard unavailable; nothing useful to do
          }
        }}
        className={`cursor-pointer ${copied ? "text-paid" : "text-ink/35 hover:text-navy"}`}
      >
        {copied ? <Check size={13} /> : <Copy size={13} />}
      </button>
    </li>
  );
}
