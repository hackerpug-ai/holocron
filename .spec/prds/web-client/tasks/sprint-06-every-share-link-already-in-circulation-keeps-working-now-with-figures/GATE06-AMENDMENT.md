# GATE06-AMENDMENT — repairing sprint-06's human testing gate

**Date:** 2026-09-12 · **Sprint:** sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures
**Author:** GATE06-AMEND (planner) · **Trigger:** GATE-RESULTS.md's CORRECTION (2026-09-12) — the gate's own
diagnosis of *why* the first full run failed 27/27 was itself wrong in two places, and even a green
run would never have proven the production steps. This document is the planning-time repair: amended
gate text, a fully re-locked `human-flows.json`, and two new task files. It does not itself make
anything green — FIX-GATE06-1 (declared-artifact paths) and FIX-GATE06-2 (journey artifact +
self-restore) are separate, parallel spec fixes; FIX-GATE06-3/FIX-GATE06-4 (this document's own new
tasks) still need to be implemented before the flows they define can actually PASS.

## The diagnosis being repaired (from GATE-RESULTS.md)

1. **A — declared artifacts never written.** `token-path-outcomes.spec.ts` and `j-cold-forward.spec.ts`
   write to the wrong paths. **Not this document's job — FIX-GATE06-1/FIX-GATE06-2 own it.**
2. **B — the journey revokes a token every locked flows' local test also depends on, with no restore
   in-spec.** **Not this document's job — FIX-GATE06-2 owns it.**
3. **C — no valid RED proofs exist; `red_proof` fields carry prose, which `run_flow.py --expect red`
   cannot capture at all (`OSError: File name too long`).** **This document's job (D4, D5).**
4. **Unstated but structurally true and independently confirmed by this amendment:** no locked flow's
   `run_cmd` ever touched production. Steps 16-27 (the entire cutover, the sprint gate itself, and
   rollback verification) were mapped only to local tests. A green run of the ORIGINAL gate would
   still never have proven the production half of this sprint's own claim. **This document's job (D1).**

## Decisions (operator directive: "finish all fixes" — plan to these, record as assumptions)

### D1 — production coverage

**Decision.** Gate steps 16-27 must be proven against the real production zone by locked flows whose
`run_cmd` exercises production, read-only and replayable, with exactly one designed exception (step
25's fresh-mint throwaway, which is created and revoked on both exit paths every time it plays).

**What already existed and only needed BINDING, not new code** (all already shipped, reviewed, and
verified against real Cloudflare/production services by EDGE-006/EDGE-007/EDGE-008/MCP-005's own
reviews):

| Gate step(s) | Locked flow (new id) | Reused test | Reused AC |
|---|---|---|---|
| 16 | `EDGE-006 AC-1` | `edge-006-provisioning.test.mjs` | EDGE-006 AC-1 (wrangler whoami) |
| 17 | `EDGE-006 AC-2` | `edge-006-provisioning.test.mjs` | EDGE-006 AC-2 (corpus baseline) |
| 18 | `EDGE-006 AC-3` | `edge-006-provisioning.test.mjs` | EDGE-006 AC-3 (Access 404/403 split) |
| 20 | `EDGE-006 AC-5` | `edge-006-provisioning.test.mjs` | EDGE-006 AC-5 (preview chain) |
| 20, 23 | `EDGE-007 AC-3` | `edge-007-cutover.test.mjs` | EDGE-007 AC-3 (preview dead) |
| 21, 27 | `EDGE-007 AC-4` | `edge-007-cutover.test.mjs` | EDGE-007 AC-4 (rollback armed) |
| 22 | `EDGE-007 AC-2` | `edge-007-cutover.test.mjs` | EDGE-007 AC-2 (x-holocron-cache + identity) |
| 24, 26 | `EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception` | `token-matrix-live.spec.ts` | EDGE-008 AC-2 (unmodified) |

**What genuinely needed new work** (task FIX-GATE06-3 unless noted):

- **Step 19** had NO non-mutating spec — EDGE-006 AC-4 bundles the (one-time, already-done)
  Worker-creation + `secret put` sequence. A brand-new, read-only-only file
  (`gate06-secrets-state.test.mjs`, flow id `EDGE-PROD/secrets-are-attached`) just lists the secrets.
- **Step 25**'s `mint-e2e-share-link.mjs --fetch-live` driver (wrapped by
  `mcp-005-share-link-drivers.test.mjs`, MCP-005 AC-7) exists and is already the designed exception —
  but writes NO artifact of its own, so `run_flow.py` cannot prove freshness. FIX-GATE06-3 adds ONE
  evidence write inside the existing AC-7 body, no assertion change.
- **Steps 24/26's "two-outcome" half** (`token-matrix-live.spec.ts`'s AC-1) is titled
  `"UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third"` — byte-identical to the
  ALREADY-LOCKED local flow. Two locked flows can never share one id, and the checker requires a
  flow's own id to appear literally inside its `run_cmd`'s `--grep` argument, so this cannot be
  resolved by human-flows.json metadata alone. **FIX-GATE06-4** renames that ONE string literal to
  the id EDGE-008's own embedded SCENARIO block already recorded —
  `EDGE-008/the-two-outcome-contract-holds-on-the-live-zone` — zero assertion change.
- **Step 23's canonical-invariance half** (Host/query/fragment/case spoofing on the LIVE zone) had NO
  spec at all — EDGE-005's `canonical-origin.spec.ts` proves this only at `127.0.0.1:8788`.
  **FIX-GATE06-4** adds `canonical-origin-live.spec.ts`, mirroring that pattern against the real
  hostname with a real circulating token from the zone baseline.

**Ownership mechanics.** `flow_coverage_check.py --task-plan` requires every task-scope locked flow to
have exactly one `primary: true` AC owner from a `task_type: FEATURE` task. FIX-GATE06-3 and
FIX-GATE06-4 are typed FEATURE specifically so they can OWN these 12 new flows even though most of
their ACs touch zero new code — they exist to formalize the binding, not to reimplement anything.

### D2 — figures clause

**Decision.** The gate sentence, and gate steps 17 and 22, are amended: the figures requirement
applies only when the chosen pre-rewrite token's document carries figures. Production today carries
28 circulating tokens and 0 figure-bearing documents (`NO_FIGURE_BEARING_SHARED_DOCUMENT`, EDGE-006's
independently re-verified baseline) — a document shared now cannot be "minted before the rewrite AND
carry a figure" simultaneously; nothing in this sprint can make that untrue by fiat.

**Where each thing is proven:**

- The figure-RENDERING PATH (markdown `![caption](src)` → `<img>`, token-scoped asset route) is
  proven, unconditionally, on the seeded legacy fixture at gate step 3 (`share-e2e-legacy`).
- PRODUCTION IDENTITY on a real pre-rewrite token is proven at gate step 22 (locked flow
  `EDGE-007 AC-2`) by: HTTP 200, the document TITLE step 17 recorded, the `x-holocron-cache`
  attribution header (only the successor Worker stamps it), and figure-count IDENTITY with step 17's
  own recorded count — today `0 == 0`, honestly, never faked as `>= 1`.
- `NO_FIGURE_BEARING_SHARED_DOCUMENT` is recorded as an OBSERVED CORPUS FACT at step 17, not a
  failure and not silently bypassed. The moment any production document genuinely carries a figure —
  organically, or via step 25's `--fetch-live` throwaway if that document happens to carry one — the
  SAME assertion (`served count == step 17's recorded count`) becomes the figure-loaded proof with
  zero code change.
- Never substituted: no seeded fixture stands in for the production claim anywhere in steps 16-27.

### D3 — runner prep

**Decision.** Gate steps 1-2 now export `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod` and
`ORIGIN_BASE_URL=http://127.0.0.1:4111` explicitly, rather than relying on ambient shell state. This
directly repairs GATE-RESULTS.md's CORRECTION cause B: "the exec pane's profile exports the
mortal-context `DATABASE_URL`... the journey's in-spec restore seed is refused fail-closed." A
stranger following steps 1-2 verbatim now gets the correct database and origin regardless of what
their shell profile happens to export.

**Checked against the specs' actual env reads** before choosing this repair: `seed:e2e`,
`packages/platform/src/index.ts`, and the built Worker's `dev:worker` all read `DATABASE_URL` /
`ORIGIN_BASE_URL` from `process.env` with no code-level override mechanism, so an explicit export at
the shell is the correct (and only) fix — no managed-harness hold-mode flag exists for this env
contract in this project today.

### D4 — red_proof fields

**Decision.** Every locked flow's `red_proof` field (the 3 original flows AND all 12 new ones) is now
set to `.tmp/<sprint-id>/e2e-evidence/<flow-id>.red` — a path `run_flow.py --expect red` actually
writes — never prose. The prose CAUSE descriptions the original planner captured (e.g. "eight of the
twelve requested tokens are e2e-share-token-<uuid> values that share-token.ts:26 refuses") are
preserved verbatim in each flow's `desc` field, which the checker does not validate as a capture path
and where a human reading `human-flows.json` can still find the full explanation.

### D5 — honest RED per flow

Every flow needs a REAL negative control: a condition under which its discriminating assertion fails
for a real product reason, captured with the IDENTICAL `run_cmd`. A RED from a down server or a
missing file is never accepted (`run_flow.py`'s own NO_TEST rule already enforces this for a missing
test file; the RED method below is what a human/agent must do to get a genuine failing run for each
NEW flow specifically — the three original flows' RED methods are unchanged from the planner's
original prose, now just pointed at a real capture path per D4).

| Flow | RED method (real product reason for the failure) |
|---|---|
| `EDGE-006 AC-1` | Run against a wrangler session logged into a DIFFERENT Cloudflare account (or logged out): the account-id assertion fails on a real value mismatch, not a missing binary. Reverse: `wrangler login` back to the pinned account. |
| `EDGE-006 AC-2` | Not independently RED-able without altering production state (which this amendment forbids) — capture its RED as "genuinely absent corpus enumeration," i.e. run once with `HOLO_KEY_MCP` unset so the MCP call 401s before any document is read; the assertion on `zone-baseline.json` existing fails for a real auth reason. Reverse: re-export the real key. |
| `EDGE-006 AC-3` | Run with `CF_ACCESS_CLIENT_SECRET` truncated by one character: the credentialed request now also returns 403 (identical to anonymous), failing the "credentialed != anonymous" assertion for a real policy-rejection reason. Reverse: restore the real secret. |
| `EDGE-PROD/secrets-are-attached` | Run against a Worker name that does not exist (`--name holocron-web-typo`): `wrangler secret list` returns "Worker not found," failing the "both names present" assertion for a real absence, not a crash. Reverse: point back at `holocron-web`. |
| `EDGE-006 AC-5` | Run before `ORIGIN_BASE_URL` is set as a var on the preview deploy (temporarily unset it, redeploy preview, run, then restore it and redeploy): the fetch 502s for the real `ORIGIN_UNREACHABLE_FROM_WORKER` reason FIX-EDGE-006-1/2 exist to prevent. Reverse: restore the var and redeploy. |
| `EDGE-007 AC-2` | Run with the gate token's baseline record hand-edited to a WRONG title (a copy of `zone-baseline.json`, never the real production document): the title-identity assertion fails on a real string mismatch. Reverse: discard the edited copy; the real baseline file is untouched. |
| `EDGE-007 AC-3` | Run immediately after temporarily flipping `workers_dev: true` back on for holocron-web (a real, reversible Cloudflare config toggle, redeployed as `deploy:preview` — NEVER touching the live hostname): the preview address now answers 200, failing the "connection failure or 404" assertion for a real reachability reason. Reverse: flip back to `false` and redeploy. |
| `EDGE-007 AC-4` | Run against `packages/docs-reader/wrangler.jsonc` with its `routes` entry temporarily commented out in a LOCAL, uncommitted edit (never pushed): the routes-count assertion fails on a real `0`, proving the check actually reads the file rather than trusting a cached fact. Reverse: `git checkout -- packages/docs-reader/wrangler.jsonc`. |
| `MCP-005 AC-7` | Run with `VERIFY_ORIGIN_URL` unset: the preflight's OWN forced-order halt fires (`--fetch-live requires VERIFY_ORIGIN_URL=...`), a real precondition failure the driver was built to produce. Reverse: re-export the real production origin URL. |
| `EDGE-008/the-two-outcome-contract-holds-on-the-live-zone` | Already RED-able today, pre-rename: EDGE-008's own task file records this exact run against the PRE-cutover zone fails because the incumbent's malformed-case handling differs and no `x-holocron-cache` attribution exists. Capture it AFTER the rename (so the log's header carries the new id) but the underlying failing condition is historical and does not need to be reproduced live. |
| `EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception` | Same as above — already captured by EDGE-008 pre-cutover; re-capture under this flow's exact `cmd_sha` once bound. |
| `READ06-CANON/canonical-string-is-stable-on-the-live-zone` | Run against the PRE-cutover incumbent hostname (before EDGE-007, or by temporarily pointing the spec's request at a captured pre-cutover response if the incumbent is truly gone): the incumbent's canonical tag (if it emits one at all) reflects `Host` verbatim under the `Host: evil.example` case, failing the same-string assertion for the real F-024 reason this sprint's SPRINT.md already documents. If the incumbent is already fully decommissioned by the time this task runs, capture RED instead by pointing one spoofed request at the *.workers.dev preview address (still answering 404 post-cutover) and asserting canonical-string presence — it 404s, so no canonical tag exists at all, a real absence. |

**Never accepted as RED for any of the above:** a down server, an unset `CLOUDFLARE_EDGE_IT`/
`PLATFORM_IT` flag (that SKIPS the test — `NOT_RED` in `run_flow.py`'s own vocabulary, not a failure),
or a missing test file.

## Checker output

Ran `flow_coverage_check.py --task-plan` — the mode SPRINT.md's own "Flow closure" section records
this sprint used. The exact ephemeral consolidated JSON `kb-sprint-tasks-plan` builds at plan time
(`expanded_tasks[]` / `journey_proofs[]` / `blocked_flows[]`) is never committed to the repo (confirmed:
no `task-plan.json` exists anywhere under this worktree, and `.tmp/kb-sprint-tasks-plan/` referenced in
EDGE-006's own READING LIST is likewise absent). This amendment reconstructs the equivalent structure
mechanically from all 13 task files' own committed `REQUIREMENT-CONTRACT v1` blocks plus each file's
`**Type:**` header and `**WRITE-ALLOWED:**` section, to get a real run rather than a guess. The
reconstruction script and its output are not part of this amendment's deliverables (scratch tooling
only); the important fact is what the real tool reported against the real, final `human-flows.json`
this document lands.

```
$ python3 ~/Projects/brain/tools/flow-coverage/flow_coverage_check.py --task-plan <reconstructed> \
    --human-flows human-flows.json --project-root . --lane-root packages/web/e2e --json
{
  "ok": false,
  "stats": {
    "task_flows": 14, "owned_task_flows": 14,
    "journey_flows": 1, "owned_journey_flows": 1,
    "blocked_flows": 0
  },
  "findings": [
    // 7x BROAD_PROOF_COMMAND, FIX-GATE06-3/AC-1,AC-2,AC-3,AC-4,AC-6,AC-7,AC-8
    // "verify command must select a test path from write_allowed"
  ]
}
```

**Zero `FLOW_PROOF_UNOWNED`, `FLOW_PROOF_AMBIGUOUS`, `RED_PROOF_NOT_CAPTURE`,
`SURFACE_POLICY_VACUOUS`, `COLDBOOT_POLICY_VACUOUS`, `TEST_PATH_OUTSIDE_SPRINT_LANE`, or
`GATE_STEP_UNBOUND`/`GATE_STEP_UNKNOWN` findings.** All 14 task-scope flows and the 1 journey flow are
fully, unambiguously owned. Both new governed policy files
(`.spec/e2e-policy/production-infra-surface.json`, `production-infra-coldboot.json`) were validated
live against the three real bun-test files they govern
(`e2e_surface_check.py --governed` / `coldboot_check.py --governed` → exit 0 on all three) before being
written — not assumed.

**The remaining 7 findings are a named, accepted checker gap, not a defect in the binding.**
`task_plan_check`'s `requirements[].verify` scan (separate from its per-AC `flow_ref` ownership scan)
assumes every task's verify command targets a file from ITS OWN `write_allowed` set. FIX-GATE06-3's
whole design is the opposite on 7 of its 9 ACs: it deliberately points at EDGE-006's and EDGE-007's
ALREADY-SHIPPED, ALREADY-REVIEWED files WITHOUT touching them (`WRITE-PROHIBITED` explicitly forbids
editing them) — "adopt, don't rewrite" is the whole point of a gate-repair task that reuses proven
code. The checker has no carve-out for this pattern (it has one for cargo/runner-owned integration
roots, `is_runner_owned_integration_test`, but none for cross-task read-only adoption). Flagged
findings: `FIX-GATE06-3/AC-1` (EDGE-006 AC-1), `AC-2` (EDGE-006 AC-2), `AC-3` (EDGE-006 AC-3), `AC-4`
(EDGE-006 AC-5), `AC-6` (EDGE-007 AC-2), `AC-7` (EDGE-007 AC-3), `AC-8` (EDGE-007 AC-4). AC-5 (new
file, in write_allowed) and AC-9 (MODIFY, in write_allowed) do not trigger it.

**A second reconciliation note, not a finding:** the checker's DEFAULT `--lane-root` (`tests/`) does
not match this project's real convention for Playwright/bun e2e specs
(`packages/web/e2e/sprint-NN/`) — the exact same class of lane-root mismatch this sprint's own
SPRINT.md already documents and carves out for `packages/platform/tests/integration/`. Every
`flow_coverage_check.py --task-plan` invocation against this sprint (including any future re-run of
FIX-GATE06-3/4's own gate) must pass `--lane-root packages/web/e2e` explicitly.

## Assumptions

1. `flow_coverage_check.py --task-plan`'s consolidating JSON is a planning-time-only, never-committed
   artifact; reconstructing it from the 13 task files' own `REQUIREMENT-CONTRACT` blocks is the correct
   way to re-run this check post-hoc, and is equivalent to the original for every field the checker
   reads (task_type, acceptance_criteria, requirements, guardrails.write_allowed, journey_proofs).
2. `flow_coverage_check.py --sprint` mode (the PRD-scenario-registry projection check) is NOT the mode
   this amendment needs to satisfy — SPRINT.md's own "Flow closure" section names `--task-plan` as
   what this sprint used, and the 12 new production-infra flows are infra/CONFIG-shaped checks with no
   corresponding PRD scenario file (consistent with why EDGE-006/007/008/MCP-005 themselves are typed
   CONFIG/INFRA rather than FEATURE against a scenario). If `--sprint` mode is ever re-run against this
   amended `human-flows.json`, it WILL report `FLOW_SET_INCOMPLETE` (the 12 new ids are "extra" against
   the registry) — this is expected and is not a defect this amendment is responsible for closing;
   closing it would mean authoring 12 new `.spec/scenarios/UC-READ-06/*.scenario.md` files for
   infrastructure assertions the PRD's own use-case language was never written to describe.
3. `wrangler secret put` / `wrangler deploy` / `wrangler deploy:preview` are idempotent (re-running them
   with the same inputs causes no behavior change) — this justifies calling EDGE-006 AC-4's underlying
   action "safe to have happened once," even though this amendment deliberately never re-invokes those
   mutating verbs itself (D1's stricter "read-only" bar, not merely "idempotent," governs every NEW
   flow this document adds).
4. `bun test -t "<substring>"` performs a substring/regex match against each test's title with no other
   test in the same file matching that substring — verified directly for every id used (`EDGE-006 AC-1`
   through `AC-5`, `EDGE-007 AC-1` through `AC-4`) by reading the actual `describe`/`itEdge` titles in
   both files; no collision exists among them.

## Blockers (none block landing this document; they block the flows going GREEN)

1. **FIX-GATE06-3 and FIX-GATE06-4 are not yet implemented.** This document's `human-flows.json` and
   `SPRINT.md` edits are load-bearing on 12 flows whose `run_cmd` will `run_flow.py`-play successfully
   only once `gate06-secrets-state.test.mjs`, the MCP-005 AC-7 evidence-write, the
   `token-matrix-live.spec.ts` rename, and `canonical-origin-live.spec.ts` land. Until then, replaying
   gate step 19 or 23/26's canonical half will report `NO_TEST` or `nothing selected`, and step 26's
   two-outcome half will still collide with the local flow's id.
2. **FIX-GATE06-1 and FIX-GATE06-2 are being fixed in parallel by other agents** (declared-artifact
   paths for `token-path-outcomes.spec.ts`/`j-cold-forward.spec.ts`, and the journey's in-spec
   self-restore). This document does not touch those files and assumes their fixes land independently.
3. **RED stores must still be captured.** This document specifies the honest method per flow (D5); it
   does not itself run `run_flow.py --expect red` for any flow, since several of the NEW flows'
   underlying test files do not exist yet (blocker 1).
