-- 0002_delivery_staging.sql — DOOR-014's private staging-attempt ownership.
--
-- Forward-only and additive: no original table is renamed, no original column
-- contract changes, migration 0001 is untouched. This is recovery machinery
-- for the autonomous delivery path only — no requested-delivery, claim, hive
-- or general deletion state lives here, and no cleanup HTTP or tool endpoint
-- is backed by it.
--
-- The delivery flow writes, in order:
--   1. one attempt row plus EVERY exact immutable object row of the delivery
--      (the manifest), in ONE batch — finished before the first R2 put, so an
--      interruption can never leave undiscoverable bytes;
--   2. the figure bytes, keyed exactly as the manifest records them;
--   3. the original ONE content batch, whose first statement marks the attempt
--      committed — the same transaction that inserts the document. The trigger
--      below makes that marking load-bearing: a document insert whose id still
--      belongs to an uncommitted attempt is rejected, so a reclaimed or
--      expired attempt can never publish, and a failed batch rolls the
--      committed marker back with the content.
--
-- Tombstones are retained forever: a collected attempt keeps its manifest so a
-- late reappearing put can be reconciled and removed, and the attempt row
-- keeps its real timestamps (creation, first staging, claim, observation,
-- reopen count) as the cleanup evidence. Rows are never deleted by this schema.

CREATE TABLE delivery_staging_attempts (
  id                   TEXT PRIMARY KEY NOT NULL,
  documentId           TEXT NOT NULL,
  deliveryId           TEXT NOT NULL,
  state                TEXT NOT NULL CHECK (state IN ('registering', 'staging', 'committed',
                                                      'failed', 'claimed', 'collected')),
  -- The staging lease: 120 real seconds from registration, renewed only while
  -- the same attempt is still live. An expired attempt stops writing and
  -- cannot renew after a reclaim.
  uploadLeaseExpiresAt TEXT NOT NULL,
  -- The maximum staging lifetime: 10 minutes of wall clock, whatever the lease.
  stagingDeadlineAt    TEXT NOT NULL,
  -- The original cleanup-completion bound: creation (conservatively before
  -- first staging) plus 24 hours. Writing the deadline never completes cleanup;
  -- a fresh absence observation does.
  cleanupDeadlineAt    TEXT NOT NULL,
  claimedBy            TEXT,
  claimExpiresAt       TEXT,
  firstStagedAt        TEXT,
  lastObservationAt    TEXT,
  reopenCount          INTEGER NOT NULL DEFAULT 0,
  lastError            TEXT,
  createdAt            TEXT NOT NULL,
  updatedAt            TEXT
);

CREATE INDEX delivery_staging_attempts_due_idx
  ON delivery_staging_attempts (state, uploadLeaseExpiresAt);
CREATE INDEX delivery_staging_attempts_cleanup_idx
  ON delivery_staging_attempts (state, cleanupDeadlineAt);
CREATE INDEX delivery_staging_attempts_document_idx ON delivery_staging_attempts (documentId);
CREATE INDEX delivery_staging_attempts_delivery_idx ON delivery_staging_attempts (deliveryId);

-- The immutable object manifest: the exact R2 keys this attempt may ever
-- write, with the byte count and digest each must carry. A partial
-- registering attempt owns no uploaded bytes and cannot commit.
CREATE TABLE delivery_staging_objects (
  attemptId   TEXT NOT NULL REFERENCES delivery_staging_attempts (id),
  ordinal     INTEGER NOT NULL,
  r2Key       TEXT NOT NULL,
  byteSize    INTEGER NOT NULL,
  sha256      TEXT NOT NULL,
  contentType TEXT NOT NULL,
  uploadedAt  TEXT,
  deletedAt   TEXT,
  PRIMARY KEY (attemptId, ordinal)
);

CREATE UNIQUE INDEX delivery_staging_objects_r2_key_uidx ON delivery_staging_objects (r2Key);
CREATE INDEX delivery_staging_objects_attempt_idx ON delivery_staging_objects (attemptId, deletedAt);

-- The native transaction guard. Within the delivery content batch the attempt
-- is marked committed BEFORE the document insert, so a live attempt passes.
-- Any other path — a reclaim, an expired lease, a late publish after
-- collection — finds the attempt uncommitted and this trigger aborts the whole
-- transaction: D1 rolls back the content with the marker.
CREATE TRIGGER delivery_content_fence BEFORE INSERT ON documents
WHEN EXISTS (
  SELECT 1 FROM delivery_staging_attempts
  WHERE documentId = NEW.id AND state <> 'committed'
)
BEGIN
  SELECT RAISE(ABORT, 'DELIVERY_STAGING_FENCED: this document id belongs to a delivery staging attempt that is not committed');
END;
