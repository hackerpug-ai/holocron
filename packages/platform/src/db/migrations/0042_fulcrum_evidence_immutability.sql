-- 0042_fulcrum_evidence_immutability.sql
-- FUL-FIX-001 — Freeze admitted evidence and bind content_hash to the text it hashes.
-- Hand-written (do not drizzle-kit generate — the freeze trigger is
-- Postgres-enforced, which a generated push would silently omit).
--
-- (a) CHECK sources_content_hash_binds_text:
--     content_hash = encode(sha256(normalized_text::bytea), 'hex')
--     sha256() is a PostgreSQL 18 built-in; NULL CHECK semantics keep legacy
--     rows with a hash and no fetch artifact insertable.
-- (b) BEFORE UPDATE OR DELETE trigger on sources, FOR EACH ROW, firing for
--     EVERY role including the table owner (mirrors 0041:212-260). Scoped to
--     rows that already carry an admitted binding — unbound ingest stays
--     editable. SECURITY DEFINER so the admitted-binding predicate can read
--     claims / claim_evidence_bindings regardless of the caller's grants.
-- (c) GRANT DML on sources to mortal_context when that runtime login exists
--     so the freeze trigger — not a missing privilege — is the barrier.

-- ── Hash binding ─────────────────────────────────────────────────────────
DO $hash_check$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sources_content_hash_binds_text'
  ) THEN
    ALTER TABLE "sources"
      ADD CONSTRAINT "sources_content_hash_binds_text"
      CHECK (content_hash = encode(sha256(normalized_text::bytea), 'hex'));
  END IF;
END
$hash_check$;
--> statement-breakpoint

-- ── Freeze trigger: data layer ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION enforce_source_evidence_frozen()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM claims c
    WHERE c.status = 'admitted'
      AND (
        c.source_id = OLD.id::text
        OR EXISTS (
          SELECT 1
          FROM claim_evidence_bindings b
          WHERE b.source_id = OLD.id::text
            AND b.claim_id = c.id::text
        )
      )
  ) THEN
    RAISE EXCEPTION 'SOURCE_EVIDENCE_FROZEN: source % is bound to an admitted claim and cannot be rewritten', OLD.id
      USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$fn$;
--> statement-breakpoint

CREATE OR REPLACE TRIGGER "sources_evidence_frozen_guard"
  BEFORE UPDATE OR DELETE ON "sources"
  FOR EACH ROW
  EXECUTE FUNCTION enforce_source_evidence_frozen();
--> statement-breakpoint

-- ── Runtime login grants ─────────────────────────────────────────────────
-- holocron_app already holds SELECT/INSERT/UPDATE on sources (0007). The
-- table owner retains DML by ownership; re-assert. mortal_context is the
-- runtime login in secrets.yaml and is NOT always the table owner.
DO $runtime_grant$
DECLARE
  v_owner text;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner) INTO v_owner
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'sources' AND c.relkind = 'r';

  IF v_owner IS NOT NULL AND v_owner NOT IN ('holocron_app') THEN
    EXECUTE format(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE sources TO %I',
      v_owner
    );
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mortal_context') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA public TO mortal_context';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE sources TO mortal_context';
  END IF;
END
$runtime_grant$;
