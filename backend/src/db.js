const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DATABASE_PATH = process.env.DATABASE_PATH || './data/habit-tracker.db';

const resolvedPath = path.resolve(process.cwd(), DATABASE_PATH);
fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });

const db = new Database(resolvedPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// --- Schema (simple, idempotent "migration" run at boot) -----------------
// For a take-home this keeps setup to zero extra tooling; a real project
// would use a migration runner (knex/prisma) so changes are versioned.
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    email         TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    timezone      TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE IF NOT EXISTS habits (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    description  TEXT,
    -- local calendar day (owner's timezone) the habit was created on;
    -- used as the earliest allowed backfill boundary.
    created_local_date TEXT NOT NULL,
    created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE IF NOT EXISTS checkins (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    habit_id    INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    -- the raw instant the check-in was recorded (or backfilled) at, UTC
    utc_instant TEXT NOT NULL,
    -- the local calendar day this check-in counts for ("YYYY-MM-DD"),
    -- derived once at write time from utc_instant + the owner's timezone
    -- at that moment.
    local_date  TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    -- Database-level enforcement of "one check-in per habit per local day",
    -- so the rule holds even under concurrent requests, not just at the
    -- application layer.
    UNIQUE(habit_id, local_date)
  );

  CREATE INDEX IF NOT EXISTS idx_habits_owner ON habits(owner_id);
  CREATE INDEX IF NOT EXISTS idx_checkins_habit ON checkins(habit_id);
  CREATE INDEX IF NOT EXISTS idx_checkins_habit_local_date ON checkins(habit_id, local_date);
`);

module.exports = db;
