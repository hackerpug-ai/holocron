-- 0044_mission_scheduler_limits.sql
-- FUL-INFRA-005 — Persisted scheduler limiter state for `fulcrum:cycle`.
-- Hand-written (mirrors 0041/0043 house style; no drizzle-kit generate).
--
-- One row per scheduler resource. The row is the DUE-CYCLE REGISTRATION: with
-- no row the perpetual loop is not due and the tick fail-closes to no launch.
-- The same row carries the three limiters the tick enforces BEFORE dispatch:
--   daily_launch_ceiling    — daily budget cap (max launches per UTC day)
--   breaker_open            — persisted breaker state (explicit operator trip)
--   thermal_window_ms +
--   thermal_max_per_window  — thermal duty-cycle limit (max launches per
--                             rolling window)
-- Launch/stop history is NOT stored here: mission_runs rows (goal-keyed
-- `fulcrum:cycle:<mission-id>`) remain the only ownership oracle.

CREATE TABLE IF NOT EXISTS "mission_scheduler_limits" (
  "resource" text PRIMARY KEY NOT NULL,
  "mission_id" text NOT NULL,
  "daily_launch_ceiling" integer NOT NULL,
  "thermal_window_ms" integer NOT NULL,
  "thermal_max_per_window" integer NOT NULL,
  "breaker_open" boolean DEFAULT false NOT NULL,
  "breaker_reason" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "mission_scheduler_limits_daily_launch_ceiling_positive"
    CHECK ("daily_launch_ceiling" > 0),
  CONSTRAINT "mission_scheduler_limits_thermal_window_positive"
    CHECK ("thermal_window_ms" > 0),
  CONSTRAINT "mission_scheduler_limits_thermal_max_per_window_positive"
    CHECK ("thermal_max_per_window" > 0)
);
--> statement-breakpoint

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'holocron_app') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON TABLE mission_scheduler_limits TO holocron_app';
  END IF;
END
$grants$;
