"use client";

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import type { EntryKind, EntryStatus } from "@/lib/types";

export type Mutate = (path: string, method: string, body?: unknown) => Promise<boolean>;

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "income" | "ghost" | "danger" | "subtle";
  size?: "sm" | "md";
};

export function Btn({ variant = "primary", size = "md", className = "", ...props }: BtnProps) {
  const base =
    "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[3px] font-sans font-bold tracking-wide transition-colors disabled:cursor-not-allowed disabled:opacity-40";
  const sizes = { sm: "px-2.5 py-1.5 text-xs", md: "px-4 py-2 text-sm" };
  const variants = {
    primary:
      "border-2 border-ink/85 bg-coral text-ink shadow-[2px_2px_0_0_rgba(11,11,11,0.85)] hover:bg-[#ff6238] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
    income:
      "border-2 border-ink/85 bg-paid text-paper shadow-[2px_2px_0_0_rgba(11,11,11,0.85)] hover:bg-[#1a7d58] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
    ghost: "border-2 border-navy text-navy hover:bg-navy hover:text-paper",
    danger: "border-2 border-transparent text-coral hover:bg-coral/10",
    subtle: "text-navy/70 underline-offset-4 hover:text-navy hover:underline",
  };
  return <button className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} {...props} />;
}

export function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-navy/45 p-4 pt-[7vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${wide ? "max-w-2xl" : "max-w-md"} border-2 border-navy bg-paper shadow-[6px_6px_0_0_rgba(27,45,94,0.35)]`}
      >
        <div className="flex items-center justify-between border-b-2 border-navy px-5 py-3">
          <h2 className="text-sm font-extrabold uppercase tracking-[0.12em] text-navy">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="cursor-pointer text-navy hover:text-coral">
            <X size={18} />
          </button>
        </div>
        <div className="px-5 py-5">{children}</div>
      </div>
    </div>
  );
}

export const inputCls =
  "w-full rounded-[3px] border-2 border-navy/50 bg-white/60 px-3 py-2 font-mono text-sm text-ink placeholder:text-ink/35 focus:border-navy focus:outline-none";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-navy/80">
        {label}
      </span>
      {children}
      {hint ? <span className="mt-1 block text-[11px] leading-snug text-ink/55">{hint}</span> : null}
    </label>
  );
}

export function Stamp({ status, kind = "expense" }: { status: EntryStatus; kind?: EntryKind }) {
  const label =
    status === "paid"
      ? kind === "income"
        ? "Received"
        : "Paid"
      : status === "partial"
      ? "Partial"
      : "Pending";
  return <span className={`stamp stamp-${status}`}>{label}</span>;
}

const AVATAR_SIZES = {
  sm: "h-6 w-6 text-[9px]",
  md: "h-8 w-8 text-[11px]",
  lg: "h-11 w-11 text-sm",
};

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function Avatar({
  name,
  hue,
  size = "md",
}: {
  name: string;
  hue: number;
  size?: keyof typeof AVATAR_SIZES;
}) {
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-[3px] border-2 border-ink/80 font-mono font-bold ${AVATAR_SIZES[size]}`}
      style={{
        backgroundColor: `hsl(${hue} 60% 85%)`,
        color: `hsl(${hue} 55% 26%)`,
      }}
    >
      {initialsOf(name)}
    </span>
  );
}

export function RoleStamp() {
  return (
    <span className="inline-block rounded-[2px] border border-navy px-1.5 py-px align-middle font-mono text-[8px] font-bold uppercase tracking-[0.14em] text-navy">
      Admin
    </span>
  );
}
