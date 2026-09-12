# GATE06-AMENDMENT — repairing sprint-06's human testing gate

**Date:** 2026-09-12 · **Sprint:** sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures
**Author:** GATE06-AMEND (planner) · **Cycle 2** (cycle 1 = commit `e5c825a05877ff49557c921b7a80c64225f04213`,
rejected by orchestrator review — see "Cycle 1 → Cycle 2" below).

**Trigger:** GATE-RESULTS.md's CORRECTION (2026-09-12) — the gate's own diagnosis of *why* the first
full run failed 27/27 was itself wrong in two places, and even a green run would never have proven the
production steps. This document is the planning-time repair: amended gate text, a fully re-locked
`human-flows.json`, and two new task files. It does not itself make anything green — FIX-GATE06-1
(declared-artifact paths) and FIX-GATE06-2 (journey artifact + self-restore) are separate, parallel
spec fixes; FIX-GATE06-3/FIX-GATE06-4 (this document's own new tasks) still need to be implemented
before the flows they define can actually PASS.

## Cycle 1 → Cycle 2: what changed and why

The orchestrator reviewed commit `e5c825a` against the code and rejected it for five reasons. Each is
fixed below; nothing from cycle 1 that was RIGHT (D2, D3, the step-25 throwaway exception, the three
original flows' store-path red_proofs, never replaying a one-time mutation) was touched.

1. **A locked flow could redeploy production.** `holocron-web` carries the live `docs.holocrnlib.com`
   route. `packages/web/package.json` defines `deploy:preview` as `vinext build && wrangler deploy` —
   byte-identical to `deploy`; there is no separate preview Worker anymore. Cycle 1's `EDGE-006 AC-5`
   binding reused `edge-006-provisioning.test.mjs` verbatim, and that file's AC-5 code
   (`edge-006-provisioning.test.mjs:435-445`) calls `deployPreview()` — a real production redeploy —
   whenever its upstream evidence file is absent (a fresh clone, a cleaned `.tmp/`). Even when the
   evidence file exists, AC-5's own `expect(imgCount).toBeGreaterThanOrEqual(1)` (line 509) fails today
   regardless, against the recorded `NO_FIGURE_BEARING_SHARED_DOCUMENT` corpus fact. **Fix:** cycle 2
   binds gate steps 16-23 and 27 ONLY to SEVEN brand-new, dedicated files (FIX-GATE06-3) that are
   grepped, mechanically, to contain zero mutating Cloudflare verbs anywhere — not just outside the
   bound `-t` selector. `EDGE-006 AC-5`'s binding is DROPPED entirely (its whole premise — a preview
   address distinct from the live hostname — is now false); the fact it tried to prove (the preview
   chain works) is superseded by `EDGE-PROD/preview-address-answers-nothing-publicly`, which proves the
   opposite, now-permanent fact instead. `edge-007-cutover.test.mjs:496`'s `ac1.deployVersionId`
   cross-test read is likewise never reproduced — the new `EDGE-PROD/deployment-histories-are-intact`
   flow lists both Workers' histories directly and asserts "at least one version," standalone.

2. **RED methods that mutate production or shared global state are banned.** Cycle 1 proposed
   `wrangler login`/`logout` (changes global credentials other sessions use) and "flip `workers_dev`
   plus `deploy:preview`" (a production redeploy, now literally identical to `deploy`) as RED
   techniques. **Fix:** every new flow's target (hostname, worker name, config path, preview URL) is
   read from `process.env.GATE06_*` with a real production default. The locked `run_cmd` string never
   changes (so `cmd_sha` never changes between RED and GREEN); RED is captured by exporting a wrong
   value in the CALLING shell before running the identical command, then unsetting it. See the D5 table
   below for the exact override per flow.

3. **The EDGE-008 and READ06-CANON REDs were not runnable today.** A pre-cutover capture cannot match a
   `cmd_sha` computed today, and the incumbent no longer serves the hostname at all. **Fix:**
   `token-matrix-live.spec.ts` gains one env-driven base-URL override
   (`GATE06_LIVE_ORIGIN`, default `https://docs.holocrnlib.com`, zero assertion change); RED for both
   EDGE-008 flows and for the new canonical spec points the SAME `run_cmd` at
   `https://origin-docs.holocrnlib.com` (a real, Access-protected host) via that same env var, exported
   in the shell. The MCP-005 RED ("`VERIFY_ORIGIN_URL` unset → preflight halt") was a missing
   precondition, not a product failure; it is replaced with exporting a deliberately-wrong
   `CF_ACCESS_CLIENT_SECRET` so the flow's OWN discriminating assertions (`run.status===0`, the
   `-> 200`/`x-holocron-cache: `/`PASS` stdout patterns) fail on a real policy rejection — the same
   mechanism the file's own already-shipped `MCP-005 TC-9` test exercises, applied here under this
   flow's exact `run_cmd`.

4. **Flow ids with spaces put whitespace into `red_proof` paths**, which a landing checker rule now
   rejects (must contain no whitespace, must contain `/`, must end in `.red`/`.red.log`). **Fix:** every
   new flow is renamed to a whitespace-free, slash-style id in this project's existing convention
   (`EDGE-PROD/cloudflare-account-is-pinned`, `MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked`,
   etc.). Verified: `python3 -c "..."` over the final `human-flows.json` confirms zero whitespace, `/`
   present, and `.red` suffix on all 15 `red_proof` paths (see "Checker output" below).

5. **No accepted checker gaps.** Cycle 1's 7 `BROAD_PROOF_COMMAND` findings existed because
   FIX-GATE06-3's ACs pointed at files it did not own (EDGE-006's/EDGE-007's already-shipped files). Now
   that every AC points at a file FIX-GATE06-3/FIX-GATE06-4 itself declares in `WRITE-ALLOWED`, this
   class of finding is gone by construction, not waived. **`flow_coverage_check.py --task-plan` now
   reports `ok: true` with ZERO findings** — see the verbatim output below.

## Decisions carried unchanged from cycle 1

### D2 — figures clause

The gate sentence, and gate steps 17 and 22, are amended: the figures requirement applies only when
the chosen pre-rewrite token's document carries figures. Production today carries 28 circulating tokens
and 0 figure-bearing documents (`NO_FIGURE_BEARING_SHARED_DOCUMENT`, EDGE-006's independently
re-verified baseline). The figure-RENDERING PATH is proven, unconditionally, on the seeded legacy
fixture at gate step 3. PRODUCTION IDENTITY on a real pre-rewrite token is proven at gate step 22 (now
`EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname`) by HTTP 200, the recorded TITLE, the
`x-holocron-cache` attribution header, and figure-count IDENTITY with step 17's own recorded count —
today `0 == 0`, honestly. `NO_FIGURE_BEARING_SHARED_DOCUMENT` is recorded as an OBSERVED CORPUS FACT,
never silently bypassed and never substituted with a seeded fixture.

### D3 — runner prep

Gate steps 1-2 export `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod` and
`ORIGIN_BASE_URL=http://127.0.0.1:4111` explicitly, repairing GATE-RESULTS.md's CORRECTION cause B (the
ambient shell profile's `DATABASE_URL` broke the journey's in-spec restore).

### D4 — red_proof fields

Every locked flow's `red_proof` points at a real `run_flow.py --expect red` capture path
(`.tmp/<sprint-id>/e2e-evidence/<flow-id>.red`), never prose.

## D1 — production coverage (cycle 2 architecture)

Gate steps 16-27 are proven against the real production zone by locked flows whose `run_cmd` exercises
production, is read-only, and is replayable — with exactly one designed exception (step 25's
purpose-made throwaway, created and revoked on both exit paths every time it plays).

| Gate step(s) | Locked flow | File (new unless noted) |
|---|---|---|
| 16 | `EDGE-PROD/cloudflare-account-is-pinned` | `gate06-account-scope.test.mjs` |
| 17 | `EDGE-PROD/production-corpus-baseline-is-recorded` | `gate06-corpus-baseline.test.mjs` |
| 18 | `EDGE-PROD/access-policy-accepts-the-service-token` | `gate06-access-policy.test.mjs` |
| 19 | `EDGE-PROD/secrets-are-attached` | `gate06-secrets-state.test.mjs` |
| 20, 23 | `EDGE-PROD/preview-address-answers-nothing-publicly` | `gate06-preview-and-hostname-state.test.mjs` |
| 21, 27 | `EDGE-PROD/rollback-lever-is-armed` | `gate06-rollback-and-deployments.test.mjs` |
| 21, 27 | `EDGE-PROD/deployment-histories-are-intact` | `gate06-rollback-and-deployments.test.mjs` |
| 22 (THE SPRINT GATE) | `EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname` | `gate06-worker-attribution.test.mjs` |
| 23 | `READ06-CANON/canonical-string-is-stable-on-the-live-zone` | `canonical-origin-live.spec.ts` (new) |
| 24, 26 | `EDGE-008/the-two-outcome-contract-holds-on-the-live-zone` | `token-matrix-live.spec.ts` (renamed test) |
| 24, 26 | `EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception` | `token-matrix-live.spec.ts` (adopted, unmodified) |
| 25 | `MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked` | `mcp-005-share-link-drivers.test.mjs` (renamed test + 1 evidence write) |

**Why seven brand-new files instead of reusing EDGE-006/EDGE-007's own tests.** `edge-006-provisioning.test.mjs`
and `edge-007-cutover.test.mjs` are EDGE-006's and EDGE-007's own historical, one-time provisioning/cutover
record — they legitimately contain mutating verbs (that IS their job). A locked flow selects a test by
`-t <substring>`; nothing in `human-flows.json`, `run_flow.py`, or a future edit to that file prevents a
DIFFERENT selector, an empty `-t`, or a config regression from running the WHOLE file, including its
mutating tests. The only static guarantee against that is a file that contains no mutating verb at all —
verified once, by grep, in review, and re-verifiable forever after. Diagnostic grep proving cycle 1's
files actually contain what the review said:

```
$ grep -inE "wrangler +(deploy|secret +put|login|logout)|deployPreview\(" \
    packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs \
    packages/web/e2e/sprint-06/edge-007-cutover.test.mjs
edge-006-provisioning.test.mjs:69:function deployPreview() {
edge-006-provisioning.test.mjs:317:      const create = deployPreview();
edge-006-provisioning.test.mjs:367:      const redeploy = deployPreview();
edge-006-provisioning.test.mjs:439:        const fresh = deployPreview();
```

(edge-007-cutover.test.mjs's own mutating verb, `pnpm --filter @holocron/web run deploy`, is spawned
via a tokenized args array — `spawn("pnpm", ["--filter", "@holocron/web", "run", "deploy"])` at
`edge-007-cutover.test.mjs:204` — rather than a single grep-matchable string, plus the rollback
counterpart `INCUMBENT_ROLLBACK = "pnpm --filter holocron-docs-reader run deploy"` at line 89 — both
confirmed by direct reading and equally excluded from every cycle-2 binding.)

**TC-ZERO is the mandatory, standing verification gate for every one of the seven new files** (specified
in FIX-GATE06-3's own TEST CRITERIA table): `grep -icE "wrangler +(secret +put|login|logout)|deployPreview\(|[\"']deploy[\"']|[\"']deploy:preview[\"']" <file>`
must return `0`. The `["']deploy["']` clause exists because a plain `wrangler deploy` substring match
would MISS `edge-007-cutover.test.mjs:204`'s own real deploy call, which is spawned via a tokenized
args array (`spawn("pnpm", ["--filter", "@holocron/web", "run", "deploy"])`) rather than a single
grep-matchable string — confirmed by testing both patterns against that exact file during this
amendment's own design. This cannot be run yet against the seven files themselves — they do not exist until
FIX-GATE06-3 is implemented — so this document cannot paste a "0" result for files that are not yet
code. What it CAN and does verify is (a) the diagnostic grep above, proving why the OLD binding was
unsafe, and (b) that FIX-GATE06-3's own task file makes TC-ZERO a P0, reviewer-run, non-optional gate
before any of these flows may be marked complete.

## D5 — honest RED per flow (cycle 2: every method is production-safe and runnable today)

Every RED below uses the SAME pattern: the locked flow's `run_cmd` never changes; a
`process.env.GATE06_*` (or existing) variable is exported to a deliberately wrong, but real and
non-destructive, value in the CALLING shell before `run_flow.py --flow <id> --expect red` is invoked,
then unset immediately after the RED store is captured.

| Flow | RED method |
|---|---|
| `EDGE-PROD/cloudflare-account-is-pinned` | Export `CLOUDFLARE_API_TOKEN=deliberately-invalid-token` in the shell. `wrangler whoami` cannot authenticate; the account-id/scope assertions fail on a real auth rejection. Nothing global changes — the override is scoped to this one subprocess's environment. |
| `EDGE-PROD/production-corpus-baseline-is-recorded` | Export `HOLO_KEY_MCP=deliberately-invalid-key`. The MCP call 401s before any document is read; the "`zone-baseline.json` written" assertion fails for a real auth reason. |
| `EDGE-PROD/access-policy-accepts-the-service-token` | Export `CF_ACCESS_CLIENT_SECRET=deliberately-wrong-but-nonempty`. The credentialed request now also returns 403 (identical to anonymous), failing the 404-vs-403 split for a real policy rejection. |
| `EDGE-PROD/secrets-are-attached` | Export `GATE06_WORKER_NAME=holocron-web-does-not-exist`. `wrangler secret list` returns "Worker not found," failing the both-names-present assertion for a real absence. |
| `EDGE-PROD/worker-attribution-and-identity-on-the-live-hostname` | Export `GATE06_GATE_URL_BASE=https://origin-docs.holocrnlib.com`. A real, Access-protected host with a different route shape; the 200+`x-holocron-cache` assertion fails on a real 403/404. |
| `EDGE-PROD/preview-address-answers-nothing-publicly` | Export `GATE06_PREVIEW_URL=https://docs.holocrnlib.com`. A real, currently-live host; the connection-failure-or-404 assertion fails on a real 200. |
| `EDGE-PROD/rollback-lever-is-armed` | Export `GATE06_INCUMBENT_CONFIG_PATH=packages/web/wrangler.jsonc`. A real, existing, DIFFERENT file — the routes-pattern count is really `0`. Never a hand-edited copy of the real incumbent config. |
| `EDGE-PROD/deployment-histories-are-intact` | Export `GATE06_WORKER_NAME=holocron-web-does-not-exist`. The deployments list for that name reports empty/error, failing the "at least one version" assertion for a real absence. |
| `MCP-005/a-throwaway-minted-after-the-cutover-resolves-and-is-revoked` | Export `CF_ACCESS_CLIENT_SECRET=deliberately-wrong-but-nonempty` (Bun's `.env` loader never overrides an already-exported `process.env` value, so the wrong value reaches the subprocess). The production Access policy really 403s; the flow's own `run.status===0` / `-> 200` / `x-holocron-cache: ` / `PASS` assertions fail for a real policy-rejection reason — the same mechanism the file's own already-shipped `MCP-005 TC-9` exercises, applied under THIS flow's identical `run_cmd`. |
| `EDGE-008/the-two-outcome-contract-holds-on-the-live-zone` | Export `GATE06_LIVE_ORIGIN=https://origin-docs.holocrnlib.com`. The valid-public case's 200/title assertion fails against the real 403/wrong-shape response from the Access-protected origin. |
| `EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception` | Same technique — export `GATE06_LIVE_ORIGIN=https://origin-docs.holocrnlib.com`. The hostile-path sweep's expected 200/404 text/html shapes fail against the real 403. |
| `READ06-CANON/canonical-string-is-stable-on-the-live-zone` | Export `GATE06_LIVE_ORIGIN=https://holocron-web.justin-d51.workers.dev` (the real, permanently-404 preview address). Every request 404s, so no canonical element exists at all — the "canonical element present and stable" assertion fails on a real absence, not a reflection. |

**Never accepted as RED for any of the above:** a down server, an unset `CLOUDFLARE_EDGE_IT`/
`PLATFORM_IT` flag (a SKIP, not a failure, in `run_flow.py`'s own vocabulary), a missing test file, a
hand-edited copy of a committed file, or a technique that mutates global credentials
(`wrangler login`/`logout`) or Cloudflare infrastructure (`wrangler deploy`, `deploy:preview`,
`secret put`).

## Checker output (verbatim, cycle 2, final)

`flow_coverage_check.py --task-plan`'s consolidating JSON (`expanded_tasks[]`/`journey_proofs[]`/
`blocked_flows[]`) is a planning-time-only artifact `kb-sprint-tasks-plan` builds in memory and never
commits (confirmed: no `task-plan.json` exists anywhere under this worktree). This amendment
reconstructs the equivalent structure mechanically from all 13 task files' own committed
`REQUIREMENT-CONTRACT v1` blocks plus each file's `**Type:**` header and `**WRITE-ALLOWED:**` section,
to get a real run rather than a guess.

```
$ python3 ~/Projects/brain/tools/flow-coverage/flow_coverage_check.py --task-plan <reconstructed> \
    --human-flows human-flows.json --project-root . --lane-root packages/web/e2e --json
{
  "ok": true,
  "mode": "task-plan",
  "findings": [],
  "stats": {
    "task_flows": 14, "owned_task_flows": 14,
    "journey_flows": 1, "owned_journey_flows": 1,
    "blocked_flows": 0
  }
}
```

**Zero findings of any code** — no `FLOW_PROOF_UNOWNED`, `FLOW_PROOF_AMBIGUOUS`, `RED_PROOF_NOT_CAPTURE`,
`SURFACE_POLICY_VACUOUS`, `COLDBOOT_POLICY_VACUOUS`, `TEST_PATH_OUTSIDE_SPRINT_LANE`,
`BROAD_PROOF_COMMAND`, `GATE_STEP_UNBOUND`, or `GATE_STEP_UNKNOWN`. No accepted or waived findings
remain. `--lane-root packages/web/e2e` matches this project's real Playwright/bun e2e-spec convention
(`packages/web/e2e/sprint-NN/...`) — the checker's own default, `tests/`, does not, the same class of
lane-root mismatch this sprint's own SPRINT.md already documents and carves out for
`packages/platform/tests/integration/`.

Both new governed policy files (`.spec/e2e-policy/production-infra-surface.json`,
`production-infra-coldboot.json`) were validated live against real files before being written:

```
$ python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-06/edge-006-provisioning.test.mjs --policy .spec/e2e-policy/production-infra-surface.json --governed
[e2e_surface_check] surface_ok=true (1 file(s) scanned)
$ python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-06/edge-007-cutover.test.mjs --policy .spec/e2e-policy/production-infra-surface.json --governed
[e2e_surface_check] surface_ok=true (1 file(s) scanned)
$ python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-06/mcp-005-share-link-drivers.test.mjs --policy .spec/e2e-policy/production-infra-surface.json --governed
[e2e_surface_check] surface_ok=true (1 file(s) scanned)
```

(These three files are the READING-LIST references the policy's patterns were validated against, not
files this policy is bound to as a `run_cmd` target — the seven NEW dedicated files FIX-GATE06-3 writes
are the actual bound `test` targets, and must independently pass this same governed check, plus
TC-ZERO, before landing — see FIX-GATE06-3's own VERIFICATION GATES.)

`human-flows.json`'s 15 `red_proof` paths are all whitespace-free, contain `/`, and end in `.red`:

```
$ python3 -c "
import json, re
d = json.load(open('human-flows.json'))
bad = [f['id'] for f in d['flows'] if re.search(r'\s', f['red_proof']) or '/' not in f['red_proof'] or not f['red_proof'].endswith('.red')]
print('bad:', bad)
"
bad: []
```

## Assumptions

1. `flow_coverage_check.py --task-plan`'s consolidating JSON is planning-time-only and never committed;
   reconstructing it from the 13 task files' own `REQUIREMENT-CONTRACT` blocks is equivalent for every
   field the checker reads.
2. `flow_coverage_check.py --sprint` mode (the PRD-scenario-registry projection check) is not required
   for this amendment — SPRINT.md names `--task-plan` as what this sprint used. Re-running `--sprint`
   against this `human-flows.json` will report `FLOW_SET_INCOMPLETE` for the 12 new infra flows (no PRD
   scenario registry entries exist for them, consistent with why EDGE-006/007/008/MCP-005 are typed
   CONFIG/INFRA rather than FEATURE against a scenario) — expected, and out of this amendment's scope.
3. `wrangler secret put`/`deploy`/`deploy:preview` remain idempotent; EDGE-006's/EDGE-007's one-time
   actions are durably true without ever being replayed. Never asserted as a substitute for D1's
   "read-only" bar for any NEW flow.
4. Bun's `.env` loader does not override an already-exported `process.env` value (standard dotenv
   precedence) — load-bearing for the `MCP-005` RED method's reliability.
5. `bun test -t "<id>"` and Playwright's `--grep "<id>"` perform substring/regex matches with no
   collision among the ids this amendment introduces, verified by direct reading of each file's actual
   `describe`/`it`/`test` titles (`edge-006-provisioning.test.mjs`, `edge-007-cutover.test.mjs`,
   `mcp-005-share-link-drivers.test.mjs`, `token-matrix-live.spec.ts:240,387`).

## Blockers (none block landing this document; they block the flows going GREEN)

1. **FIX-GATE06-3 and FIX-GATE06-4 are not yet implemented.** All 12 new locked flows will report
   `NO_TEST` or "nothing selected" until the seven new `gate06-*.test.mjs` files,
   `canonical-origin-live.spec.ts`, the `token-matrix-live.spec.ts` rename+env-override, and the
   `mcp-005-share-link-drivers.test.mjs` rename+evidence-write all land. TC-ZERO must be run against
   every new file by the implementer AND independently re-run by the reviewer before either task can be
   marked complete — this document specifies the grep, it does not (and cannot) run it against code
   that does not exist yet.
2. **FIX-GATE06-1 and FIX-GATE06-2 are being fixed in parallel by other agents** (declared-artifact
   paths, and the journey's in-spec self-restore). This document does not touch those files.
3. **RED stores must still be captured** using the D5 methods above, once the underlying files exist.
