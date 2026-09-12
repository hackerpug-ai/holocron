# TASK: FIX-GATE06-2 — The journey writes its declared artifact and restores the corpus it revokes

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** nextjs-implementer · **Type:** INFRA · **Points:** 2 · **Wave:** G (gate repair)
> **Status:** ✅ Completed — reviewer APPROVED cycle 1 at b66df3cc; landed 005f2fa25
> **Priority:** P0 · **Assignee:** nextjs-implementer · **Proposed by:** kb-run-sprint driver (gate diagnosis, causes A and B)
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

Two defects in `packages/web/e2e/j-cold-forward.spec.ts` break the human testing gate.

1. **The declared artifact is never written.** `human-flows.json` locks `journeys/j-cold-forward` with the artifact `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/j-cold-forward.json`. The spec writes only `j-cold-forward.first-screen.png` (`:577-587`). `run_flow.py` fails the flow on every play.
2. **The journey leaves a circulating link revoked.** Step 10 really revokes `share-e2e-long`, one of the twelve circulating tokens. The corpus restore lives only in the managed harness (`scripts/lib/e2e-web/harness.mjs` Gate 10). A standalone `run_flow.py` play, which is how the gate plays flows, never restores it. The gate plays the journey in step 1, so every links-flow play in steps 2 through 27 sees 11 links answer 200 and 1 answer 404.

Fix both:

- Write the declared JSON artifact on every run: the ten journey steps in order with each step's outcome and duration, the revocation record (document id, token, the driver's pre- and post-revocation statuses), and the restore record.
- Restore the corpus after the journey, whether the journey passed or failed, through the real entrypoint `holo seed:e2e --reset --json`: the same one harness Gate 10 runs. Assert the restore reports `"ok": true` and that `share-e2e-long` answers 200 again. If the seed refuses the database, fail loudly and name the remedy: set `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod`.

## Why

After this lands, any runner can play the journey without breaking the flows that run after it: the gate, the harness, or a person at a shell.

## How to verify

Run against a real stack: the built Worker on workerd plus the real Hono origin plus Postgres seeded to v19. Use the private-stack pattern when ports are contended. Set `DATABASE_URL` to the nonprod URL explicitly.

- **AC-1:** `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir <worktree>/.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures --flow journeys/j-cold-forward` prints `exit=0 artifact_fresh=True surface_ok=True coldboot_ok=True`. The only remaining FAIL reason allowed is the missing RED proof.
- **AC-2:** Immediately after AC-1's play, `share-e2e-long` is public again: `curl -s -o /dev/null -w '%{http_code}' http://<worker>/d/share-e2e-long` prints `200`. A links-flow play right after (`run_flow.py ... --flow "UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite"`) prints `exit=0`.
- **AC-3:** The journey still reports all ten steps in order, including the real platform unshare. The managed harness still restores after its journey pass: `harness.mjs` Gate 10 succeeds when the corpus is already restored.
- **AC-4:** RED first: before the change, AC-1's line shows "no captured artifact on disk", and a links-flow play after a journey play shows `exit=1` with `expected 12 statuses of 200`. Save both under `.tmp/FIX-GATE06-2/cycle-1/red/`.
- **AC-5:** `pnpm typecheck` exits 0. Biome is clean on the touched files. `e2e_surface_check.py --governed` and `coldboot_check.py --governed` pass on the spec.

## CRITICAL CONSTRAINTS (Never tier)

- The restore uses only the real seed entrypoint. Never write `documents`, `citations`, or `document_assets` rows from a test; the cold-boot policy bans `INSERT INTO` for these tables.
- The restore runs in teardown and does not change any journey assertion. The ten steps, their order, and step 10's real revocation stay as they are.
- The artifact carries real observed values. A constant payload is a stub.
- Do not edit `human-flows.json`, `SPRINT.md`, the harness, or product source.

## WRITE-ALLOWED:

- `packages/web/e2e/j-cold-forward.spec.ts`
- `packages/web/e2e/sprint-06/fixtures/journey-revocation.ts`
- `.tmp/FIX-GATE06-2/**` (evidence)

**WRITE-PROHIBITED:**

- Everything else.

## SPECIFICATION

**Objective.** A standalone play of the journey writes its declared artifact and leaves the corpus as it found it.

**Success state.** AC-1 through AC-5 hold, with evidence committed under `.tmp/FIX-GATE06-2/cycle-1/`.
