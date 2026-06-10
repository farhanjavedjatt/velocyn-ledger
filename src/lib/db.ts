import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

let _db: DatabaseSync | null = null;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT,
  category TEXT NOT NULL DEFAULT 'Services',
  description TEXT NOT NULL,
  recurring TEXT NOT NULL DEFAULT 'one_time' CHECK (recurring IN ('one_time','monthly','yearly')),
  amount_cents INTEGER,
  fx_rate REAL,
  fx_source TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS expense_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  expense_id INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members(id),
  amount_cents INTEGER NOT NULL,
  date TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settlements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_member INTEGER NOT NULL REFERENCES members(id),
  to_member INTEGER NOT NULL REFERENCES members(id),
  amount_cents INTEGER NOT NULL,
  date TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fx_rates (
  date TEXT PRIMARY KEY,
  rate REAL NOT NULL,
  quote_date TEXT NOT NULL,
  source TEXT NOT NULL,
  fetched_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_payments_expense ON expense_payments(expense_id);
CREATE INDEX IF NOT EXISTS idx_payments_member ON expense_payments(member_id);
`;

function seed(db: DatabaseSync) {
  const count = db.prepare("SELECT COUNT(*) AS c FROM members").get() as {
    c: number;
  };
  if (count.c > 0) return;

  const members = ["Farhan J", "Mahroz A", "Talha A", "Saif M", "Dawood B", "Faiq H"];
  const insMember = db.prepare("INSERT INTO members (name) VALUES (?)");
  const ids: Record<string, number> = {};
  for (const m of members) {
    ids[m] = Number(insMember.run(m).lastInsertRowid);
  }

  const insExpense = db.prepare(
    "INSERT INTO expenses (date, category, description, recurring, amount_cents) VALUES (?, ?, ?, ?, ?)"
  );
  const insPayment = db.prepare(
    "INSERT INTO expense_payments (expense_id, member_id, amount_cents, date) VALUES (?, ?, ?, ?)"
  );

  const rows: Array<[string | null, string, string, string, number | null, string | null]> = [
    ["2026-05-18", "Services", "Starter Business Email Trial", "monthly", 708, "Farhan J"],
    ["2026-05-19", "Services", ".COM Domain", "yearly", 1999, "Farhan J"],
    ["2026-05-18", "Services", "Higgsfield Credits", "one_time", 3900, "Farhan J"],
    ["2026-06-04", "Services", "Agency Plus Subscription", "monthly", 2000, "Farhan J"],
    [null, "Services", "Upwork Agency Connects", "one_time", null, null],
  ];

  for (const [date, category, description, recurring, cents, paidBy] of rows) {
    const expenseId = Number(
      insExpense.run(date, category, description, recurring, cents).lastInsertRowid
    );
    if (paidBy && cents != null && date) {
      insPayment.run(expenseId, ids[paidBy], cents, date);
    }
  }
}

export function getDb(): DatabaseSync {
  if (_db) return _db;
  const dbPath = process.env.DATABASE_PATH || path.join(process.cwd(), "data", "ledger.db");
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  _db = new DatabaseSync(dbPath);
  _db.exec("PRAGMA journal_mode = WAL;");
  _db.exec("PRAGMA foreign_keys = ON;");
  _db.exec(SCHEMA);
  seed(_db);
  return _db;
}
