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
 * Every member name in the app renders through this. Hovering opens a
 * transient profile card; clicking, tapping, or pressing Enter/Space
 * pins it (keyboard activation moves focus into the card so the copy
 * buttons are reachable). Escape or clicking elsewhere closes a pinned
 * card and hands focus back to the name.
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
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; above: boolean }>({
    top: 0,
    left: 0,
    above: false,
  });
  const triggerRef = useRef<HTMLSpanElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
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

  const close = useCallback(() => {
    setOpen(false);
    setPinned(false);
  }, []);

  const scheduleShow = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    openTimer.current = setTimeout(show, 150);
  }, [show]);

  const scheduleHide = useCallback(() => {
    if (openTimer.current) clearTimeout(openTimer.current);
    if (pinned) return;
    closeTimer.current = setTimeout(() => setOpen(false), 250);
  }, [pinned]);

  const cancelHide = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  const togglePinned = useCallback(
    (focusCard: boolean) => {
      if (open && pinned) {
        close();
        return;
      }
      show();
      setPinned(true);
      if (focusCard) {
        // Card mounts in a portal; focus its first control next frame so
        // keyboard users can reach the copy buttons.
        requestAnimationFrame(() => {
          cardRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
        });
      }
    },
    [open, pinned, show, close]
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const hadFocusInCard = cardRef.current?.contains(document.activeElement) ?? false;
        close();
        if (hadFocusInCard) triggerRef.current?.focus();
      }
    };
    const onScroll = () => close();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (cardRef.current?.contains(t) || triggerRef.current?.contains(t)) return;
      close();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    document.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open, close]);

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
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-haspopup="dialog"
        onMouseEnter={scheduleShow}
        onMouseLeave={scheduleHide}
        onFocus={show}
        onBlur={scheduleHide}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            togglePinned(true);
          }
        }}
        onClick={(e) => {
          e.stopPropagation();
          togglePinned(false);
        }}
        className={`cursor-pointer underline decoration-dotted decoration-navy/40 underline-offset-2 hover:decoration-coral focus:outline-none focus-visible:decoration-coral ${className}`}
      >
        {children ?? member.name}
      </span>
      {open
        ? createPortal(
            <ProfileCard
              ref={cardRef}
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
  ref,
  memberId,
  pos,
  onEnter,
  onLeave,
}: {
  ref: React.Ref<HTMLDivElement>;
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
      ref={ref}
      role="dialog"
      aria-label={`${m.name} profile`}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onFocus={onEnter}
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
    <li className="flex items-start gap-2 font-mono text-[11px]">
      <span className="w-14 shrink-0 pt-px text-[9px] font-bold uppercase tracking-[0.12em] text-ink/45">
        {label}
      </span>
      <span className="min-w-0 flex-1 break-all text-ink/85">{value}</span>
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
