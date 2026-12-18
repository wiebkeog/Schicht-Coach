// Datenbank: eine SQLite-Datei, eingebaut in Node (node:sqlite), kein Zusatzpaket nötig.
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS team (
  id    INTEGER PRIMARY KEY CHECK (id = 1),   -- genau ein Team pro Installation
  name  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id               INTEGER PRIMARY KEY,
  name             TEXT NOT NULL,
  username         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  role             TEXT NOT NULL CHECK (role IN ('lead', 'staff')),   -- Schichtleitung / Team
  password_hash    TEXT,            -- leer, bis die Person ihr Konto aktiviert hat
  start_code_hash  TEXT,            -- einmaliger Startcode, leer nach der Aktivierung
  active           INTEGER NOT NULL DEFAULT 1,
  created_at       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  INTEGER NOT NULL      -- Millisekunden seit 1970
);

CREATE TABLE IF NOT EXISTS shifts (
  id         INTEGER PRIMARY KEY,
  title      TEXT NOT NULL,
  starts_at  TEXT NOT NULL,          -- Ortszeit "YYYY-MM-DDTHH:MM"
  ends_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS shifts_by_start ON shifts(starts_at);

CREATE TABLE IF NOT EXISTS shift_members (
  shift_id  INTEGER NOT NULL REFERENCES shifts(id) ON DELETE CASCADE,
  user_id   INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY (shift_id, user_id)
);

CREATE TABLE IF NOT EXISTS standard_tasks (
  id       INTEGER PRIMARY KEY,
  title    TEXT NOT NULL,
  xp       INTEGER NOT NULL,
  active   INTEGER NOT NULL DEFAULT 1,
  idea_id  INTEGER REFERENCES ideas(id)      -- falls sie aus einer Idee entstanden ist
);

CREATE TABLE IF NOT EXISTS tasks (
  id                INTEGER PRIMARY KEY,
  shift_id          INTEGER NOT NULL REFERENCES shifts(id) ON DELETE CASCADE,
  title             TEXT NOT NULL,
  xp                INTEGER NOT NULL,
  assignee_id       INTEGER REFERENCES users(id),          -- leer = für alle in der Schicht
  standard_task_id  INTEGER REFERENCES standard_tasks(id),
  done_by           INTEGER REFERENCES users(id),
  done_at           TEXT,
  check_status      TEXT CHECK (check_status IN ('ok', 'gap')),   -- Urteil der Folgeschicht
  check_reason      TEXT
);
CREATE INDEX IF NOT EXISTS tasks_by_shift ON tasks(shift_id);
CREATE INDEX IF NOT EXISTS tasks_by_doer ON tasks(done_by);

CREATE TABLE IF NOT EXISTS handover_checks (
  shift_id    INTEGER PRIMARY KEY REFERENCES shifts(id) ON DELETE CASCADE,   -- die geprüfte Schicht
  checked_by  INTEGER NOT NULL REFERENCES users(id),
  rating      INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment     TEXT,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ideas (
  id           INTEGER PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id),
  title        TEXT NOT NULL,
  description  TEXT,
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'rejected')),
  reward_xp    INTEGER NOT NULL DEFAULT 0,
  response     TEXT,
  decided_by   INTEGER REFERENCES users(id),
  decided_at   TEXT,
  created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id     INTEGER PRIMARY KEY,
  title  TEXT NOT NULL,
  date   TEXT NOT NULL,     -- "YYYY-MM-DD"
  time   TEXT,              -- "HH:MM" oder leer = ganztags
  note   TEXT
);
`;

export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 3000');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec(SCHEMA);
  return db;
}
