-- 0045_belief_scores_contract_version.sql
-- FUL-PLAT-017 — Stamp belief_scores with the fitness-contract version in force.
-- Hand-written (mirrors 0041/0044 house style; no drizzle-kit generate).
--
-- Every belief_scores row already carries weight_version + domain_tier_version
-- (which ladder was in force). contract_version adds the THIRD version axis —
-- the fitness-contract generation (UC-GATE-01, UC-LED-06) — so a historical
-- score stays fully interpretable after an operator edits the mission policy.
--
-- A single ADD COLUMN ... DEFAULT 1 NOT NULL both creates the column and
-- backfills every pre-existing row to 1 in one statement (Postgres populates
-- the default for existing rows when the default is a constant). No separate
-- UPDATE is needed or safe to add here: belief_scores is append-only
-- (0041_fulcrum_ledger.sql BEFORE UPDATE OR DELETE trigger) and would reject one.
ALTER TABLE "belief_scores"
  ADD COLUMN IF NOT EXISTS "contract_version" integer NOT NULL DEFAULT 1;
--> statement-breakpoint
