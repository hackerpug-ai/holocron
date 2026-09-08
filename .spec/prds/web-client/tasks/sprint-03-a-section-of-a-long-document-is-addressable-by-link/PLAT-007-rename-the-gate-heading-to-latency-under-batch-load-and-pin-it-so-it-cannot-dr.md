# PLAT-007: Rename the gate heading to `Latency under batch load` and pin it so it cannot drift

> **Sprint:** [sprint-03-a-section-of-a-long-document-is-addressable-by-link](./SPRINT.md)
> **Agent:** `mastra-implementer` · **Type:** INFRA · **Points:** 2 · **Wave:** A
> **Status:** ✅ Completed
> **Commit:** d97792a0c9bcf19a00a90cb19d5b5de64e78e867 · **Priority:** P1
> **Proposed By:** `mastra-planner`
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> **SEEDED_EVIDENCE_REQUIRED:** yes

## Specification

**Objective.** Make the heading named by the sprint gate, by T-READ-015 and by the locked UC-READ-04 scenario actually exist in the seeded long-form document, and pin its identity to an exported constant so a later fixture edit cannot rename the gate out from under itself.

**Success state.** `/d/share-e2e-long` served by the built Worker shows `Latency under batch load` as its third section heading with `id="latency-under-batch-load"`, `Batch size and the knee of the curve` appears nowhere, all three PLAT-005 pins still pass unedited, and a mutation of the heading line turns the new pin RED.


## Critical constraints

**MUST**
- Keep the sentence `Batch size above 32 stops improving throughput on the smaller node` byte-identical, in place, inside the renamed section.
- Rewrite ONLY the renamed section's opening clause so the prose opens on latency under batch load rather than on batching-as-a-lever; leave the rest of the section's two paragraphs alone.
- Keep the file at 14 `^## ` lines and at or above 4,200 whitespace-separated tokens (measured 4,924 after the rename).

**NEVER**
- NEVER add a fifteenth heading. `seed-e2e.test.ts` PLAT-005 AC-1 asserts exactly fourteen and the locked UC-READ-04 scenario's must_observe demands `14` outline entries.
- NEVER edit, soften or skip any PLAT-005 assertion to make the rename pass. The rename must satisfy the pins, not move them.
- NEVER open `packages/platform/src/db/seed-e2e.ts` — PLAT-008 owns it in this same wave.
- NEVER edit any file under `.spec/scenarios/` (operator ruling 3).

**STRICTLY**
- The new pin must import both constants from `long-form-gate-heading.ts`; re-declaring the literal inside the test file makes the assertion a tautology and is a review failure.
- AC-4's RED capture must be taken against a mutated working copy and the mutation reverted with `git checkout --` before the task closes; a dirty fixture is not an acceptable end state.
- TYPE RULING (operator, round 3): this task is `task_type: INFRA` because it ships seed/fixture DATA and its pins, not a product code path. It is NOT an evidence dodge and must not become one — `tdd_mode` stays `red_first` and `requires_seeded_evidence` stays `true` (SKILL.md:1122-1125 computes Axis B from `task_type == "FEATURE"` OR any AC carrying a scenario, and every AC here carries one). Every AC below is still proven against the REAL running origin, the REAL built Worker and REAL Postgres. Re-typing to escape seeded evidence is a governance violation.

## Acceptance criteria

#### AC-1 — The gate heading is the one the reader sees, on the built Worker

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `integration`
> **VERIFICATION_SERVICE:** built vinext Worker (workerd) on 127.0.0.1:8788 + Hono origin on 127.0.0.1:4111 + real Postgres

**GIVEN** the seed has run and the built Worker is serving `/d/share-e2e-long` on 127.0.0.1:8788
**WHEN** the page HTML is fetched and its `## `-derived headings are read
**THEN** the third section heading is `Latency under batch load` with `id="latency-under-batch-load"`, and `Batch size and the knee of the curve` occurs 0 times

- **TEST_FILE:** `packages/platform/tests/integration/service/long-form-gate-heading.test.ts`
- **TEST_FUNCTION:** `serves the gate heading with the pinned slug on both the origin and the built Worker`
- **VERIFY:** `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/long-form-gate-heading.test.ts -t "serves the gate heading with the pinned slug on both the origin and the built Worker"`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-PLAT-007-1",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "built vinext Worker (workerd) on 127.0.0.1:8788 + Hono origin on 127.0.0.1:4111 + real Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the rename is not applied and the fixture still carries `## Batch size and the knee of the curve`",
      "the heading text is edited but `HeadingAnchor`/the heading renderer is disconnected so no `id=` attribute is emitted",
      "the assertion is made against the committed fixture bytes instead of the running Worker, so a stale or empty database still passes",
      "the seed is not re-run, leaving the old body in Postgres"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-long-renamed",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET http://127.0.0.1:4111/article/share-e2e-long with `Accept: text/html`",
          "GET http://127.0.0.1:8788/d/share-e2e-long"
        ]
      },
      "end_state": {
        "must_observe": [
          "the origin response contains `<h2 id=\"latency-under-batch-load\">` exactly `1` time",
          "the Worker response contains `id=\"latency-under-batch-load\"` exactly `1` time",
          "the visible heading text is `Latency under batch load` on both responses",
          "both responses still contain `14` `<h2` elements"
        ],
        "must_not_observe": [
          "`0` occurrences of `id=\"latency-under-batch-load\"` on either response",
          "any occurrence of the string `Batch size and the knee of the curve`",
          "an empty `id=\"\"` on the gate heading"
        ]
      }
    },
    {
      "start_ref": "share-e2e-long-head",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET http://127.0.0.1:8788/d/share-e2e-long against today's HEAD fixture (the RED capture)"
        ]
      },
      "end_state": {
        "must_observe": [
          "the Worker response contains `Batch size and the knee of the curve` exactly `1` time",
          "the Worker response contains `id=\"latency-under-batch-load\"` exactly `0` times, which is the recorded RED diff"
        ],
        "must_not_observe": [
          "`id=\"latency-under-batch-load\"` present before the rename lands",
          "an empty response body"
        ]
      }
    }
  ]
}
```
</details>

#### AC-2 — All three PLAT-005 fixture pins survive the rename with their assertions unedited

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `integration`
> **VERIFICATION_SERVICE:** vitest live lane over the committed fixture bytes

**GIVEN** the renamed fixture and the three PLAT-005 assertions in `seed-e2e.test.ts` exactly as committed
**WHEN** the PLAT-005 describe block is run
**THEN** `14` h2 lines, `>= 4200` words (4,924) and the byte-identical throughput sentence all still pass, with 0 lines of those assertions edited

- **TEST_FILE:** `packages/platform/src/cli/__tests__/seed-e2e.test.ts`
- **TEST_FUNCTION:** `AC-2: fixture body is at least 4200 words and carries the exact throughput sentence`
- **VERIFY:** `pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "AC-2: fixture body is at least 4200 words and carries the exact throughput sentence"`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-PLAT-007-2",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "vitest live lane (`--project live`) reading the committed fixture file bytes",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the rename is implemented by DELETING the heading line, which drops the h2 count to 13",
      "the throughput sentence is reworded or re-wrapped so it is no longer byte-identical",
      "the section's prose is deleted rather than its opening clause rewritten, dropping the word count below 4200",
      "the three PLAT-005 assertions are edited or removed to make the rename pass, i.e. the pin is deleted instead of satisfied"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-long-renamed",
      "action": {
        "actor": "cli_user",
        "steps": [
          "pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"AC-1: fixture body has zero h1 lines and exactly fourteen h2 lines\"",
          "pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"AC-2: fixture body is at least 4200 words and carries the exact throughput sentence\""
        ]
      },
      "end_state": {
        "must_observe": [
          "`exactly fourteen h2 lines` asserts `14` and passes",
          "the word count is `4924`, which is `>= 4200`",
          "`body.includes('Batch size above 32 stops improving throughput on the smaller node')` is `true`",
          "`git diff -U0 packages/platform/src/cli/__tests__/seed-e2e.test.ts | grep -cE '^[+-].*(fourteen|4200|Batch size above 32)'` prints `0`"
        ],
        "must_not_observe": [
          "a word count of `4200` or lower",
          "an h2 count of `13` or `15`",
          "`0` occurrences of the throughput sentence",
          "a softened matcher such as toContain replacing the exact equality"
        ]
      }
    }
  ]
}
```
</details>

#### AC-3 — The gate heading is pinned to an exported constant, so it cannot be renamed away silently

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `integration`
> **VERIFICATION_SERVICE:** vitest live lane over the committed fixture bytes + the exported constants module

**GIVEN** `packages/platform/src/db/fixtures/long-form-gate-heading.ts` exporting `E2E_LONG_FORM_GATE_HEADING` and `E2E_LONG_FORM_GATE_HEADING_SLUG`
**WHEN** the new pin in `seed-e2e.test.ts` runs against the committed fixture
**THEN** exactly one `## ` line equals the constant, and the slug constant is `latency-under-batch-load`, which both slug algorithms produce

- **TEST_FILE:** `packages/platform/src/cli/__tests__/seed-e2e.test.ts`
- **TEST_FUNCTION:** `AC-6: exactly one h2 line equals E2E_LONG_FORM_GATE_HEADING and its slug is the pinned value`
- **VERIFY:** `pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "AC-6: exactly one h2 line equals E2E_LONG_FORM_GATE_HEADING and its slug is the pinned value"`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-PLAT-007-3",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "vitest live lane (`--project live`) reading the committed fixture bytes and the exported constants module",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the constant is declared but never asserted against the fixture, leaving a decorative export",
      "the pin asserts `>= 1` occurrences instead of exactly `1`, so a duplicated heading passes",
      "the slug constant is hardcoded in the test file instead of imported, making the assertion a tautology",
      "the constants module is absent or exports an empty string"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-long-renamed",
      "action": {
        "actor": "cli_user",
        "steps": [
          "pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"AC-6: exactly one h2 line equals E2E_LONG_FORM_GATE_HEADING and its slug is the pinned value\""
        ]
      },
      "end_state": {
        "must_observe": [
          "`E2E_LONG_FORM_GATE_HEADING` equals `Latency under batch load`",
          "the count of `## ` lines equal to that constant is exactly `1`",
          "`E2E_LONG_FORM_GATE_HEADING_SLUG` equals `latency-under-batch-load`",
          "the origin algorithm and the web algorithm both map the constant to `latency-under-batch-load`, so the two agree on `1` of `1` inputs"
        ],
        "must_not_observe": [
          "`0` `## ` lines matching the constant",
          "a slug constant of `` or `section`",
          "`2` or more matching heading lines"
        ]
      }
    }
  ]
}
```
</details>

#### AC-4 — The pin bites: renaming the gate heading in the fixture turns it RED

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `integration`
> **VERIFICATION_SERVICE:** vitest live lane over a deliberately mutated working copy of the committed fixture

**GIVEN** the landed pin and a working copy whose gate heading has been mutated to `## Latency under batching load`
**WHEN** the pin is re-run against the mutated fixture
**THEN** it fails with a named message identifying the drift, and the run reports 1 failed

- **TEST_FILE:** `packages/platform/src/cli/__tests__/seed-e2e.test.ts`
- **TEST_FUNCTION:** `AC-6: exactly one h2 line equals E2E_LONG_FORM_GATE_HEADING and its slug is the pinned value`
- **VERIFY:** `pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "AC-6: exactly one h2 line equals E2E_LONG_FORM_GATE_HEADING and its slug is the pinned value"   # run against the mutated working copy; expects: 1 failed`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-PLAT-007-4",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "vitest live lane (`--project live`) over a mutated working copy of the committed fixture",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the pin is a no-op assertion that passes on any fixture, i.e. a static shell",
      "the pin reads the constant from the fixture it is checking, so mutation moves both sides together and nothing fails",
      "the assertion is wrapped in a try/catch that swallows the mismatch",
      "the mutated case is skipped rather than run"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "gate-heading-mutated",
      "action": {
        "actor": "cli_user",
        "steps": [
          "sed -i '' 's/^## Latency under batch load$/## Latency under batching load/' packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md",
          "pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"AC-6: exactly one h2 line equals E2E_LONG_FORM_GATE_HEADING and its slug is the pinned value\"",
          "git checkout -- packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md"
        ]
      },
      "end_state": {
        "must_observe": [
          "the run reports `1 failed`",
          "the failure message names the expected value `Latency under batch load` against the received count `0`",
          "after `git checkout --`, a re-run reports `1 passed`"
        ],
        "must_not_observe": [
          "`0 failed` on the mutated fixture",
          "a skipped or todo test in place of a failure",
          "an empty failure message with no expected/received values"
        ]
      }
    }
  ]
}
```
</details>

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 | The running origin serves the gate heading with the pinned slug. | AC-1 | `curl -s -H 'Accept: text/html' http://127.0.0.1:4111/article/share-e2e-long | grep -c 'id="latency-under-batch-load"'   # expects: 1   (RED baseline: 0)` |
| TC-2 | The built Worker serves the gate heading text and no longer serves the old one. | AC-1 | `curl -s http://127.0.0.1:8788/d/share-e2e-long | grep -c 'Batch size and the knee of the curve'   # expects: 0   (RED baseline: 1)` |
| TC-3 | The h2 count is unchanged at fourteen after the rename. | AC-2 | `grep -c '^## ' packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md   # expects: 14` |
| TC-4 | The pinned throughput sentence is still byte-identical inside the renamed section. | AC-2 | `grep -c 'Batch size above 32 stops improving throughput on the smaller node' packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md   # expects: 1` |
| TC-5 | No PLAT-005 assertion was weakened or skipped to make the rename pass. | AC-2 | `git diff -U0 packages/platform/src/cli/__tests__/seed-e2e.test.ts | grep -cE '^\+.*(toBeGreaterThan|toBeLessThan|toContain|expect\.any|\.skip|\.todo|toBeTruthy)'   # expects: 0` |
| TC-6 | The pin is proven to fail on a drifted fixture before it is trusted. | AC-4 | `sed -i '' 's/^## Latency under batch load$/## Latency under batching load/' packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md && pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "AC-6: exactly one h2 line equals E2E_LONG_FORM_GATE_HEADING and its slug is the pinned value"; git checkout -- packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md   # expects: 1 failed, then a clean tree` |

## Reading list

- packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md lines 11-19 — the section being renamed; line 13 is the heading, the pinned throughput sentence sits mid-paragraph on line 15
- packages/platform/src/cli/__tests__/seed-e2e.test.ts lines 837-889 — the PLAT-005 describe block; the new pin lands as AC-6 in this block
- packages/platform/src/http/article.ts lines 437-447 and 571-586 — how the origin mints `<hN id>` from a heading, and the slugifyText grammar
- packages/web/components/organisms/DocumentBody.tsx lines 30-37 and 129-139 — the web slugify and the h2-only override
- .spec/prds/web-client/ROADMAP.md lines 318-341 — the sprint gate sentence and its capability line
- vitest.workspace.ts lines 140-149 — seed-e2e.test.ts is EXCLUDED from the unit lane and included in the LIVE lane, so `--project live` is the correct project (the round-2 brief's `--project integration` shape is right for `packages/platform/tests/integration/**` files, not for this one)

## Guardrails

**WRITE-ALLOWED**
- packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md (MODIFY)
- packages/platform/src/db/fixtures/long-form-gate-heading.ts (NEW)
- packages/platform/src/cli/__tests__/seed-e2e.test.ts (MODIFY — add AC-6 only)
- packages/platform/tests/integration/service/long-form-gate-heading.test.ts (NEW)

**WRITE-PROHIBITED**
- packages/platform/src/db/seed-e2e.ts (PLAT-008 owns it this wave)
- packages/platform/src/http/article.ts (PLAT-009 owns it this wave)
- packages/platform/tests/fixtures/sprint29/** (the frozen mk6 comparator)
- .spec/scenarios/** (operator ruling 3)
- packages/web/** (READ04-001/002/003, DESIGN-010 own it)

## Design

**References**
- .spec/prds/web-client/ROADMAP.md#sprint-03-deep-link-into-a-long-document

**Interaction notes.** No UI change. The reader-visible delta is the heading text and its fragment; the anchor control, its hover reveal and `:target` scrolling already work today and must not be touched.

**Pattern.** Committed fixture + exported identity constant + a pin that reads both — the same shape PLAT-005 used for `E2E_LONG_FORM_CITATION_SOURCE_URL`.

**Pattern source.** `packages/platform/src/db/seed-e2e.ts:178 (E2E_LONG_FORM_CITATION_SOURCE_URL) pinned at packages/platform/src/cli/__tests__/seed-e2e.test.ts:857`

**Anti-pattern.** Hardcoding `Latency under batch load` a second time inside the test file. That makes the pin assert a literal against itself and it will not catch fixture drift — the exact failure mode this task exists to close.

## Verification gates

- G-1: `pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts` — 0 failed, 0 skipped in the PLAT-005 block.  _(service: committed fixture bytes)_
- G-2: `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/long-form-gate-heading.test.ts` — 0 failed.  _(service: real origin 4111 + built Worker 8788 + real Postgres)_
- G-3: the AC-4 mutation run is captured as `red_proof` and the working tree is clean afterwards (`git status --porcelain packages/platform/src/db/fixtures/` prints nothing).  _(service: git working tree)_
- G-4: `git diff --name-only` lists only paths from `write_allowed`.  _(service: git working tree)_
- G-5: `pnpm lint` and `pnpm typecheck` clean.  _(service: biome + tsgo)_

## Capability & boundary

- **touches_capabilities:** ['CAP-EDGE-01']
- **provides:** ['fixture:gate-heading@share-e2e-long#latency-under-batch-load', 'constants:E2E_LONG_FORM_GATE_HEADING + E2E_LONG_FORM_GATE_HEADING_SLUG']
- **consumes:** ['seed:E2E_SEED_VERSION bump to 16 (owned by PLAT-008 this wave — one bump covers both v16 seed-content changes)']

**Boundary contracts**
- seed-e2e.test.ts PLAT-005 AC-1 (exactly fourteen `^## ` lines) passes with ZERO edits to that assertion
- seed-e2e.test.ts PLAT-005 AC-2 (>= 4200 words AND the exact throughput sentence) passes with ZERO edits to that assertion
- seed-e2e.test.ts PLAT-005 AC-3/AC-4/AC-5 (citation link, 18 documents, exactly the three share-e2e tokens) untouched
- packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json stays valid: 4026 bytes, sha256 8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9 — unreachable from document 18
- `E2E_SEED_VERSION` is bumped to 16 exactly once for this wave, by PLAT-008 in `seed-e2e.ts`; PLAT-007 must NOT open that file (same-wave write-path disjointness)
- the `.spec/scenarios/UC-READ-04/...` file is NOT edited — its hard-coded `#latency-under-batch-load` is already correct because both slug algorithms map `Latency under batch load` to that value

## Coding standards

- Biome formatting; no new dependency.
- The constants module is two `export const` declarations and a doc comment naming the gate and the scenario that consume them — no functions, no re-exports, no barrel.
- The new pin uses hard equality (`toBe` / `toEqual`), never `toContain` or `toBeGreaterThan`.

## Dependencies

- **depends_on:** —
- **blocks:** ['READ04-004', 'READ04-005']

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "PLAT-007",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seed_command": "pnpm seed:e2e --json",
    "origin_command": "bun packages/platform/src/index.ts   # 127.0.0.1:4111",
    "worker_command": "pnpm --filter @holocron/web build:worker && pnpm --filter @holocron/web dev:worker   # 127.0.0.1:8788",
    "share-e2e-long-renamed": {
      "description": "`share-e2e-long` (seeded document 18) published from the committed fixture `packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md` AFTER the rename: 14 `## ` lines, the third of which is `## Latency under batch load`, 4,924 whitespace-separated tokens, and the sentence `Batch size above 32 stops improving throughput on the smaller node` byte-identical inside that renamed section",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --json` reports `\"documents\": 18` and writes the row at token `share-e2e-long`",
        "`grep -c '^## ' packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md` prints `14`",
        "`curl -s http://127.0.0.1:4111/article/share-e2e-long | grep -c 'id=\"latency-under-batch-load\"'` prints `1`",
        "`curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8788/d/share-e2e-long` prints `200`"
      ]
    },
    "share-e2e-long-head": {
      "description": "The SAME fixture at today's HEAD, before the rename: its third `## ` line is `## Batch size and the knee of the curve` and the string `Latency under batch load` occurs 0 times in the whole 30.8 KB file",
      "seed_method": "cli",
      "records": [
        "`grep -c 'Batch size and the knee of the curve' packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md` prints `1` at HEAD",
        "`grep -c 'Latency under batch load' packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md` prints `0` at HEAD",
        "the file is 4,928 whitespace-separated tokens at HEAD"
      ]
    },
    "gate-heading-mutated": {
      "description": "A deliberately corrupted working copy of the committed fixture in which the gate heading line has been edited to `## Latency under batching load` (one extra syllable) while `long-form-gate-heading.ts` still exports `Latency under batch load` — the drift the pin exists to catch",
      "seed_method": "cli",
      "records": [
        "`sed -i '' 's/^## Latency under batch load$/## Latency under batching load/' packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md` applied to the working tree",
        "`git diff --stat -- packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md` shows 1 changed line",
        "the mutation is reverted with `git checkout --` after the RED capture"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the seed has run and the built Worker is serving `/d/share-e2e-long` on 127.0.0.1:8788 WHEN the page HTML is fetched and its `## `-derived headings are read THEN the third section heading is `Latency under batch load` with `id=\"latency-under-batch-load\"`, and `Batch size and the knee of the curve` occurs 0 times",
      "maps_to_ac": null,
      "flow_ref": null,
      "test_file": "packages/platform/tests/integration/service/long-form-gate-heading.test.ts",
      "test_function": "serves the gate heading with the pinned slug on both the origin and the built Worker",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/long-form-gate-heading.test.ts -t \"serves the gate heading with the pinned slug on both the origin and the built Worker\"",
      "test_tier": "integration",
      "verification_service": "built vinext Worker (workerd) on 127.0.0.1:8788 + Hono origin on 127.0.0.1:4111 + real Postgres",
      "surface_policy": null,
      "scenario": {
        "id": "SC-PLAT-007-1",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "built vinext Worker (workerd) on 127.0.0.1:8788 + Hono origin on 127.0.0.1:4111 + real Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the rename is not applied and the fixture still carries `## Batch size and the knee of the curve`",
            "the heading text is edited but `HeadingAnchor`/the heading renderer is disconnected so no `id=` attribute is emitted",
            "the assertion is made against the committed fixture bytes instead of the running Worker, so a stale or empty database still passes",
            "the seed is not re-run, leaving the old body in Postgres"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-long-renamed",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET http://127.0.0.1:4111/article/share-e2e-long with `Accept: text/html`",
                "GET http://127.0.0.1:8788/d/share-e2e-long"
              ]
            },
            "end_state": {
              "must_observe": [
                "the origin response contains `<h2 id=\"latency-under-batch-load\">` exactly `1` time",
                "the Worker response contains `id=\"latency-under-batch-load\"` exactly `1` time",
                "the visible heading text is `Latency under batch load` on both responses",
                "both responses still contain `14` `<h2` elements"
              ],
              "must_not_observe": [
                "`0` occurrences of `id=\"latency-under-batch-load\"` on either response",
                "any occurrence of the string `Batch size and the knee of the curve`",
                "an empty `id=\"\"` on the gate heading"
              ]
            }
          },
          {
            "start_ref": "share-e2e-long-head",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET http://127.0.0.1:8788/d/share-e2e-long against today's HEAD fixture (the RED capture)"
              ]
            },
            "end_state": {
              "must_observe": [
                "the Worker response contains `Batch size and the knee of the curve` exactly `1` time",
                "the Worker response contains `id=\"latency-under-batch-load\"` exactly `0` times, which is the recorded RED diff"
              ],
              "must_not_observe": [
                "`id=\"latency-under-batch-load\"` present before the rename lands",
                "an empty response body"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the renamed fixture and the three PLAT-005 assertions in `seed-e2e.test.ts` exactly as committed WHEN the PLAT-005 describe block is run THEN `14` h2 lines, `>= 4200` words (4,924) and the byte-identical throughput sentence all still pass, with 0 lines of those assertions edited",
      "maps_to_ac": null,
      "flow_ref": null,
      "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
      "test_function": "AC-2: fixture body is at least 4200 words and carries the exact throughput sentence",
      "verify": "pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"AC-2: fixture body is at least 4200 words and carries the exact throughput sentence\"",
      "test_tier": "integration",
      "verification_service": "vitest live lane over the committed fixture bytes",
      "surface_policy": null,
      "scenario": {
        "id": "SC-PLAT-007-2",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "vitest live lane (`--project live`) reading the committed fixture file bytes",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the rename is implemented by DELETING the heading line, which drops the h2 count to 13",
            "the throughput sentence is reworded or re-wrapped so it is no longer byte-identical",
            "the section's prose is deleted rather than its opening clause rewritten, dropping the word count below 4200",
            "the three PLAT-005 assertions are edited or removed to make the rename pass, i.e. the pin is deleted instead of satisfied"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-long-renamed",
            "action": {
              "actor": "cli_user",
              "steps": [
                "pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"AC-1: fixture body has zero h1 lines and exactly fourteen h2 lines\"",
                "pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"AC-2: fixture body is at least 4200 words and carries the exact throughput sentence\""
              ]
            },
            "end_state": {
              "must_observe": [
                "`exactly fourteen h2 lines` asserts `14` and passes",
                "the word count is `4924`, which is `>= 4200`",
                "`body.includes('Batch size above 32 stops improving throughput on the smaller node')` is `true`",
                "`git diff -U0 packages/platform/src/cli/__tests__/seed-e2e.test.ts | grep -cE '^[+-].*(fourteen|4200|Batch size above 32)'` prints `0`"
              ],
              "must_not_observe": [
                "a word count of `4200` or lower",
                "an h2 count of `13` or `15`",
                "`0` occurrences of the throughput sentence",
                "a softened matcher such as toContain replacing the exact equality"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN `packages/platform/src/db/fixtures/long-form-gate-heading.ts` exporting `E2E_LONG_FORM_GATE_HEADING` and `E2E_LONG_FORM_GATE_HEADING_SLUG` WHEN the new pin in `seed-e2e.test.ts` runs against the committed fixture THEN exactly one `## ` line equals the constant, and the slug constant is `latency-under-batch-load`, which both slug algorithms produce",
      "maps_to_ac": null,
      "flow_ref": null,
      "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
      "test_function": "AC-6: exactly one h2 line equals E2E_LONG_FORM_GATE_HEADING and its slug is the pinned value",
      "verify": "pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"AC-6: exactly one h2 line equals E2E_LONG_FORM_GATE_HEADING and its slug is the pinned value\"",
      "test_tier": "integration",
      "verification_service": "vitest live lane over the committed fixture bytes + the exported constants module",
      "surface_policy": null,
      "scenario": {
        "id": "SC-PLAT-007-3",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "vitest live lane (`--project live`) reading the committed fixture bytes and the exported constants module",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the constant is declared but never asserted against the fixture, leaving a decorative export",
            "the pin asserts `>= 1` occurrences instead of exactly `1`, so a duplicated heading passes",
            "the slug constant is hardcoded in the test file instead of imported, making the assertion a tautology",
            "the constants module is absent or exports an empty string"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-long-renamed",
            "action": {
              "actor": "cli_user",
              "steps": [
                "pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"AC-6: exactly one h2 line equals E2E_LONG_FORM_GATE_HEADING and its slug is the pinned value\""
              ]
            },
            "end_state": {
              "must_observe": [
                "`E2E_LONG_FORM_GATE_HEADING` equals `Latency under batch load`",
                "the count of `## ` lines equal to that constant is exactly `1`",
                "`E2E_LONG_FORM_GATE_HEADING_SLUG` equals `latency-under-batch-load`",
                "the origin algorithm and the web algorithm both map the constant to `latency-under-batch-load`, so the two agree on `1` of `1` inputs"
              ],
              "must_not_observe": [
                "`0` `## ` lines matching the constant",
                "a slug constant of `` or `section`",
                "`2` or more matching heading lines"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the landed pin and a working copy whose gate heading has been mutated to `## Latency under batching load` WHEN the pin is re-run against the mutated fixture THEN it fails with a named message identifying the drift, and the run reports 1 failed",
      "maps_to_ac": null,
      "flow_ref": null,
      "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
      "test_function": "AC-6: exactly one h2 line equals E2E_LONG_FORM_GATE_HEADING and its slug is the pinned value",
      "verify": "pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"AC-6: exactly one h2 line equals E2E_LONG_FORM_GATE_HEADING and its slug is the pinned value\"   # run against the mutated working copy; expects: 1 failed",
      "test_tier": "integration",
      "verification_service": "vitest live lane over a deliberately mutated working copy of the committed fixture",
      "surface_policy": null,
      "scenario": {
        "id": "SC-PLAT-007-4",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "vitest live lane (`--project live`) over a mutated working copy of the committed fixture",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the pin is a no-op assertion that passes on any fixture, i.e. a static shell",
            "the pin reads the constant from the fixture it is checking, so mutation moves both sides together and nothing fails",
            "the assertion is wrapped in a try/catch that swallows the mismatch",
            "the mutated case is skipped rather than run"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "gate-heading-mutated",
            "action": {
              "actor": "cli_user",
              "steps": [
                "sed -i '' 's/^## Latency under batch load$/## Latency under batching load/' packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md",
                "pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"AC-6: exactly one h2 line equals E2E_LONG_FORM_GATE_HEADING and its slug is the pinned value\"",
                "git checkout -- packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md"
              ]
            },
            "end_state": {
              "must_observe": [
                "the run reports `1 failed`",
                "the failure message names the expected value `Latency under batch load` against the received count `0`",
                "after `git checkout --`, a re-run reports `1 passed`"
              ],
              "must_not_observe": [
                "`0 failed` on the mutated fixture",
                "a skipped or todo test in place of a failure",
                "an empty failure message with no expected/received values"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The running origin serves the gate heading with the pinned slug.",
      "maps_to_ac": "AC-1",
      "verify": "curl -s -H 'Accept: text/html' http://127.0.0.1:4111/article/share-e2e-long | grep -c 'id=\"latency-under-batch-load\"'   # expects: 1   (RED baseline: 0)"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The built Worker serves the gate heading text and no longer serves the old one.",
      "maps_to_ac": "AC-1",
      "verify": "curl -s http://127.0.0.1:8788/d/share-e2e-long | grep -c 'Batch size and the knee of the curve'   # expects: 0   (RED baseline: 1)"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The h2 count is unchanged at fourteen after the rename.",
      "maps_to_ac": "AC-2",
      "verify": "grep -c '^## ' packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md   # expects: 14"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The pinned throughput sentence is still byte-identical inside the renamed section.",
      "maps_to_ac": "AC-2",
      "verify": "grep -c 'Batch size above 32 stops improving throughput on the smaller node' packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md   # expects: 1"
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "No PLAT-005 assertion was weakened or skipped to make the rename pass.",
      "maps_to_ac": "AC-2",
      "verify": "git diff -U0 packages/platform/src/cli/__tests__/seed-e2e.test.ts | grep -cE '^\\+.*(toBeGreaterThan|toBeLessThan|toContain|expect\\.any|\\.skip|\\.todo|toBeTruthy)'   # expects: 0"
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "The pin is proven to fail on a drifted fixture before it is trusted.",
      "maps_to_ac": "AC-4",
      "verify": "sed -i '' 's/^## Latency under batch load$/## Latency under batching load/' packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md && pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"AC-6: exactly one h2 line equals E2E_LONG_FORM_GATE_HEADING and its slug is the pinned value\"; git checkout -- packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md   # expects: 1 failed, then a clean tree"
    }
  ]
}
-->
