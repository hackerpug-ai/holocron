# VG-8 — BLOCKED EXTERNAL (not run, by supervisor direction)

**Gate:** VG-8 — `pnpm e2e:web` (full-suite cold-boot run) — "Command exits 0 against the real cold-boot stack."

**Classification:** `blocked_external` / `external_project_defect`

**Referenced tracker:** FIX-E2E-MUTEX (tt-040), owner: sibling worktree; prior classification precedent: REGATE-WEB-009-R2.

**Why blocked (three mutually reinforcing facts):**

1. The root harness (`scripts/lib/e2e-web/harness.mjs`, `parseOptions` at line 136 and
   `PLAYWRIGHT_COMMAND` at line 120) does not forward `--grep`: any `pnpm e2e:web` invocation
   boots the stack and then runs the ENTIRE suite (`playwright test --project=chromium
   --project=webkit`), where sibling corpora (document-body-golden / public-reader-page doc-12
   body rewrites; figure-treatment / public-asset-route blob renames) collide at 2 workers ×
   2 projects — the convoy condition.
2. The orchestrator's dispatch note assigns full-suite runs to FIX-E2E-MUTEX ("Full-suite runs
   (no --grep) are currently convoy-blocked by known harness debt owned by task FIX-E2E-MUTEX"),
   sanctions per-AC `--grep` single-spec runs only, and forbids fixing the mutex or reducing
   workers from this task.
3. The supervisor authorization for this task (WEB-010 decision, 2026-09-02, Option A,
   condition 4) directs: "VG-8 (full pnpm e2e:web): record as blocked_external,
   blocker_classification=external_project_defect, referencing FIX-E2E-MUTEX (tracker tt-040)
   and the REGATE-WEB-009-R2 classification. Do NOT run it. It is NOT an AC failure; it is
   satisfied at sprint level by REGATE-R3 after tt-040 lands."

**What IS proven instead (per-AC equivalence under the approved Option-A protocol):**

- Every WEB-010 AC/TC verify phrase was executed as the sanctioned single-spec run — same spec
  file, exact `--grep` phrases, both browser projects, `--retries=0`, `--workers=2` — against
  the same harness cold-booted, seeded, real stack proven by `hold-stack-boot.log` (seed gate:
  documents=17, document_assets=3; wrangler-local workerd identity gates passed).
- All five ACs and all five TCs exited 0 (see `verification-summary.json` / `ac-*-output.txt`).
- The substitution is recorded per-requirement in `.tmp/WEB-010/verify-manifest.json`
  (`original_verify` preserved alongside the executed `verify`).

**Unblock condition:** tt-040 (FIX-E2E-MUTEX) lands grep-forwarding + convoy fix in the root
harness; then `pnpm e2e:web` runs green at sprint level (REGATE-R3).
