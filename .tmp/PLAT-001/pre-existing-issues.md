# PLAT-001 — Pre-Existing Issues Log

All pre-existing issues below were discovered during this task, verified as
pre-existing, and FIXED within this task's WRITE-ALLOWED scope. Nothing
pre-existing remains failing.

## 1. `seed:e2e --reset` crashed on every run (PONR_IMMUTABLE) — FIXED in f9efba75

- **Found:** first PLAT-001 AC-1 RED run. The real CLI exited non-zero with
  `errors: ["PONR_IMMUTABLE: data_plane_ponr is append-only (UC-SYNC-04 point of no return)"]`.
- **Proof pre-existing:** `git stash` of all task changes (commit-state code)
  reproduced the identical failure (`pre-existing-ponr-blocker-capture.txt`).
  The failing code path (reset truncate of every public table) is committed
  code; the task's test-only edits cannot affect the CLI subprocess.
- **Root cause:** the seeder's reset predates migrations 0030/0031, which made
  `data_plane_ponr` append-only with a BEFORE TRUNCATE guard.
- **Fix:** reset now preserves `data_plane_ponr` alongside `drizzle_migrations`
  (commit f9efba75).

## 2. `subscription_sources` insert failed (uuid/text + FK) — FIXED in f9efba75

- **Found:** immediately after fix 1, the next surfaced error was
  `column "creator_profile_id" is of type uuid but expression is of type text`.
- **Root cause:** the seeder inserted `$8::text` into a column that migration
  0038 typed `uuid` with a real FK to `creator_profiles`, whose referenced
  deterministic row the seeder never wrote (FK added after the seeder was last
  touched).
- **Fix:** cast to `$8::uuid` and seed the deterministic Aurora creator profile
  row the sources reference (commit f9efba75). Post-fix seed reports
  `ok: true`, 17 documents (`seed-repair-iter2.txt`).

## 3. Unit-lane fixture `.tmp/S-UPLOAD-01/test-fixture.jpg` missing in fresh worktree — RESOLVED (environment)

- **Found:** lefthook `repo-test` gate failed on
  `packages/mobile/tests/components/improvements/preview-thumbnail.test.ts`
  (S-UPLOAD-01 AC-4): `missing fixture .../.tmp/S-UPLOAD-01/test-fixture.jpg`.
- **Proof pre-existing:** the fixture is a gitignored generated artifact from
  task S-UPLOAD-01; the file does not exist in a fresh orchestrator-created
  worktree, and this task touches no mobile file.
- **Resolution:** the real generated 800x600 fixture was copied from the
  primary checkout's `.tmp` (read-only w.r.t. the primary; no git state
  touched) so the gate runs its genuine verification. The unit lane is green.

## 4. Biome `noNonNullAssertion` warnings in seed-e2e.ts (3) — NOT INTRODUCED, left as-is

- Lines `E2E_CONVERSATION_IDS[i]!` (x2) and `E2E_DOCUMENT_CATEGORIES[...]!` are
  original code; verified identical warnings on the stashed base.
  `biome check` on the two task files exits 0 (warnings only).
