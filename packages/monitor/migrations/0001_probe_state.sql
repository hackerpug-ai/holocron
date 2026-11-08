-- MON-001 — the monitor's own schema. Applied by
-- `wrangler d1 migrations apply DB --remote`, which the `deploy` script runs
-- before `wrangler deploy`; `wrangler deploy` never applies migrations itself.
--
-- Three tables, one per question the watch has to answer later:
--
--   probe_results — one row per probe of one target (MON-002 writes these).
--   incidents     — one open row per target+class that is failing, closed when it
--                   recovers, with `notified_at` recording the alert actually
--                   leaving the Worker (MON-005 alerts on these).
--   heartbeats    — one row per scheduled heartbeat, so a silent monitor can be
--                   told apart from a healthy one (MON-004, OBL-ARCH-05-5).
--
-- Every table carries an index on its time column: each later query reads a
-- window ("last 24 hours", "the newest heartbeat"), never a single id.
--
-- Times are integer Unix epoch milliseconds. `class` is the failure kind the
-- probe assigned (e.g. page-down, wrong-content, door-unreachable), which is what
-- keeps one flapping target from opening a hundred incidents.

CREATE TABLE probe_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  target TEXT NOT NULL,
  class TEXT NOT NULL,
  http_status INTEGER,
  detail TEXT
);

CREATE INDEX idx_probe_results_at ON probe_results (at);

CREATE TABLE incidents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target TEXT NOT NULL,
  class TEXT NOT NULL,
  opened_at INTEGER NOT NULL,
  notified_at INTEGER,
  closed_at INTEGER
);

CREATE INDEX idx_incidents_opened_at ON incidents (opened_at);

CREATE TABLE heartbeats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  expected_every_s INTEGER NOT NULL,
  probes_24h INTEGER NOT NULL,
  failed_24h INTEGER NOT NULL
);

CREATE INDEX idx_heartbeats_at ON heartbeats (at);
