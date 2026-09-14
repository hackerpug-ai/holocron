# TASK: READ06-003 — Revive journeys/j-cold-forward — make step 10 really unshare, then un-quarantine the journey from the managed harness

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** nextjs-implementer · **Type:** INFRA · **Points:** 5 · **Wave:** D
> **Status:** ✅ Completed
> **Commit:** a34c02ae6cd25df4c197ed7f1c2b8068fbea85b8
> **Priority:** P0 · **Assignee:** nextjs-implementer · **Proposed by:** nextjs-planner
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

Sprint 05 deferred this journey with `outstanding_ucs: [UC-READ-06]`; Sprint 06 is the sprint by whose end every UC it covers exists, so this is its FIRST AND ONLY proof. Rewrite step 10 so the operator's unshare is REAL — driving MCP-005's targetable revoke driver against `share-e2e-long` — then delete the quarantine flag so the journey runs inside the managed harness instead of beside it.

## Why

Success state: the locked `run_cmd` exits 0 with `1 passed` and all ten steps reported, including one named for the real platform unshare API; `grep -c -- '--grep-invert=journeys/' scripts/lib/e2e-web/harness.mjs` prints 0; `pnpm e2e:web` from a cold start reports `0 failed` with the journey among the passed titles; and `pnpm seed:e2e --reset` restores the corpus. The whole forward-link arc — legacy token, unfurl, card, cold phone open, provenance, figures, lightbox, citation, heading anchor, withdrawal — is proved end to end in one linear run.

## How to verify

- **AC-1:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep "journeys/j-cold-forward"` — exit 0, 1 passed with all ten steps reported
- **AC-2:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep "journeys/j-cold-forward"` — exit 0, 1 passed

## Scope

**WRITE-ALLOWED:**

- `packages/web/e2e/j-cold-forward.spec.ts`
- `packages/web/e2e/sprint-06/fixtures/journey-revocation.ts`
- `scripts/lib/e2e-web/harness.mjs`
- `packages/web/playwright.config.ts`
- `packages/web/e2e/sprint-06/playwright-collection.test.mjs`

**WRITE-PROHIBITED:**

- packages/web/scripts/revoke-e2e-shared-document.mjs — MCP-005 OWNS it; CONSUME its flags
- packages/web/e2e/sprint-06/circulating-links.spec.ts and token-path-outcomes.spec.ts — READ06-001/002's
- scripts/lib/e2e-web/harness.mjs:162 EXPECTED_SEED — PLAT-014's region
- Any file not explicitly listed in WRITE-ALLOWED

**SUPERSEDES** (existing files this task deliberately changes):

- `packages/web/e2e/j-cold-forward.spec.ts`
- `scripts/lib/e2e-web/harness.mjs`
- `packages/web/playwright.config.ts`

## CRITICAL CONSTRAINTS (Never tier)

- THE FIX IS AN ALLOW-LIST AND MUST STAY ONE. `testMatch: "**/*.spec.ts"` — never an enumerated list of today's bun-test files. EDGE-006 and EDGE-007 each add another `.test.mjs` to this lane; an enumerated exclude re-breaks collection the moment one of them lands without an edit here. Touch NOTHING else in `packages/web/playwright.config.ts`: `testDir`, `retries: 0`, `outputDir`, `baseURL`, `trace`, `video` and the two projects are the e2e harness constitution.
- NEVER FIX THIS BY DELETING OR MOVING A BUN-TEST FILE. `packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs` is SHIPPED and PLAT-013's verify runs it in place; EDGE-006 and EDGE-007 are adding two more beside it on purpose. AC-3's oracle asserts that file's presence BY NAME and requires at least two `bun:test` files in the lane, so relocating them fails the AC rather than passing it.
- AC-3 IS A PRECONDITION OF AC-2 AND GOES GREEN FIRST. Until the lane collects, `pnpm e2e:web` reports `Total: 0 tests in 0 files` and AC-2's `0 failed with journeys/j-cold-forward among the passed titles` is observing an empty run. AC-3 proves the suite COLLECTS; it does not prove it PASSES, and it does not discharge AC-2.

- STEP 10 IS CURRENTLY RED FOR THE WRONG REASON AND THAT MUST BE FIXED, NOT PRESERVED. Lines 488-522 drive NO revocation — they `goto(READER_URL)` on the still-live `share-e2e-long` and assert `.toBe(404)`, which could only pass if the document were ALREADY revoked. Capture the red log BEFORE editing; it must show `expected 404, received 200`.

- THE DOCBLOCK CLAIM AT LINES 489-492 IS NOW FACTUALLY STALE AND MUST BE REWRITTEN. It says 'the real unshare cannot be driven today'. Sprint 05 shipped the driver and MCP-005 has made it targetable. Leaving that prose would tell the next reader a falsehood about the product.

- NEVER WRITE `packages/web/scripts/revoke-e2e-shared-document.mjs`. MCP-005 owns it and is already opening it to lift the JSON-RPC helper; its four printed tail lines are a contract `packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs` parses VERBATIM. CONSUME the new flags: `node packages/web/scripts/revoke-e2e-shared-document.mjs --document-id 00000000-0000-4000-8000-b00000000012 --token share-e2e-long`.

- OPERATIONAL HAZARD — THE JOURNEY REALLY DESTROYS SHARED STATE. Step 10 unshares `share-e2e-long`, which every sprint-02/03/04 spec depends on. The journey MUST run LAST in its lane, and the harness edit must SCHEDULE it last, not merely un-quarantine it. Every documented invocation is followed by `pnpm seed:e2e --reset`.

- THE REVOCATION HALF IS DISCHARGED, THE AFFORDANCE HALF IS NOT. The scenario says 'via the real Library toggle'. Driving `tools/call unshare_document` over `POST /mcp` is the same real platform API the toggle will call when it exists, so the unshare is genuine, server-side and durable. The toggle as a UI affordance does NOT exist — `getShellData` has no tRPC router — and remains a declared deviation owned by Sprint 12/14. Nothing in this task clicks a toggle or pretends to.

- STEP 3 MUST BE RE-ROOTED FOR THE BOUND CANONICAL ORIGIN. Once EDGE-005 binds `PUBLIC_DOCS_ORIGIN` in the harness, `og:image` is an absolute `https://docs.holocrnlib.com/...` URL no local stack can serve. Parse the PATH from that head value and fetch it at the SERVING base, asserting the absolute host as a string. A literal fetch of the absolute URL would leave the harness and hit the live zone.

- THE ONLY LEGAL EMPTY-CONTEXT FORM IS `storageState: { cookies: [], origins: [] }` — the coldboot policy's explicit carve-out, which this journey requires. No `storageState: "<path>"`, no `addCookies(`, no `.wrangler/state` deletion in the spec source.

## SPECIFICATION

**Objective.** The forward-link journey passes for real, inside the managed suite, with a genuine withdrawal at step 10.

**Success state.** Ten of ten steps green, the quarantine gone, the journey scheduled last, and the corpus restorable by one command.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — PRIMARY

GIVEN the seeded corpus and a cold 390x844 light-mode context with empty storage WHEN the ten journey steps run in order THEN all ten pass — the no-JS fetch, the unfurl parse, the card fetch, provenance with zero gate affordances in the first screen, every figure decoded, the lightbox, the citation href, the heading-anchor copy resolved by a fresh second context, and a step-10 withdrawal that REALLY revokes before asserting the 404.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/j-cold-forward.spec.ts`
- **TEST_FUNCTION:** `journeys/j-cold-forward`
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** Real Postgres seeded by `pnpm seed:e2e --reset` + real Hono platform origin at 127.0.0.1:4111 with HOLO_ORIGIN_REQUEST_LOG=1 and a run-scoped HOLO_KEY_MCP + built vinext Worker on real workerd at 127.0.0.1:8788 + the real MCP wire for the step-10 unshare
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep "journeys/j-cold-forward"`
- **GATE STEPS:** 13, 15

**SCENARIO**

```json
{
  "id": "journeys/j-cold-forward",
  "primary": true,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "Real Postgres + real Hono origin + built vinext Worker on real workerd + real MCP wire",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "step 10 asserts a 404 without ever causing the withdrawal \u2014 the CURRENT defect, where a still-public document is expected to be gone",
      "the unshare is simulated by a direct database write or a stubbed driver rather than the real tools/call unshare_document wire",
      "the journey is left quarantined by --grep-invert=journeys/, so pnpm e2e:web reports green while never running it",
      "figures are omitted from the render and the scroll assertion passes against an empty column",
      "the card fetch is pointed at the absolute canonical host and silently leaves the harness, so a live-zone response is mistaken for a local pass"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "cold-journey-corpus",
      "action": {
        "actor": "ui",
        "steps": [
          "Fetch http://127.0.0.1:8788/d/share-e2e-long with no JavaScript and parse the raw HTML",
          "Parse the unfurl head, then fetch the card at the SERVING base using the PATH parsed from og:image",
          "Open the same URL in a 390x844 light-mode context with storageState { cookies: [], origins: [] }",
          "Assert provenance in the first screen, scroll the full column, open the lightbox, follow the citation href, copy a heading anchor and resolve it in a fresh second context"
        ]
      },
      "end_state": {
        "must_observe": [
          "the raw HTML carries the literal title `Edge Inference Cost Curves`",
          "og:title content == `Edge Inference Cost Curves`",
          "the card fetch returns status 200 with content-type `image/png`",
          "the provenance band carries the publisher literal `Shared from Holocron` and the date label `12 March 2026`",
          "0 sign-in or gate affordances in the first 844 pixels",
          "every figure in the column reports naturalWidth greater than 0 after the scroll",
          "the fresh second context lands with window.location.hash equal to the copied section slug and the heading's top edge within 844 pixels"
        ],
        "must_not_observe": [
          "0 figures decoded in the column",
          "a horizontal scrollbar on the 390-pixel viewport",
          "a Set-Cookie header on the public document response",
          "an empty provenance band with no publisher text",
          "a card fetch whose target host is docs.holocrnlib.com"
        ]
      }
    },
    {
      "start_ref": "targetable-revoke-driver",
      "action": {
        "actor": "api_client",
        "steps": [
          "Confirm GET /article/share-e2e-long against the origin returns 200 while the document is still public",
          "Drive the targetable revoke driver with --document-id 00000000-0000-4000-8000-b00000000012 --token share-e2e-long, really running tools/call unshare_document over POST /mcp",
          "Confirm the post-revocation origin GET returns 404",
          "Open the previously saved anchor URL in a fresh empty context and record status, body and cache headers"
        ]
      },
      "end_state": {
        "must_observe": [
          "the pre-revocation origin GET status == 200",
          "the driver prints `revoke-e2e-shared-document: PASS`",
          "the post-revocation origin GET status == 404",
          "the saved anchor answers status == 404",
          "the withdrawn copy matching `withdrawn|no longer available` appears exactly 1 time",
          "cache-control == `public, max-age=60, s-maxage=60`",
          "cloudflare-cdn-cache-control == `max-age=60`"
        ],
        "must_not_observe": [
          "any anchor whose text matches `sign ?in` on the withdrawn page",
          "a cache-control of `no-store` on the withdrawn response",
          "an empty withdrawn body of 0 characters",
          "a status of 200 on the saved anchor after the revocation"
        ]
      }
    }
  ]
}
```

### AC-2

GIVEN the quarantine flag removed and the journey scheduled last WHEN `pnpm e2e:web` runs from a cold start THEN the suite reports zero failures with `journeys/j-cold-forward` among the passed titles, and the corpus is restorable afterwards by a single `pnpm seed:e2e --reset`.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/j-cold-forward.spec.ts`
- **TEST_FUNCTION:** `journeys/j-cold-forward`
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** Managed harness `pnpm e2e:web` — cold-booted real Postgres, real Hono origin, built vinext Worker on real workerd, with the run-scoped .dev.vars
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep "journeys/j-cold-forward"`
- **GATE STEPS:** 14

**SCENARIO**

```json
{
  "id": "journeys/j-cold-forward-runs-inside-the-managed-harness",
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "Managed harness: cold-booted real Postgres + real Hono origin + built vinext Worker on real workerd",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "--grep-invert=journeys/ is left at harness.mjs:1128, so the managed suite reports green while the journey is silently omitted",
      "the journey is un-quarantined but NOT scheduled last, so its real revocation of share-e2e-long removes the document every sprint-02/03/04 spec depends on mid-run",
      "the un-quarantine is achieved by DELETING the journey spec instead of running it",
      "the harness stops restoring the corpus, leaving the seeded row absent for the next run"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "cold-journey-corpus",
      "action": {
        "actor": "cli",
        "steps": [
          "Run grep -c -- '--grep-invert=journeys/' scripts/lib/e2e-web/harness.mjs",
          "Run pnpm e2e:web from a cold start and capture the full summary",
          "Run pnpm seed:e2e --reset --json afterwards and capture the result"
        ]
      },
      "end_state": {
        "must_observe": [
          "the grep count == 0",
          "the managed suite summary reports `0 failed`",
          "`journeys/j-cold-forward` appears exactly 1 time among the passed titles",
          "the journey is the LAST title in the run order, at index `-1` of the reported pass list",
          "the post-run pnpm seed:e2e --reset --json prints `\"ok\": true` and `\"documents\": 19`"
        ],
        "must_not_observe": [
          "a nonzero failed count in the summary",
          "0 occurrences of journeys/j-cold-forward in the passed titles",
          "a sprint-02, sprint-03 or sprint-04 spec failing because share-e2e-long was unshared before it ran",
          "the string `--grep-invert` surviving anywhere in harness.mjs"
        ]
      }
    }
  ]
}
```

### AC-3

GIVEN bun:test `.test.mjs` files sitting in the Playwright lane beside the specs WHEN a BARE `playwright test --list` runs over the whole `packages/web/e2e` directory THEN it reports a non-zero test and file count with every `.spec.ts` on disk collected and every bun-test file excluded — discharging the PRE-EXISTING collection failure that makes `pnpm e2e:web` return `Total: 0 tests in 0 files` and gate step 14 unpassable.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-06/playwright-collection.test.mjs`
- **TEST_FUNCTION:** `READ06-003 AC-3: a bare collection over the whole lane is non-zero with bun-test files present`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** The real @playwright/test 1.62.1 CLI collecting the real packages/web/e2e directory on disk with the real bun:test files present, driven from a real `bun test` process
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `bun test packages/web/e2e/sprint-06/playwright-collection.test.mjs -t "READ06-003 AC-3"`
- **GATE STEPS:** 14

**SCENARIO**

```json
{
  "id": "READ06-003/the-playwright-lane-collects-with-bun-tests-beside-it",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "The real @playwright/test 1.62.1 CLI performing a real collection pass over the real packages/web/e2e directory on disk, with the real bun:test files present, driven from a real bun test process. No mocks, no fixtures, no synthesized directory.",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "testMatch is absent from packages/web/playwright.config.ts, so Playwright's default pattern still matches .test.mjs, the bun:test import fails ESM resolution during collection and the bare --list prints `Total: 0 tests in 0 files` \u2014 the state of main today",
      "the break is 'fixed' by DELETING or RELOCATING packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs out of the lane, which the bunTestFiles>=2 and toContain assertions reject by name",
      "testMatch is written as an enumerated exclude list of today's bun-test files instead of a .spec.ts allow-list, so EDGE-006's and EDGE-007's new .test.mjs files re-break collection the moment they land \u2014 the every-bun-file-excluded loop catches that because it walks the directory rather than a fixed list",
      "testMatch is narrowed so far it also drops real specs \u2014 the collected file count would no longer cover every .spec.ts on disk",
      "the assertion is satisfied against an explicit-path invocation, which already works today and proves nothing about the harness's bare directory-wide run"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "playwright-lane-with-bun-tests",
      "action": {
        "actor": "api_client",
        "steps": [
          "Walk packages/web/e2e and collect every .test.mjs whose source imports from `bun:test`",
          "Run a BARE `pnpm --filter @holocron/web exec playwright test --list` with NO path argument and parse its `Total: N tests in M files` line",
          "Run the harness green-suite invocation shape `playwright test --project=chromium --project=webkit --grep-invert=journeys/ --list` and parse the same line"
        ]
      },
      "end_state": {
        "must_observe": [
          "at least 2 bun:test files are found in the lane, including `packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs` by name",
          "the bare collection reports a file count greater than 0 and a test count greater than 0",
          "the bare collection lists every `.spec.ts` present on disk under packages/web/e2e",
          "the harness green-suite invocation shape also reports a file count greater than 0 and a test count greater than 0"
        ],
        "must_not_observe": [
          "the string `Received protocol 'bun:'` anywhere in the collection output",
          "`Total: 0 tests in 0 files` from either invocation",
          "any discovered bun:test file appearing among the collected Playwright test files",
          "a non-zero exit status from either collection pass"
        ]
      }
    }
  ]
}
```

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify |
|----|---------|-------------------|--------|
| TC-1 | AC-1 | All ten journey steps are reported and pass in one linear run, with step 10 named for the real platform unshare API. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep "journeys/j-cold-forward"` |
| TC-2 | AC-1 | Step 10 drives MCP-005's --document-id/--token revoke driver, and the origin GET for share-e2e-long moves from 200 to 404 across it. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep "journeys/j-cold-forward"` |
| TC-3 | AC-1 | The withdrawn response after the real revocation carries public, max-age=60, s-maxage=60 and cloudflare-cdn-cache-control: max-age=60, with zero sign-in affordances. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep "journeys/j-cold-forward"` |
| TC-4 | AC-1 | Step 3 fetches the card at the serving base using the path parsed from og:image, and the absolute host is asserted as a string rather than fetched. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep "journeys/j-cold-forward"` |
| TC-5 | AC-1 | The stale docblock at lines 489-492 no longer claims the real unshare cannot be driven, and no test.skip/fixme/fail token exists in the file. | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/j-cold-forward.spec.ts --policy .spec/e2e-policy/surface.json --governed` |
| TC-6 | AC-2 | grep -c -- '--grep-invert=journeys/' harness.mjs prints 0 and the managed suite runs the journey LAST with zero failures. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep "journeys/j-cold-forward"` |
| TC-7 | AC-1 | The coldboot checker passes with storageState { cookies: [], origins: [] } as the only empty-context form and no .wrangler/state deletion in the spec source. | `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/j-cold-forward.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` |

## READING LIST

- `packages/web/e2e/j-cold-forward.spec.ts:488-522` — The step-10 body that asserts a withdrawal it never causes — the defect this task fixes.
- `packages/web/e2e/j-cold-forward.spec.ts:489-492` — The docblock claim that is now factually stale and must be rewritten.
- `scripts/lib/e2e-web/harness.mjs:1118-1128` — The quarantine flag and the comment explaining why it is `journeys/` and not `^journeys/`.
- `packages/web/e2e/sprint-05/fixtures/revocation.ts:286` — ensureRevokedViaPlatformApi() — takes no arguments and hard-codes the other document, which is why a sprint-06 fixture is needed.
- `.spec/scenarios/journeys/j-cold-forward.scenario.md` — The ten steps, verbatim, including the 'via the real Library toggle' clause this sprint only half-discharges.

## DESIGN

**Pattern.** Consume the targetable driver through a thin sprint-06 fixture, rewrite the one step that lied, and change the harness from 'exclude the journey' to 'run the journey last and re-seed after'.

**Anti-pattern.** Un-quarantining without scheduling last. The journey really revokes share-e2e-long; running it mid-suite removes the document every sprint-02/03/04 spec depends on.

**Interaction notes.**

- This journey was deferred by sprint 05 with outstanding_ucs [UC-READ-06]. Sprint 06 is the sprint by whose end every UC it covers exists — its first and only chance to be proven.
- harness.mjs is also written by PLAT-014 (EXPECTED_SEED, wave A) and EDGE-005 (.dev.vars, wave B). Three different regions, three different waves.

## AGENT INSTRUCTIONS (TDD flow per AC)

For each AC in order: write the failing assertion FIRST, capture the RED log under `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/`, then implement the minimum that turns it green, then refactor. A file-absence failure (`no tests found`, `MODULE_NOT_FOUND`) is NOT an accepted RED proof — the assertion must fail on a VALUE.

**RED PROOF.** Run the identical run_cmd against current main BEFORE editing the file. The spec is 523 lines and deliberately RED, but red for the WRONG reason and that wrongness IS part of the proof: lines 488-522 drive no revocation — they goto(READER_URL) on the still-live share-e2e-long and assert .toBe(404), which fails against a 200 because the document is public. It is also quarantined by `--grep-invert=journeys/` at harness.mjs:1128, so it must be invoked BY FILE. Capture to `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/j-cold-forward.red.log`; the log MUST show step 10 failing with `expected 404, received 200` — the proof that the step asserts a withdrawal it never causes.

## VERIFICATION GATES

- **journey:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep "journeys/j-cold-forward"` — exit 0, 1 passed, all ten steps reported
- **quarantine removed:** `grep -c -- '--grep-invert=journeys/' scripts/lib/e2e-web/harness.mjs` — prints 0
- **managed suite:** `pnpm e2e:web` — exit 0, `0 failed`, journey among the passed titles and LAST in run order
- **corpus restored:** `pnpm seed:e2e --reset --json` — `"ok": true`, `"documents": 19`
- **governed surface:** `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/j-cold-forward.spec.ts --policy .spec/e2e-policy/surface.json --governed` — surface_ok=true, exit 0
- **governed coldboot:** `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/j-cold-forward.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` — coldboot_ok=true, exit 0

## REVIEW CRITERIA

- Confirm step 10 REALLY revokes before asserting the 404 — the pre-revocation 200 and the post-revocation 404 must both be observed.
- Confirm the revocation goes through MCP-005's driver and that this task does NOT write that script.
- Confirm the stale docblock at 489-492 was rewritten rather than left asserting a falsehood.
- Confirm the harness runs the journey LAST and re-seeds after — un-quarantining without scheduling would break sprint-02/03/04 specs mid-run.
- Confirm step 3 fetches the card at the SERVING base, never at the absolute host — a literal fetch would leave the harness and hit the live zone.
- Confirm the only empty-context form is storageState { cookies: [], origins: [] } and no .wrangler/state deletion appears in the spec source.

## DEPENDENCIES

- **Depends on:** READ06-001, READ06-002, MCP-005
- **Blocks:** —

## NOTES

- PRE-EXISTING BREAK, DISCHARGED HERE — NOT CAUSED BY SPRINT 06. `pnpm e2e:web` collects ZERO tests on main today. `packages/web/playwright.config.ts:27` sets `testDir: "./e2e"` with no `testMatch`, so Playwright's default pattern `**/*.@(spec|test).?(c|m)[jt]s?(x)` also matches `.test.mjs`; `packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs` imports `bun:test`, which Playwright's ESM loader cannot resolve, and the failure happens during COLLECTION so the whole suite reports `Total: 0 tests in 0 files`. The bun-test file landed in commit 03f35e266 (sprint-05 PLAT-013); sprint 06 neither introduced it nor made it worse. It surfaces here because FROZEN gate step 14 runs `pnpm e2e:web` and is READ06-003's, and because the harness's green suite (`scripts/lib/e2e-web/harness.mjs:1106-1129`) uses a BARE directory-wide invocation — the only shape that hits this. Explicit-path invocations still work, so the three locked sprint-06 flows were never blocked; only the green suite was. EDGE-006 and EDGE-007 each add another `bun:test` file to this same lane, so the fix must be an allow-list, not a list of today's offenders.

- DECLARED DEVIATION: step 10's scenario text says 'via the real Library toggle'. This sprint discharges the REVOCATION half only. The toggle as a UI affordance does not exist and remains owned by Sprint 12/14.

- DECLARED DEVIATION: the journey runs at 127.0.0.1:8788 against seeded data because it REVOKES a document and must never do that to the production corpus.

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ06-003",
  "tdd_mode": "red_first",
  "supersedes": ["packages/web/e2e/j-cold-forward.spec.ts"],
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "cold-journey-corpus": {
      "description": "The e2e corpus after `pnpm seed:e2e --reset` at seed_version 19: document 18 public under token share-e2e-long with title Edge Inference Cost Curves, a published instant of 2026-03-12T12:00:00.000Z, one citation row, heading anchors and figures. The reader context is a 390x844 light-mode browser with an empty storage state.",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --reset --json` prints `\"ok\": true`, `\"seed_version\": 19`, `\"documents\": 19`",
        "SELECT is_public FROM documents WHERE share_token = 'share-e2e-long' returns t",
        "curl of http://127.0.0.1:8788/d/share-e2e-long prints 200 BEFORE the journey runs"
      ]
    },
    "targetable-revoke-driver": {
      "description": "MCP-005's packages/web/scripts/revoke-e2e-shared-document.mjs accepting --document-id and --token, driving initialize then tools/call unshare_document over POST /mcp with Bearer $HOLO_KEY_MCP against the real platform origin.",
      "seed_method": "public_api",
      "records": [
        "HOLO_KEY_MCP is non-empty in the run environment",
        "the driver with --document-id \u2026b00000000012 --token share-e2e-long prints `post-revocation GET /article/share-e2e-long -> 404` and `revoke-e2e-shared-document: PASS`"
      ]
    },
    "playwright-lane-with-bun-tests": {
      "description": "packages/web/e2e exactly as it stands on disk at run time: 27 .spec.ts Playwright specs plus at least two bun:test .test.mjs files \u2014 sprint-05's shipped revoke-e2e-shared-document.test.mjs and this task's own playwright-collection.test.mjs, joined later by EDGE-006's edge-006-provisioning.test.mjs and EDGE-007's edge-007-cutover.test.mjs. No seeding, no service: this fixture is the checked-out working tree.",
      "seed_method": "cli",
      "records": [
        "find packages/web/e2e -name '*.test.mjs' | wc -l prints 2 or more",
        "grep -l \"from \\\"bun:test\\\"\" packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs prints that path"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the seeded corpus and a cold 390x844 light-mode context with empty storage WHEN the ten journey steps run in order THEN all ten pass \u2014 the no-JS fetch, the unfurl parse, the card fetch, provenance with zero gate affordances in the first screen, every figure decoded, the lightbox, the citation href, the heading-anchor copy resolved by a fresh second context, and a step-10 withdrawal that REALLY revokes before asserting the 404.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/j-cold-forward.spec.ts",
      "test_function": "journeys/j-cold-forward",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep \"journeys/j-cold-forward\"",
      "test_tier": "e2e",
      "verification_service": "Real Postgres seeded by `pnpm seed:e2e --reset` + real Hono platform origin at 127.0.0.1:4111 with HOLO_ORIGIN_REQUEST_LOG=1 and a run-scoped HOLO_KEY_MCP + built vinext Worker on real workerd at 127.0.0.1:8788 + the real MCP wire for the step-10 unshare",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "unit_test_justified": null,
      "scenario": {
        "id": "journeys/j-cold-forward",
        "primary": true,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "Real Postgres + real Hono origin + built vinext Worker on real workerd + real MCP wire",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "step 10 asserts a 404 without ever causing the withdrawal \u2014 the CURRENT defect, where a still-public document is expected to be gone",
            "the unshare is simulated by a direct database write or a stubbed driver rather than the real tools/call unshare_document wire",
            "the journey is left quarantined by --grep-invert=journeys/, so pnpm e2e:web reports green while never running it",
            "figures are omitted from the render and the scroll assertion passes against an empty column",
            "the card fetch is pointed at the absolute canonical host and silently leaves the harness, so a live-zone response is mistaken for a local pass"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "cold-journey-corpus",
            "action": {
              "actor": "ui",
              "steps": [
                "Fetch http://127.0.0.1:8788/d/share-e2e-long with no JavaScript and parse the raw HTML",
                "Parse the unfurl head, then fetch the card at the SERVING base using the PATH parsed from og:image",
                "Open the same URL in a 390x844 light-mode context with storageState { cookies: [], origins: [] }",
                "Assert provenance in the first screen, scroll the full column, open the lightbox, follow the citation href, copy a heading anchor and resolve it in a fresh second context"
              ]
            },
            "end_state": {
              "must_observe": [
                "the raw HTML carries the literal title `Edge Inference Cost Curves`",
                "og:title content == `Edge Inference Cost Curves`",
                "the card fetch returns status 200 with content-type `image/png`",
                "the provenance band carries the publisher literal `Shared from Holocron` and the date label `12 March 2026`",
                "0 sign-in or gate affordances in the first 844 pixels",
                "every figure in the column reports naturalWidth greater than 0 after the scroll",
                "the fresh second context lands with window.location.hash equal to the copied section slug and the heading's top edge within 844 pixels"
              ],
              "must_not_observe": [
                "0 figures decoded in the column",
                "a horizontal scrollbar on the 390-pixel viewport",
                "a Set-Cookie header on the public document response",
                "an empty provenance band with no publisher text",
                "a card fetch whose target host is docs.holocrnlib.com"
              ]
            }
          },
          {
            "start_ref": "targetable-revoke-driver",
            "action": {
              "actor": "api_client",
              "steps": [
                "Confirm GET /article/share-e2e-long against the origin returns 200 while the document is still public",
                "Drive the targetable revoke driver with --document-id 00000000-0000-4000-8000-b00000000012 --token share-e2e-long, really running tools/call unshare_document over POST /mcp",
                "Confirm the post-revocation origin GET returns 404",
                "Open the previously saved anchor URL in a fresh empty context and record status, body and cache headers"
              ]
            },
            "end_state": {
              "must_observe": [
                "the pre-revocation origin GET status == 200",
                "the driver prints `revoke-e2e-shared-document: PASS`",
                "the post-revocation origin GET status == 404",
                "the saved anchor answers status == 404",
                "the withdrawn copy matching `withdrawn|no longer available` appears exactly 1 time",
                "cache-control == `public, max-age=60, s-maxage=60`",
                "cloudflare-cdn-cache-control == `max-age=60`"
              ],
              "must_not_observe": [
                "any anchor whose text matches `sign ?in` on the withdrawn page",
                "a cache-control of `no-store` on the withdrawn response",
                "an empty withdrawn body of 0 characters",
                "a status of 200 on the saved anchor after the revocation"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the quarantine flag removed and the journey scheduled last WHEN `pnpm e2e:web` runs from a cold start THEN the suite reports zero failures with `journeys/j-cold-forward` among the passed titles, and the corpus is restorable afterwards by a single `pnpm seed:e2e --reset`.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/j-cold-forward.spec.ts",
      "test_function": "journeys/j-cold-forward",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep \"journeys/j-cold-forward\"",
      "test_tier": "e2e",
      "verification_service": "Managed harness `pnpm e2e:web` \u2014 cold-booted real Postgres, real Hono origin, built vinext Worker on real workerd, with the run-scoped .dev.vars",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "unit_test_justified": null,
      "scenario": {
        "id": "journeys/j-cold-forward-runs-inside-the-managed-harness",
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "Managed harness: cold-booted real Postgres + real Hono origin + built vinext Worker on real workerd",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "--grep-invert=journeys/ is left at harness.mjs:1128, so the managed suite reports green while the journey is silently omitted",
            "the journey is un-quarantined but NOT scheduled last, so its real revocation of share-e2e-long removes the document every sprint-02/03/04 spec depends on mid-run",
            "the un-quarantine is achieved by DELETING the journey spec instead of running it",
            "the harness stops restoring the corpus, leaving the seeded row absent for the next run"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "cold-journey-corpus",
            "action": {
              "actor": "cli",
              "steps": [
                "Run grep -c -- '--grep-invert=journeys/' scripts/lib/e2e-web/harness.mjs",
                "Run pnpm e2e:web from a cold start and capture the full summary",
                "Run pnpm seed:e2e --reset --json afterwards and capture the result"
              ]
            },
            "end_state": {
              "must_observe": [
                "the grep count == 0",
                "the managed suite summary reports `0 failed`",
                "`journeys/j-cold-forward` appears exactly 1 time among the passed titles",
                "the journey is the LAST title in the run order, at index `-1` of the reported pass list",
                "the post-run pnpm seed:e2e --reset --json prints `\"ok\": true` and `\"documents\": 19`"
              ],
              "must_not_observe": [
                "a nonzero failed count in the summary",
                "0 occurrences of journeys/j-cold-forward in the passed titles",
                "a sprint-02, sprint-03 or sprint-04 spec failing because share-e2e-long was unshared before it ran",
                "the string `--grep-invert` surviving anywhere in harness.mjs"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "All ten journey steps are reported and pass in one linear run, with step 10 named for the real platform unshare API.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep \"journeys/j-cold-forward\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "Step 10 drives MCP-005's --document-id/--token revoke driver, and the origin GET for share-e2e-long moves from 200 to 404 across it.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep \"journeys/j-cold-forward\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The withdrawn response after the real revocation carries public, max-age=60, s-maxage=60 and cloudflare-cdn-cache-control: max-age=60, with zero sign-in affordances.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep \"journeys/j-cold-forward\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "Step 3 fetches the card at the serving base using the path parsed from og:image, and the absolute host is asserted as a string rather than fetched.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep \"journeys/j-cold-forward\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "The stale docblock at lines 489-492 no longer claims the real unshare cannot be driven, and no test.skip/fixme/fail token exists in the file.",
      "maps_to_ac": "AC-1",
      "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/j-cold-forward.spec.ts --policy .spec/e2e-policy/surface.json --governed"
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "grep -c -- '--grep-invert=journeys/' harness.mjs prints 0 and the managed suite runs the journey LAST with zero failures.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep \"journeys/j-cold-forward\""
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "The coldboot checker passes with storageState { cookies: [], origins: [] } as the only empty-context form and no .wrangler/state deletion in the spec source.",
      "maps_to_ac": "AC-1",
      "verify": "python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/j-cold-forward.spec.ts --policy .spec/e2e-policy/coldboot.json --governed"
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN bun:test `.test.mjs` files sitting in the Playwright lane beside the specs WHEN a BARE `playwright test --list` runs over the whole `packages/web/e2e` directory THEN it reports a non-zero test and file count with every `.spec.ts` on disk collected and every bun-test file excluded \u2014 discharging the PRE-EXISTING collection failure that makes `pnpm e2e:web` return `Total: 0 tests in 0 files` and gate step 14 unpassable.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-06/playwright-collection.test.mjs",
      "test_function": "READ06-003 AC-3: a bare collection over the whole lane is non-zero with bun-test files present",
      "verify": "bun test packages/web/e2e/sprint-06/playwright-collection.test.mjs -t \"READ06-003 AC-3\"",
      "test_tier": "integration",
      "verification_service": "The real @playwright/test 1.62.1 CLI collecting the real packages/web/e2e directory on disk with the real bun:test files present, driven from a real `bun test` process",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "unit_test_justified": null,
      "scenario": {
        "id": "READ06-003/the-playwright-lane-collects-with-bun-tests-beside-it",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "The real @playwright/test 1.62.1 CLI performing a real collection pass over the real packages/web/e2e directory on disk, with the real bun:test files present, driven from a real bun test process. No mocks, no fixtures, no synthesized directory.",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "testMatch is absent from packages/web/playwright.config.ts, so Playwright's default pattern still matches .test.mjs, the bun:test import fails ESM resolution during collection and the bare --list prints `Total: 0 tests in 0 files` \u2014 the state of main today",
            "the break is 'fixed' by DELETING or RELOCATING packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs out of the lane, which the bunTestFiles>=2 and toContain assertions reject by name",
            "testMatch is written as an enumerated exclude list of today's bun-test files instead of a .spec.ts allow-list, so EDGE-006's and EDGE-007's new .test.mjs files re-break collection the moment they land \u2014 the every-bun-file-excluded loop catches that because it walks the directory rather than a fixed list",
            "testMatch is narrowed so far it also drops real specs \u2014 the collected file count would no longer cover every .spec.ts on disk",
            "the assertion is satisfied against an explicit-path invocation, which already works today and proves nothing about the harness's bare directory-wide run"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "playwright-lane-with-bun-tests",
            "action": {
              "actor": "api_client",
              "steps": [
                "Walk packages/web/e2e and collect every .test.mjs whose source imports from `bun:test`",
                "Run a BARE `pnpm --filter @holocron/web exec playwright test --list` with NO path argument and parse its `Total: N tests in M files` line",
                "Run the harness green-suite invocation shape `playwright test --project=chromium --project=webkit --grep-invert=journeys/ --list` and parse the same line"
              ]
            },
            "end_state": {
              "must_observe": [
                "at least 2 bun:test files are found in the lane, including `packages/web/e2e/sprint-05/revoke-e2e-shared-document.test.mjs` by name",
                "the bare collection reports a file count greater than 0 and a test count greater than 0",
                "the bare collection lists every `.spec.ts` present on disk under packages/web/e2e",
                "the harness green-suite invocation shape also reports a file count greater than 0 and a test count greater than 0"
              ],
              "must_not_observe": [
                "the string `Received protocol 'bun:'` anywhere in the collection output",
                "`Total: 0 tests in 0 files` from either invocation",
                "any discovered bun:test file appearing among the collected Playwright test files",
                "a non-zero exit status from either collection pass"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "TC-8",
      "type": "test_criterion",
      "description": "packages/web/playwright.config.ts carries `testMatch: \"**/*.spec.ts\"` as an ALLOW-list, so every current and future bun-test file in the lane is excluded by construction rather than by an enumerated list anyone can forget to update.",
      "maps_to_ac": "AC-3",
      "verify": "bun test packages/web/e2e/sprint-06/playwright-collection.test.mjs -t \"READ06-003 AC-3\""
    }
  ]
}
-->

> **Driver note (2026-09-12, from EDGE-005 cycle 1):** the managed harness now boots the built Worker with `PUBLIC_DOCS_ORIGIN=https://docs.holocrnlib.com` bound (EDGE-005). `j-cold-forward.spec.ts` — in YOUR write set — fetches the head's `og:image` absolutely (`fetchCardPng(request, …)`); under the bound harness that targets the production literal. Apply the same serving-base re-rooting FIX-EDGE-005-1 applies to `no-figure-unfurl.spec.ts` (derive expected card URLs from the harness serving origin / `E2E_BASE_URL`, assertion strength unchanged) as part of the revival.

## Correction (GATE06-AMEND cycle 4, 2026-09-12)

This task's WRITE-ALLOWED modified a file that already existed at sprint planning time (packages/web/e2e/j-cold-forward.spec.ts), which its own REQUIREMENT-CONTRACT never declared in `supersedes`. `flow_coverage_check.py --task-plan` correctly flagged this as `SUPERSEDE_UNDECLARED` when GATE06-AMEND's cycle-4 reconstruction script checked existence against SPRINT.md's own `planned_from_source_sha` rather than inferring from current disk state. The `supersedes` field above has been added retroactively to close the finding; no behavior, code, or acceptance criterion in this task changes.
