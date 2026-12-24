-- AWJ-001. The journal is append-only. Its primary key orders changes even
-- when several rows share a timestamp. A rollback also rolls back the sequence.
CREATE TABLE mutation_journal (
  seq         INTEGER PRIMARY KEY AUTOINCREMENT,
  class       TEXT NOT NULL,
  op          TEXT NOT NULL,
  subject_id  TEXT NOT NULL,
  payload     TEXT NOT NULL,
  recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- No row means live, with no rollback window yet. A window sets a read
-- boundary (seq > window_start_seq) and never gates recording.
CREATE TABLE archive_control (
  id                INTEGER PRIMARY KEY CHECK (id = 1),
  window_id         TEXT,
  window_started_at TEXT,
  window_start_seq  INTEGER,
  paused_at         TEXT
);

-- All recording triggers below run inside the writer's statement. Aborting
-- the append aborts that statement and its D1 batch, even for a writer that
-- passed admission before the pause. No-op updates never reach this fence.
CREATE TRIGGER mutation_journal_pause BEFORE INSERT ON mutation_journal
WHEN EXISTS (SELECT 1 FROM archive_control WHERE id = 1 AND paused_at IS NOT NULL)
BEGIN
  SELECT RAISE(ABORT, 'ARCHIVE_PAUSED');
END;

CREATE TRIGGER journal_document_save AFTER INSERT ON documents
BEGIN
  INSERT INTO mutation_journal (class, op, subject_id, payload)
  VALUES ('content', 'save', NEW.id, json_object('revision', NEW.revision));
END;

CREATE TRIGGER journal_document_update AFTER UPDATE OF title, content ON documents
WHEN OLD.title IS NOT NEW.title OR OLD.content IS NOT NEW.content
BEGIN
  INSERT INTO mutation_journal (class, op, subject_id, payload)
  VALUES ('content', 'update', NEW.id, json_object('revision', NEW.revision));
END;

CREATE TRIGGER journal_share AFTER UPDATE OF is_public, share_token ON documents
WHEN OLD.is_public IS NOT NEW.is_public OR OLD.share_token IS NOT NEW.share_token
BEGIN
  INSERT INTO mutation_journal (class, op, subject_id, payload)
  VALUES ('share', CASE WHEN NEW.is_public = 1 THEN 'share' ELSE 'withdraw' END, NEW.id,
          json_object('shareToken', CASE WHEN NEW.is_public = 1 THEN NEW.share_token ELSE OLD.share_token END));
END;

-- A delivery creates or reuses the file before linking it. The scalar lookup
-- uses the file's primary key. A missing file cannot silently skip the append
-- because the payload is required.
CREATE TRIGGER journal_asset AFTER INSERT ON document_assets
BEGIN
  INSERT INTO mutation_journal (class, op, subject_id, payload)
  VALUES ('asset', 'file', NEW.document_id, (
    SELECT json_object('fileObjectId', id, 'sha256', content_hash, 'byteSize', byte_size)
    FROM file_objects WHERE id = NEW.file_object_id
  ));
END;

-- Reissuing a revoked name replaces its digest and clears revoked_at.
CREATE TRIGGER journal_client_revoke AFTER UPDATE OF revoked_at ON client_keys
WHEN OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL
BEGIN
  INSERT INTO mutation_journal (class, op, subject_id, payload)
  VALUES ('client-key', 'revoke', NEW.clientId,
          json_object('name', NEW.name, 'keyHash', OLD.key_hash, 'revokedAt', NEW.revoked_at));
END;
