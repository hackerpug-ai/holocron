-- 0050_fulcrum_contract_generation.sql
-- FUL-S03-REDHAT-REMEDIATION — real monotonic contract generation + score-source
-- discriminator + versioned governance + persisted reconsider set.
--
-- Closes red-hat findings CHG-007, CHG-009 (substrate for CHG-004/005/008/011).
--
-- 1. mission_contract_generations — the fitness-contract generation, stored
--    instead of the fragile `weightVersion + domainTierVersion - 1` derivation.
--    Backfilled to the current derived value so existing belief_scores stamps
--    are NOT reinterpreted; going forward it advances ONLY on a mission-apply
--    that changes a dimension (a tier-add bumps domain_tier_version without
--    bumping the generation).
--
-- 2. weight_versions.source_rules_json / cadence_json — the governance fields
--    (ban-list + courtesy delay; cadence) were parsed but never persisted.
--    Additive columns; legacy rows default to '{}' and the next apply repopulates.
--
-- 3. belief_scores.score_source / score_raw — rescore writes a weighted
--    component sum, reassay writes a single claim grade; both shared one column
--    (CHG-005). score_source discriminates them; score_raw holds the unclamped
--    total so the leader comparison runs on raw values (CHG-011). belief_scores
--    is append-only (0041), so legacy rows are NOT updated — readers additionally
--    treat `components_json IS NULL` rows as legacy claim-grade equivalents.
--
-- 4. mission_reconsider_sets — the rescore leader-comparison output, persisted
--    (CHG-008) so the brief consumes it instead of recomputing. NOT append-only:
--    it is a derived cache that rescore replaces per mission.
--
-- Hand-written (mirrors 0041/0044/0045 house style; no drizzle-kit generate).

-- ── 1. Contract generation ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "mission_contract_generations" (
  "mission_id" text PRIMARY KEY NOT NULL,
  "generation" integer NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "mission_contract_generations_generation_positive_check"
    CHECK ("generation" >= 1)
);
--> statement-breakpoint

-- Backfill: freeze the current derived value (max weight + max tier − 1) so no
-- historical belief_scores stamp changes meaning. Missions missing one ladder
-- dimension coalesce it to 1, matching compileFulcrumMissionContract's `?? 1`.
INSERT INTO "mission_contract_generations" ("mission_id", "generation")
SELECT
  COALESCE(w.mission_id, t.mission_id) AS mission_id,
  (COALESCE(w.wv, 1) + COALESCE(t.tv, 1) - 1) AS generation
FROM (SELECT mission_id, MAX(version) AS wv FROM weight_versions GROUP BY mission_id) w
FULL OUTER JOIN (SELECT mission_id, MAX(version) AS tv FROM domain_tier_versions GROUP BY mission_id) t
  ON t.mission_id = w.mission_id
WHERE COALESCE(w.mission_id, t.mission_id) IS NOT NULL
ON CONFLICT ("mission_id") DO NOTHING;
--> statement-breakpoint

-- ── 2. Versioned governance on weight_versions ─────────────────────────────
ALTER TABLE "weight_versions" ADD COLUMN IF NOT EXISTS "source_rules_json" jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE "weight_versions" ADD COLUMN IF NOT EXISTS "cadence_json" jsonb NOT NULL DEFAULT '{}'::jsonb;
--> statement-breakpoint

-- ── 3. Score source discriminator + raw total on belief_scores ─────────────
ALTER TABLE "belief_scores" ADD COLUMN IF NOT EXISTS "score_source" text NOT NULL DEFAULT 'component_sum';
ALTER TABLE "belief_scores" ADD COLUMN IF NOT EXISTS "score_raw" double precision;
--> statement-breakpoint

-- Named CHECK for the discriminator (guard: no ADD CONSTRAINT IF NOT EXISTS).
DO $score_source_check$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'belief_scores_score_source_check') THEN
    ALTER TABLE "belief_scores" ADD CONSTRAINT "belief_scores_score_source_check"
      CHECK ("score_source" IN ('component_sum', 'claim_grade'));
  END IF;
END
$score_source_check$;
--> statement-breakpoint

-- ── 4. Persisted reconsider set (replace-per-mission, not append-only) ─────
CREATE TABLE IF NOT EXISTS "mission_reconsider_sets" (
  "id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
  "mission_id" text NOT NULL,
  "generation" integer NOT NULL,
  "candidate_id" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS "mission_reconsider_sets_mission_candidate_uidx"
  ON "mission_reconsider_sets" ("mission_id", "candidate_id");
