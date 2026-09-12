# TASK: FIX-GATE06-3 — Bind read-only production-state proofs to the pre-cutover and cutover-state gate steps

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** cloudflare-workers-implementer · **Type:** FEATURE · **Points:** 3 · **Wave:** G
> **Status:** ⬜ Pending
> **Priority:** P0 · **Assignee:** cloudflare-workers-implementer · **Proposed by:** GATE06-AMEND
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

The gate's steps 16-21 and 27 were diagnosed (GATE-RESULTS.md CORRECTION, 2026-09-12) as mapped only to LOCAL tests — a green gate run would never actually prove the production pre-flight, the cutover state, or the rollback lever. This task closes that gap by declaring nine of them as LOCKED, machine-graded flows (`human-flows.json`) whose `run_cmd` is a real, READ-ONLY, replayable check against the live Cloudflare account and the live `docs.holocrnlib.com` hostname — reusing the already-shipped, already-governed EDGE-006/EDGE-007 read-only ACs verbatim, plus one new minimal read-only check for the one gate step (19) that had no non-mutating spec, plus one minimal artifact-write addition to MCP-005's AC-7 so it can be graded by `run_flow.py` at all.

## Why

`run_flow.py`/`gate_evidence_check.py` can only grade a gate step if a LOCKED flow's `run_cmd` actually executes it and writes a fresh artifact. EDGE-006's and EDGE-007's own bun-test files already prove these steps for real (against the real Cloudflare account, the real Access policy, and the real `docs.holocrnlib.com` hostname) — they were simply never wired into `human-flows.json` as locked flows, so a full gate run graded every one of these steps FAIL even when the underlying product and infrastructure were fine. Steps 19, 20 and 21 also each named a ONE-TIME mutating action (create-the-Worker, re-run-the-preview-deploy, run-the-cutover-deploy) that must never be replayed by an automated gate; each is rebound here to the READ-ONLY state check that is true forever after that action happened once (this is the "post-cutover STATE check" the amendment (GATE06-AMENDMENT.md, decision D1) calls for).

## How to verify

- **AC-1:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 AC-1"` — exit 0
- **AC-2:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 AC-2"` — exit 0
- **AC-3:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 AC-3"` — exit 0
- **AC-4:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 AC-5"` — exit 0
- **AC-5:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs -t "EDGE-PROD/secrets-are-attached"` — exit 0
- **AC-6:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t "EDGE-007 AC-2"` — exit 0
- **AC-7:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t "EDGE-007 AC-3"` — exit 0
- **AC-8:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t "EDGE-007 AC-4"` — exit 0
- **AC-9:** `PLATFORM_IT=1 VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005 AC-7"` — exit 0, and `.tmp/MCP-005/mcp-005-ac7-fetch-live.json` exists and is freshly written

## Scope

**WRITE-ALLOWED:**

- `packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs (NEW)`
- `packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs (MODIFY — add one evidence-artifact write inside the existing AC-7 test body only; zero assertion changes)`
- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/human-flows.json (MODIFY — add this task's 9 flow entries; landed by GATE06-AMEND, this task only needs the test files above to make them GREEN)`

**WRITE-PROHIBITED:**

- packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs — read-only reuse; this task adds ZERO assertions or behavior changes to EDGE-006's own file
- packages/web/e2e/sprint-06/edge-007-cutover.test.mjs — read-only reuse, same rule
- Any assertion, title, or exit-code path inside mcp-005-share-link-drivers.test.mjs's AC-7 body — only an evidence-artifact WRITE may be added
- Any file not explicitly listed in WRITE-ALLOWED

## CRITICAL CONSTRAINTS (Never tier)

- MUST NOT introduce ANY new mutating Cloudflare or MCP action. Every AC in this task is either a read-only check against a real service, or a read-only assertion against a file/artifact already on disk.

- MUST NOT edit any assertion inside `edge-006-provisioning.test.mjs` or `edge-007-cutover.test.mjs` — these ACs are reused BYTE-IDENTICAL to how EDGE-006/EDGE-007 shipped them. This task's job is to bind them as locked flows, not to change what they prove.

- `gate06-secrets-state.test.mjs` (AC-5) MUST use the identical read-only verb EDGE-006 already proved safe — `npx wrangler secret list --name holocron-web` — and MUST NEVER call `wrangler secret put`, `wrangler deploy`, or `wrangler deploy:preview`. Re-attaching secrets is EDGE-006's one-time act, already done; this task only confirms it is STILL true.

- The AC-9 artifact addition to `mcp-005-share-link-drivers.test.mjs` MUST write AFTER the existing revoke-on-both-paths logic completes (success or failure), so the evidence file's presence never implies the throwaway was left un-revoked. It MUST NOT weaken, remove, or reorder any existing assertion in that test.

- NEVER treat a `NOT_FOUND` / `404` on the MCP-005 AC-9 preflight (production origin unreachable, or `PLATFORM_IT`/`VERIFY_ORIGIN_URL` unset) as a pass. `run_flow.py` grades this flow FAIL if the underlying `itEdge`/`PLATFORM_IT` gate silently skips (exit 0 on a skip must not be reported by the harness as a played production check — see GATE06-AMENDMENT.md D5 for how the flow's RED proof rules this out).

## SPECIFICATION

**Objective.** Every one of gate steps 16, 17, 18, 19, 20, 21, 22 (shared with FIX-GATE06-4's AC), 25 (shared with MCP-005) and 27 has at least one locked flow whose `run_cmd` really executes against the live Cloudflare account / live hostname, is read-only, and is safe to replay indefinitely.

**Success state.** `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir <sprint-dir> --step N --expect green` for each of N in {16,17,18,19,20,21,27} reports `PASS` with a fresh, real artifact — never `FAIL: no run_cmd bound` and never a locally-scoped false positive.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — PRIMARY

GIVEN the live wrangler session WHEN `EDGE-006 AC-1` is re-run as a locked flow THEN it reports the same account id and scope list EDGE-006 recorded, proving gate step 16 for real on every future gate run, not just at EDGE-006's own landing.

- **TDD_STATE:** RED → GREEN (RED = the flow is unbound today; `run_flow.py --step 16` reports "nothing selected")
- **FLOW_REF:** `EDGE-006 AC-1`
- **TEST_FILE:** `packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs`
- **TEST_FUNCTION:** `EDGE-006 AC-1`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** live wrangler session against the real Cloudflare account d5110b1895ee190e145c0c8756f49879
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 AC-1"`
- **GATE STEPS:** 16

### AC-2

GIVEN the production corpus behind the tunnel WHEN `EDGE-006 AC-2` is re-run as a locked flow THEN it re-enumerates the real production corpus and reports the true circulating/figure-bearing counts, proving gate step 17 (including its `NO_FIGURE_BEARING_SHARED_DOCUMENT` halt branch, honestly, every time it is true) for real.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `EDGE-006 AC-2`
- **TEST_FILE:** `packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs`
- **TEST_FUNCTION:** `EDGE-006 AC-2`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** production tunnel origin at https://origin-docs.holocrnlib.com
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 AC-2"`
- **GATE STEPS:** 17

### AC-3

GIVEN the CF Access service-token pair WHEN `EDGE-006 AC-3` is re-run as a locked flow THEN the 404-vs-403 split still holds, proving gate step 18 for real.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `EDGE-006 AC-3`
- **TEST_FILE:** `packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs`
- **TEST_FUNCTION:** `EDGE-006 AC-3`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** Access-protected production tunnel origin at origin-docs.holocrnlib.com
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 AC-3"`
- **GATE STEPS:** 18

### AC-4

GIVEN the preview address exists WHEN `EDGE-006 AC-5` is re-run as a locked flow THEN it re-fetches the preview address and reports the same status this task's evidence records, standing in for gate step 20's now-superseded pre-cutover intent (see NOTES: post-cutover, step 20 is amended to prove the preview address's PERMANENT, not preview, state via AC-7 of this same task).

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `EDGE-006 AC-5`
- **TEST_FILE:** `packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs`
- **TEST_FUNCTION:** `EDGE-006 AC-5`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real Cloudflare Workers edge (*.workers.dev)
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t "EDGE-006 AC-5"`
- **GATE STEPS:** 20

### AC-5

GIVEN holocron-web's origin-access secrets were attached once (EDGE-006 AC-4) WHEN a brand-new, read-only-only test file lists them again THEN both `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET` are still present — proving gate step 19 for real, forever, without ever re-running `secret put` or `deploy:preview`.

- **TDD_STATE:** RED → GREEN (RED = the file does not exist yet)
- **FLOW_REF:** `EDGE-PROD/secrets-are-attached`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs`
- **TEST_FUNCTION:** `EDGE-PROD/secrets-are-attached`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real Cloudflare Workers control plane (account d5110b1895ee190e145c0c8756f49879), read-only `wrangler secret list`
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs -t "EDGE-PROD/secrets-are-attached"`
- **GATE STEPS:** 19

### AC-6

GIVEN the cutover landed WHEN `EDGE-007 AC-2` is re-run as a locked flow THEN `docs.holocrnlib.com` still answers the recorded gate token with `x-holocron-cache` and the baseline-identical title/figure count — this IS the sprint gate's own machine-graded proof (shared ownership with FIX-GATE06-4's canonical AC at step 23; see GATE06-AMENDMENT.md D2 for the figure-count-vs-identity amendment this AC now asserts).

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `EDGE-007 AC-2`
- **TEST_FILE:** `packages/web/e2e/sprint-06/edge-007-cutover.test.mjs`
- **TEST_FUNCTION:** `EDGE-007 AC-2`
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** the live production hostname docs.holocrnlib.com, served by holocron-web
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t "EDGE-007 AC-2"`
- **GATE STEPS:** 22

### AC-7

GIVEN `workers_dev:false` landed with the cutover WHEN `EDGE-007 AC-3` is re-run as a locked flow THEN the preview address still fails to answer publicly — proving BOTH the amended gate step 20 (the preview state is now permanently dead, superseding its old pre-flight framing) and half of gate step 23 ("documents answer on exactly one public hostname").

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `EDGE-007 AC-3`
- **TEST_FILE:** `packages/web/e2e/sprint-06/edge-007-cutover.test.mjs`
- **TEST_FUNCTION:** `EDGE-007 AC-3`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the *.workers.dev preview address
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t "EDGE-007 AC-3"`
- **GATE STEPS:** 20, 23

### AC-8

GIVEN the rollback lever must survive armed WHEN `EDGE-007 AC-4` is re-run as a locked flow THEN the incumbent's routes declaration still counts 1 and both Workers' deployment histories are intact — proving gate steps 21 (the post-cutover state: holocron-web's version is in its own deployments list) and 27 (rollback armed) with the SAME real, read-only check every time.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `EDGE-007 AC-4`
- **TEST_FILE:** `packages/web/e2e/sprint-06/edge-007-cutover.test.mjs`
- **TEST_FUNCTION:** `EDGE-007 AC-4`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the repository's own config file (read-only) plus real Cloudflare deployments-list API calls
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t "EDGE-007 AC-4"`
- **GATE STEPS:** 21, 27

### AC-9

GIVEN MCP-005's `--fetch-live` throwaway-mint driver has no artifact of its own WHEN one evidence write is added to its AC-7 test body THEN `run_flow.py` can prove freshness for gate step 25's fresh-mint proof — every other line of AC-7's existing behavior (mint, fetch, revoke-on-both-paths) is untouched.

- **TDD_STATE:** RED → GREEN (RED = no artifact file exists after a green run today)
- **FLOW_REF:** `MCP-005 AC-7`
- **TEST_FILE:** `packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs`
- **TEST_FUNCTION:** `MCP-005 AC-7`
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** the real production platform over the real MCP wire, the real hostname docs.holocrnlib.com
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `PLATFORM_IT=1 VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005 AC-7"`
- **GATE STEPS:** 25

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify |
|----|---------|-------------------|--------|
| TC-1 | AC-1..AC-4,AC-6,AC-7,AC-8 | Every reused EDGE-006/EDGE-007 AC still exits 0 unmodified. | (each AC's own VERIFY above) |
| TC-2 | AC-5 | `gate06-secrets-state.test.mjs` calls only `wrangler secret list` (read-only) and never `secret put`/`deploy`. | `/usr/bin/grep -c 'secret put\|wrangler deploy' packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs` → `0` |
| TC-3 | AC-9 | The evidence file exists and its mtime is newer than the run start. | `test -f .tmp/MCP-005/mcp-005-ac7-fetch-live.json` |
| TC-4 | AC-1..AC-9 | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test <file> --policy .spec/e2e-policy/production-infra-surface.json --governed` passes for every bound file. | (per file) |

## READING LIST

- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/GATE-RESULTS.md` — the CORRECTION section is the diagnosis this task repairs.
- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/GATE06-AMENDMENT.md` — decisions D1 (production coverage), D2 (figures clause), D4 (red_proof fields), D5 (RED methods) this task implements.
- `packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs`, `packages/web/e2e/sprint-06/edge-007-cutover.test.mjs` — read-only reuse; do not edit.
- `.spec/e2e-policy/production-infra-surface.json`, `.spec/e2e-policy/production-infra-coldboot.json` — the governed policy pair for bun-test/CLI-driven production checks (validated by GATE06-AMEND against these exact three existing files: `e2e_surface_check.py --governed` → `surface_ok=true`).

## DESIGN

**Pattern.** Bind, don't rewrite: every AC except AC-5 (new) and AC-9 (one artifact line) points at an EXISTING, already-shipped, already-governed read-only check. The locked-flow layer is metadata, not new product behavior.

**Anti-pattern.** Re-running a mutating provisioning/deploy command on every gate replay "to be sure." That is what caused the original empty-secret incident during this sprint's own planning; read-only state checks prove the same fact forever without the risk.

**Interaction notes.**

- AC-6 is jointly the sprint gate's proof (step 22) together with FIX-GATE06-4's canonical AC (step 23's other half); neither claims sole ownership of gate step 22/23's full text.
- AC-8's flow backs two gate steps (21 and 27) with one command — this is legitimate; `gate_steps` on a locked flow is a list.

## AGENT INSTRUCTIONS (TDD flow per AC)

For AC-5 and AC-9 (the only ACs with real code to write): write the failing assertion FIRST (`gate06-secrets-state.test.mjs` does not exist; AC-7's evidence file does not exist), capture the RED log under `.tmp/sprint-06-.../e2e-evidence/`, then implement the minimum that turns it green. For AC-1..AC-4, AC-6, AC-7, AC-8: there is no code to write — the RED state is "the flow is unbound" (`run_flow.py --flow "<id>"` reports "nothing selected" because `human-flows.json` does not yet contain it), and GREEN is landing this task's `human-flows.json` entries (see GATE06-AMENDMENT.md D5 for the exact honest RED method per flow — a missing binding is not the same RED as a broken assertion, and the amendment records which is which).

## VERIFICATION GATES

- Each AC's own VERIFY command, above, exits 0.
- `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures --step 16 --expect green` (repeat for 17,18,19,20,21,22,25,27) reports `PASS`.

## REVIEW CRITERIA

- Confirm zero assertion or title changes inside `edge-006-provisioning.test.mjs` / `edge-007-cutover.test.mjs`.
- Confirm `gate06-secrets-state.test.mjs` contains no mutating wrangler verb.
- Confirm the AC-9 evidence write happens AFTER revocation on both the success and failure path, never before.
- Confirm every bound file passes `e2e_surface_check.py --governed` and `coldboot_check.py --governed` against the new production-infra policy pair.

## DEPENDENCIES

- **Depends on:** EDGE-006, EDGE-007, MCP-005 (all landed)
- **Blocks:** the sprint's human testing gate reporting a HONEST pass for steps 16-21, 25, 27

## NOTES

- This task is a GATE REPAIR, not a product change. It reuses shipped, reviewed code. The only new assertions are AC-5's (a read-only secret-list check already proven safe by EDGE-006) and AC-9's evidence write (no new assertion at all).
- `unit_test_justified` is not applicable to any AC here — every AC drives a real external service (Cloudflare control plane, the live hostname, or the real MCP wire).

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FIX-GATE06-3",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the live wrangler session WHEN EDGE-006 AC-1 is re-run as a locked flow THEN it reports the same account id and scope list EDGE-006 recorded, proving gate step 16 for real on every future gate run.",
      "flow_ref": "EDGE-006 AC-1",
      "test_file": "packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs",
      "test_function": "EDGE-006 AC-1",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t \"EDGE-006 AC-1\"",
      "test_tier": "integration",
      "verification_service": "live wrangler session against the real Cloudflare account d5110b1895ee190e145c0c8756f49879",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json",
      "unit_test_justified": null,
      "scenario": {"id": "EDGE-006 AC-1", "primary": true, "test_tier": "integration"},
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the production corpus behind the tunnel WHEN EDGE-006 AC-2 is re-run as a locked flow THEN it re-enumerates the real corpus and reports the true counts, proving gate step 17 for real.",
      "flow_ref": "EDGE-006 AC-2",
      "test_file": "packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs",
      "test_function": "EDGE-006 AC-2",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t \"EDGE-006 AC-2\"",
      "test_tier": "integration",
      "verification_service": "production tunnel origin at https://origin-docs.holocrnlib.com",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json",
      "unit_test_justified": null,
      "scenario": {"id": "EDGE-006 AC-2", "primary": true, "test_tier": "integration"},
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the CF Access service-token pair WHEN EDGE-006 AC-3 is re-run as a locked flow THEN the 404-vs-403 split still holds, proving gate step 18 for real.",
      "flow_ref": "EDGE-006 AC-3",
      "test_file": "packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs",
      "test_function": "EDGE-006 AC-3",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t \"EDGE-006 AC-3\"",
      "test_tier": "integration",
      "verification_service": "Access-protected production tunnel origin at origin-docs.holocrnlib.com",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json",
      "unit_test_justified": null,
      "scenario": {"id": "EDGE-006 AC-3", "primary": true, "test_tier": "integration"},
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the preview address exists WHEN EDGE-006 AC-5 is re-run as a locked flow THEN it re-fetches the preview address and reports the same status this task's evidence records.",
      "flow_ref": "EDGE-006 AC-5",
      "test_file": "packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs",
      "test_function": "EDGE-006 AC-5",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs -t \"EDGE-006 AC-5\"",
      "test_tier": "integration",
      "verification_service": "real Cloudflare Workers edge (*.workers.dev)",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json",
      "unit_test_justified": null,
      "scenario": {"id": "EDGE-006 AC-5", "primary": true, "test_tier": "integration"},
      "maps_to_ac": null
    },
    {
      "id": "AC-5",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN holocron-web's origin-access secrets were attached once WHEN a brand-new read-only-only test lists them again THEN both secret names are still present, proving gate step 19 for real forever without replaying secret put or deploy.",
      "flow_ref": "EDGE-PROD/secrets-are-attached",
      "test_file": "packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs",
      "test_function": "EDGE-PROD/secrets-are-attached",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs -t \"EDGE-PROD/secrets-are-attached\"",
      "test_tier": "integration",
      "verification_service": "real Cloudflare Workers control plane (account d5110b1895ee190e145c0c8756f49879)",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json",
      "unit_test_justified": null,
      "scenario": {"id": "EDGE-PROD/secrets-are-attached", "primary": true, "test_tier": "integration"},
      "maps_to_ac": null
    },
    {
      "id": "AC-6",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the cutover landed WHEN EDGE-007 AC-2 is re-run as a locked flow THEN docs.holocrnlib.com still answers the recorded gate token with x-holocron-cache and baseline-identical title/figure count.",
      "flow_ref": "EDGE-007 AC-2",
      "test_file": "packages/web/e2e/sprint-06/edge-007-cutover.test.mjs",
      "test_function": "EDGE-007 AC-2",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t \"EDGE-007 AC-2\"",
      "test_tier": "e2e",
      "verification_service": "the live production hostname docs.holocrnlib.com, served by holocron-web",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json",
      "unit_test_justified": null,
      "scenario": {"id": "EDGE-007 AC-2", "primary": true, "test_tier": "e2e"},
      "maps_to_ac": null
    },
    {
      "id": "AC-7",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN workers_dev:false landed with the cutover WHEN EDGE-007 AC-3 is re-run as a locked flow THEN the preview address still fails to answer publicly.",
      "flow_ref": "EDGE-007 AC-3",
      "test_file": "packages/web/e2e/sprint-06/edge-007-cutover.test.mjs",
      "test_function": "EDGE-007 AC-3",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t \"EDGE-007 AC-3\"",
      "test_tier": "integration",
      "verification_service": "the *.workers.dev preview address",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json",
      "unit_test_justified": null,
      "scenario": {"id": "EDGE-007 AC-3", "primary": true, "test_tier": "integration"},
      "maps_to_ac": null
    },
    {
      "id": "AC-8",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the rollback lever must survive armed WHEN EDGE-007 AC-4 is re-run as a locked flow THEN the incumbent's routes declaration still counts 1 and both Workers' deployment histories are intact.",
      "flow_ref": "EDGE-007 AC-4",
      "test_file": "packages/web/e2e/sprint-06/edge-007-cutover.test.mjs",
      "test_function": "EDGE-007 AC-4",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs -t \"EDGE-007 AC-4\"",
      "test_tier": "integration",
      "verification_service": "the repository's own config file (read-only) plus real Cloudflare deployments-list API calls",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json",
      "unit_test_justified": null,
      "scenario": {"id": "EDGE-007 AC-4", "primary": true, "test_tier": "integration"},
      "maps_to_ac": null
    },
    {
      "id": "AC-9",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN MCP-005's --fetch-live driver has no artifact of its own WHEN one evidence write is added to AC-7's test body THEN run_flow.py can prove freshness for gate step 25.",
      "flow_ref": "MCP-005 AC-7",
      "test_file": "packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs",
      "test_function": "MCP-005 AC-7",
      "verify": "PLATFORM_IT=1 VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t \"MCP-005 AC-7\"",
      "test_tier": "e2e",
      "verification_service": "the real production platform over the real MCP wire, the real hostname docs.holocrnlib.com",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json",
      "unit_test_justified": null,
      "scenario": {"id": "MCP-005 AC-7", "primary": true, "test_tier": "e2e"},
      "maps_to_ac": null
    }
  ]
}
-->
