export type Recurring = "one_time" | "monthly" | "yearly";
export type EntryKind = "expense" | "income";
export type EntryStatus = "paid" | "partial" | "pending";
export type Role = "admin" | "member";

export interface BankInfo {
  bank_name: string | null;
  account_title: string | null;
  account_number: string | null;
  iban: string | null;
  payment_note: string | null;
}

export interface Member extends BankInfo {
  id: number;
  name: string;
  active: number;
  created_at: string;
  role: Role;
  username: string | null;
  claimed: number; // 1 once the member has set a password
  email: string | null;
  avatar_hue: number;
  share_bank_info: number; // bank fields arrive null for others when 0
  invite_code: string | null; // only present for admin viewers
}

export interface Payment {
  id: number;
  expense_id: number;
  member_id: number;
  member_name: string;
  amount_cents: number;
  date: string;
  note: string | null;
}

export interface Entry {
  id: number;
  kind: EntryKind;
  date: string | null;
  category: string;
  description: string;
  recurring: Recurring;
  amount_cents: number | null;
  fx_rate: number | null; // manual override, PKR per USD
  fx_source: string | null;
  notes: string | null;
  created_by: number | null;
  created_by_name: string | null;
  payments: Payment[]; // receipts when kind is income
  paid_cents: number;
  status: EntryStatus;
  effective_rate: number | null; // override ?? market rate for the date
  rate_quote_date: string | null;
  rate_source: string | null;
  pkr_amount: number | null; // whole rupees for the full amount
}

export interface Settlement {
  id: number;
  from_member: number;
  from_name: string;
  to_member: number;
  to_name: string;
  amount_cents: number;
  date: string;
  note: string | null;
}

export interface Balance {
  member_id: number;
  name: string;
  paid_cents: number; // money fronted on expenses
  collected_cents: number; // agency income they hold for the group
  share_cents: number; // their slice of net spend (can be negative)
  sent_cents: number; // reimbursements paid out
  received_cents: number; // reimbursements received
  net_cents: number; // > 0 means they should receive money
}

export interface Transfer {
  from_id: number;
  from_name: string;
  to_id: number;
  to_name: string;
  amount_cents: number;
}

export interface MatrixCell {
  from_id: number;
  to_id: number;
  amount_cents: number;
}

export interface ActivityRow {
  id: number;
  member_id: number | null;
  member_name: string | null;
  avatar_hue: number | null;
  action: string;
  detail: string | null;
  created_at: string;
}

export interface Summary {
  me: Member;
  members: Member[];
  entries: Entry[];
  settlements: Settlement[];
  totals: {
    spent_cents: number; // cash out on expenses (sum of expense payments)
    earned_cents: number; // cash in on income (sum of receipts)
    committed_cents: number; // expense amounts incl. unpaid balances
    expected_income_cents: number; // income amounts incl. uncollected
    outstanding_cents: number; // sum of positive nets still owed between members
    spent_pkr: number | null; // historical-rate sum, null if any rate missing
    earned_pkr: number | null;
    share_cents: number; // each member's slice of net spend
    active_count: number;
  };
  balances: Balance[];
  matrix: MatrixCell[];
  transfers: Transfer[];
  rates: { today: number | null; today_quote_date: string | null };
  missing_rates: string[]; // entry dates with no market rate yet
}
