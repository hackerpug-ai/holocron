# TASK: FIX-GATE06-5 — The e2e seed reset leaves every table it does not own untouched

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** claude (bun/Postgres platform code) · **Type:** INFRA · **Points:** 2 · **Wave:** G (gate repair)
> **Status:** ✅ Completed — reviewer APPROVED cycle 1 at 60635df1; landed df598e118
> **Priority:** P0 · **Assignee:** implementer → reviewer · **Proposed by:** kb-run-sprint driver (shared-database incident, 2026-09-12)
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

`holo seed:e2e --reset` (`packages/platform/src/db/seed-e2e.ts:989-1014`) truncates **every** table in the `public` schema except a short exclusion list, in one `TRUNCATE … RESTART IDENTITY CASCADE`. The seed itself writes only about 14 tables (documents, document_assets, citations, conversations, chat_messages, research_sessions, research_iterations, feed_items, subscription_sources, subscription_content, improvement_requests, creator_profiles, assimilation_sessions, whats_new_reports, and their file objects).

Every web-client e2e harness boot, lane, and human gate runs this seed against `postgres://127.0.0.1:5432/holocron_nonprod`. That is also the database Fulcrum's mission runtime is required to use (`packages/platform/src/db/connection.ts:123-141`). So every web-client run erases Fulcrum's state:
- `mission_*`
- `fulcrum_binding_*`
- `passages`
- sources and claims

This happened for real on 2026-09-12 at 21:16:47Z: a sprint-06 lane's seed wiped the fulcrum sprint-01 gate's mission runs and the state of a concurrent fulcrum sprint-04 session. It is also the reason the fulcrum sprint-01 gate found `passages` empty.

Make the reset truncate only what the e2e seed owns:
- the tables the seed writes;
- plus the tables that reference them by foreign key, computed from `pg_constraint` at run time so the set stays correct as the schema changes;
- plus any table the seed's own verification requires to be empty, if one exists (name each one and say why).

Every other table must keep its rows and its identity sequences.

## Why

Both pending gate replays literally seed the shared database:
- web-client sprint 06, steps 1-2;
- web-client sprint 01, steps 2-6, 31 and 32.

Until this lands, every replay destroys another PRD's data, and the fulcrum gate can never pass on the same machine.

## How to verify

Use a **private** Postgres 18 cluster on a private port, with a database named exactly `holocron_nonprod`; the origin's guard checks only the name. Never run this task's reset against the shared cluster on 5432.

- **AC-1 (RED then GREEN, integration):** create real Fulcrum and mission state on the private database through real commands, never hand-written SQL.
  1. Migrate.
  2. Run `bin/holo fulcrum 'Assess whether usage-based AI support automation can sustain 70% gross margin' --json` with `DATABASE_URL` pointing at the private database. With an empty corpus it records a failed `mission_runs` row and exits 1 with `MISSION_RETRIEVE_EMPTY`.
  3. Record `select count(*)` for `mission_runs`, `mission_events`, and every non-empty `fulcrum_%` and `mission_%` table, plus `weight_versions`.
  4. Run `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json`.

  **Before the change**, the mission counts drop to 0: save this under `.tmp/FIX-GATE06-5/cycle-1/red/`. **After the change**, every recorded count is identical.
- **AC-2 (the seed still resets what it owns):**
  - After AC-1's reset, the seed reports `"ok": true` with the expected counts (documents 19, document_assets 6, and whatever else `EXPECTED_SEED` or harness Gate 10 checks).
  - A second `--reset` run is idempotent: same counts, same deterministic ids.
  - A web-client document created between runs (for example, a share minted through the local MCP driver) is gone after `--reset`.
- **AC-3 (web-client e2e still green):** on the private cluster, the managed harness boots, seeds, and serves. `run_flow.py --flow "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite"` prints `exit=0`, and harness Gate 10's restore check passes.
- **AC-4 (guard test):** a real integration test under `packages/platform/tests/integration/`, run against a private or temporary database created by the test:
  1. seeds Fulcrum and mission rows through the real runtime or CLI;
  2. runs the real reset;
  3. asserts that no table outside the owned set lost rows.

  It must fail on the pre-change code; show that in RED.
- **AC-5:** `pnpm typecheck` exits 0, and lint is clean on touched files.

## CRITICAL CONSTRAINTS (Never tier)

- No hand-written `INSERT`/`DELETE` of Fulcrum or mission rows anywhere, in tests or setup; create that state through real commands.
- Do not weaken the origin's nonprod database-name guard, and never set `HOLO_DANGEROUS_ALLOW_PROD_DB`.
- Do not run any reset against `127.0.0.1:5432`. Before each seed run, print the `DATABASE_URL` it will use and check the port.
- Stopping a harness or seed means killing its whole process group (`kill -- -<pgid>`). A killed parent left an orphaned seed child that truncated the shared database on 2026-09-12.
- Preserve the existing exclusions (`data_plane_ponr` and the Fulcrum ledger tables) and their reasons.

## WRITE-ALLOWED:

- `packages/platform/src/db/seed-e2e.ts`
- `packages/platform/tests/integration/seed-e2e-reset-scope.test.ts` (new)
- `.tmp/FIX-GATE06-5/**` (evidence)

**WRITE-PROHIBITED:**

- Everything else, including `connection.ts`, the harness, and every migration.

## SPECIFICATION

**Objective.** A web-client e2e reset on a shared nonprod database never destroys another PRD's data.

**Success state.** AC-1 through AC-5 hold, with RED and GREEN evidence committed under `.tmp/FIX-GATE06-5/cycle-1/`.
