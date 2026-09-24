-- 0051_domain_tier_uniqueness.sql
-- FUL-S03-REDHAT-REMEDIATION — close the tier-add race (CHG-009).
--
-- addFulcrumDomainTier reads the current version and checks for a duplicate
-- domain OUTSIDE its transaction, so two concurrent tier-adds can both pass the
-- check and append duplicates. A unique index makes the duplicate append
-- impossible at the database, turning the racy pre-check into a best-effort
-- fast path and the DB constraint into the real guard.
--
-- Hand-written (mirrors 0041/0044/0045 house style). Verified pre-flight: zero
-- duplicate (mission_id, version) rows in domain_tier_versions and zero
-- duplicate (domain_tier_version_id, registrable_domain) rows in domain_tiers,
-- so the indexes can be created without failing on existing data.

CREATE UNIQUE INDEX IF NOT EXISTS "domain_tier_versions_mission_version_uidx"
  ON "domain_tier_versions" ("mission_id", "version");
--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS "domain_tiers_version_domain_uidx"
  ON "domain_tiers" ("domain_tier_version_id", "registrable_domain");
