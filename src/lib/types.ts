export type Recurring = "one_time" | "monthly" | "yearly";
export type ExpenseStatus = "paid" | "partial" | "pending";

export interface Member {
  id: number;
  name: string;
  active: number;
  created_at: string;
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

export interface Expense {
  id: number;
  date: string | null;
  category: string;
  description: string;
  recurring: Recurring;
  amount_cents: number | null;
  fx_rate: number | null; // manual override, PKR per USD
  fx_source: string | null;
  notes: string | null;
  payments: Payment[];
  paid_cents: number;
  status: ExpenseStatus;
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
  share_cents: number; // their slice of total spend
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

export interface Summary {
  members: Member[];
  expenses: Expense[];
  settlements: Settlement[];
  totals: {
    spent_cents: number; // sum of all expense payments (real cash out)
    committed_cents: number; // sum of expense amounts incl. unpaid balances
    outstanding_cents: number; // sum of |negative nets| still owed between members
    spent_pkr: number | null; // historical-rate sum, null if any rate missing
    share_cents: number;
    active_count: number;
  };
  balances: Balance[];
  matrix: MatrixCell[];
  transfers: Transfer[];
  rates: { today: number | null; today_quote_date: string | null };
  missing_rates: string[]; // expense dates with no market rate yet
}
