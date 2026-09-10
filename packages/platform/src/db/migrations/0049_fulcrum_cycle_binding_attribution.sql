-- 0049_fulcrum_cycle_binding_attribution.sql
-- FUL-PLAT-026 — immutable per-cycle ASSAY/CHALLENGE binding provenance.
-- Renumbered from the task's originally-scoped 0047 to resolve an ordinal
-- collision with the landed 0047_fulcrum_binding_capture.sql (FUL-PLAT-028).
-- Hand-written (do not drizzle-kit generate — the append-only barrier is
-- Postgres-enforced, which a generated push would silently omit).
--
-- fulcrum_cycle_bindings — one row per (run_id, cycle_index): the exact
-- ASSAY/CHALLENGE ResolvedBindingV1 pair, their persisted invocation ids, and
-- an immutable snapshot digest. Append-only (reuses 0041's
-- enforce_append_only()): a later cycle, role resolution, or router rebind
-- never rewrites an earlier snapshot.
--
-- mission_runs.resolved_bindings_json — a NEW nullable column naming the
-- actual initial (cycle 0) ASSAY/CHALLENGE served-model pair, separately from
-- the existing configured role_resolution_json/model_revisions_json. Set
-- once (first-write-wins) at application layer; ordinary UPDATE grants apply
-- since mission_runs itself is already a mutable, non-append-only table.

CREATE TABLE IF NOT EXISTS "fulcrum_cycle_bindings" (
  "id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
  "run_id" uuid NOT NULL REFERENCES "mission_runs"("id") ON DELETE CASCADE,
  "cycle_index" integer NOT NULL,
  "pack_id" text,
  "pack_digest" text,
  "binding_id" text NOT NULL,
  "assay_json" jsonb NOT NULL,
  "challenge_json" jsonb NOT NULL,
  "invocation_ids_json" jsonb NOT NULL,
  "snapshot_digest" text NOT NULL,
  "committed_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "fulcrum_cycle_bindings_cycle_index_check" CHECK ("cycle_index" >= 0)
);
--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS "fulcrum_cycle_bindings_run_cycle_uidx"
  ON "fulcrum_cycle_bindings" ("run_id", "cycle_index");
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "fulcrum_cycle_bindings_run_idx"
  ON "fulcrum_cycle_bindings" ("run_id");
--> statement-breakpoint

-- ── Append-only barrier: data layer (reuse 0041's enforce_append_only()) ──
CREATE OR REPLACE TRIGGER "fulcrum_cycle_bindings_append_only_guard"
  BEFORE UPDATE OR DELETE ON "fulcrum_cycle_bindings"
  FOR EACH STATEMENT EXECUTE FUNCTION enforce_append_only();
--> statement-breakpoint

-- ── Append-only barrier: catalog layer (mirrors 0041/0047's grant shape) ──
REVOKE ALL ON TABLE "fulcrum_cycle_bindings" FROM PUBLIC;
REVOKE ALL ON TABLE "fulcrum_cycle_bindings" FROM holocron_app;
GRANT SELECT, INSERT ON TABLE "fulcrum_cycle_bindings" TO holocron_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "fulcrum_cycle_bindings" TO holocron_owner;
--> statement-breakpoint

DO $owner_grant$
DECLARE
  v_owner text;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner) INTO v_owner
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'fulcrum_cycle_bindings' AND c.relkind = 'r';

  IF v_owner IS NOT NULL AND v_owner NOT IN ('holocron_app') THEN
    EXECUTE format(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE fulcrum_cycle_bindings TO %I',
      v_owner
    );
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mortal_context') THEN
    EXECUTE 'GRANT SELECT, INSERT ON TABLE fulcrum_cycle_bindings TO mortal_context';
  END IF;
END
$owner_grant$;
--> statement-breakpoint

-- ── mission_runs.resolved_bindings_json ────────────────────────────────────
ALTER TABLE "mission_runs" ADD COLUMN IF NOT EXISTS "resolved_bindings_json" jsonb;
