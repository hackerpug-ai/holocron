# PLAT-008: Character-class slug-divergence corpus into document 11, with origin-minted jump links that dead-end today

> **Sprint:** [sprint-03-a-section-of-a-long-document-is-addressable-by-link](./SPRINT.md)
> **Agent:** `mastra-implementer` · **Type:** INFRA · **Points:** 3 · **Wave:** B
> **Status:** ✅ Completed
> **Commit:** ac695a310beaa95ed0df895bd4ebb805a128dc80 · **Priority:** P1
> **Proposed By:** `mastra-planner`
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> **SEEDED_EVIDENCE_REQUIRED:** yes

## Specification

**Objective.** Give the sprint a corpus that can actually fail. All 14 headings of `share-e2e-long` slugify identically under both algorithms, so the gate as written would pass with risk 48 fully intact; this seeds document 11 with a character-class-derived corpus in which 13 of 25 heading ids and all 8 in-body jump links are provably broken on the web reader today.

**Success state.** `/d/share-e2e-plain` carries 25 corpus headings and a `Jump to` paragraph of 8 links; the origin mints all 25 expected ids and 0 dead fragments; the built Worker today matches only 12 of the 25 and dead-ends all 8 links; and every pinned plain-page invariant, the 18-document count and the three-token set are unmoved.


## Critical constraints

**MUST**
- Derive the corpus from the CHARACTER-CLASS RULE, not from a list of found divergences: the origin DELETES every character outside `[A-Za-z0-9_\s-]`, the web reader REPLACES every run outside `[a-z0-9]` with a single `-`. For each of `.` `'` `/` `:` `+` `#` `%` `&`, a non-ASCII letter and an emoji, ship BOTH an inside-a-word heading (must diverge) AND a whitespace-adjacent heading (must converge).
- Append the corpus AFTER the existing `E2E_HOSTILE_SECTION` inside document 11's body, as a second exported constant — do not modify the hostile section.
- Bump `E2E_SEED_VERSION` to 16 with a v16 changelog entry in the header comment naming BOTH this corpus and PLAT-007's gate-heading rename; one bump covers the whole wave's seed-content change.
- Keep every corpus heading's ORIGIN slug unique — all 25 expected ids are distinct, and so are the 23 slugs the web reader mints today.

**NEVER**
- NEVER add a nineteenth document or a fourth `share-e2e%` token. FIX-HOSTILE-FIXTURE-RESCOPE already ruled this exact question and document 11 is the designated adversarial-corpus carrier.
- NEVER include a duplicate heading. Dedupe is OUT of scope by operator ruling 2, and a corpus that ships a known-broken case teaches the gate to accept it.
- NEVER include a markdown image, an `<img`, a `<script`, a `javascript:` URL or the literal `Seeded e2e document` in the corpus text — each one moves a pinned count.
- NEVER open `packages/platform/src/cli/__tests__/seed-e2e.test.ts` or `packages/platform/src/http/article.ts` — PLAT-007 and PLAT-009 own them in this same wave.

**STRICTLY**
- MEASURED CORRECTION, carry it into the code comment: `_` is the ONE listed character with NO convergent form. It sits inside the origin's keep-class (`\w`) and outside the web reader's (`[a-z0-9]`), so `The batch _ size ceiling` diverges too (`the-batch-_-size-ceiling` vs `the-batch-size-ceiling`). Its negative control is instead `## The _batch_ window ceiling`, where BOTH sides consume the underscores as markdown emphasis and agree on `the-batch-window-ceiling`. Do not ship a `_` control that claims to converge without measuring it.
- The expected id list is a COMMITTED LITERAL array, not a value computed by calling a slugifier at test time. Deriving expectations from the implementation under test is the tautology this pin exists to prevent.
- SAME-WAVE ORDERING, and it is real: expected id #23 is `section`, which the origin only mints once PLAT-009's `|| 'section'` fallback has landed. Write paths are disjoint so both tasks can run in parallel worktrees, but AC-1 and TC-2 cannot go green until PLAT-009 is merged — rebase onto it before closing them. Until then the origin emits `id=""` at that position and `href="#"` for the eighth jump link, which is the RED capture PLAT-009 consumes.
- The jump-link set must contain both shapes: fragments that are ALREADY the origin's minted slug (what a published document carries) and fragments written in human mixed case (`#Précision-et-coût`, `#Slot-7-Scheduling-Order`) that only resolve because the origin slugifies fragment hrefs. The second shape is the fourth divergence risk 48 does not name.
- TYPE RULING (operator, round 3): this task is `task_type: INFRA` because it ships seed/fixture DATA and its pins, not a product code path. It is NOT an evidence dodge and must not become one — `tdd_mode` stays `red_first` and `requires_seeded_evidence` stays `true` (SKILL.md:1122-1125 computes Axis B from `task_type == "FEATURE"` OR any AC carrying a scenario, and every AC here carries one). Every AC below is still proven against the REAL running origin, the REAL built Worker and REAL Postgres. Re-typing to escape seeded evidence is a governance violation.

## Acceptance criteria

#### AC-1 — The running origin mints the 25 expected corpus ids, in document order

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `integration`
> **VERIFICATION_SERVICE:** Hono origin on 127.0.0.1:4111 + real Postgres (holocron_nonprod)

**GIVEN** the seed has run and the Hono origin is serving `/article/share-e2e-plain` on 127.0.0.1:4111
**WHEN** the origin's HTML branch is fetched and its `<hN id="...">` values are read in document order
**THEN** they are exactly the 25 committed expected ids, all unique, all non-empty and all unchanged by `encodeURIComponent`

- **TEST_FILE:** `packages/platform/tests/integration/service/slug-divergence-corpus.test.ts`
- **TEST_FUNCTION:** `the origin mints the 25 expected corpus heading ids in document order`
- **VERIFY:** `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/slug-divergence-corpus.test.ts -t "the origin mints the 25 expected corpus heading ids in document order"`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-PLAT-008-1",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "Hono origin on 127.0.0.1:4111 + real Postgres (holocron_nonprod)",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the corpus constant is declared but never wired into document 11's body, so the seeded row is unchanged and the origin serves 1 heading instead of 26",
      "the expected id list is derived at runtime by calling the same slugifier the assertion is checking, making the comparison a tautology",
      "the assertion is made against the corpus constant's bytes instead of the running origin, so an empty or stale database still passes",
      "the seed is not re-run and Postgres keeps the pre-corpus body"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-plain-with-corpus",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET http://127.0.0.1:4111/article/share-e2e-plain with `Accept: text/html`",
          "Extract every `<hN id=\"...\">` value in document order and compare with toEqual against the committed 25-entry list"
        ]
      },
      "end_state": {
        "must_observe": [
          "the ordered id list equals `[\"section-12-delivers-the-results\",\"measure-first-then-tune-the-queue\",\"the-batch_size-ceiling\",\"the-batch-window-ceiling\",\"the-nodes-own-ceiling\",\"the-fast-path-ceiling\",\"a-readwrite-mix-at-the-edge\",\"a-read-write-split-at-the-edge\",\"a-ratio2-fleet-split\",\"a-ratio-3-fleet-split\",\"the-p50p95-latency-pair\",\"the-p90-p99-latency-pair\",\"slot3-scheduling-order\",\"slot-7-scheduling-order\",\"the-99tile-tail-cost\",\"the-95-tile-tail-cost\",\"costenergy-per-token\",\"cost-power-per-token\",\"prcision-et-cot\",\"precision-alpha-beta\",\"a-perfboost-per-watt\",\"a-speed-boost-per-watt\",\"section\",\"level-three-fleet-notes\",\"level-four-fleet-notes\"]`",
          "the list has `25` entries and `new Set(ids).size` is also `25`",
          "`ids.filter(id => id === '').length` is `0`",
          "`ids.filter(id => encodeURIComponent(id) !== id).length` is `0`",
          "the `###` heading contributes `level-three-fleet-notes` and the `####` heading contributes `level-four-fleet-notes`"
        ],
        "must_not_observe": [
          "`0` heading ids on the response, the pre-corpus signature",
          "an id list of length `1` containing only `e2e-hostile-markdown-fixture`",
          "any empty `id=\"\"` value",
          "`24` ids, which means the unsluggable `🚀` heading still renders `id=\"\"`"
        ]
      }
    }
  ]
}
```
</details>

#### AC-2 — The corpus discriminates: 12 of 25 ids agree with the web reader today, 13 do not

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `integration`
> **VERIFICATION_SERVICE:** built vinext Worker (workerd) on 127.0.0.1:8788 + Hono origin on 127.0.0.1:4111 + real Postgres
> **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`

**GIVEN** the seeded corpus and today's un-ported web reader served by the built Worker on 8788
**WHEN** the 25 expected origin ids are searched for as `id=` attributes in the Worker-rendered page
**THEN** exactly 12 are present and 13 are absent, and the 12 present ones are exactly the whitespace-adjacent negative controls plus `section`

- **TEST_FILE:** `packages/platform/tests/integration/service/slug-divergence-corpus.test.ts`
- **TEST_FUNCTION:** `the corpus discriminates: exactly 12 of the 25 expected ids are already present on the web reader and 13 are not`
- **VERIFY:** `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/slug-divergence-corpus.test.ts -t "the corpus discriminates: exactly 12 of the 25 expected ids are already present on the web reader and 13 are not"`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-PLAT-008-2",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "built vinext Worker (workerd) on 127.0.0.1:8788 + real Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the corpus is assembled only from characters that diverge, so every id is absent and the test cannot tell a working port from a static shell",
      "the corpus is assembled only from characters that agree, so it is green before the port and the pin is decorative",
      "the comparison runs against `next dev` instead of the built Worker, testing a path no reader reaches",
      "the Worker is not running and the fetch is stubbed or mocked"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-plain-with-corpus",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET http://127.0.0.1:8788/d/share-e2e-plain",
          "For each of the 25 expected origin ids, count `id=\"<id>\"` occurrences in the response body"
        ]
      },
      "end_state": {
        "must_observe": [
          "exactly `12` of the 25 expected ids are present",
          "exactly `13` of the 25 expected ids are absent",
          "the present set equals `[\"measure-first-then-tune-the-queue\",\"the-batch-window-ceiling\",\"the-fast-path-ceiling\",\"a-read-write-split-at-the-edge\",\"a-ratio-3-fleet-split\",\"the-p90-p99-latency-pair\",\"slot-7-scheduling-order\",\"the-95-tile-tail-cost\",\"cost-power-per-token\",\"precision-alpha-beta\",\"a-speed-boost-per-watt\",\"section\"]`",
          "the absent set contains `the-batch_size-ceiling`, `prcision-et-cot`, `a-perfboost-per-watt`, `level-three-fleet-notes` and `level-four-fleet-notes`",
          "`11` of the `11` character classes contribute at least one absent id, so no class is silently unexercised"
        ],
        "must_not_observe": [
          "`0` absent ids, which would mean the corpus is green before the port and proves nothing",
          "`25` absent ids, which would mean no negative control survives and the test cannot discriminate",
          "an empty response body"
        ]
      }
    },
    {
      "start_ref": "share-e2e-plain-head",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET http://127.0.0.1:8788/d/share-e2e-plain against today's HEAD seed, before the corpus lands (the RED capture)"
        ]
      },
      "end_state": {
        "must_observe": [
          "all `25` expected ids are absent",
          "the page carries exactly `1` heading and `0` `href=\"#` links"
        ],
        "must_not_observe": [
          "any of the 25 expected ids present before the corpus lands",
          "`0` headings on a page that should still carry the hostile section's own"
        ]
      }
    }
  ]
}
```
</details>

#### AC-3 — Every in-body jump link resolves on the origin and dead-ends on the web reader today

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `integration`
> **VERIFICATION_SERVICE:** Hono origin on 127.0.0.1:4111 + built vinext Worker on 127.0.0.1:8788 + real Postgres
> **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`

**GIVEN** the corpus' `Jump to` paragraph carrying 8 `[label](#Fragment)` links
**WHEN** both surfaces are fetched and every `a[href^='#']` fragment is compared against that surface's own heading-id set
**THEN** the origin has 8 fragments and 0 dead, and the Worker has 8 fragments and 8 dead — the human-visible form of risk 48

- **TEST_FILE:** `packages/platform/tests/integration/service/slug-divergence-corpus.test.ts`
- **TEST_FUNCTION:** `every in-body jump-link fragment is a member of the origin heading-id set and none of them lands on the web reader today`
- **VERIFY:** `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/slug-divergence-corpus.test.ts -t "every in-body jump-link fragment is a member of the origin heading-id set and none of them lands on the web reader today"`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-PLAT-008-3",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "Hono origin on 127.0.0.1:4111 + built vinext Worker on 127.0.0.1:8788 + real Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the `Jump to` paragraph is omitted from the corpus, so the fragment-href divergence has no carrier and 0 links are checked",
      "every link is written with a fragment that is already the web reader's own slug, so the passthrough defect is hidden and nothing is dead",
      "the membership check is run against the corpus constant rather than the served HTML, so a disconnected renderer still passes",
      "the origin is not running and the fetch is mocked"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-plain-with-corpus",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET http://127.0.0.1:4111/article/share-e2e-plain with `Accept: text/html`",
          "GET http://127.0.0.1:8788/d/share-e2e-plain",
          "Collect every `a[href^='#']` fragment on each response and test membership against that same response's heading-id set"
        ]
      },
      "end_state": {
        "must_observe": [
          "the origin response carries exactly `8` in-body fragment links",
          "`0` of the origin's 8 fragments are dead — each is a member of the origin's own 25-id set",
          "the origin emits `href=\"#prcision-et-cot\"` for the source link written as `[précision](#Précision-et-coût)`, proving it slugifies fragments",
          "the origin emits `href=\"#section\"` for `[the unsluggable section](#🚀)`",
          "the Worker response carries exactly `8` in-body fragment links and `8` of them are dead",
          "the Worker emits the fragment `#Précision-et-coût` verbatim, unslugified"
        ],
        "must_not_observe": [
          "`0` in-body fragment links on either surface",
          "`0` dead fragments on the Worker today, which would mean the corpus cannot show the defect",
          "a dead fragment on the origin, which would mean the corpus is internally inconsistent"
        ]
      }
    }
  ]
}
```
</details>

#### AC-4 — The plain page's pinned invariants and the 18-document seed surface are untouched

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `integration`
> **VERIFICATION_SERVICE:** built vinext Worker on 127.0.0.1:8788 + Hono origin on 127.0.0.1:4111 + real Postgres + Playwright golden suite
> **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`

**GIVEN** the corpus appended to document 11 beside the existing hostile section
**WHEN** the sprint-02 gate-step-19 invariants and the WEB-005 golden suite are re-run against the corpus-carrying page
**THEN** 0 `<img>`, exactly 1 `Seeded e2e document`, exactly 1 hostile safe paragraph, 18 documents, the same 3 tokens, and `test:golden` exits 0

- **TEST_FILE:** `packages/platform/tests/integration/service/slug-divergence-corpus.test.ts`
- **TEST_FUNCTION:** `the corpus preserves every pinned plain-page invariant and the 18-document seed surface`
- **VERIFY:** `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/slug-divergence-corpus.test.ts -t "the corpus preserves every pinned plain-page invariant and the 18-document seed surface"`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-PLAT-008-4",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "built vinext Worker on 127.0.0.1:8788 + Hono origin on 127.0.0.1:4111 + real Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the corpus is added as a nineteenth seeded document, which moves `E2E_DOCUMENT_COUNT` off 18 and reddens sprint 02's unrun gate step 1",
      "the corpus introduces a markdown image, which puts a real `<img>` on the plain page and breaks gate step 19's pinned count of 0",
      "the corpus text repeats the literal `Seeded e2e document`, taking that pinned count from 1 to 2",
      "the golden suite is skipped rather than run, so a regression is hidden",
      "the corpus constant is declared but never appended to document 11's body, so the plain page stays empty of corpus headings and every pinned count passes vacuously on a disconnected fixture"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-plain-invariants",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET http://127.0.0.1:8788/d/share-e2e-plain and count the rendered elements and literals",
          "GET http://127.0.0.1:4111/article/share-e2e-plain with `Accept: application/json` and count the body literals",
          "pnpm --filter @holocron/web test:golden"
        ]
      },
      "end_state": {
        "must_observe": [
          "the rendered page contains `0` `<img` elements",
          "the literal `Seeded e2e document` occurs exactly `1` time in the origin body",
          "the literal `A safe hostile-corpus paragraph survives sanitisation exactly once in the public reader.` occurs exactly `1` time in the rendered page",
          "the origin body still contains `<script` exactly `1` time, `onerror=` exactly `1` time, `javascript:` exactly `2` times and `![` exactly `1` time",
          "`pnpm seed:e2e --json` reports `\"documents\": 18` and `\"seed_version\": 16`",
          "the share-e2e token set is exactly `[\"share-e2e-figures\",\"share-e2e-long\",\"share-e2e-plain\"]`",
          "`pnpm --filter @holocron/web test:golden` exits `0` with no golden file regenerated"
        ],
        "must_not_observe": [
          "a rendered `<img>` count above `0`",
          "`2` occurrences of `Seeded e2e document`",
          "`19` documents or a fourth share-e2e token",
          "a skipped golden run in place of a passing one"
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
| TC-1 | The running origin serves 26 heading ids for the corpus carrier (25 corpus + 1 pre-existing hostile h1). | AC-1 | `curl -s -H 'Accept: text/html' http://127.0.0.1:4111/article/share-e2e-plain | grep -o 'id="[^"]*"' | wc -l   # expects: 26   (RED baseline: 1)` |
| TC-2 | The unsluggable heading is addressable on the origin rather than emitting an empty id. | AC-1 | `curl -s -H 'Accept: text/html' http://127.0.0.1:4111/article/share-e2e-plain | grep -c 'id=""'   # expects: 0   (requires PLAT-009; RED baseline before it: 1)` |
| TC-3 | The same divergent id is absent from the built Worker's page before the port lands — the corpus is RED-capable. | AC-2 | `curl -s http://127.0.0.1:8788/d/share-e2e-plain | grep -c 'id="prcision-et-cot"'   # expects: 0 before READ04-001, 1 after` |
| TC-4 | A whitespace-adjacent negative control is present on BOTH surfaces, proving the corpus discriminates instead of merely failing. | AC-2 | `curl -s http://127.0.0.1:8788/d/share-e2e-plain | grep -c 'id="cost-power-per-token"'   # expects: 1 both before and after the port` |
| TC-5 | The origin slugifies in-body fragment hrefs; the emitted href is the slug, not the source text. | AC-3 | `curl -s -H 'Accept: text/html' http://127.0.0.1:4111/article/share-e2e-plain | grep -c 'href="#prcision-et-cot"'   # expects: 1` |
| TC-6 | The web reader passes the same fragment through verbatim, which is the fourth divergence risk 48 does not name. | AC-3 | `curl -s http://127.0.0.1:8788/d/share-e2e-plain | grep -c 'href="#Pr%C3%A9cision-et-co%C3%BBt"\|href="#Précision-et-coût"'   # expects: 1 before READ04-001, 0 after` |
| TC-7 | Sprint 02 gate step 19's rendered-image invariant is untouched by the corpus. | AC-4 | `curl -s http://127.0.0.1:8788/d/share-e2e-plain | grep -c '<img'   # expects: 0` |
| TC-8 | The WEB-005 golden suite still passes against the corpus-carrying document with no golden regenerated. | AC-4 | `pnpm --filter @holocron/web test:golden   # expects: exit 0, 0 failed, and `git status --porcelain packages/web/e2e/golden/` prints nothing` |
| TC-9 | The document count and token set the sprint gate pins are unchanged. | AC-4 | `pnpm seed:e2e --json | jq -r '.documents, .seed_version'   # expects: 18 then 16` |

## Reading list

- packages/platform/src/db/seed-e2e.ts lines 236-276 (E2E_HOSTILE_SECTION + the FIX-HOSTILE-FIXTURE-RESCOPE rationale) and 633-655 (`seededDocumentContent`, the `n === 11` branch the corpus appends to)
- packages/platform/src/db/seed-e2e.ts lines 29-55 — the version changelog block and `E2E_SEED_VERSION`
- packages/platform/src/http/article.ts lines 437-447 (heading id minting), 553-561 (fragment-href slugifying inside inlineMarkdown) and 571-586 (slugifyText)
- packages/web/components/organisms/DocumentBody.tsx lines 30-37 (the web slugify), 129-139 (h2-only override) and 145-165 (the `a` override that passes href through VERBATIM)
- packages/web/e2e/document-body-golden.spec.ts lines 753-800 and 975-1000 — the exact plain-page counts this corpus must not move
- the round-2 EXPANSION-BRIEF ruling 1 — the binding character-class rule

## Guardrails

**WRITE-ALLOWED**
- packages/platform/src/db/seed-e2e.ts (MODIFY — new exported corpus constant, the document-11 wire-up, E2E_SEED_VERSION -> 16)
- packages/platform/src/db/fixtures/slug-divergence-corpus.ts (NEW — the heading list, the committed expected-id array and the jump-link list)
- packages/platform/tests/integration/service/slug-divergence-corpus.test.ts (NEW)

**WRITE-PROHIBITED**
- packages/platform/src/cli/__tests__/seed-e2e.test.ts (PLAT-007 owns it this wave)
- packages/platform/src/http/article.ts (PLAT-009 owns it this wave)
- packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md (PLAT-007)
- packages/web/** including e2e/document-body-golden.spec.ts and e2e/golden/**
- .spec/e2e-policy/** (the surface policy is satisfied natively, not amended)
- .spec/scenarios/** (operator ruling 3)

## Design

**References**
- .spec/prds/web-client/10-technical-requirements/08-technical-risks.md#48

**Interaction notes.** A reader opening `/d/share-e2e-plain` sees a list of odd-looking section headings and a `Jump to` line. Today every one of those links does nothing — the page stays where it is. That inert click IS risk 48, made visible to a person rather than to a DOM audit.

**Pattern.** A second adversarial corpus riding the document that already carries one, exported as a constant beside `E2E_HOSTILE_SECTION` and appended in `seededDocumentContent`'s `n === 11` branch.

**Pattern source.** `packages/platform/src/db/seed-e2e.ts:260 (E2E_HOSTILE_SECTION) + :649 (the `n === 11` append), landed by FIX-HOSTILE-FIXTURE-RESCOPE for exactly this reason`

**Anti-pattern.** Assembling the corpus from the handful of divergences someone already found. That is teaching to the test: it produces a fixture as blind as the current one, just blind in a different place. The character-class rule and the whitespace-adjacent negative controls are what make the pin discriminate.

## Verification gates

- G-1: `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/slug-divergence-corpus.test.ts` — 0 failed, 0 skipped.  _(service: real origin 4111 + built Worker 8788 + real Postgres)_
- G-2: the AC-2 HEAD capture is recorded as `red_proof`: all 25 expected ids absent from the Worker page before the corpus lands.  _(service: built Worker 8788)_
- G-3: `pnpm --filter @holocron/web test:golden` — exit 0, and `git status --porcelain packages/web/e2e/golden/` prints nothing.  _(service: Playwright + built Worker + real Postgres)_
- G-4: `pnpm seed:e2e --json | jq -r '.documents, .seed_version'` — 18 then 16.  _(service: real Postgres)_
- G-5: `git diff --name-only` lists only paths from `write_allowed`.  _(service: git working tree)_
- G-6: `pnpm lint` and `pnpm typecheck` clean.  _(service: biome + tsgo)_

## Capability & boundary

- **touches_capabilities:** ['CAP-EDGE-01']
- **provides:** ['fixture:slug-divergence-corpus@share-e2e-plain (25 headings, 8 jump links)', 'constants:E2E_SLUG_DIVERGENCE_HEADINGS + E2E_SLUG_DIVERGENCE_EXPECTED_IDS + E2E_SLUG_DIVERGENCE_JUMP_LINKS', 'seed:E2E_SEED_VERSION = 16']
- **consumes:** ['origin:slugifyText total function (PLAT-009) — the expected id `section` at position 23 is only minted once the `|| \'section\'` fallback lands; before it the origin emits `id=""` there']

**Boundary contracts**
- E2E_DOCUMENT_COUNT stays 18 and the share-e2e token set stays exactly the three — no nineteenth document, no fourth token (sprint 02's UNRUN gate step 1 and seed-e2e.test.ts AC-4/AC-5)
- `.spec/e2e-policy/surface.json`'s `require_any` `page\.goto\([^)]*/d/share-e2e-` is satisfied natively by `/d/share-e2e-plain`; NO governed-policy amendment is requested or permitted
- the plain page's rendered `<img>` count stays 0 and the literal `Seeded e2e document` stays at exactly 1 (sprint 02 gate step 19)
- the origin body keeps `<script` x1, `onerror=` x1, `javascript:` x2, `![` x1, `#wide` x0 — the counts pinned at packages/web/e2e/document-body-golden.spec.ts:757-780
- E2E_HOSTILE_SAFE_PARAGRAPH still survives sanitisation exactly once
- no committed golden is regenerated: packages/web/e2e/golden/document-body/ holds only share-e2e-figures.html and `pnpm --filter @holocron/web test:golden` must still exit 0
- packages/web/e2e/document-body-golden.spec.ts is NOT edited — its `PLAIN_CANONICAL_BODY` describes the pre-hostile body and is env-gated behind WEB_005_EMPTY_START, so appending after the hostile section leaves it valid
- `packages/platform/src/cli/__tests__/seed-e2e.test.ts` belongs to PLAT-007 this wave — PLAT-008 puts its assertions in its own new integration suite

## Coding standards

- Biome formatting; no new dependency.
- The corpus constant is a template literal built from the exported heading list so the headings and the expected-id array cannot drift apart in source order.
- Every assertion is a hard equality (`toEqual` on the ordered array, `toBe` on counts); no `toContain`, no `expect.any`, no `.skip`.
- The v16 changelog entry follows the existing v11-v15 comment style in seed-e2e.ts's header.

## Dependencies

- **depends_on:** ['PLAT-009']
- **blocks:** ['READ04-001', 'READ04-004']

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "PLAT-008",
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
    "share-e2e-plain-with-corpus": {
      "description": "`share-e2e-plain` (seeded document 11) published with the character-class slug-divergence corpus appended to its body AFTER the existing `E2E_HOSTILE_SECTION`: 25 headings (23 `##`, 1 `###`, 1 `####`) covering both an inside-a-word and a whitespace-adjacent form of `.` `_` `'` `/` `:` `+` `#` `%` `&`, a non-ASCII letter and an emoji, plus one unsluggable `## 🚀` heading, plus an in-body `Jump to` paragraph carrying 8 `[label](#Fragment)` links",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --json` reports `\"documents\": 18`, `\"seed_version\": 16` and the three tokens share-e2e-figures, share-e2e-long, share-e2e-plain",
        "`curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-plain | jq -r .content | grep -c '^#'` prints `26` (the 25 corpus headings plus the pre-existing hostile `# E2E Hostile Markdown Fixture`)",
        "`curl -s -H 'Accept: text/html' http://127.0.0.1:4111/article/share-e2e-plain | grep -o 'id=\"[^\"]*\"' | wc -l` prints `26`",
        "`curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8788/d/share-e2e-plain` prints `200`"
      ]
    },
    "share-e2e-plain-head": {
      "description": "`share-e2e-plain` at today's HEAD: its body is one `Seeded e2e document #11 ...` line plus `E2E_HOSTILE_SECTION`, carrying exactly 1 heading (`# E2E Hostile Markdown Fixture`), 0 `## ` lines, 0 `### ` lines and 0 in-body fragment links",
      "seed_method": "cli",
      "records": [
        "`curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-plain | jq -r .content | grep -c '^## '` prints `0` at HEAD",
        "`curl -s http://127.0.0.1:8788/d/share-e2e-plain | grep -c 'href=\"#'` prints `0` at HEAD",
        "none of the 25 expected corpus ids is present on either surface at HEAD"
      ]
    },
    "share-e2e-plain-invariants": {
      "description": "The three invariants sprint 02's gate step 19 and the WEB-005 golden suite pin on the plain page, measured against the corpus-carrying body: 1 `<script` / 1 `onerror=` / 2 `javascript:` / 1 `![` / 1 `Seeded e2e document` / 0 `#wide` in the ORIGIN body, and 0 `<img` / 0 `<script` / exactly 1 hostile safe paragraph in the WORKER-rendered article markup",
      "seed_method": "cli",
      "records": [
        "`packages/web/e2e/document-body-golden.spec.ts:757-780` pins those origin counts and `:811-841` pins the rendered `<img>` count at 0",
        "`E2E_HOSTILE_SAFE_PARAGRAPH` occurs exactly `1` time in the rendered page",
        "`packages/web/e2e/golden/document-body/` holds only `share-e2e-figures.html`, so no golden file needs regenerating"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the seed has run and the Hono origin is serving `/article/share-e2e-plain` on 127.0.0.1:4111 WHEN the origin's HTML branch is fetched and its `<hN id=\"...\">` values are read in document order THEN they are exactly the 25 committed expected ids, all unique, all non-empty and all unchanged by `encodeURIComponent`",
      "maps_to_ac": null,
      "flow_ref": null,
      "test_file": "packages/platform/tests/integration/service/slug-divergence-corpus.test.ts",
      "test_function": "the origin mints the 25 expected corpus heading ids in document order",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/slug-divergence-corpus.test.ts -t \"the origin mints the 25 expected corpus heading ids in document order\"",
      "test_tier": "integration",
      "verification_service": "Hono origin on 127.0.0.1:4111 + real Postgres (holocron_nonprod)",
      "surface_policy": null,
      "scenario": {
        "id": "SC-PLAT-008-1",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "Hono origin on 127.0.0.1:4111 + real Postgres (holocron_nonprod)",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the corpus constant is declared but never wired into document 11's body, so the seeded row is unchanged and the origin serves 1 heading instead of 26",
            "the expected id list is derived at runtime by calling the same slugifier the assertion is checking, making the comparison a tautology",
            "the assertion is made against the corpus constant's bytes instead of the running origin, so an empty or stale database still passes",
            "the seed is not re-run and Postgres keeps the pre-corpus body"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-plain-with-corpus",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET http://127.0.0.1:4111/article/share-e2e-plain with `Accept: text/html`",
                "Extract every `<hN id=\"...\">` value in document order and compare with toEqual against the committed 25-entry list"
              ]
            },
            "end_state": {
              "must_observe": [
                "the ordered id list equals `[\"section-12-delivers-the-results\",\"measure-first-then-tune-the-queue\",\"the-batch_size-ceiling\",\"the-batch-window-ceiling\",\"the-nodes-own-ceiling\",\"the-fast-path-ceiling\",\"a-readwrite-mix-at-the-edge\",\"a-read-write-split-at-the-edge\",\"a-ratio2-fleet-split\",\"a-ratio-3-fleet-split\",\"the-p50p95-latency-pair\",\"the-p90-p99-latency-pair\",\"slot3-scheduling-order\",\"slot-7-scheduling-order\",\"the-99tile-tail-cost\",\"the-95-tile-tail-cost\",\"costenergy-per-token\",\"cost-power-per-token\",\"prcision-et-cot\",\"precision-alpha-beta\",\"a-perfboost-per-watt\",\"a-speed-boost-per-watt\",\"section\",\"level-three-fleet-notes\",\"level-four-fleet-notes\"]`",
                "the list has `25` entries and `new Set(ids).size` is also `25`",
                "`ids.filter(id => id === '').length` is `0`",
                "`ids.filter(id => encodeURIComponent(id) !== id).length` is `0`",
                "the `###` heading contributes `level-three-fleet-notes` and the `####` heading contributes `level-four-fleet-notes`"
              ],
              "must_not_observe": [
                "`0` heading ids on the response, the pre-corpus signature",
                "an id list of length `1` containing only `e2e-hostile-markdown-fixture`",
                "any empty `id=\"\"` value",
                "`24` ids, which means the unsluggable `🚀` heading still renders `id=\"\"`"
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
      "description": "GIVEN the seeded corpus and today's un-ported web reader served by the built Worker on 8788 WHEN the 25 expected origin ids are searched for as `id=` attributes in the Worker-rendered page THEN exactly 12 are present and 13 are absent, and the 12 present ones are exactly the whitespace-adjacent negative controls plus `section`",
      "maps_to_ac": null,
      "flow_ref": null,
      "test_file": "packages/platform/tests/integration/service/slug-divergence-corpus.test.ts",
      "test_function": "the corpus discriminates: exactly 12 of the 25 expected ids are already present on the web reader and 13 are not",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/slug-divergence-corpus.test.ts -t \"the corpus discriminates: exactly 12 of the 25 expected ids are already present on the web reader and 13 are not\"",
      "test_tier": "integration",
      "verification_service": "built vinext Worker (workerd) on 127.0.0.1:8788 + Hono origin on 127.0.0.1:4111 + real Postgres",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "id": "SC-PLAT-008-2",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "built vinext Worker (workerd) on 127.0.0.1:8788 + real Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the corpus is assembled only from characters that diverge, so every id is absent and the test cannot tell a working port from a static shell",
            "the corpus is assembled only from characters that agree, so it is green before the port and the pin is decorative",
            "the comparison runs against `next dev` instead of the built Worker, testing a path no reader reaches",
            "the Worker is not running and the fetch is stubbed or mocked"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-plain-with-corpus",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET http://127.0.0.1:8788/d/share-e2e-plain",
                "For each of the 25 expected origin ids, count `id=\"<id>\"` occurrences in the response body"
              ]
            },
            "end_state": {
              "must_observe": [
                "exactly `12` of the 25 expected ids are present",
                "exactly `13` of the 25 expected ids are absent",
                "the present set equals `[\"measure-first-then-tune-the-queue\",\"the-batch-window-ceiling\",\"the-fast-path-ceiling\",\"a-read-write-split-at-the-edge\",\"a-ratio-3-fleet-split\",\"the-p90-p99-latency-pair\",\"slot-7-scheduling-order\",\"the-95-tile-tail-cost\",\"cost-power-per-token\",\"precision-alpha-beta\",\"a-speed-boost-per-watt\",\"section\"]`",
                "the absent set contains `the-batch_size-ceiling`, `prcision-et-cot`, `a-perfboost-per-watt`, `level-three-fleet-notes` and `level-four-fleet-notes`",
                "`11` of the `11` character classes contribute at least one absent id, so no class is silently unexercised"
              ],
              "must_not_observe": [
                "`0` absent ids, which would mean the corpus is green before the port and proves nothing",
                "`25` absent ids, which would mean no negative control survives and the test cannot discriminate",
                "an empty response body"
              ]
            }
          },
          {
            "start_ref": "share-e2e-plain-head",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET http://127.0.0.1:8788/d/share-e2e-plain against today's HEAD seed, before the corpus lands (the RED capture)"
              ]
            },
            "end_state": {
              "must_observe": [
                "all `25` expected ids are absent",
                "the page carries exactly `1` heading and `0` `href=\"#` links"
              ],
              "must_not_observe": [
                "any of the 25 expected ids present before the corpus lands",
                "`0` headings on a page that should still carry the hostile section's own"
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
      "description": "GIVEN the corpus' `Jump to` paragraph carrying 8 `[label](#Fragment)` links WHEN both surfaces are fetched and every `a[href^='#']` fragment is compared against that surface's own heading-id set THEN the origin has 8 fragments and 0 dead, and the Worker has 8 fragments and 8 dead — the human-visible form of risk 48",
      "maps_to_ac": null,
      "flow_ref": null,
      "test_file": "packages/platform/tests/integration/service/slug-divergence-corpus.test.ts",
      "test_function": "every in-body jump-link fragment is a member of the origin heading-id set and none of them lands on the web reader today",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/slug-divergence-corpus.test.ts -t \"every in-body jump-link fragment is a member of the origin heading-id set and none of them lands on the web reader today\"",
      "test_tier": "integration",
      "verification_service": "Hono origin on 127.0.0.1:4111 + built vinext Worker on 127.0.0.1:8788 + real Postgres",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "id": "SC-PLAT-008-3",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "Hono origin on 127.0.0.1:4111 + built vinext Worker on 127.0.0.1:8788 + real Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the `Jump to` paragraph is omitted from the corpus, so the fragment-href divergence has no carrier and 0 links are checked",
            "every link is written with a fragment that is already the web reader's own slug, so the passthrough defect is hidden and nothing is dead",
            "the membership check is run against the corpus constant rather than the served HTML, so a disconnected renderer still passes",
            "the origin is not running and the fetch is mocked"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-plain-with-corpus",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET http://127.0.0.1:4111/article/share-e2e-plain with `Accept: text/html`",
                "GET http://127.0.0.1:8788/d/share-e2e-plain",
                "Collect every `a[href^='#']` fragment on each response and test membership against that same response's heading-id set"
              ]
            },
            "end_state": {
              "must_observe": [
                "the origin response carries exactly `8` in-body fragment links",
                "`0` of the origin's 8 fragments are dead — each is a member of the origin's own 25-id set",
                "the origin emits `href=\"#prcision-et-cot\"` for the source link written as `[précision](#Précision-et-coût)`, proving it slugifies fragments",
                "the origin emits `href=\"#section\"` for `[the unsluggable section](#🚀)`",
                "the Worker response carries exactly `8` in-body fragment links and `8` of them are dead",
                "the Worker emits the fragment `#Précision-et-coût` verbatim, unslugified"
              ],
              "must_not_observe": [
                "`0` in-body fragment links on either surface",
                "`0` dead fragments on the Worker today, which would mean the corpus cannot show the defect",
                "a dead fragment on the origin, which would mean the corpus is internally inconsistent"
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
      "description": "GIVEN the corpus appended to document 11 beside the existing hostile section WHEN the sprint-02 gate-step-19 invariants and the WEB-005 golden suite are re-run against the corpus-carrying page THEN 0 `<img>`, exactly 1 `Seeded e2e document`, exactly 1 hostile safe paragraph, 18 documents, the same 3 tokens, and `test:golden` exits 0",
      "maps_to_ac": null,
      "flow_ref": null,
      "test_file": "packages/platform/tests/integration/service/slug-divergence-corpus.test.ts",
      "test_function": "the corpus preserves every pinned plain-page invariant and the 18-document seed surface",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/service/slug-divergence-corpus.test.ts -t \"the corpus preserves every pinned plain-page invariant and the 18-document seed surface\"",
      "test_tier": "integration",
      "verification_service": "built vinext Worker on 127.0.0.1:8788 + Hono origin on 127.0.0.1:4111 + real Postgres + Playwright golden suite",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "id": "SC-PLAT-008-4",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "built vinext Worker on 127.0.0.1:8788 + Hono origin on 127.0.0.1:4111 + real Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the corpus is added as a nineteenth seeded document, which moves `E2E_DOCUMENT_COUNT` off 18 and reddens sprint 02's unrun gate step 1",
            "the corpus introduces a markdown image, which puts a real `<img>` on the plain page and breaks gate step 19's pinned count of 0",
            "the corpus text repeats the literal `Seeded e2e document`, taking that pinned count from 1 to 2",
            "the golden suite is skipped rather than run, so a regression is hidden",
            "the corpus constant is declared but never appended to document 11's body, so the plain page stays empty of corpus headings and every pinned count passes vacuously on a disconnected fixture"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-plain-invariants",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET http://127.0.0.1:8788/d/share-e2e-plain and count the rendered elements and literals",
                "GET http://127.0.0.1:4111/article/share-e2e-plain with `Accept: application/json` and count the body literals",
                "pnpm --filter @holocron/web test:golden"
              ]
            },
            "end_state": {
              "must_observe": [
                "the rendered page contains `0` `<img` elements",
                "the literal `Seeded e2e document` occurs exactly `1` time in the origin body",
                "the literal `A safe hostile-corpus paragraph survives sanitisation exactly once in the public reader.` occurs exactly `1` time in the rendered page",
                "the origin body still contains `<script` exactly `1` time, `onerror=` exactly `1` time, `javascript:` exactly `2` times and `![` exactly `1` time",
                "`pnpm seed:e2e --json` reports `\"documents\": 18` and `\"seed_version\": 16`",
                "the share-e2e token set is exactly `[\"share-e2e-figures\",\"share-e2e-long\",\"share-e2e-plain\"]`",
                "`pnpm --filter @holocron/web test:golden` exits `0` with no golden file regenerated"
              ],
              "must_not_observe": [
                "a rendered `<img>` count above `0`",
                "`2` occurrences of `Seeded e2e document`",
                "`19` documents or a fourth share-e2e token",
                "a skipped golden run in place of a passing one"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The running origin serves 26 heading ids for the corpus carrier (25 corpus + 1 pre-existing hostile h1).",
      "maps_to_ac": "AC-1",
      "verify": "curl -s -H 'Accept: text/html' http://127.0.0.1:4111/article/share-e2e-plain | grep -o 'id=\"[^\"]*\"' | wc -l   # expects: 26   (RED baseline: 1)"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The unsluggable heading is addressable on the origin rather than emitting an empty id.",
      "maps_to_ac": "AC-1",
      "verify": "curl -s -H 'Accept: text/html' http://127.0.0.1:4111/article/share-e2e-plain | grep -c 'id=\"\"'   # expects: 0   (requires PLAT-009; RED baseline before it: 1)"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The same divergent id is absent from the built Worker's page before the port lands — the corpus is RED-capable.",
      "maps_to_ac": "AC-2",
      "verify": "curl -s http://127.0.0.1:8788/d/share-e2e-plain | grep -c 'id=\"prcision-et-cot\"'   # expects: 0 before READ04-001, 1 after"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "A whitespace-adjacent negative control is present on BOTH surfaces, proving the corpus discriminates instead of merely failing.",
      "maps_to_ac": "AC-2",
      "verify": "curl -s http://127.0.0.1:8788/d/share-e2e-plain | grep -c 'id=\"cost-power-per-token\"'   # expects: 1 both before and after the port"
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "The origin slugifies in-body fragment hrefs; the emitted href is the slug, not the source text.",
      "maps_to_ac": "AC-3",
      "verify": "curl -s -H 'Accept: text/html' http://127.0.0.1:4111/article/share-e2e-plain | grep -c 'href=\"#prcision-et-cot\"'   # expects: 1"
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "The web reader passes the same fragment through verbatim, which is the fourth divergence risk 48 does not name.",
      "maps_to_ac": "AC-3",
      "verify": "curl -s http://127.0.0.1:8788/d/share-e2e-plain | grep -c 'href=\"#Pr%C3%A9cision-et-co%C3%BBt\"\\|href=\"#Précision-et-coût\"'   # expects: 1 before READ04-001, 0 after"
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "Sprint 02 gate step 19's rendered-image invariant is untouched by the corpus.",
      "maps_to_ac": "AC-4",
      "verify": "curl -s http://127.0.0.1:8788/d/share-e2e-plain | grep -c '<img'   # expects: 0"
    },
    {
      "id": "TC-8",
      "type": "test_criterion",
      "description": "The WEB-005 golden suite still passes against the corpus-carrying document with no golden regenerated.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web test:golden   # expects: exit 0, 0 failed, and `git status --porcelain packages/web/e2e/golden/` prints nothing"
    },
    {
      "id": "TC-9",
      "type": "test_criterion",
      "description": "The document count and token set the sprint gate pins are unchanged.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm seed:e2e --json | jq -r '.documents, .seed_version'   # expects: 18 then 16"
    }
  ]
}
-->
