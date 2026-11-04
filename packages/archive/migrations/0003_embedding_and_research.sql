-- 0003_embedding_and_research.sql — EMB-001: the embedding stack's schema half
-- and the research request table.
--
-- Forward-only, like 0001 and 0002: every statement below adds a column, a
-- table, an index or a trigger, and no rollback file exists. Nothing already in
-- 0001 or 0002 is renamed, dropped or rewritten, so a code rollback never needs
-- a schema rollback.
--
-- The vectors themselves never live here. D1 has no vector type; passages stay
-- text and their embeddings live in the preview Vectorize index
-- `holocron-archive-passages-preview` (1024 dimensions, cosine, metadata indexes
-- on category, research_type and status). This file holds only what the D1 side
-- of that pipeline needs: the retry state the D1-backed embedding worker
-- consumes, the document revision a stale job is fenced by, the embedding
-- space's own bookkeeping row, the tombstone a deleted passage leaves behind for
-- the vector sweep, and the research request the hive claims and reports on.

-- (a) embedding_jobs — what the retry worker needs to find and pace a due job.
--
-- 0001 already carries `attempts` (INTEGER NOT NULL DEFAULT 0), `lastError` and
-- `completedAt`, under the camelCase names the device's columns use. The
-- snake_case spellings below are what the embedding worker and the later tool
-- handlers read, so they are added here rather than assumed; `attempts` itself is
-- NOT re-added, because 0001 already has it under that exact name.
ALTER TABLE embedding_jobs ADD COLUMN embedding_space_id TEXT;
ALTER TABLE embedding_jobs ADD COLUMN next_attempt_at TEXT;
ALTER TABLE embedding_jobs ADD COLUMN last_error TEXT;
ALTER TABLE embedding_jobs ADD COLUMN completed_at TEXT;

-- The due-job scan: pending or failed rows whose next attempt has come.
-- 0001's embedding_jobs_status_idx keys on (status, createdAt), which cannot
-- answer "which failed job is due now".
CREATE INDEX embedding_jobs_due_idx ON embedding_jobs (status, next_attempt_at);

-- (b) documents.revision — the revision an embedding job is keyed by.
-- update_document bumps it only when passage text actually changes, so a
-- metadata-only edit keeps its vectors and a changed passage retires them.
ALTER TABLE documents ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;

-- (c) embedding_state — one row of embedding-space bookkeeping (which space is
-- live, which space the index holds, the re-embed checkpoint). A row, not a var:
-- the space identity must survive a redeploy and be readable by every isolate.
CREATE TABLE embedding_state (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- (d) vector_tombstones — a deleted passage's vector cannot be removed in the
-- same transaction that deletes the row (Vectorize is a separate service), so
-- the delete records the id here and the sweep deletes the vector later. The
-- trigger is what makes the record unmissable: a passage deleted by any path,
-- including a cascade-free manual delete, leaves its tombstone.
CREATE TABLE vector_tombstones (
  passage_id TEXT PRIMARY KEY NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TRIGGER passages_vector_tombstone AFTER DELETE ON passages BEGIN
  INSERT OR IGNORE INTO vector_tombstones VALUES (old.id, datetime('now'));
END;

-- (e) research_requests — one row per research request the door accepts and the
-- hive claims. `idempotency_key` is the caller's retry key; the partial unique
-- index below makes it unique only while the request is still open, so a client
-- can resubmit the same key after a terminal outcome (a retried report, a second
-- run of the same topic) while two live requests can never race.
CREATE TABLE research_requests (
  id                   TEXT PRIMARY KEY NOT NULL,
  topic                TEXT NOT NULL,
  mode                 TEXT NOT NULL,
  max_rounds           INTEGER,
  focus                TEXT,
  on_budget_exhausted  TEXT,
  conversation_id      TEXT,
  idempotency_key      TEXT NOT NULL,
  status               TEXT NOT NULL,
  claim_generation     INTEGER NOT NULL DEFAULT 0,
  lease_expires_at     TEXT,
  progress             TEXT,
  pending_controls     TEXT,
  document_id          TEXT,
  failure_reason       TEXT,
  requested_by_client_id TEXT NOT NULL,
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL
);

CREATE UNIQUE INDEX research_requests_open_key
  ON research_requests (idempotency_key)
  WHERE status IN ('queued', 'claimed', 'cancel_requested');
