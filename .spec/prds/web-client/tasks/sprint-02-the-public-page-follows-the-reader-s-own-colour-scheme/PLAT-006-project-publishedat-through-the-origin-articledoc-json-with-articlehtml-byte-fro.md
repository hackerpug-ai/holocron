# Task PLAT-006: Project publishedAt through the origin ArticleDoc JSON, with articleHtml() byte-frozen
> Status: ✅ Completed
> Commit: 547474b3 (reviewed APPROVED cycle; merged to main)
> Cycle: 1
> Updated: 2026-09-04T22:23:40Z
> Sprint: [Sprint 02](./SPRINT.md)

## What this does

`curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-long | jq -r '.publishedAt'` prints 2026-03-12T00:00:00.000Z where it prints null today. `curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | wc -c` still prints 4026 and its sha256 still matches the committed baseline. Every other key of the JSON response is byte-identical to before.

## Why

Make the seeded publication date reachable. documents.published_at exists as a column and PLAT-005 now writes 2026-03-12 to it, but selectPublicArticle projects only title, content, category, date, created_at and research_type — so the field never leaves the database and the reader falls back to created_at, rendering whatever day the seed last ran. Project it, and prove the incumbent HTML branch did not move a byte.

## How to verify

`curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-long | jq -r '[.title, .publishedAt] | @tsv'   # expects: Edge Inference Cost Curves\t2026-03-12T00:00:00.000Z   (RED baseline: second value is null)`

## Scope

- packages/platform/src/http/article.ts (MODIFY)
- packages/platform/tests/integration/service/article-provenance-projection.test.ts (NEW)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 02](./SPRINT.md)
> Status: Backlog
> Assignee: `mastra-implementer`
> Priority: P0
> Points: 2
> Wave: A
> Task type: FEATURE
> Proposed by: `mastra-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Critical constraints

- **MUST:** Add published_at to the SELECT in selectPublicArticle and map it to ArticleDoc.publishedAt as an ISO-8601 string.
- **MUST:** Emit undefined (key absent after JSON serialization) when documents.published_at is NULL, matching how `date` and `researchType` already behave.
- **MUST:** Prove the byte-freeze in the new test file by asserting articleHtml's output length and sha256 for a fixed ArticleDoc that carries a publishedAt value.
- **NEVER:** Never emit null for a missing publishedAt — undefined, consistent with the two optional fields already on the type.
- **NEVER:** Never let publishedAt reach articleHtml's rendered output.
- **NEVER:** Never widen the SELECT beyond published_at; every extra column is a byte the public unauthenticated egress did not need.
- **STRICTLY:** UNIT_TEST_JUSTIFIED for the acceptance criteria only: AC-1 through AC-4 are assertions over two pure functions — a row-object-to-ArticleDoc mapping and a string-producing template — with zero I/O. Every claim about the live origin serving real seeded data lives in test_criteria and verification_gates at integration tier. Same ruling as PLAT-005; see notes.

## Specification

**Objective:** Make the seeded publication date reachable. documents.published_at exists as a column and PLAT-005 now writes 2026-03-12 to it, but selectPublicArticle projects only title, content, category, date, created_at and research_type — so the field never leaves the database and the reader falls back to created_at, rendering whatever day the seed last ran. Project it, and prove the incumbent HTML branch did not move a byte.

**Success state:** `curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-long | jq -r '.publishedAt'` prints 2026-03-12T00:00:00.000Z where it prints null today. `curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | wc -c` still prints 4026 and its sha256 still matches the committed baseline. Every other key of the JSON response is byte-identical to before.

## Done when

- [ ] AC-1: GIVEN a literal PublicArticleRow object whose published_at is a Date for 2026-03-12T00:00:00Z WHEN the row-to-ArticleDoc mapping is applied THEN the result's publishedAt is the string '2026-03-12T00:00:00.000Z'
- [ ] AC-2: GIVEN a literal PublicArticleRow object whose published_at is null WHEN the row-to-ArticleDoc mapping is applied and the result is serialized with JSON.stringify THEN the serialized object has no publishedAt key
- [ ] AC-3: GIVEN a literal PublicArticleRow object with every column populated WHEN the mapping is applied and the result's own enumerable keys are sorted THEN they are exactly ['category','content','createdAt','date','publishedAt','researchType','title']
- [ ] AC-4: GIVEN two ArticleDoc values identical except that one carries publishedAt '2026-03-12T00:00:00.000Z' and the other omits it WHEN articleHtml is called on each THEN the two output strings are byte-identical
- [ ] AC-5: GIVEN the ArticleDoc shape recorded in packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json WHEN articleHtml is called on it THEN the output length is exactly 4026 and its sha256 equals the committed value
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Acceptance criteria

### AC-1: The row mapping emits publishedAt as an ISO-8601 string when the column holds a timestamp

- **GIVEN:** a literal PublicArticleRow object whose published_at is a Date for 2026-03-12T00:00:00Z
- **WHEN:** the row-to-ArticleDoc mapping is applied
- **THEN:** the result's publishedAt is the string '2026-03-12T00:00:00.000Z'
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-2: The row mapping omits publishedAt when the column is null

- **GIVEN:** a literal PublicArticleRow object whose published_at is null
- **WHEN:** the row-to-ArticleDoc mapping is applied and the result is serialized with JSON.stringify
- **THEN:** the serialized object has no publishedAt key
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-3: The row mapping adds exactly one key and drops none

- **GIVEN:** a literal PublicArticleRow object with every column populated
- **WHEN:** the mapping is applied and the result's own enumerable keys are sorted
- **THEN:** they are exactly ['category','content','createdAt','date','publishedAt','researchType','title']
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-4: articleHtml ignores publishedAt and its output stays byte-frozen

- **GIVEN:** two ArticleDoc values identical except that one carries publishedAt '2026-03-12T00:00:00.000Z' and the other omits it
- **WHEN:** articleHtml is called on each
- **THEN:** the two output strings are byte-identical
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-5: articleHtml reproduces the committed cutover baseline byte length

- **GIVEN:** the ArticleDoc shape recorded in packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json
- **WHEN:** articleHtml is called on it
- **THEN:** the output length is exactly 4026 and its sha256 equals the committed value
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 | The real origin serves publishedAt for the seeded long-form document on the JSON branch. | AC-1 | `curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-long | jq -r '[.title, .publishedAt] | @tsv'   # expects: Edge Inference Cost Curves\t2026-03-12T00:00:00.000Z   (RED baseline: second value is null)` |
| TC-2 | The real origin omits publishedAt for a document whose column is null. | AC-2 | `curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-figures | jq -r 'has("publishedAt")'   # expects: false` |
| TC-3 | The real origin's HTML branch for the frozen comparator is still exactly 4026 bytes. | AC-5 | `curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | wc -c   # expects: 4026` |
| TC-4 | The real origin still serves HTML when no JSON Accept header is sent. | AC-4 | `curl -s http://127.0.0.1:4111/article/share-e2e-long | head -1   # expects: <!DOCTYPE html>` |
| TC-5 | The rendered HTML for the long-form document contains no ISO timestamp, proving publishedAt did not leak into articleHtml. | AC-4 | `curl -s http://127.0.0.1:4111/article/share-e2e-long | grep -c '2026-03-12T00:00:00'   # expects: 0` |
| TC-6 | The mk6 cutover article-baseline suite still passes against the live origin. | AC-5 | `pnpm vitest run packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts   # expects: 0 failed, 0 skipped` |
| TC-7 | A cold request for the seeded document reaches the origin exactly once and the origin records it, which is the witness the cold-cache flow reads. | AC-1 | `rm -rf packages/web/.wrangler/state; : > packages/platform/.origin-request-log.jsonl; (restart Worker); curl -s -o /dev/null http://127.0.0.1:8788/d/share-e2e-long; grep -c 'share-e2e-long' packages/platform/.origin-request-log.jsonl   # expects: 1` |

## Reading list

- `packages/platform/src/http/article.ts` (1-35) — PublicArticleRow and selectPublicArticle — the SELECT and the mapping, the only two things this task changes.
- `packages/platform/src/http/article.ts` (72-90) — The ArticleDoc type. Note date and researchType are already optional-and-omitted-when-absent; publishedAt follows the same shape.
- `packages/platform/src/http/article.ts` (88-260) — articleHtml — READ IT, EDIT NOTHING. Confirm for yourself that it renders <h1> from doc.title and its date from formatDate(doc.date, doc.createdAt), so a new optional field cannot reach the output unless someone deliberately wires it in.
- `packages/platform/src/http/hono-app.ts` (180-235) — prefersJson and the content-negotiated branch. Unchanged by this task; read it to be sure the new field only rides the c.json(article) path.
- `packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json` (all) — The freeze: sha256, byteLength 4026, shareToken. This is the thing that breaks if articleHtml moves.
- `packages/platform/src/db/schema/documents.ts` (40-52) — date is text, published_at is timestamptz. The driver returns published_at as a Date; the mapping must produce an ISO string.
- `packages/web/lib/public-reader/origin.ts` (72-120) — The downstream consumer. It parses the JSON body as text and hands it up; an added key is transparent to it.
- `packages/web/app/(public)/d/[token]/page.tsx` (60-100) — READ ONLY, DO NOT EDIT. The current publishedAt fallback chain that renders the re-seed date, so you can see what field name the web lens will bind.

## Guardrails

**WRITE-ALLOWED**

- packages/platform/src/http/article.ts (MODIFY)
- packages/platform/tests/integration/service/article-provenance-projection.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/db/seed-e2e.ts and both Sprint 01 test files — PLAT-005 owns them this sprint
- packages/platform/tests/fixtures/sprint29/** — the frozen mk6 comparator baseline; if it needs changing, the task is wrong
- packages/platform/src/http/hono-app.ts — content negotiation is settled by PLAT-003
- packages/web/** — every file
- packages/docs-reader/** — the retiring standalone reader consumes this contract and must not be touched
- packages/platform/src/db/migrations/** and schema/** — no schema change in this task

## Design

- **Pattern:** Additive optional field on a versioned public contract: widen the SELECT, map to an optional property, omit when null so the serialized shape is unchanged for every existing row.
- **Pattern Source:** packages/platform/src/http/article.ts — `date: row.date ?? undefined` and `researchType: row.research_type ?? undefined` are the two existing optional fields; publishedAt is the third of the same kind.
- **Anti Pattern:** Making articleHtml prefer publishedAt over date in formatDate. It reads as a correctness improvement and it silently changes the rendered bytes of every document with a published_at, which is what the 4026-byte sha256 exists to catch. AC-4 and TC-5 exist specifically to catch someone doing it.
- **Interaction Notes:** No UI. The visible consequence is that the provenance date on the public page stops being the day the seed last ran and becomes the document's actual publication date — but only once the web lens binds the field. This task's own observable is the JSON.
- **References:** .spec/prds/web-client/10-technical-requirements/04-api-design.md

## Boundary contracts

- articleHtml() AND notFoundHtml() MUST NOT BE EDITED AT ALL. packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json pins a sha256 over 4026 bytes of articleHtml's output for document 1. Any change to the template, the meta block, the footer literal, the CSS, or formatDate's inputs invalidates the mk6 cutover comparator. The new field goes into the JSON response object only.
- articleHtml() must keep deriving its displayed date from formatDate(doc.date, doc.createdAt) and must IGNORE the new publishedAt field entirely. This is the subtle trap: making articleHtml prefer publishedAt looks like an improvement and silently breaks the freeze for every document that has one.
- CONTENT NEGOTIATION IS UNCHANGED from PLAT-003: Accept: application/json -> JSON, anything else -> the incumbent HTML branch the retiring standalone reader and the mk6 cutover baseline both depend on. Do not touch prefersJson() or the branch in hono-app.ts.
- NO PUBLISHER FIELD. The documents.publisher column was ruled out of this sprint; the publisher line on the page is the system identity the web tree renders. Do not add ArticleDoc.publisher and do not add a footer identity to the JSON.
- ADDITIVE ONLY. The JSON response must gain exactly one key and lose none. Existing consumers — packages/web/lib/public-reader/origin.ts and the standalone packages/docs-reader — parse this object and must be unaffected.
- DOWNSTREAM HANDOVER. packages/web/app/(public)/d/[token]/page.tsx currently computes publishedAt from `article.date ?? article.createdAt ?? 0`, which renders 1970 when both are absent and the re-seed date otherwise. Binding the new field is the web lens's task (READ02-002/DESIGN-006); this task must not edit that file. The field name `publishedAt` and the ISO-8601 string format are the contract.

## Evidence gates

- **G-1:** `HOLO_ORIGIN_REQUEST_LOG=1 bun packages/platform/src/index.ts  # then: curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-long | jq -r '[.title, .publishedAt] | @tsv'` — Edge Inference Cost Curves and 2026-03-12T00:00:00.000Z separated by a tab. Before this task the second value is null. Maps to SPRINT.md gate step 8.  _(service: real Hono origin on 4111 + real Postgres seeded by PLAT-005)_
- **G-2:** `curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | wc -c` — 4026, matching byteLength in article-baseline-pre-freeze.json. Maps to gate step 9.  _(service: real Hono origin + real Postgres)_
- **G-3:** `curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | shasum -a 256 | cut -d' ' -f1` — 8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9, the committed sha256. Stronger than the byte count: same length with different bytes would pass G-2 and fail here.  _(service: real Hono origin + real Postgres)_
- **G-4:** `curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-figures | jq -r 'has("publishedAt")'` — false. The null case omits the key rather than emitting null.  _(service: real Hono origin + real Postgres)_
- **G-5:** `curl -s http://127.0.0.1:4111/article/share-e2e-long | grep -c '2026-03-12T00:00:00'` — 0. publishedAt never reaches the rendered HTML.  _(service: real Hono origin + real Postgres)_
- **G-6:** `pnpm vitest run packages/platform/tests/integration/service/article-provenance-projection.test.ts packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts` — 0 failed, 0 skipped. The new projection test and the incumbent article-baseline suite both pass.  _(service: real Hono origin + real Postgres)_
- **G-7:** `git diff packages/platform/src/http/article.ts | grep -cE '^[-+].*(articleHtml|notFoundHtml|formatDate|<footer>|<h1>)'` — 0. Mechanical proof that the byte-frozen template was not touched. A non-zero result means the freeze is at risk regardless of what G-2 and G-3 happen to print.  _(service: git working tree)_

## Review criteria

- Every AC has real RED evidence and independently reproducible GREEN evidence.
- Tests exercise the named real service and fail if that integration breaks.
- No core behavior is mocked, stubbed, skipped, or replaced with test-only instrumentation.
- The implementation stays within WRITE-ALLOWED and preserves every critical constraint.
- The reviewer records `APPROVED` or actionable `NEEDS_FIXES` findings tied to evidence.

## Dependencies

### Depends on

- none

### Blocks

- READ02-002 and DESIGN-006 (they bind publishedAt into the provenance band)
- EDGE-003 (the cold-cache flow's origin-log witness runs against this route)

## Notes

Same ruling as PLAT-005 — option (b) — and the pure surface here is genuinely richer, which makes it less uncomfortable. AC-1 through AC-5 are assertions over two honest pure functions: a row-object-to-ArticleDoc mapping that takes a literal and returns a literal, and articleHtml, which is a pure ArticleDoc-to-string template. Testing a pure string function's output against a committed sha256 is textbook unit work and I would tier it that way in any project. What is NOT unit, and is not written as though it were, is that the LIVE origin serves the seeded value from real Postgres — that is TC-1 through TC-7 and gates G-1 through G-7, all real commands against a real server. THE SAME HONEST GAP applies: the checker will read PLAT-006 as having no primary integration AC because it owns no locked flow, and that is an artifact limitation rather than a verification one. Judge it on the gates. ONE THING WORTH SAYING TO WHOEVER IMPLEMENTS THIS: G-7 is not ceremony. The single most likely way this two-point task causes a production incident is someone deciding, reasonably, that articleHtml should prefer the real publication date over the legacy `date` column. That change is correct-looking, improves the HTML branch, and silently breaks the mk6 cutover comparator for every document that has a published_at. If you find yourself wanting to do it, stop — it belongs in the sprint that retires the standalone reader and re-cuts the baseline, not here. TITLE DRIFT: the merged task table still reads '...publishedAt and publisher...'; the publisher projection was dropped with the column. Corrected above; fix it in SPRINT.md.

### PRD references

- .spec/prds/web-client/06-uc-read.md (UC-READ-02 AC-1)
- .spec/prds/web-client/10-technical-requirements/04-api-design.md
- .spec/prds/web-client/10-technical-requirements/03-data-schema.md

### Capabilities

- CAP-AUTH-02

### Coding standards

- Match the file's existing optional-field idiom exactly: `publishedAt: row.published_at ? new Date(row.published_at).toISOString() : undefined`.
- Extend PublicArticleRow with `published_at: Date | string | null` so the driver's return type is honest.
- Add published_at to the SELECT column list only; do not switch the query to SELECT *.
- Biome formatting; no new dependency; no change to imports.

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "PLAT-006",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seed_command": "pnpm seed:e2e --json  (alias for: bun packages/platform/src/cli/holo.ts seed:e2e --reset)",
    "seed_entrypoint": "packages/platform/src/db/seed-e2e.ts (owned by PLAT-005)",
    "origin_command": "HOLO_ORIGIN_REQUEST_LOG=1 bun packages/platform/src/index.ts  (listens on 127.0.0.1:4111)",
    "refs": {
      "long-form-document": {
        "start_ref": "long-form-document",
        "provided_by": "PLAT-005",
        "share_token": "share-e2e-long",
        "published_at": "2026-03-12T00:00:00.000Z",
        "note": "The only row in the corpus with a non-null published_at after PLAT-005, which makes it the positive case."
      },
      "frozen-comparator": {
        "start_ref": "frozen-comparator",
        "provided_by": "PLAT-005 (by not touching it)",
        "share_token": "e2e-share-token-00000000-0000-4000-8000-000000000001",
        "published_at": null,
        "note": "The negative case AND the byte-freeze subject: published_at NULL means publishedAt is absent from its JSON, and its HTML must still be 4026 bytes."
      }
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN a literal PublicArticleRow object whose published_at is a Date for 2026-03-12T00:00:00Z WHEN the row-to-ArticleDoc mapping is applied THEN the result's publishedAt is the string '2026-03-12T00:00:00.000Z'",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN a literal PublicArticleRow object whose published_at is null WHEN the row-to-ArticleDoc mapping is applied and the result is serialized with JSON.stringify THEN the serialized object has no publishedAt key",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN a literal PublicArticleRow object with every column populated WHEN the mapping is applied and the result's own enumerable keys are sorted THEN they are exactly ['category','content','createdAt','date','publishedAt','researchType','title']",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN two ArticleDoc values identical except that one carries publishedAt '2026-03-12T00:00:00.000Z' and the other omits it WHEN articleHtml is called on each THEN the two output strings are byte-identical",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-5",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the ArticleDoc shape recorded in packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json WHEN articleHtml is called on it THEN the output length is exactly 4026 and its sha256 equals the committed value",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The real origin serves publishedAt for the seeded long-form document on the JSON branch.",
      "maps_to_ac": "AC-1",
      "verify": "curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-long | jq -r '[.title, .publishedAt] | @tsv'   # expects: Edge Inference Cost Curves\\t2026-03-12T00:00:00.000Z   (RED baseline: second value is null)"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The real origin omits publishedAt for a document whose column is null.",
      "maps_to_ac": "AC-2",
      "verify": "curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-figures | jq -r 'has(\"publishedAt\")'   # expects: false"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The real origin's HTML branch for the frozen comparator is still exactly 4026 bytes.",
      "maps_to_ac": "AC-5",
      "verify": "curl -s http://127.0.0.1:4111/article/e2e-share-token-00000000-0000-4000-8000-000000000001 | wc -c   # expects: 4026"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The real origin still serves HTML when no JSON Accept header is sent.",
      "maps_to_ac": "AC-4",
      "verify": "curl -s http://127.0.0.1:4111/article/share-e2e-long | head -1   # expects: <!DOCTYPE html>"
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "The rendered HTML for the long-form document contains no ISO timestamp, proving publishedAt did not leak into articleHtml.",
      "maps_to_ac": "AC-4",
      "verify": "curl -s http://127.0.0.1:4111/article/share-e2e-long | grep -c '2026-03-12T00:00:00'   # expects: 0"
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "The mk6 cutover article-baseline suite still passes against the live origin.",
      "maps_to_ac": "AC-5",
      "verify": "pnpm vitest run packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts   # expects: 0 failed, 0 skipped"
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "A cold request for the seeded document reaches the origin exactly once and the origin records it, which is the witness the cold-cache flow reads.",
      "maps_to_ac": "AC-1",
      "verify": "rm -rf packages/web/.wrangler/state; : > packages/platform/.origin-request-log.jsonl; (restart Worker); curl -s -o /dev/null http://127.0.0.1:8788/d/share-e2e-long; grep -c 'share-e2e-long' packages/platform/.origin-request-log.jsonl   # expects: 1"
    }
  ]
}
-->

## Amendments

### AMEND-1 (orchestrator, cycle 2, per APPROVED review ruling): TC-7's cold-cache Worker leg is EDGE-003-owned

- **Ruling (mastra-reviewer, APPROVED):** the origin-side witness PLAT-006 owns — one JSONL entry `{kind:'article', shareToken, outcome:200}` in the origin request log — is verified and sufficient for this task's contract. The cold-cache Worker leg (`rm packages/web/.wrangler/state`, restart Worker, curl `:8788`) exercises `packages/web` edge infrastructure that is WRITE-PROHIBITED for this task and does not exist until EDGE-001/EDGE-003 land. SPRINT.md gate steps 27–29 already route that leg through EDGE-001/EDGE-003.
- No code gap in this task's scope; documentation amendment only.
