import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

let _db: DatabaseSync | null = null;

// Baseline schema, the shape the app shipped with. Later changes live in
// MIGRATIONS below so an existing ledger.db upgrades in place without
// losing a single row.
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

// Each migration runs once, in order, tracked by PRAGMA user_version.
// Keep every step additive: ALTER/CREATE only, never DROP or rewrite.
const MIGRATIONS: Array<(db: DatabaseSync) => void> = [
  // v1: accounts, roles, profiles, income, sessions, activity log.
  (db) => {
    db.exec(`
      ALTER TABLE members ADD COLUMN username TEXT;
      ALTER TABLE members ADD COLUMN password_hash TEXT;
      ALTER TABLE members ADD COLUMN role TEXT NOT NULL DEFAULT 'member'
        CHECK (role IN ('admin','member'));
      ALTER TABLE members ADD COLUMN invite_code TEXT;
      ALTER TABLE members ADD COLUMN email TEXT;
      ALTER TABLE members ADD COLUMN avatar_hue INTEGER;
      ALTER TABLE members ADD COLUMN bank_name TEXT;
      ALTER TABLE members ADD COLUMN account_title TEXT;
      ALTER TABLE members ADD COLUMN account_number TEXT;
      ALTER TABLE members ADD COLUMN iban TEXT;
      ALTER TABLE members ADD COLUMN payment_note TEXT;
      ALTER TABLE members ADD COLUMN share_bank_info INTEGER NOT NULL DEFAULT 1;

      ALTER TABLE expenses ADD COLUMN kind TEXT NOT NULL DEFAULT 'expense'
        CHECK (kind IN ('expense','income'));
      ALTER TABLE expenses ADD COLUMN created_by INTEGER REFERENCES members(id);
      ALTER TABLE expense_payments ADD COLUMN created_by INTEGER REFERENCES members(id);
      ALTER TABLE settlements ADD COLUMN created_by INTEGER REFERENCES members(id);

      CREATE UNIQUE INDEX IF NOT EXISTS idx_members_username
        ON members(username) WHERE username IS NOT NULL;

      CREATE TABLE IF NOT EXISTS sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        expires_at TEXT NOT NULL,
        user_agent TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_member ON sessions(member_id);

      CREATE TABLE IF NOT EXISTS activity_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
        action TEXT NOT NULL,
        entity TEXT,
        entity_id INTEGER,
        detail TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_log(id DESC);
    `);

    // Spread default avatar colors around the wheel, stable per member.
    db.exec(`UPDATE members SET avatar_hue = (id * 137) % 360 WHERE avatar_hue IS NULL`);

    // Farhan J owns the book. If the seed name ever changed, fall back to
    // the earliest member so the ledger always has exactly one admin.
    db.exec(`UPDATE members SET role = 'admin' WHERE name = 'Farhan J'`);
    const admins = db.prepare("SELECT COUNT(*) AS c FROM members WHERE role = 'admin'").get() as {
      c: number;
    };
    if (admins.c === 0) {
      db.exec(`UPDATE members SET role = 'admin' WHERE id = (SELECT MIN(id) FROM members)`);
    }
  },
];

function migrate(db: DatabaseSync) {
  const row = db.prepare("PRAGMA user_version").get() as { user_version: number };
  let version = row.user_version;
  for (let v = version; v < MIGRATIONS.length; v++) {
    db.exec("BEGIN");
    try {
      MIGRATIONS[v](db);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    version = v + 1;
  }
}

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
  migrate(_db);
  return _db;
}
