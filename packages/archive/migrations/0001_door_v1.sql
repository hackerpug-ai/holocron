-- 0001_door_v1.sql — the cloud door's first schema.
--
-- Forward-only. There is no rollback file: a code rollback never needs a schema
-- rollback because every later change is additive.
--
-- The device's column names are kept verbatim so the later import is a dialect
-- change, not a rename (packages/platform/src/db/schema). The Postgres -> SQLite
-- transform is the one 03-data-schema.md names:
--   * uuid / timestamptz  -> TEXT (ids are UUID strings, timestamps are ISO-8601
--     UTC strings such as 2026-11-02T00:00:00.000Z)
--   * jsonb               -> TEXT holding JSON text
--   * vector / tsvector   -> dropped; passage vectors live in Vectorize and the
--     search index is the FTS5 table below
--   * boolean             -> INTEGER 0/1, because D1 returns it that way
--
-- The new tables (client_keys, fulcrum_deliveries, embedding_jobs) keep the
-- camelCase names the PRD uses for their columns.

-- CAP-KEY-01 — a named client key. The secret itself is never stored: key_hash
-- holds its SHA-256 hex, and key_hint holds the display string (holo_ + … + the
-- last four characters, or the literal `imported`).
-- scopes is a JSON array of scope names, e.g. '["archive:read","archive:write"]'.
CREATE TABLE client_keys (
  clientId   TEXT PRIMARY KEY NOT NULL,
  name       TEXT NOT NULL,
  scopes     TEXT NOT NULL DEFAULT '[]',
  key_hash   TEXT NOT NULL,
  key_hint   TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_used_at TEXT,
  revoked_at TEXT,
  CONSTRAINT client_keys_name_key UNIQUE (name)
);

-- One SHA-256 digest resolves at most one client, so a bearer is never
-- ambiguous. NULL is not possible here; the column is NOT NULL.
CREATE UNIQUE INDEX client_keys_key_hash_uidx ON client_keys (key_hash);

-- Content — the device `documents` columns plus the two provenance columns the
-- split adds. writer_client_id is assigned once at creation from the
-- authenticated client and never replaced by an update, share or withdrawal.
CREATE TABLE documents (
  id                      TEXT PRIMARY KEY NOT NULL,
  legacy_convex_id        TEXT,
  title                   TEXT,
  content                 TEXT,
  category                TEXT,
  file_path               TEXT,
  file_type               TEXT,
  status                  TEXT NOT NULL DEFAULT 'draft'
                            CHECK (status IN ('draft', 'pending', 'processing',
                                              'in_progress', 'ready', 'published',
                                              'failed', 'archived')),
  date                    TEXT,
  time                    TEXT,
  research_type           TEXT,
  iterations              INTEGER,
  is_public               INTEGER DEFAULT 0 CHECK (is_public IN (0, 1)),
  share_token             TEXT,
  source_run_id           TEXT,
  published_at            TEXT,
  publish_idempotency_key TEXT,
  updated_at              TEXT,
  created_at              TEXT NOT NULL,
  writer_client_id        TEXT,
  last_editor_client_id   TEXT
);

CREATE INDEX documents_status_idx ON documents (status);
CREATE INDEX documents_category_idx ON documents (category);
CREATE INDEX documents_created_at_idx ON documents (created_at DESC, id DESC);
CREATE INDEX documents_writer_client_id_idx ON documents (writer_client_id);
CREATE UNIQUE INDEX documents_share_token_live_unique
  ON documents (share_token) WHERE share_token IS NOT NULL;
CREATE UNIQUE INDEX documents_source_run_id_uidx
  ON documents (source_run_id) WHERE source_run_id IS NOT NULL;
CREATE UNIQUE INDEX documents_publish_idempotency_key_uidx
  ON documents (publish_idempotency_key) WHERE publish_idempotency_key IS NOT NULL;

-- The evidence graph the archive serves. A delivered document lands with its
-- sources and passages.
CREATE TABLE sources (
  id               TEXT PRIMARY KEY NOT NULL,
  legacy_convex_id TEXT,
  source_kind      TEXT NOT NULL DEFAULT 'other'
                     CHECK (source_kind IN ('self_sourced', 'web', 'document',
                                            'subscription', 'import', 'other')),
  document_id      TEXT,
  content_hash     TEXT,
  title            TEXT,
  url              TEXT,
  metadata_json    TEXT,
  normalized_text  TEXT,
  retrieved_at     TEXT,
  source_domain    TEXT,
  provenance_group TEXT,
  self_sourced     INTEGER NOT NULL DEFAULT 0 CHECK (self_sourced IN (0, 1)),
  created_at       TEXT NOT NULL
);

CREATE INDEX sources_document_id_idx ON sources (document_id);
CREATE UNIQUE INDEX sources_content_hash_uidx ON sources (content_hash);

-- Text only. The embedding column is dropped; the vectors are rebuilt in
-- Vectorize. `rowid` stays implicit so the FTS5 external-content table can key
-- on it.
CREATE TABLE passages (
  id               TEXT PRIMARY KEY NOT NULL,
  legacy_convex_id TEXT,
  source_id        TEXT NOT NULL,
  document_id      TEXT,
  ordinal          INTEGER DEFAULT 0,
  text             TEXT NOT NULL,
  token_count      INTEGER,
  situating_header TEXT,
  metadata_json    TEXT,
  created_at       TEXT NOT NULL
);

CREATE INDEX passages_source_id_idx ON passages (source_id);
CREATE INDEX passages_document_id_idx ON passages (document_id);

-- FTS5 over passages, external-content pattern: the index stores no copy of the
-- text, and the three triggers below keep it in step with inserts, updates and
-- deletes. The porter stemmer mirrors the device's english tsvector, so a query
-- matches the same word forms.
CREATE VIRTUAL TABLE passages_fts USING fts5(
  text,
  situating_header,
  content = 'passages',
  content_rowid = 'rowid',
  tokenize = 'porter unicode61'
);

CREATE TRIGGER passages_fts_ai AFTER INSERT ON passages BEGIN
  INSERT INTO passages_fts (rowid, text, situating_header)
  VALUES (new.rowid, new.text, new.situating_header);
END;

CREATE TRIGGER passages_fts_ad AFTER DELETE ON passages BEGIN
  INSERT INTO passages_fts (passages_fts, rowid, text, situating_header)
  VALUES ('delete', old.rowid, old.text, old.situating_header);
END;

CREATE TRIGGER passages_fts_au AFTER UPDATE ON passages BEGIN
  INSERT INTO passages_fts (passages_fts, rowid, text, situating_header)
  VALUES ('delete', old.rowid, old.text, old.situating_header);
  INSERT INTO passages_fts (rowid, text, situating_header)
  VALUES (new.rowid, new.text, new.situating_header);
END;

-- Figures for shared documents. Bytes live in R2; this row is the join from a
-- document to the file object that owns them.
CREATE TABLE document_assets (
  document_id    TEXT NOT NULL,
  file_object_id TEXT NOT NULL,
  created_at     TEXT NOT NULL,
  PRIMARY KEY (document_id, file_object_id)
);

CREATE INDEX document_assets_file_object_idx ON document_assets (file_object_id);

-- The blob catalog. `content_hash` is the content address; `storage_path` keeps
-- the device column, and `r2_key` names the object in the archive bucket.
CREATE TABLE file_objects (
  id               TEXT PRIMARY KEY NOT NULL,
  legacy_convex_id TEXT,
  content_hash     TEXT NOT NULL,
  mime_type        TEXT,
  byte_size        INTEGER,
  storage_path     TEXT,
  r2_key           TEXT,
  original_name    TEXT,
  metadata_json    TEXT,
  created_at       TEXT NOT NULL
);

CREATE UNIQUE INDEX file_objects_content_hash_uidx ON file_objects (content_hash);
CREATE INDEX file_objects_r2_key_idx ON file_objects (r2_key);

-- CAP-DELIV-01 — one row per accepted delivery. deliveryId is unique: a retry
-- with the same id and the same payloadDigest returns the stored confirmation,
-- and the same id with a different digest is DELIVERY_ID_CONFLICT. status is
-- 'delivered' or 'failed'; reason carries the named failure.
CREATE TABLE fulcrum_deliveries (
  deliveryId      TEXT PRIMARY KEY NOT NULL,
  requestId       TEXT,
  claimGeneration INTEGER,
  localRunId      TEXT,
  payloadDigest   TEXT,
  documentId      TEXT,
  status          TEXT NOT NULL CHECK (status IN ('delivered', 'failed')),
  reason          TEXT,
  deliveredAt     TEXT,
  createdAt       TEXT NOT NULL,
  updatedAt       TEXT
);

CREATE INDEX fulcrum_deliveries_document_id_idx ON fulcrum_deliveries (documentId);
CREATE INDEX fulcrum_deliveries_request_id_idx ON fulcrum_deliveries (requestId);
CREATE INDEX fulcrum_deliveries_local_run_id_idx ON fulcrum_deliveries (localRunId);

-- CAP-EMBD-01 — durable embedding intent, committed in the same batch as the
-- content write. The job key is the document revision together with the
-- embedding-space revision, so a stale job cannot replace current vectors.
-- embeddingSpaceId names the space and is deliberately not part of the key.
CREATE TABLE embedding_jobs (
  id                     TEXT PRIMARY KEY NOT NULL,
  documentId             TEXT NOT NULL,
  documentRevision       INTEGER NOT NULL DEFAULT 1,
  embeddingSpaceId       TEXT,
  embeddingSpaceRevision TEXT NOT NULL,
  status                 TEXT NOT NULL DEFAULT 'pending'
                           CHECK (status IN ('pending', 'failed', 'complete')),
  attempts               INTEGER NOT NULL DEFAULT 0,
  lastError              TEXT,
  createdAt              TEXT NOT NULL,
  updatedAt              TEXT,
  completedAt            TEXT,
  CONSTRAINT embedding_jobs_key_key
    UNIQUE (documentId, documentRevision, embeddingSpaceRevision)
);

CREATE INDEX embedding_jobs_status_idx ON embedding_jobs (status, createdAt);
CREATE INDEX embedding_jobs_document_id_idx ON embedding_jobs (documentId);
