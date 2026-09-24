-- 0047_fulcrum_binding_capture.sql
-- FUL-PLAT-028 — pinned-pack binding capture ledger.
-- Renumbered from 0046 in remediation cycle 2 to resolve an ordinal
-- collision with the landed 0046_fulcrum_sources_byte_safe_hash.sql.
-- Hand-written (do not drizzle-kit generate — the append-only barrier is
-- Postgres-enforced, which a generated push would silently omit).
--
-- Five append-only tables (UUID PKs via uuidv7()):
--   fulcrum_binding_packs       — immutable pinned source+settings snapshot
--   fulcrum_binding_captures    — one producer run under an idempotency key
--   fulcrum_binding_invocations — one row per real model call (incl. failures/empties)
--   fulcrum_binding_attempts    — one row per emitted response member (incl. rejected)
--   fulcrum_kill_questions      — durable refuter-origin questions
--
-- Reuses the existing enforce_append_only() function (0041) for the
-- BEFORE UPDATE OR DELETE data-layer guard and the holocron_app catalog-layer
-- grant discipline (SELECT, INSERT only) established by 0041/0042/0043.

-- ── fulcrum_binding_packs ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "fulcrum_binding_packs" (
  "id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
  "mission_id" text NOT NULL,
  "label" text NOT NULL,
  "version" integer NOT NULL,
  "pack_digest" text NOT NULL,
  "source_refs_json" jsonb NOT NULL,
  "prompt_version" text NOT NULL,
  "gate_version" text NOT NULL,
  "contract_version" integer NOT NULL,
  "max_output_tokens" integer NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "fulcrum_binding_packs_max_tokens_check"
    CHECK ("max_output_tokens" >= 1 AND "max_output_tokens" <= 4096)
);
--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS "fulcrum_binding_packs_mission_label_version_uidx"
  ON "fulcrum_binding_packs" ("mission_id", "label", "version");
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "fulcrum_binding_packs_digest_idx"
  ON "fulcrum_binding_packs" ("pack_digest");
--> statement-breakpoint

-- ── fulcrum_binding_captures ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "fulcrum_binding_captures" (
  "id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
  "mission_id" text NOT NULL,
  "pack_id" text NOT NULL,
  "pack_version" integer NOT NULL,
  "pack_digest" text NOT NULL,
  "settings_digest" text NOT NULL,
  "idempotency_key" text NOT NULL,
  "binding_id" text,
  "status" text NOT NULL,
  "run_ids_json" jsonb NOT NULL,
  "capture_digest" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "fulcrum_binding_captures_status_check"
    CHECK ("status" IN ('complete', 'incomplete'))
);
--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS "fulcrum_binding_captures_idempotency_uidx"
  ON "fulcrum_binding_captures" ("idempotency_key");
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "fulcrum_binding_captures_pack_idx"
  ON "fulcrum_binding_captures" ("pack_id");
--> statement-breakpoint

-- ── fulcrum_binding_invocations ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "fulcrum_binding_invocations" (
  "id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
  "capture_id" text NOT NULL,
  "run_id" text NOT NULL,
  "stage_run_id" text NOT NULL,
  "stage" text NOT NULL,
  "ordinal" integer NOT NULL,
  "status" text NOT NULL,
  "response_digest" text,
  "raw_output" text,
  "emitted_count" integer DEFAULT 0 NOT NULL,
  "binding_json" jsonb,
  "telemetry_id" text,
  "error_code" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "fulcrum_binding_invocations_stage_check"
    CHECK ("stage" IN ('ASSAY', 'CHALLENGE')),
  CONSTRAINT "fulcrum_binding_invocations_status_check"
    CHECK ("status" IN ('completed', 'empty', 'parse_error', 'provider_error')),
  CONSTRAINT "fulcrum_binding_invocations_ordinal_check" CHECK ("ordinal" >= 0),
  CONSTRAINT "fulcrum_binding_invocations_emitted_count_check" CHECK ("emitted_count" >= 0)
);
--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS "fulcrum_binding_invocations_capture_stage_ordinal_uidx"
  ON "fulcrum_binding_invocations" ("capture_id", "stage", "ordinal");
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "fulcrum_binding_invocations_capture_idx"
  ON "fulcrum_binding_invocations" ("capture_id");
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "fulcrum_binding_invocations_run_idx"
  ON "fulcrum_binding_invocations" ("run_id");
--> statement-breakpoint

-- ── fulcrum_binding_attempts ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "fulcrum_binding_attempts" (
  "id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
  "invocation_id" text NOT NULL,
  "ordinal" integer NOT NULL,
  "kind" text NOT NULL,
  "source_id" text,
  "candidate_id" text,
  "claim_id" text,
  "quote_text" text,
  "quote_verified" boolean DEFAULT false NOT NULL,
  "admitted" boolean DEFAULT false NOT NULL,
  "rejection_reasons_json" jsonb NOT NULL,
  "payload_digest" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "fulcrum_binding_attempts_kind_check"
    CHECK ("kind" IN ('extracted_claim', 'refuting_claim')),
  CONSTRAINT "fulcrum_binding_attempts_ordinal_check" CHECK ("ordinal" >= 0)
);
--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS "fulcrum_binding_attempts_invocation_ordinal_uidx"
  ON "fulcrum_binding_attempts" ("invocation_id", "ordinal");
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "fulcrum_binding_attempts_invocation_idx"
  ON "fulcrum_binding_attempts" ("invocation_id");
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "fulcrum_binding_attempts_source_idx"
  ON "fulcrum_binding_attempts" ("source_id");
--> statement-breakpoint

-- ── fulcrum_kill_questions ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "fulcrum_kill_questions" (
  "id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
  "candidate_id" text NOT NULL,
  "origin_run_id" text NOT NULL,
  "origin_invocation_id" text NOT NULL,
  "origin_capture_id" text NOT NULL,
  "origin_binding_id" text,
  "text" text NOT NULL,
  "queued_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "fulcrum_kill_questions_candidate_idx"
  ON "fulcrum_kill_questions" ("candidate_id");
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "fulcrum_kill_questions_origin_capture_idx"
  ON "fulcrum_kill_questions" ("origin_capture_id");
--> statement-breakpoint

-- ── Append-only barrier: data layer (reuse 0041's enforce_append_only()) ──
CREATE OR REPLACE TRIGGER "fulcrum_binding_packs_append_only_guard"
  BEFORE UPDATE OR DELETE ON "fulcrum_binding_packs"
  FOR EACH STATEMENT EXECUTE FUNCTION enforce_append_only();
--> statement-breakpoint

CREATE OR REPLACE TRIGGER "fulcrum_binding_captures_append_only_guard"
  BEFORE UPDATE OR DELETE ON "fulcrum_binding_captures"
  FOR EACH STATEMENT EXECUTE FUNCTION enforce_append_only();
--> statement-breakpoint

CREATE OR REPLACE TRIGGER "fulcrum_binding_invocations_append_only_guard"
  BEFORE UPDATE OR DELETE ON "fulcrum_binding_invocations"
  FOR EACH STATEMENT EXECUTE FUNCTION enforce_append_only();
--> statement-breakpoint

CREATE OR REPLACE TRIGGER "fulcrum_binding_attempts_append_only_guard"
  BEFORE UPDATE OR DELETE ON "fulcrum_binding_attempts"
  FOR EACH STATEMENT EXECUTE FUNCTION enforce_append_only();
--> statement-breakpoint

CREATE OR REPLACE TRIGGER "fulcrum_kill_questions_append_only_guard"
  BEFORE UPDATE OR DELETE ON "fulcrum_kill_questions"
  FOR EACH STATEMENT EXECUTE FUNCTION enforce_append_only();
--> statement-breakpoint

-- ── Append-only barrier: catalog layer (mirrors 0041's grant shape) ───────
REVOKE ALL ON TABLE "fulcrum_binding_packs" FROM PUBLIC;
REVOKE ALL ON TABLE "fulcrum_binding_packs" FROM holocron_app;
GRANT SELECT, INSERT ON TABLE "fulcrum_binding_packs" TO holocron_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "fulcrum_binding_packs" TO holocron_owner;
--> statement-breakpoint

REVOKE ALL ON TABLE "fulcrum_binding_captures" FROM PUBLIC;
REVOKE ALL ON TABLE "fulcrum_binding_captures" FROM holocron_app;
GRANT SELECT, INSERT ON TABLE "fulcrum_binding_captures" TO holocron_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "fulcrum_binding_captures" TO holocron_owner;
--> statement-breakpoint

REVOKE ALL ON TABLE "fulcrum_binding_invocations" FROM PUBLIC;
REVOKE ALL ON TABLE "fulcrum_binding_invocations" FROM holocron_app;
GRANT SELECT, INSERT ON TABLE "fulcrum_binding_invocations" TO holocron_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "fulcrum_binding_invocations" TO holocron_owner;
--> statement-breakpoint

REVOKE ALL ON TABLE "fulcrum_binding_attempts" FROM PUBLIC;
REVOKE ALL ON TABLE "fulcrum_binding_attempts" FROM holocron_app;
GRANT SELECT, INSERT ON TABLE "fulcrum_binding_attempts" TO holocron_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "fulcrum_binding_attempts" TO holocron_owner;
--> statement-breakpoint

REVOKE ALL ON TABLE "fulcrum_kill_questions" FROM PUBLIC;
REVOKE ALL ON TABLE "fulcrum_kill_questions" FROM holocron_app;
GRANT SELECT, INSERT ON TABLE "fulcrum_kill_questions" TO holocron_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "fulcrum_kill_questions" TO holocron_owner;
--> statement-breakpoint

-- Re-assert the table owner retains DML (ownership implies this; 0041 parity).
-- The append-only triggers above still reject any UPDATE/DELETE the owner attempts.
DO $owner_grant$
DECLARE
  t text;
  v_owner text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'fulcrum_binding_packs', 'fulcrum_binding_captures', 'fulcrum_binding_invocations',
    'fulcrum_binding_attempts', 'fulcrum_kill_questions'
  ] LOOP
    SELECT pg_catalog.pg_get_userbyid(c.relowner) INTO v_owner
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = t AND c.relkind = 'r';
    IF v_owner IS NOT NULL AND v_owner NOT IN ('holocron_app') THEN
      EXECUTE format(
        'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I TO %I',
        t, v_owner
      );
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mortal_context') THEN
      EXECUTE format('GRANT SELECT, INSERT ON TABLE %I TO mortal_context', t);
    END IF;
  END LOOP;
END
$owner_grant$;
