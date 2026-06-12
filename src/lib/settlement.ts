import type { Balance, MatrixCell, Transfer } from "./types";

export interface MathMember {
  id: number;
  name: string;
}

export interface ContributionRow {
  member_id: number;
  // Positive: cash fronted on an expense. Negative: agency income the
  // member collected personally and now holds for the group.
  amount_cents: number;
}

export interface SettlementRow {
  from_member: number;
  to_member: number;
  amount_cents: number;
}

/**
 * Equal-split settlement over the given members, exact to the cent.
 *
 * Model: every contribution is signed cash a member moved for the group.
 * An expense payment is positive (they fronted money); an income receipt
 * is negative (they collected agency money and hold it for everyone).
 * Instead of dividing by N and rounding (which leaks half-cents and makes
 * cards disagree with each other), each member's net contribution is
 * allocated into N whole-cent slices that sum to it exactly. Leftover
 * cents go to whoever has the smallest running share so far, ties broken
 * by member id, so the result is deterministic and the spread between
 * any two shares is at most one cent. The same allocation works for
 * negative totals: floor division rounds down, so the leftover is still
 * 0..n-1 cents handed to the smallest shares.
 *
 * From those slices everything else is derived with integer arithmetic:
 *
 *   share(i)     = sum of i's slices across all contributors
 *                  (everyone's slice of net spend: expenses minus income)
 *   cell(i -> j) = max(0, slice(i of j) - slice(j of i)
 *                          - reimbursed(i -> j) + reimbursed(j -> i))
 *   net(i)       = column(i) - row(i)
 *                = paid(i) - collected(i) + sent(i) - received(i) - share(i)
 *
 * So the matrix, the balance cards, the transfer plan, and the totals all
 * tie to the penny: balances sum to zero, owes equals share minus fronted,
 * and executing the plan zeroes the board with no residue.
 */
export function computeSettlement(
  members: MathMember[],
  contributions: ContributionRow[],
  settlements: SettlementRow[]
): { balances: Balance[]; matrix: MatrixCell[]; transfers: Transfer[]; share_cents: number } {
  const n = members.length;
  const byId = new Map(members.map((m) => [m.id, m]));
  const ordered = [...members].sort((a, b) => a.id - b.id);

  const paid = new Map<number, number>(); // positive fronts only, for display
  const collected = new Map<number, number>(); // income receipts, positive figure
  const contrib = new Map<number, number>(); // signed net, drives the math
  const sent = new Map<number, number>();
  const received = new Map<number, number>();
  for (const m of members) {
    paid.set(m.id, 0);
    collected.set(m.id, 0);
    contrib.set(m.id, 0);
    sent.set(m.id, 0);
    received.set(m.id, 0);
  }

  let total = 0;
  for (const p of contributions) {
    if (!byId.has(p.member_id)) continue;
    if (p.amount_cents >= 0) {
      paid.set(p.member_id, (paid.get(p.member_id) || 0) + p.amount_cents);
    } else {
      collected.set(p.member_id, (collected.get(p.member_id) || 0) - p.amount_cents);
    }
    contrib.set(p.member_id, (contrib.get(p.member_id) || 0) + p.amount_cents);
    total += p.amount_cents;
  }

  const reimb = new Map<string, number>(); // "from:to" -> cents
  for (const s of settlements) {
    if (!byId.has(s.from_member) || !byId.has(s.to_member)) continue;
    sent.set(s.from_member, (sent.get(s.from_member) || 0) + s.amount_cents);
    received.set(s.to_member, (received.get(s.to_member) || 0) + s.amount_cents);
    const key = `${s.from_member}:${s.to_member}`;
    reimb.set(key, (reimb.get(key) || 0) + s.amount_cents);
  }

  // slice.get(i)!.get(j) = i's whole-cent portion of what j fronted.
  const slice = new Map<number, Map<number, number>>();
  const shareById = new Map<number, number>();
  for (const m of members) {
    slice.set(m.id, new Map());
    shareById.set(m.id, 0);
  }

  for (const payer of ordered) {
    const pj = contrib.get(payer.id) || 0;
    const base = n > 0 ? Math.floor(pj / n) : 0;
    const extra = pj - base * n; // 0..n-1 leftover cents
    for (const m of members) slice.get(m.id)!.set(payer.id, base);
    if (extra > 0) {
      const queue = [...ordered].sort((a, b) => {
        const d = (shareById.get(a.id) || 0) - (shareById.get(b.id) || 0);
        return d !== 0 ? d : a.id - b.id;
      });
      for (let k = 0; k < extra; k++) {
        const m = queue[k];
        slice.get(m.id)!.set(payer.id, base + 1);
      }
    }
    for (const m of members) {
      shareById.set(m.id, (shareById.get(m.id) || 0) + slice.get(m.id)!.get(payer.id)!);
    }
  }

  // Pairwise netted matrix, pure integers. The clamp keeps each debt in
  // one direction only; antisymmetry before the clamp is what makes the
  // derived nets exact.
  const matrix: MatrixCell[] = [];
  const cellMap = new Map<string, number>();
  for (const i of members) {
    for (const j of members) {
      let cents = 0;
      if (i.id !== j.id) {
        const d =
          slice.get(i.id)!.get(j.id)! -
          slice.get(j.id)!.get(i.id)! -
          (reimb.get(`${i.id}:${j.id}`) || 0) +
          (reimb.get(`${j.id}:${i.id}`) || 0);
        cents = d > 0 ? d : 0;
      }
      matrix.push({ from_id: i.id, to_id: j.id, amount_cents: cents });
      cellMap.set(`${i.id}:${j.id}`, cents);
    }
  }

  // Net per member, derived from the matrix: inflow minus outflow.
  const netById = new Map<number, number>();
  for (const m of members) {
    let inflow = 0;
    let outflow = 0;
    for (const o of members) {
      if (o.id === m.id) continue;
      inflow += cellMap.get(`${o.id}:${m.id}`) || 0;
      outflow += cellMap.get(`${m.id}:${o.id}`) || 0;
    }
    netById.set(m.id, inflow - outflow);
  }

  const balances: Balance[] = members.map((m) => ({
    member_id: m.id,
    name: m.name,
    paid_cents: paid.get(m.id) || 0,
    collected_cents: collected.get(m.id) || 0,
    share_cents: shareById.get(m.id) || 0,
    sent_cents: sent.get(m.id) || 0,
    received_cents: received.get(m.id) || 0,
    net_cents: netById.get(m.id) || 0,
  }));

  // Minimal transfer plan: repeatedly match the largest debtor with the
  // largest creditor. Settles a group of N in at most N-1 payments.
  const creditors = members
    .map((m) => ({ id: m.id, value: netById.get(m.id) || 0 }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value || a.id - b.id);
  const debtors = members
    .map((m) => ({ id: m.id, value: -(netById.get(m.id) || 0) }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value || a.id - b.id);

  const transfers: Transfer[] = [];
  let ci = 0;
  let di = 0;
  while (ci < creditors.length && di < debtors.length) {
    const give = Math.min(creditors[ci].value, debtors[di].value);
    if (give > 0) {
      transfers.push({
        from_id: debtors[di].id,
        from_name: byId.get(debtors[di].id)!.name,
        to_id: creditors[ci].id,
        to_name: byId.get(creditors[ci].id)!.name,
        amount_cents: give,
      });
    }
    creditors[ci].value -= give;
    debtors[di].value -= give;
    if (creditors[ci].value === 0) ci++;
    if (debtors[di].value === 0) di++;
  }

  return {
    balances,
    matrix,
    transfers,
    share_cents: n > 0 ? Math.round(total / n) : 0,
  };
}
