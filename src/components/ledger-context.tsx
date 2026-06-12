"use client";

import { createContext, useContext } from "react";
import type { Member, Summary } from "@/lib/types";
import type { Mutate } from "./ui";

export interface LedgerCtx {
  s: Summary;
  me: Member;
  isAdmin: boolean;
  mutate: Mutate;
  reload: () => Promise<void>;
  notify: (message: string) => void;
}

const Ctx = createContext<LedgerCtx | null>(null);

export const LedgerProvider = Ctx.Provider;

export function useLedger(): LedgerCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useLedger must be used inside LedgerProvider");
  return v;
}
