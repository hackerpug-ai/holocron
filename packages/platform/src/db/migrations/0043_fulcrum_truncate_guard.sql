-- 0043_fulcrum_truncate_guard.sql
-- FUL-FIX-002 — Guard TRUNCATE on the 8 append-only Fulcrum ledger tables.
-- Hand-written (do not drizzle-kit generate — the barrier is Postgres-enforced,
-- which a generated push would silently omit).
--
-- PostgreSQL row-level BEFORE UPDATE OR DELETE triggers do NOT fire on TRUNCATE
-- (same hole 0031 closed for data_plane_ponr). Reuse enforce_append_only() with
-- BEFORE TRUNCATE FOR EACH STATEMENT. UPDATE/DELETE remain unconditionally
-- rejected. TRUNCATE is allowed only when the transaction-scoped GUC
-- fulcrum.allow_ledger_reset is 'on' (SET LOCAL; cannot leak past COMMIT).
-- The sanctioned reset path is tests/integration/helpers/fulcrum-ledger-reset.ts.

CREATE OR REPLACE FUNCTION enforce_append_only()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
DECLARE
  allow_reset text;
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    allow_reset := current_setting('fulcrum.allow_ledger_reset', true);
    IF allow_reset = 'on' THEN
      RETURN NULL;
    END IF;
  END IF;
  RAISE EXCEPTION 'TABLE_APPEND_ONLY: % is append-only (INSERT-only Fulcrum ledger table)', TG_TABLE_NAME
    USING ERRCODE = 'P0001';
END;
$fn$;
--> statement-breakpoint

DROP TRIGGER IF EXISTS "belief_scores_append_only_truncate_guard" ON "belief_scores";
--> statement-breakpoint
CREATE TRIGGER "belief_scores_append_only_truncate_guard"
  BEFORE TRUNCATE ON "belief_scores"
  FOR EACH STATEMENT
  EXECUTE FUNCTION enforce_append_only();
--> statement-breakpoint

DROP TRIGGER IF EXISTS "weight_versions_append_only_truncate_guard" ON "weight_versions";
--> statement-breakpoint
CREATE TRIGGER "weight_versions_append_only_truncate_guard"
  BEFORE TRUNCATE ON "weight_versions"
  FOR EACH STATEMENT
  EXECUTE FUNCTION enforce_append_only();
--> statement-breakpoint

DROP TRIGGER IF EXISTS "weight_components_append_only_truncate_guard" ON "weight_components";
--> statement-breakpoint
CREATE TRIGGER "weight_components_append_only_truncate_guard"
  BEFORE TRUNCATE ON "weight_components"
  FOR EACH STATEMENT
  EXECUTE FUNCTION enforce_append_only();
--> statement-breakpoint

DROP TRIGGER IF EXISTS "domain_tier_versions_append_only_truncate_guard" ON "domain_tier_versions";
--> statement-breakpoint
CREATE TRIGGER "domain_tier_versions_append_only_truncate_guard"
  BEFORE TRUNCATE ON "domain_tier_versions"
  FOR EACH STATEMENT
  EXECUTE FUNCTION enforce_append_only();
--> statement-breakpoint

DROP TRIGGER IF EXISTS "domain_tiers_append_only_truncate_guard" ON "domain_tiers";
--> statement-breakpoint
CREATE TRIGGER "domain_tiers_append_only_truncate_guard"
  BEFORE TRUNCATE ON "domain_tiers"
  FOR EACH STATEMENT
  EXECUTE FUNCTION enforce_append_only();
--> statement-breakpoint

DROP TRIGGER IF EXISTS "touches_append_only_truncate_guard" ON "touches";
--> statement-breakpoint
CREATE TRIGGER "touches_append_only_truncate_guard"
  BEFORE TRUNCATE ON "touches"
  FOR EACH STATEMENT
  EXECUTE FUNCTION enforce_append_only();
--> statement-breakpoint

DROP TRIGGER IF EXISTS "probes_append_only_truncate_guard" ON "probes";
--> statement-breakpoint
CREATE TRIGGER "probes_append_only_truncate_guard"
  BEFORE TRUNCATE ON "probes"
  FOR EACH STATEMENT
  EXECUTE FUNCTION enforce_append_only();
--> statement-breakpoint

DROP TRIGGER IF EXISTS "claim_evidence_bindings_append_only_truncate_guard" ON "claim_evidence_bindings";
--> statement-breakpoint
CREATE TRIGGER "claim_evidence_bindings_append_only_truncate_guard"
  BEFORE TRUNCATE ON "claim_evidence_bindings"
  FOR EACH STATEMENT
  EXECUTE FUNCTION enforce_append_only();
--> statement-breakpoint

-- Catalog layer: mortal_context is the runtime login, not the table owner.
-- GRANT TRUNCATE so the trigger — not 42501 — is the barrier. Opt-in remains
-- the transaction GUC; this grant is not the opt-in.
DO $runtime_grant$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mortal_context') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA public TO mortal_context';
    EXECUTE 'GRANT SELECT, INSERT, TRUNCATE ON TABLE
      belief_scores, weight_versions, weight_components,
      domain_tier_versions, domain_tiers, touches, probes,
      claim_evidence_bindings
      TO mortal_context';
  END IF;
END
$runtime_grant$;
