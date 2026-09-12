# TASK: FIX-GATE06-3 — Dedicated read-only production-state proofs for the pre-cutover and cutover-state gate steps

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** cloudflare-workers-implementer · **Type:** FEATURE · **Points:** 5 · **Wave:** G
> **Status:** ⬜ Pending
> **Priority:** P0 · **Assignee:** cloudflare-workers-implementer · **Proposed by:** GATE06-AMEND
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does (cycle 2 — rewritten after orchestrator review of e5c825a)

**Cycle 1 tried to bind these gate steps by reusing `edge-006-provisioning.test.mjs` and
`edge-007-cutover.test.mjs` verbatim with `-t` filters. The orchestrator rejected this: those files
contain MUTATING verbs (`wrangler deploy`, `deployPreview()`, `wrangler secret put`) elsewhere in the
same file, and `EDGE-006 AC-5`'s own code (`edge-006-provisioning.test.mjs:435-445`) calls
`deployPreview()` — a real production redeploy of `holocron-web`, which now carries the
`docs.holocrnlib.com` route — whenever its upstream evidence file is absent (a fresh clone, or cleaned
`.tmp/`). A `-t` typo, a stale cache, or a config drift is one step away from redeploying production
from a locked "read-only" flow. `deploy:preview` and `deploy` are now byte-identical
(`packages/web/package.json:12-13`) — there is no separate preview Worker anymore, so EDGE-006 AC-5's
whole premise (fetch the preview address, distinct from the live hostname) is also now factually false:
`workers_dev` is `false` post-cutover, so the preview address permanently 404s, and AC-5's own
`expect(imgCount).toBeGreaterThanOrEqual(1)` (line 509) fails today regardless, against the recorded
`NO_FIGURE_BEARING_SHARED_DOCUMENT` corpus fact.**

This cycle creates SEVEN brand-new, dedicated files. Every one of them is checked, mechanically, to
contain **zero** mutating verbs anywhere in the file (not just outside the bound `-t` selector) and to
pass standalone with no dependency on another test's output. Every target (hostname, worker name,
config path, preview URL) is read from an environment variable with a real production default, so the
SAME `run_cmd` can be RED-captured by exporting a wrong value in the calling shell (never embedded in
the locked `run_cmd` string itself, so `cmd_sha` never changes) and GREEN-played with no export at all.

## Why

Gate steps 16-23 and 27 need a locked, machine-graded proof that never risks becoming a production
mutation by accident. A dedicated, mutation-free file is the only shape that guarantees this: static
analysis (`grep`) can prove a negative ("this file contains no deploy verb") once, and every future
change to it is reviewed under `WRITE-PROHIBITED` rules that keep it that way.

## How to verify

- **AC-1:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-account-scope.test.mjs -t "EDGE-PROD/cloudflare-account-is-pinned"` — exit 0
- **AC-2:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-corpus-baseline.test.mjs -t "EDGE-PROD/production-corpus-baseline-is-recorded"` — exit 0
- **AC-3:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-access-policy.test.mjs -t "EDGE-PROD/access-policy-accepts-the-service-token"` — exit 0
- **AC-4:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs -t "EDGE-PROD/secrets-are-attached"` — exit 0
- **AC-5:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-worker-attribution.test.mjs -t "EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname"` — exit 0
- **AC-6:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-preview-and-hostname-state.test.mjs -t "EDGE-PROD/preview-address-answers-nothing-publicly"` — exit 0
- **AC-7:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs -t "EDGE-PROD/rollback-lever-is-armed"` — exit 0
- **AC-8:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs -t "EDGE-PROD/deployment-histories-are-intact"` — exit 0
- **AC-9:** `PLATFORM_IT=1 VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked"` — exit 0, and `.tmp/MCP-005/mcp-005-fetch-live.json` exists and is freshly written
- **TC-ZERO (every AC above, plus AC-9's file):** `grep -icE "wrangler +(secret +put|login|logout)|deployPreview\(|["']deploy["']|["']deploy:preview["']" <file>` returns `0` for `gate06-account-scope.test.mjs`, `gate06-corpus-baseline.test.mjs`, `gate06-access-policy.test.mjs`, `gate06-secrets-state.test.mjs`, `gate06-worker-attribution.test.mjs`, `gate06-preview-and-hostname-state.test.mjs`, `gate06-rollback-and-deployments.test.mjs`. (`mcp-005-share-link-drivers.test.mjs` is EXEMPT from this grep — MCP-005 AC-7/AC-9's mint-and-revoke IS a designed, documented, self-cleaning mutation of a throwaway document, never of Cloudflare infrastructure; the grep pattern above only matches wrangler/Cloudflare mutating verbs, which this file never calls.)

## Scope

**WRITE-ALLOWED:**

- `packages/web/e2e/sprint-06/gate06-account-scope.test.mjs (NEW)`
- `packages/web/e2e/sprint-06/gate06-corpus-baseline.test.mjs (NEW)`
- `packages/web/e2e/sprint-06/gate06-access-policy.test.mjs (NEW)`
- `packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs (NEW)`
- `packages/web/e2e/sprint-06/gate06-worker-attribution.test.mjs (NEW)`
- `packages/web/e2e/sprint-06/gate06-preview-and-hostname-state.test.mjs (NEW)`
- `packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs (NEW)`
- `packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs (MODIFY — rename the AC-7 test title from "MCP-005 AC-7: a throwaway minted after the cutover resolves on the real hostname and is revoked on both exit paths" to "MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked"; add one evidence-artifact write inside that test body after the existing revoke-on-both-paths logic completes; zero other changes — TC-9 and every other test's title, body, and behavior stay byte-identical)`

**WRITE-PROHIBITED:**

- `packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs`, `packages/web/e2e/sprint-06/edge-007-cutover.test.mjs` — untouched. Nothing in this task reuses, imports, or invokes these files. They remain EDGE-006's and EDGE-007's own historical, one-time provisioning/cutover record.
- Any assertion, title, or exit-code path inside `mcp-005-share-link-drivers.test.mjs` other than the one rename and one evidence write named above.
- Any file not explicitly listed in WRITE-ALLOWED.

## CRITICAL CONSTRAINTS (Never tier)

- Every one of the seven NEW files MUST contain **zero** occurrences of `wrangler deploy`, `wrangler secret put`, `wrangler login`, `wrangler logout`, or any `spawn`/`spawnSync` invocation of a script whose name contains `deploy`. This is verified BY GREP (TC-ZERO) and must be independently re-verified before every review approval, not assumed from a green run — a mutating verb can be present in the file and simply never selected by today's `-t` argument.

- Every new file's target MUST come from `process.env` with a hardcoded production default, so the identical `run_cmd` behaves correctly with no export and fails honestly with a wrong export — see each AC's own ENV row below. NEVER hardcode a target with no override, and NEVER read a target from a file this task does not itself write in the SAME test run (no cross-test evidence-file dependency — the `ac1.deployVersionId` pattern in `edge-007-cutover.test.mjs:475-481` that made AC-4 non-standalone is exactly what this task must not reproduce).

- `gate06-secrets-state.test.mjs` and `gate06-rollback-and-deployments.test.mjs` MUST use `wrangler secret list` / `wrangler deployments list` ONLY — both are read-only control-plane verbs; never `secret put`, never `deploy`.

- `gate06-corpus-baseline.test.mjs` MUST re-run `capture-circulating-baseline.sh` fresh inside its own test body (never read a stale file from a previous run) — this makes the test standalone and matches gate step 17's own literal instruction ("Run `bash packages/web/scripts/capture-circulating-baseline.sh`").

- `gate06-worker-attribution.test.mjs` MUST self-heal when `zone-baseline.json` is absent by invoking the same baseline-capture logic inline BEFORE asserting anything about the gate token — never fail with "file missing," and never require gate06-corpus-baseline.test.mjs to have run first in the SAME process.

- NEVER treat `NO_FIGURE_BEARING_SHARED_DOCUMENT` (M=0) as a test failure anywhere in this task. `gate06-corpus-baseline.test.mjs` records M honestly; `gate06-worker-attribution.test.mjs` asserts figure-count IDENTITY with whatever M currently is (0==0 today), never `>= 1` unconditionally (GATE06-AMENDMENT.md D2).

- NEVER print a CF Access secret value, an MCP key, or an API token to stdout, a log, or an evidence artifact.

## SPECIFICATION

**Objective.** Gate steps 16, 17, 18, 19, 20, 21, 22, 23 (hostname half), and 27 are each backed by a
locked flow whose `run_cmd` cannot, under any `-t` selector or file-content drift, issue a mutating
Cloudflare call.

**Success state.** Every AC's VERIFY command exits 0; `run_flow.py --step N --expect green` for each of
N in {16,17,18,19,20,21,22,23,27} reports `PASS` with a fresh artifact; the TC-ZERO grep returns `0` on
every new file.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — PRIMARY — gate step 16

GIVEN the live wrangler session WHEN `npx wrangler whoami` is run (read-only) THEN the account id
matches `GATE06_EXPECTED_ACCOUNT_ID` (env, default `d5110b1895ee190e145c0c8756f49879`) and the scope
list shows `workers (write)`, `workers_scripts (write)`, `workers_routes (write)`.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `EDGE-PROD/cloudflare-account-is-pinned`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-account-scope.test.mjs`
- **TEST_FUNCTION:** `EDGE-PROD/cloudflare-account-is-pinned`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** live wrangler session against the real Cloudflare account
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-account-scope.test.mjs -t "EDGE-PROD/cloudflare-account-is-pinned"`
- **GATE STEPS:** 16
- **ENV (production default):** none required for GREEN. `CLOUDFLARE_API_TOKEN=<deliberately-invalid>` for RED (see D5).

### AC-2 — gate step 17

GIVEN the production corpus behind the tunnel WHEN `capture-circulating-baseline.sh` is spawned FRESH
from inside this test THEN it writes `zone-baseline.json` and reports the real `N`/`M`/gate-token; `M`
may legitimately be `0` (`NO_FIGURE_BEARING_SHARED_DOCUMENT`, recorded, never failed on).

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `EDGE-PROD/production-corpus-baseline-is-recorded`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-corpus-baseline.test.mjs`
- **TEST_FUNCTION:** `EDGE-PROD/production-corpus-baseline-is-recorded`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** production tunnel origin at https://origin-docs.holocrnlib.com
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-corpus-baseline.test.mjs -t "EDGE-PROD/production-corpus-baseline-is-recorded"`
- **GATE STEPS:** 17
- **ENV (production default):** none required for GREEN. `HOLO_KEY_MCP=<deliberately-invalid>` for RED.

### AC-3 — gate step 18

GIVEN the CF Access service-token pair (`CF_ACCESS_CLIENT_ID`/`CF_ACCESS_CLIENT_SECRET`, read from
`process.env`, never printed) WHEN a credentialed and an anonymous request are issued to
`GATE06_ACCESS_PROBE_URL` (env, default `https://origin-docs.holocrnlib.com/article/share-e2e-figures`)
THEN the credentialed request returns 404 and the anonymous control returns 403.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `EDGE-PROD/access-policy-accepts-the-service-token`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-access-policy.test.mjs`
- **TEST_FUNCTION:** `EDGE-PROD/access-policy-accepts-the-service-token`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** Access-protected production tunnel origin
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-access-policy.test.mjs -t "EDGE-PROD/access-policy-accepts-the-service-token"`
- **GATE STEPS:** 18
- **ENV (production default):** none required for GREEN. `CF_ACCESS_CLIENT_SECRET=<deliberately-wrong-but-nonempty>` for RED.

### AC-4 — gate step 19

GIVEN holocron-web's origin-access secrets were attached once (EDGE-006, historical) WHEN
`wrangler secret list --name GATE06_WORKER_NAME` (env, default `holocron-web`) is run THEN both
`CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET` are still present.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `EDGE-PROD/secrets-are-attached`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs`
- **TEST_FUNCTION:** `EDGE-PROD/secrets-are-attached`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real Cloudflare Workers control plane, read-only `wrangler secret list`
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs -t "EDGE-PROD/secrets-are-attached"`
- **GATE STEPS:** 19
- **ENV (production default):** `GATE06_WORKER_NAME` default `holocron-web`. RED: `GATE06_WORKER_NAME=holocron-web-does-not-exist`.

### AC-5 — gate step 22 (THE SPRINT GATE)

GIVEN the cutover landed WHEN `GATE06_GATE_URL_BASE` (env, default `https://docs.holocrnlib.com`) is
fetched at `/d/<gateToken>` (self-healing the baseline if absent) THEN the response is 200, carries
`x-holocron-cache`, the recorded title, and a figure count IDENTICAL to the baseline's own recorded
count for that token (D2: today 0==0, honestly).

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-worker-attribution.test.mjs`
- **TEST_FUNCTION:** `EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname`
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** the live production hostname docs.holocrnlib.com, served by holocron-web
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-worker-attribution.test.mjs -t "EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname"`
- **GATE STEPS:** 22
- **ENV (production default):** `GATE06_GATE_URL_BASE` default `https://docs.holocrnlib.com`. RED: `GATE06_GATE_URL_BASE=https://origin-docs.holocrnlib.com` (a real host, Access-protected, wrong route shape — real 403/404, not the expected 200+x-holocron-cache).

### AC-6 — gate steps 20, 23 (hostname half)

GIVEN `workers_dev:false` is permanent post-cutover WHEN `GATE06_PREVIEW_URL` (env, default
`https://holocron-web.justin-d51.workers.dev`) is fetched at `/d/<gateToken>` THEN the result is a
connection failure or `404` — NEVER `200`.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `EDGE-PROD/preview-address-answers-nothing-publicly`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-preview-and-hostname-state.test.mjs`
- **TEST_FUNCTION:** `EDGE-PROD/preview-address-answers-nothing-publicly`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the *.workers.dev preview address, real Cloudflare edge
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-preview-and-hostname-state.test.mjs -t "EDGE-PROD/preview-address-answers-nothing-publicly"`
- **GATE STEPS:** 20, 23
- **ENV (production default):** `GATE06_PREVIEW_URL` default `https://holocron-web.justin-d51.workers.dev`. RED: `GATE06_PREVIEW_URL=https://docs.holocrnlib.com` (a real, currently-live host — the assertion "connection failure or 404" fails on a real 200).

### AC-7 — gate steps 21, 27 (rollback config half)

GIVEN this and every other task never edits `packages/docs-reader/wrangler.jsonc` WHEN
`GATE06_INCUMBENT_CONFIG_PATH` (env, default `packages/docs-reader/wrangler.jsonc`) is grepped for
`"pattern": "docs.holocrnlib.com"` THEN the count is exactly `1`.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `EDGE-PROD/rollback-lever-is-armed`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs`
- **TEST_FUNCTION:** `EDGE-PROD/rollback-lever-is-armed`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the repository's own config file (read-only)
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs -t "EDGE-PROD/rollback-lever-is-armed"`
- **GATE STEPS:** 21, 27
- **ENV (production default):** `GATE06_INCUMBENT_CONFIG_PATH` default `packages/docs-reader/wrangler.jsonc`. RED: `GATE06_INCUMBENT_CONFIG_PATH=packages/web/wrangler.jsonc` (a real, existing, different file — the pattern count is really `0`; never a hand-edited copy of the real config).

### AC-8 — gate steps 21, 27 (deployment-history half)

GIVEN both Workers' deployment histories WHEN `wrangler deployments list --name GATE06_WORKER_NAME`
(default `holocron-web`) and `--name GATE06_INCUMBENT_WORKER_NAME` (default `holocron-docs-reader`)
are run (read-only, both self-contained — NEVER reading a version id from another test's evidence
file) THEN `holocron-web` reports at least one version and `holocron-docs-reader` reports at least one
version with a `Created:` date predating this sprint (`2026-08-`).

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `EDGE-PROD/deployment-histories-are-intact`
- **TEST_FILE:** `packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs`
- **TEST_FUNCTION:** `EDGE-PROD/deployment-histories-are-intact`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real Cloudflare deployments-list API (read-only)
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs -t "EDGE-PROD/deployment-histories-are-intact"`
- **GATE STEPS:** 21, 27
- **ENV (production default):** `GATE06_WORKER_NAME` default `holocron-web`. RED: `GATE06_WORKER_NAME=holocron-web-does-not-exist` (deployments list reports empty/error — real absence).

### AC-9 — gate step 25

GIVEN MCP-005's `--fetch-live` throwaway-mint driver has no artifact of its own and its test title
collides in spirit (not id) with other flows WHEN it is renamed to a namespaced id and given one
evidence write THEN `run_flow.py` can select and grade it as its own locked flow.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked`
- **TEST_FILE:** `packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs`
- **TEST_FUNCTION:** `MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked`
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** the real production platform over the real MCP wire, the real hostname
- **SURFACE_POLICY:** `.spec/e2e-policy/production-infra-surface.json`
- **VERIFY:** `PLATFORM_IT=1 VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t "MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked"`
- **GATE STEPS:** 25
- **ENV (production default):** `CF_ACCESS_CLIENT_ID`/`CF_ACCESS_CLIENT_SECRET` from `.env`, always required for GREEN. RED: export `CF_ACCESS_CLIENT_SECRET=<deliberately-wrong-but-nonempty>` in the calling shell before running the IDENTICAL `run_cmd` — Bun's `.env` loader never overrides an already-exported `process.env` value, so the wrong value reaches the subprocess, the production Access policy really 403s, and AC-9's own assertions (`run.status===0`, the `-> 200` / `x-holocron-cache: ` / `PASS` stdout patterns) fail for the real policy-rejection reason — the same mechanism the file's own already-shipped `MCP-005 TC-9` test exercises, applied here under THIS flow's exact `run_cmd` so `cmd_sha` never changes between RED and GREEN.

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify |
|----|---------|-------------------|--------|
| TC-ZERO | AC-1..AC-8 | Every new file contains zero mutating Cloudflare verbs, including a tokenized `spawn(..., ["...", "deploy"])` array (which a plain `"wrangler deploy"` substring grep would miss — confirmed against `edge-007-cutover.test.mjs:204`'s own tokenized deploy call during this task's own design). | `grep -icE "wrangler +(secret +put\|login\|logout)\|deployPreview\(\|[\"']deploy[\"']\|[\"']deploy:preview[\"']" <file>` → `0` for each of the 7 new files |
| TC-1..TC-8 | AC-1..AC-8 | Each AC's own VERIFY exits 0. | (per AC) |
| TC-9 | AC-9 | The rename is title-only; `git diff` on `mcp-005-share-link-drivers.test.mjs` touches the AC-7 title line and adds one evidence-write block, nothing else. | `git diff --stat packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs` |
| TC-10 | AC-1..AC-9 | Governed surface/coldboot pass on every file. | `e2e_surface_check.py --test <file> --policy .spec/e2e-policy/production-infra-surface.json --governed` |

## READING LIST

- `packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs` (esp. lines 52-100, 402-510) — READ-ONLY reference for the `evidence()`/`spawn()` helper pattern and for WHY `deployPreview()` and the `>= 1` figure assertion make AC-5 unusable as a locked flow; never imported or invoked.
- `packages/web/e2e/sprint-06/edge-007-cutover.test.mjs` (esp. lines 408-513) — same, for the rollback/deployments pattern and the `ac1.deployVersionId` cross-test dependency this task must not reproduce.
- `packages/web/package.json:12-13` — `deploy` and `deploy:preview` are byte-identical; there is no separate preview Worker.
- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/GATE06-AMENDMENT.md` — D1 (production coverage), D2 (figures), D5 (RED methods) this task implements.

## DESIGN

**Pattern.** One dedicated file per gate-step concern (except AC-7/AC-8, which share
`gate06-rollback-and-deployments.test.mjs` since both are read-only checks over the SAME
"is the rollback lever still armed" question). Every file: `EDGE_IT`-gated (`itEdge`, mirroring
EDGE-006/007's own convention), reads its target from `process.env.GATE06_*` with a real production
default, asserts, writes ONE evidence JSON, never mutates anything Cloudflare-side.

**Anti-pattern.** Re-running a provisioning or deploy command "to be safe" on every gate replay. Every
fact these files check was already established once, durably, by EDGE-006/EDGE-007's own reviewed
work; a locked flow's job is to CONFIRM it, not redo it.

## AGENT INSTRUCTIONS (TDD flow per AC)

For each new file: write the failing assertion FIRST (the file does not exist, so `run_flow.py`
reports "nothing selected" — that IS the RED for cycle 1 of each AC's own file-creation). Capture the
RED log under `.tmp/sprint-06-.../e2e-evidence/`. Implement the minimum read-only check. Then, with the
file green, capture the SECOND, PRODUCT-LEVEL RED per AC's own ENV row above (export the wrong value,
run the identical `run_cmd`, confirm it fails on the named assertion, unset the export). Both REDs are
legitimate; the second is what proves the check discriminates a real state, not just "file exists."

## VERIFICATION GATES

- Each AC's own VERIFY command, above, exits 0.
- TC-ZERO's grep returns `0` for all seven new files.
- `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures --step 16 --expect green` (repeat for 17,18,19,20,21,22,23,25,27) reports `PASS`.

## REVIEW CRITERIA

- Run TC-ZERO's grep personally against every new file before approving. Do not trust a green run alone.
- Confirm every target is env-overridable with a production default — grep for a bare hardcoded URL/name with no `process.env` read is a REJECT.
- Confirm no test reads an evidence file another test in this task (or in EDGE-006/EDGE-007) wrote in a PRIOR invocation.
- Confirm the MCP-005 rename touches only the title string and adds only the evidence write.

## DEPENDENCIES

- **Depends on:** EDGE-006, EDGE-007, MCP-005 (all landed; read-only reference only)
- **Blocks:** the sprint's human testing gate reporting an honest, mutation-safe pass for steps 16-23, 25, 27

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
      "id": "AC-1", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN the live wrangler session WHEN wrangler whoami is run (read-only) THEN the account id matches the pinned default and the scope list shows write on workers/workers_scripts/workers_routes.",
      "flow_ref": "EDGE-PROD/cloudflare-account-is-pinned",
      "test_file": "packages/web/e2e/sprint-06/gate06-account-scope.test.mjs",
      "test_function": "EDGE-PROD/cloudflare-account-is-pinned",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-account-scope.test.mjs -t \"EDGE-PROD/cloudflare-account-is-pinned\"",
      "test_tier": "integration", "verification_service": "live wrangler session against the real Cloudflare account",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json", "unit_test_justified": null,
      "scenario": {"id": "EDGE-PROD/cloudflare-account-is-pinned", "primary": true, "test_tier": "integration"}, "maps_to_ac": null
    },
    {
      "id": "AC-2", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN the production corpus WHEN capture-circulating-baseline.sh is spawned fresh THEN it writes zone-baseline.json and reports the real N/M/gate-token, M=0 recorded honestly.",
      "flow_ref": "EDGE-PROD/production-corpus-baseline-is-recorded",
      "test_file": "packages/web/e2e/sprint-06/gate06-corpus-baseline.test.mjs",
      "test_function": "EDGE-PROD/production-corpus-baseline-is-recorded",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-corpus-baseline.test.mjs -t \"EDGE-PROD/production-corpus-baseline-is-recorded\"",
      "test_tier": "integration", "verification_service": "production tunnel origin at https://origin-docs.holocrnlib.com",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json", "unit_test_justified": null,
      "scenario": {"id": "EDGE-PROD/production-corpus-baseline-is-recorded", "primary": true, "test_tier": "integration"}, "maps_to_ac": null
    },
    {
      "id": "AC-3", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN the CF Access pair WHEN a credentialed and anonymous request hit the access probe URL THEN 404 vs 403.",
      "flow_ref": "EDGE-PROD/access-policy-accepts-the-service-token",
      "test_file": "packages/web/e2e/sprint-06/gate06-access-policy.test.mjs",
      "test_function": "EDGE-PROD/access-policy-accepts-the-service-token",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-access-policy.test.mjs -t \"EDGE-PROD/access-policy-accepts-the-service-token\"",
      "test_tier": "integration", "verification_service": "Access-protected production tunnel origin",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json", "unit_test_justified": null,
      "scenario": {"id": "EDGE-PROD/access-policy-accepts-the-service-token", "primary": true, "test_tier": "integration"}, "maps_to_ac": null
    },
    {
      "id": "AC-4", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN holocron-web's secrets were attached once WHEN wrangler secret list is run THEN both names are still present.",
      "flow_ref": "EDGE-PROD/secrets-are-attached",
      "test_file": "packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs",
      "test_function": "EDGE-PROD/secrets-are-attached",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-secrets-state.test.mjs -t \"EDGE-PROD/secrets-are-attached\"",
      "test_tier": "integration", "verification_service": "real Cloudflare Workers control plane, read-only wrangler secret list",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json", "unit_test_justified": null,
      "scenario": {"id": "EDGE-PROD/secrets-are-attached", "primary": true, "test_tier": "integration"}, "maps_to_ac": null
    },
    {
      "id": "AC-5", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN the cutover landed WHEN the gate URL base is fetched at /d/<gateToken> THEN 200, x-holocron-cache, title, and figure-count identity with the baseline.",
      "flow_ref": "EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname",
      "test_file": "packages/web/e2e/sprint-06/gate06-worker-attribution.test.mjs",
      "test_function": "EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-worker-attribution.test.mjs -t \"EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname\"",
      "test_tier": "e2e", "verification_service": "the live production hostname docs.holocrnlib.com, served by holocron-web",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json", "unit_test_justified": null,
      "scenario": {"id": "EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname", "primary": true, "test_tier": "e2e"}, "maps_to_ac": null
    },
    {
      "id": "AC-6", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN workers_dev:false is permanent WHEN the preview URL is fetched THEN connection failure or 404, never 200.",
      "flow_ref": "EDGE-PROD/preview-address-answers-nothing-publicly",
      "test_file": "packages/web/e2e/sprint-06/gate06-preview-and-hostname-state.test.mjs",
      "test_function": "EDGE-PROD/preview-address-answers-nothing-publicly",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-preview-and-hostname-state.test.mjs -t \"EDGE-PROD/preview-address-answers-nothing-publicly\"",
      "test_tier": "integration", "verification_service": "the *.workers.dev preview address, real Cloudflare edge",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json", "unit_test_justified": null,
      "scenario": {"id": "EDGE-PROD/preview-address-answers-nothing-publicly", "primary": true, "test_tier": "integration"}, "maps_to_ac": null
    },
    {
      "id": "AC-7", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN the incumbent config is never edited WHEN grepped for its routes pattern THEN count is exactly 1.",
      "flow_ref": "EDGE-PROD/rollback-lever-is-armed",
      "test_file": "packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs",
      "test_function": "EDGE-PROD/rollback-lever-is-armed",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs -t \"EDGE-PROD/rollback-lever-is-armed\"",
      "test_tier": "integration", "verification_service": "the repository's own config file (read-only)",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json", "unit_test_justified": null,
      "scenario": {"id": "EDGE-PROD/rollback-lever-is-armed", "primary": true, "test_tier": "integration"}, "maps_to_ac": null
    },
    {
      "id": "AC-8", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN both Workers' histories WHEN wrangler deployments list is run for both, standalone THEN each reports at least one version, the incumbent's predating this sprint.",
      "flow_ref": "EDGE-PROD/deployment-histories-are-intact",
      "test_file": "packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs",
      "test_function": "EDGE-PROD/deployment-histories-are-intact",
      "verify": "CLOUDFLARE_EDGE_IT=1 bun test packages/web/e2e/sprint-06/gate06-rollback-and-deployments.test.mjs -t \"EDGE-PROD/deployment-histories-are-intact\"",
      "test_tier": "integration", "verification_service": "real Cloudflare deployments-list API (read-only)",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json", "unit_test_justified": null,
      "scenario": {"id": "EDGE-PROD/deployment-histories-are-intact", "primary": true, "test_tier": "integration"}, "maps_to_ac": null
    },
    {
      "id": "AC-9", "type": "acceptance_criterion", "primary": true,
      "description": "GIVEN MCP-005's --fetch-live driver has no artifact and a non-namespaced title WHEN it is renamed and given one evidence write THEN run_flow.py can select and grade it.",
      "flow_ref": "MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked",
      "test_file": "packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs",
      "test_function": "MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked",
      "verify": "PLATFORM_IT=1 VERIFY_ORIGIN_URL=https://origin-docs.holocrnlib.com bun test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs -t \"MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked\"",
      "test_tier": "e2e", "verification_service": "the real production platform over the real MCP wire, the real hostname docs.holocrnlib.com",
      "surface_policy": ".spec/e2e-policy/production-infra-surface.json", "unit_test_justified": null,
      "scenario": {"id": "MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked", "primary": true, "test_tier": "e2e"}, "maps_to_ac": null
    }
  ]
}
-->
