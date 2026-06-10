import { computeSettlement } from "../src/lib/settlement.ts";

const members = [
  { id: 1, name: "Farhan J" },
  { id: 2, name: "Mahroz A" },
  { id: 3, name: "Talha A" },
  { id: 4, name: "Saif M" },
  { id: 5, name: "Dawood B" },
  { id: 6, name: "Faiq H" },
];

function assert(cond: boolean, label: string) {
  if (!cond) {
    console.error("FAIL:", label);
    process.exit(1);
  }
  console.log("ok:", label);
}

function cell(matrix: any[], from: number, to: number) {
  return matrix.find((c) => c.from_id === from && c.to_id === to)!.amount_cents;
}

// Every figure a user can cross-check must tie exactly.
function assertCoherent(r: ReturnType<typeof computeSettlement>, label: string) {
  const sum = r.balances.reduce((a, b) => a + b.net_cents, 0);
  assert(sum === 0, `${label} balances sum to zero`);
  for (const b of r.balances) {
    const identity = b.paid_cents + b.sent_cents - b.received_cents - b.share_cents;
    assert(b.net_cents === identity, `${label} ${b.name}: net equals paid+sent-received-share`);
  }
  const totalPaid = r.balances.reduce((a, b) => a + b.paid_cents, 0);
  const totalShare = r.balances.reduce((a, b) => a + b.share_cents, 0);
  assert(totalShare === totalPaid, `${label} shares sum exactly to total spend`);
  const shares = r.balances.map((b) => b.share_cents);
  assert(Math.max(...shares) - Math.min(...shares) <= 1, `${label} share spread is at most one cent`);
  for (const b of r.balances) {
    if (b.net_cents >= 0) continue;
    const owedFromTransfers = r.transfers
      .filter((t) => t.from_id === b.member_id)
      .reduce((a, t) => a + t.amount_cents, 0);
    assert(owedFromTransfers === -b.net_cents, `${label} ${b.name}: transfers cover the debt exactly`);
  }
}

// Scenario 1: current sheet state. Farhan fronted everything (8607c).
{
  const r = computeSettlement(members, [{ member_id: 1, amount_cents: 8607 }], []);
  assertCoherent(r, "S1");
  assert(cell(r.matrix, 2, 1) === 1435, "S1 Mahroz owes Farhan 14.35");
  assert(cell(r.matrix, 4, 1) === 1434, "S1 Saif owes Farhan 14.34 (exact cents, not rounded up)");
  assert(cell(r.matrix, 1, 2) === 0, "S1 Farhan owes Mahroz nothing");
  const farhan = r.balances.find((b) => b.member_id === 1)!;
  assert(farhan.net_cents === 8607 - farhan.share_cents, "S1 Farhan gets back exactly what he is owed");
  const colSum = [2, 3, 4, 5, 6].reduce((a, id) => a + cell(r.matrix, id, 1), 0);
  assert(colSum === farhan.net_cents, "S1 Farhan column equals his net");
}

// Scenario 2: Higgsfield (3900c) flipped to Mahroz. Two payers.
{
  const r = computeSettlement(
    members,
    [
      { member_id: 1, amount_cents: 4707 },
      { member_id: 2, amount_cents: 3900 },
    ],
    []
  );
  assertCoherent(r, "S2");
  assert(cell(r.matrix, 2, 1) === 135, "S2 Mahroz nets to owing Farhan only 1.35");
  assert(cell(r.matrix, 1, 2) === 0, "S2 no reverse double entry");
  assert(cell(r.matrix, 3, 1) === 785, "S2 Talha owes Farhan 7.85");
  assert(cell(r.matrix, 4, 1) === 784, "S2 Saif owes Farhan 7.84 (exact cents)");
  assert(cell(r.matrix, 3, 2) === 650, "S2 Talha owes Mahroz 6.50");
  assert(r.transfers.length <= members.length - 1, "S2 transfer plan is minimal");
}

// Scenario 3: installment reimbursements. Talha pays Farhan 500 of his 1435.
{
  const r = computeSettlement(
    members,
    [{ member_id: 1, amount_cents: 8607 }],
    [{ from_member: 3, to_member: 1, amount_cents: 500 }]
  );
  assertCoherent(r, "S3");
  assert(cell(r.matrix, 3, 1) === 935, "S3 partial reimbursement reduces the debt");
  const talha = r.balances.find((b) => b.member_id === 3)!;
  assert(talha.net_cents === -935, "S3 Talha net reflects the installment");
}

// Scenario 4: fully settled via the suggested plan leaves nothing owed.
{
  const base = computeSettlement(members, [{ member_id: 1, amount_cents: 8607 }], []);
  const paybacks = base.transfers.map((t) => ({
    from_member: t.from_id,
    to_member: t.to_id,
    amount_cents: t.amount_cents,
  }));
  const after = computeSettlement(members, [{ member_id: 1, amount_cents: 8607 }], paybacks);
  assert(after.transfers.length === 0, "S4 executing the plan settles everyone");
  assert(after.matrix.every((c) => c.amount_cents === 0), "S4 matrix fully zeroed");
  assert(after.balances.every((b) => b.net_cents === 0), "S4 every balance is exactly zero");
}

// Scenario 5: regression for the screenshot bug. Farhan fronted 8607,
// Mahroz paid 1000 on an item with no amount set. The old rounding made
// cards claim share 16.01 but owes 16.02. Now: shares are 1602 for the
// largest payer and 1601 for everyone else, and every card ties.
{
  const r = computeSettlement(
    members,
    [
      { member_id: 1, amount_cents: 8607 },
      { member_id: 2, amount_cents: 1000 },
    ],
    []
  );
  assertCoherent(r, "S5");
  const by = (id: number) => r.balances.find((b) => b.member_id === id)!;
  assert(by(1).share_cents === 1602, "S5 Farhan absorbs the leftover cent (share 16.02)");
  assert(by(3).share_cents === 1601, "S5 Talha share is 16.01");
  assert(by(3).net_cents === -1601, "S5 Talha owes exactly his share");
  assert(by(2).net_cents === -601, "S5 Mahroz owes 6.01 (16.01 minus the 10.00 he fronted)");
  assert(by(1).net_cents === 7005, "S5 Farhan gets back 70.05 (86.07 minus his 16.02 share)");
  const planTotal = r.transfers.reduce((a, t) => a + t.amount_cents, 0);
  assert(planTotal === 7005, "S5 transfer plan sums to exactly what Farhan is owed");
  assert(cell(r.matrix, 4, 2) === 167, "S5 Saif owes Mahroz 1.67");
  assert(cell(r.matrix, 3, 2) === 166, "S5 Talha owes Mahroz 1.66");
  const talhaRow = cell(r.matrix, 3, 1) + cell(r.matrix, 3, 2);
  assert(talhaRow === 1601, "S5 Talha's matrix row sums to exactly what he owes");
}

// Scenario 6: messy combination. Three payers with awkward totals plus
// two partial reimbursements; all invariants must still hold exactly.
{
  const r = computeSettlement(
    members,
    [
      { member_id: 1, amount_cents: 3333 },
      { member_id: 4, amount_cents: 7777 },
      { member_id: 6, amount_cents: 101 },
    ],
    [
      { from_member: 2, to_member: 1, amount_cents: 250 },
      { from_member: 3, to_member: 4, amount_cents: 999 },
    ]
  );
  assertCoherent(r, "S6");
}

console.log("all settlement math checks passed");
