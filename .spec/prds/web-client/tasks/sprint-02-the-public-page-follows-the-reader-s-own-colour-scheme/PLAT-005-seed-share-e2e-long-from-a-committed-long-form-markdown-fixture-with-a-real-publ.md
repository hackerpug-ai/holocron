# Task PLAT-005: Seed share-e2e-long from a committed long-form Markdown fixture, with a real publication date and a real citation row
> Status: ✅ Completed
> Commit: 7edf7b57 (reviewed APPROVED cycle; merged to main)
> Cycle: 1
> Updated: 2026-09-04T22:23:39Z
> Sprint: [Sprint 02](./SPRINT.md)

## What this does

`pnpm seed:e2e --json` reports 18 documents, 3 document_assets and 17 categories. `SELECT share_token FROM documents WHERE share_token LIKE 'share-e2e%' ORDER BY 1` prints exactly share-e2e-figures, share-e2e-long, share-e2e-plain. The share-e2e-long row carries title 'Edge Inference Cost Curves', published_at 2026-03-12, a body of 4,200+ words with 0 `#` and 14 `##` headings containing the exact sentence 'Batch size above 32 stops improving throughput on the smaller node', and one citations row whose source_url appears as a markdown link href inside that body. Document 1's published_at and date are still NULL. Two consecutive reset seeds converge to the same fingerprint.

## Why

Give the sprint a real long-form public document to render. Today `share-e2e-long` does not exist (0 rows), `published_at` is NULL on all 17 seeded documents, `date` is NULL on all 17, and `citations` is empty — so the reader's provenance date is whatever day the seed last ran (min(created_at) = 2026-09-02 at 33112a31), and the locked scenarios have nothing to observe. Seed an 18th document from a committed Markdown fixture with a real publication date and a real citation row, and reconcile every pinned count Sprint 01 froze at 17.

## How to verify

`pnpm seed:e2e --json | jq -r '[.documents, .document_assets, .categories] | @tsv'   # expects: 18\t3\t17`

## Scope

- packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md (NEW)
- packages/platform/src/db/seed-e2e.ts (MODIFY)
- packages/platform/src/cli/__tests__/seed-e2e.test.ts (MODIFY)
- packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts (MODIFY)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 02](./SPRINT.md)
> Status: Backlog
> Assignee: `mastra-implementer`
> Priority: P0
> Points: 8
> Wave: A
> Task type: FEATURE
> Proposed by: `mastra-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Critical constraints

- **MUST:** Read the fixture body from packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md at seed time with readFileSync, exactly as E2E_DOCUMENT_ASSET_FIXTURES reads its PNG bytes.
- **MUST:** Commit the full ~4,200-word body as real, coherent English prose about edge inference cost curves.
- **MUST:** Bump E2E_SEED_VERSION from 14 to 15 and add a v15 comment block in the file's existing house style explaining the 18th row and the superseded Sprint 01 pins.
- **MUST:** Set both documents.published_at (timestamptz 2026-03-12T00:00:00Z) and documents.date (text '2026-03-12'). The origin projects `date` today and `published_at` after PLAT-006; both must agree.
- **MUST:** Emit a messages_log line naming the new token and a second naming the citation row, matching the file's existing logging style.
- **NEVER:** Never synthesize the body at runtime — no lorem, no repeated paragraph, no generated filler, no template loop producing word count. A generated body is the stubbing sin this task exists to avoid.
- **NEVER:** Never write to documents 1 through 17 or to document_assets.
- **NEVER:** Never widen or touch the share-token grammar in packages/web/lib/share-token.ts. `share-e2e-long` already matches `^share-[A-Za-z0-9]+-[A-Za-z0-9]+$` (verified).
- **NEVER:** Never add a publisher column or a publisher value — that column was ruled out of the sprint; the publisher line is the system identity rendered by the web tree.
- **NEVER:** Never put a `# ` heading anywhere in the fixture body.
- **STRICTLY:** UNIT_TEST_JUSTIFIED for the acceptance criteria only: AC-1 through AC-4 assert over committed file bytes and exported module constants with zero I/O — no database, no network, no filesystem writes. Every behavioural claim about a seeded row against real Postgres lives in test_criteria and verification_gates at integration tier, never in a unit assertion. See notes for the ruling.

## Specification

**Objective:** Give the sprint a real long-form public document to render. Today `share-e2e-long` does not exist (0 rows), `published_at` is NULL on all 17 seeded documents, `date` is NULL on all 17, and `citations` is empty — so the reader's provenance date is whatever day the seed last ran (min(created_at) = 2026-09-02 at 33112a31), and the locked scenarios have nothing to observe. Seed an 18th document from a committed Markdown fixture with a real publication date and a real citation row, and reconcile every pinned count Sprint 01 froze at 17.

**Success state:** `pnpm seed:e2e --json` reports 18 documents, 3 document_assets and 17 categories. `SELECT share_token FROM documents WHERE share_token LIKE 'share-e2e%' ORDER BY 1` prints exactly share-e2e-figures, share-e2e-long, share-e2e-plain. The share-e2e-long row carries title 'Edge Inference Cost Curves', published_at 2026-03-12, a body of 4,200+ words with 0 `#` and 14 `##` headings containing the exact sentence 'Batch size above 32 stops improving throughput on the smaller node', and one citations row whose source_url appears as a markdown link href inside that body. Document 1's published_at and date are still NULL. Two consecutive reset seeds converge to the same fingerprint.

## Done when

- [ ] AC-1: GIVEN the committed file packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md WHEN its bytes are read and split into lines THEN zero lines match /^# / and exactly fourteen lines match /^## /
- [ ] AC-2: GIVEN the committed fixture file WHEN its trimmed contents are split on whitespace THEN the token count is at least 4200 and the contents contain the literal string 'Batch size above 32 stops improving throughput on the smaller node'
- [ ] AC-3: GIVEN the committed fixture file and the seed module's exported citation source_url constant WHEN the constant is interpolated into the markdown link form '(' + constant + ')' THEN that substring occurs exactly once in the fixture body
- [ ] AC-4: GIVEN the exported constants of packages/platform/src/db/seed-e2e.ts with no seed executed WHEN E2E_DOCUMENT_CATEGORIES.length and the exported document-definition count are read THEN the category count is 17 and the document count is 18
- [ ] AC-5: GIVEN the exported token map and the explicit eighteenth document definition, with no seed executed WHEN every derived share_token is collected and sorted THEN the tokens matching /^share-e2e/ are exactly ['share-e2e-figures','share-e2e-long','share-e2e-plain'] and document 1 derives 'e2e-share-token-00000000-0000-4000-8000-000000000001'
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Acceptance criteria

### AC-1: The committed fixture body carries no markdown h1 and exactly fourteen h2 headings

- **GIVEN:** the committed file packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md
- **WHEN:** its bytes are read and split into lines
- **THEN:** zero lines match /^# / and exactly fourteen lines match /^## /
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-2: The committed fixture body is at least 4,200 words and carries the exact throughput sentence

- **GIVEN:** the committed fixture file
- **WHEN:** its trimmed contents are split on whitespace
- **THEN:** the token count is at least 4200 and the contents contain the literal string 'Batch size above 32 stops improving throughput on the smaller node'
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-3: The fixture body links the exact source_url the seed writes to the citation row

- **GIVEN:** the committed fixture file and the seed module's exported citation source_url constant
- **WHEN:** the constant is interpolated into the markdown link form '(' + constant + ')'
- **THEN:** that substring occurs exactly once in the fixture body
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-4: The seed module's document set is eighteen while its category set stays seventeen

- **GIVEN:** the exported constants of packages/platform/src/db/seed-e2e.ts with no seed executed
- **WHEN:** E2E_DOCUMENT_CATEGORIES.length and the exported document-definition count are read
- **THEN:** the category count is 17 and the document count is 18
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-5: The seed module derives exactly three share-e2e tokens and leaves the frozen comparator token alone

- **GIVEN:** the exported token map and the explicit eighteenth document definition, with no seed executed
- **WHEN:** every derived share_token is collected and sorted
- **THEN:** the tokens matching /^share-e2e/ are exactly ['share-e2e-figures','share-e2e-long','share-e2e-plain'] and document 1 derives 'e2e-share-token-00000000-0000-4000-8000-000000000001'
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 | A real `pnpm seed:e2e --json` against a real non-production Postgres reports documents 18, document_assets 3 and categories 17. | AC-4 | `pnpm seed:e2e --json | jq -r '[.documents, .document_assets, .categories] | @tsv'   # expects: 18\t3\t17` |
| TC-2 | After a real reset seed, the share-e2e token set in Postgres is exactly the three expected tokens in alphabetical order. | AC-5 | `psql "$DATABASE_URL" -tAc "SELECT string_agg(share_token, ',' ORDER BY share_token) FROM documents WHERE share_token LIKE 'share-e2e%'"   # expects: share-e2e-figures,share-e2e-long,share-e2e-plain` |
| TC-3 | After a real reset seed, the share-e2e-long row in Postgres carries the title and publication date the fixture map declares. | AC-2 | `psql "$DATABASE_URL" -tAc "SELECT title, published_at::date, date FROM documents WHERE share_token = 'share-e2e-long'"   # expects: Edge Inference Cost Curves|2026-03-12|2026-03-12` |
| TC-4 | The body actually stored in Postgres — not just the file on disk — carries 0 h1 lines, 14 h2 lines, 4,200+ words and the exact throughput sentence. | AC-1 | `psql "$DATABASE_URL" -tAc "SELECT array_length(regexp_split_to_array(trim(content), '\s+'), 1) >= 4200, (SELECT count(*) FROM regexp_matches(content, '^# ', 'gn')), (SELECT count(*) FROM regexp_matches(content, '^## ', 'gn')), content LIKE '%Batch size above 32 stops improving throughput on the smaller node%' FROM documents WHERE share_token = 'share-e2e-long'"   # expects: t|0|14|t` |
| TC-5 | A real citations row exists for the document and the stored body links that exact source_url. | AC-3 | `psql "$DATABASE_URL" -tAc "SELECT c.source_url, d.content LIKE '%(' || c.source_url || ')%' FROM citations c JOIN documents d ON d.id = c.document_id WHERE d.share_token = 'share-e2e-long'"   # expects exactly one line ending in |t` |
| TC-6 | The mk6 cutover gate's frozen comparator row gained no field values. | AC-5 | `psql "$DATABASE_URL" -tAc "SELECT (published_at IS NULL) AND (date IS NULL) FROM documents WHERE share_token = 'e2e-share-token-00000000-0000-4000-8000-000000000001'"   # expects: t` |
| TC-7 | Two consecutive real reset seeds converge to the same counts, the same token order and the same fingerprint. | AC-4 | `A=$(pnpm seed:e2e --json | jq -r '[.documents,.seed_fingerprint]|@tsv'); B=$(pnpm seed:e2e --json | jq -r '[.documents,.seed_fingerprint]|@tsv'); [ "$A" = "$B" ] && echo CONVERGED   # expects: CONVERGED` |
| TC-8 | Both existing Sprint 01 test files pass against the reconciled counts with every assertion still a hard equality. | AC-4 | `pnpm vitest run --no-file-parallelism packages/platform/src/cli/__tests__/seed-e2e.test.ts packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts   # expects: 0 failed, 0 skipped, 0 todo — see Amendments AMEND-1` |
| TC-9 | The public reader route answers 200 for the new token through the built Worker, where it answers 404 today. | AC-5 | `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8788/d/share-e2e-long   # expects: 200 (RED baseline at 33112a31: 404)` |

## Reading list

- `packages/platform/src/db/seed-e2e.ts` (1-46) — The versioned header block and E2E_SEED_VERSION. Add a v15 entry in the same voice; v13 is the precedent for a change that deliberately preserved a pinned gate invariant, and this one deliberately supersedes two.
- `packages/platform/src/db/seed-e2e.ts` (103-175) — E2E_RETOKENED_SHARE_TOKENS and E2E_DOCUMENT_ASSET_FIXTURES. The asset fixtures are the precedent for reading committed bytes from src/db/fixtures at seed time — copy that pattern for the Markdown body.
- `packages/platform/src/db/seed-e2e.ts` (922-1000) — The documents loop welded to E2E_DOCUMENT_CATEGORIES.length, and the INSERT that omits published_at and date entirely. This is the block to decouple.
- `packages/platform/src/db/seed-e2e.ts` (725-760) — The --reset truncate: every public table except a named exclusion list. citations is NOT excluded, so it is truncated and re-created cleanly.
- `packages/platform/src/db/seed-e2e.ts` (1271-1300) — The fingerprint and the returned report. `documents: E2E_DOCUMENT_CATEGORIES.length` is the line that must stop deriving the document count from the category array.
- `packages/platform/src/db/schema/documents.ts` (30-62, 88-115) — The documents columns actually available — note published_at (timestamptz) and date (text) both exist and neither is seeded — and the citations table shape for the new row.
- `packages/platform/src/cli/__tests__/seed-e2e.test.ts` (85-140, 215-330, 700-715) — Eight of the nine pins live here, including the ordered-token toEqual at 292. Raise the literals; change nothing about the assertion strength.
- `packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts` (225-235, 385-395) — The remaining three pins.
- `packages/platform/src/http/article.ts` (1-35, 240-270) — selectPublicArticle and articleHtml's h1/stripLeadingTitle behaviour — read this to confirm for yourself that a body with no leading heading still renders exactly one column-sourced h1.
- `.spec/prds/web-client/tasks/sprint-02-the-public-page-follows-the-reader-s-own-colour-scheme/SPRINT.md` (gate steps 1-10) — The exact expected outputs a human will run against this task.

## Guardrails

**WRITE-ALLOWED**

- packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md (NEW)
- packages/platform/src/db/seed-e2e.ts (MODIFY)
- packages/platform/src/cli/__tests__/seed-e2e.test.ts (MODIFY)
- packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts (MODIFY)

**WRITE-PROHIBITED**

- packages/platform/src/http/article.ts — PLAT-006 owns it this sprint
- packages/web/** — every file, including proxy.ts (EDGE-001) and app/(public)/** (READ02-*/DESIGN-*)
- packages/platform/src/db/migrations/** — no schema change in this task
- packages/platform/src/db/schema/** — no schema change in this task
- packages/platform/tests/fixtures/sprint29/** — the frozen mk6 comparator baseline
- packages/platform/src/db/seed.ts — the production seed, out of scope
- .spec/e2e-policy/** — the design lens owns both policy files

## Design

- **Pattern:** Committed fixture read at seed time. Bytes live in version control; the seed reads and inserts them; nothing is generated at runtime.
- **Pattern Source:** packages/platform/src/db/seed-e2e.ts E2E_DOCUMENT_ASSET_FIXTURES — 'Bytes are read from src/db/fixtures at seed time — never synthesized, never placeholder pixels.' The same rule, applied to prose.
- **Anti Pattern:** Generating the body in TypeScript with a loop, a template, repeated paragraphs, or lorem to reach 4,200 words. That is the stubbing sin: the word count would pass and the document would be unreadable, and gate step 11's human would immediately see it.
- **Interaction Notes:** No UI. The deliverable is database state that three locked flows observe through the product. The one authorial judgement is the prose itself: a reader landing on this page at 390x844 must see something that reads as a real research write-up, because gate step 11 asks a human to read three lines of it and gate step 15 measures the maximum line length of a paragraph over 300 characters — so at least one paragraph must exceed 300 characters, and short choppy lines would make that measurement meaningless.
- **References:** .spec/scenarios/UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen.scenario.md
- **References:** .spec/scenarios/UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader.scenario.md
- **References:** .spec/scenarios/journeys/j-cold-forward.scenario.md

## Boundary contracts

- FROZEN COMPARATOR. Do not set published_at, date, or any other field on document 1 (share_token e2e-share-token-00000000-0000-4000-8000-000000000001). articleHtml() renders formatDate(date, createdAt) straight into the response body; giving document 1 a date changes the rendered bytes and breaks the 4026-byte sha256 pinned in packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json. Gate step 3 asserts this row's published_at AND date are both still NULL.
- CATEGORIES DECOUPLING. The document loop is currently `for (let n = 1; n <= E2E_DOCUMENT_CATEGORIES.length; n++)`, which welds the document count to the category count. Decouple them. Document 18 is defined explicitly OUTSIDE the loop. Do NOT add an 18th entry to E2E_DOCUMENT_CATEGORIES — that array drives the Toolbelt filter fixtures and the report's `categories` field, which must stay 17.
- FIXTURE SHAPE. The committed body contains ZERO lines matching `^# ` and EXACTLY 14 lines matching `^## `, all siblings, no h3 or deeper. The single rendered <h1> comes from documents.title on both the origin HTML branch and the vinext reader. articleHtml()'s stripLeadingTitle() will find nothing to strip and no-op, which is correct — it is a defensive de-duplicator for legacy bodies, not a convention that bodies must carry a heading.
- TWELVE PIN EDITS, EXHAUSTIVE. packages/platform/src/cli/__tests__/seed-e2e.test.ts lines 93, 111, 138, 230, 287 ('17' as a string), 319, 320, 708 — all 17 -> 18; line 292's toEqual(['share-e2e-figures','share-e2e-plain']) -> a three-element array with 'share-e2e-long' inserted in the middle. packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts lines 230, 390, 392 — 17 -> 18. Nothing else in the repo pins either number (verified by grep at 33112a31).
- ANTI-WEAKENING RULE. Raising a pinned literal is allowed. Softening a toBe into a toBeGreaterThan, converting an exact array to a superset check, deleting the ordered-token assertion, or adding a skip/todo to any of those twelve is a task failure. The reviewer checks the diff of both test files for exactly this.
- FINGERPRINT IS NOT PINNED. seed_fingerprint changes value and that is a non-event: it is asserted only for run-to-run equality (seed-e2e.test.ts:136 and :323, nonprod-namespace.test.ts:40, nonprod-namespace-zero-sync.test.ts:236) and never against a literal. Do not chase it.
- ADD, DO NOT REPLACE. share-e2e-figures, share-e2e-plain, their 3 document_assets rows and the 3 committed PNG blobs are untouched. document_assets stays 3 — share-e2e-long carries no figures.
- IDEMPOTENCY. citations is not in the reset exclusion list so --reset truncates it, but the INSERT still uses a deterministic id with ON CONFLICT (id) DO UPDATE so a non-reset run converges. Two consecutive `pnpm seed:e2e --reset` runs must produce identical token order, identical counts and an identical seed_fingerprint (gate-equivalent of seed-e2e.test.ts:323).
- ZERO PUBLICATION. documents is a Zero-published table (packages/platform/src/db/schema/zero-pub.ts:24). This task adds a row, not a column, so no Zero schema regeneration is required — confirm no schema diff is produced.

## Evidence gates

- **G-1:** `pnpm seed:e2e --json` — JSON report with "documents": 18, "document_assets": 3, "categories": 17, "ok": true, and a messages_log line naming share-e2e-long. Maps to SPRINT.md gate step 1.  _(service: real Postgres, non-production DATABASE_URL)_
- **G-2:** `psql "$DATABASE_URL" -c "SELECT share_token FROM documents WHERE share_token LIKE 'share-e2e%' ORDER BY 1"` — exactly three rows: share-e2e-figures, share-e2e-long, share-e2e-plain. Maps to gate step 2 and supersedes Sprint 01 gate step 3.  _(service: real Postgres)_
- **G-3:** `psql "$DATABASE_URL" -tAc "SELECT (published_at IS NULL) AND (date IS NULL) FROM documents WHERE share_token = 'e2e-share-token-00000000-0000-4000-8000-000000000001'"` — t. Maps to gate step 3.  _(service: real Postgres)_
- **G-4:** `psql "$DATABASE_URL" -tAc "SELECT title, published_at::date FROM documents WHERE share_token = 'share-e2e-long'"` — Edge Inference Cost Curves|2026-03-12. Maps to gate step 4.  _(service: real Postgres)_
- **G-5:** `psql "$DATABASE_URL" -tAc "SELECT array_length(regexp_split_to_array(trim(content), '\s+'), 1) >= 4200, (SELECT count(*) FROM regexp_matches(content, '^# ', 'gn')), (SELECT count(*) FROM regexp_matches(content, '^## ', 'gn')) FROM documents WHERE share_token = 'share-e2e-long'"` — t|0|14. Maps to gate step 5.  _(service: real Postgres)_
- **G-6:** `psql "$DATABASE_URL" -tAc "SELECT content LIKE '%Batch size above 32 stops improving throughput on the smaller node%' FROM documents WHERE share_token = 'share-e2e-long'"` — t. Maps to gate step 6.  _(service: real Postgres)_
- **G-7:** `psql "$DATABASE_URL" -tAc "SELECT c.source_url, d.content LIKE '%(' || c.source_url || ')%' FROM citations c JOIN documents d ON d.id = c.document_id WHERE d.share_token = 'share-e2e-long'"` — exactly one line ending in |t. Maps to gate step 7.  _(service: real Postgres)_
- **G-8:** `pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts` — 0 failed, 0 skipped, 0 todo. Both files still assert hard equalities; only the literals moved.  _(service: real Postgres)_
- **G-9:** `git diff -U0 packages/platform/src/cli/__tests__/seed-e2e.test.ts packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts | grep -cE '^\+.*(toBeGreaterThan|toBeLessThan|toContain|expect\.any|\.skip|\.todo|toBeTruthy)'` — 0. The anti-weakening rule, mechanically checked: the diff introduces no softened matcher and no skip.  _(service: git working tree)_
- **G-10:** `pnpm --filter @holocron/web build:worker && pnpm --filter @holocron/web dev:worker  # then in a second shell: curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8788/d/share-e2e-long` — 200. Today prints 404. Maps to gate step 10 and is the end-to-end proof that the seeded row reaches the reader through the real Worker and the real origin.  _(service: built vinext Worker on 8788 + origin on 4111 + real Postgres)_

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

- PLAT-006 (its integration gate needs the seeded row to project)
- DESIGN-007 (owns the core locked flow, which renders this document)
- EDGE-003 (owns the cold-cache locked flow against this token)
- READ02-010 (owns the j-cold-forward journey spec, which asserts against this row and its citation)
- DESIGN-005, DESIGN-006, READ02-002, READ02-004, READ02-006 (every browser gate step from 11 onward loads this document)

## Notes

RULING ON THE AC TIER CONSTRAINT — I choose (b), and I want the reasoning on the record rather than the compliance. (a) is false: seeding a real Postgres is I/O, and calling it unit would be exactly the laundering you said you would rather not ship. (c) is disproportionate: the constraint is not wrong, it is a flow-OWNERSHIP constraint, and PLAT-005 genuinely does not own a locked flow — it FEEDS all three. Blocking the sprint over a tool correctly reporting that would be theatre. So (b), constructed so that nothing dishonest is written down: AC-1 through AC-5 are genuinely pure. They assert over committed file bytes and exported module constants with the seed never executed — no database, no network, no writes — which is precisely the narrow band the testing hierarchy permits at unit tier, and I would have written them at that tier with or without the checker. The behavioural claims — 18 rows in real Postgres, three ordered tokens, a real citation row, the frozen comparator untouched, 200 through the built Worker — live in TC-1 to TC-9 at integration and e2e tier and in the ten verification gates, every one a real command against real Postgres and the real origin. THE HONEST GAP, stated plainly so nobody discovers it later: this task's PRIMARY behaviour is not expressible as an acceptance criterion under the current checker, so `flow_coverage_check.py --task-plan` will read PLAT-005 as having no primary integration AC. That is a limitation of the artifact, not of the verification — the proof exists, it is real, and it is in verification_gates G-1 through G-10 and in SPRINT.md gate steps 1 through 10, which a human runs against real services. A reviewer must judge this task on those, and I would treat a green --task-plan with red gates as a failure, not a pass. THE REAL FIX, for whoever owns the tooling: the checker should let a non-flow-owning task bind an integration AC to a flow it PROVIDES a fixture for, distinct from the flow's own proof — a `provides_ref` alongside `flow_ref`. Then this task's AC-4 could say what it actually means. Worth a follow-up ticket; not worth blocking this sprint. TITLE DRIFT: the merged task table still reads '...with a real publication date, publisher and citation row'. The publisher column was dropped by ruling; the title above is corrected to '...with a real publication date and a real citation row'. Fix it in SPRINT.md so nobody implements a column that was struck.

### PRD references

- .spec/prds/web-client/06-uc-read.md (UC-READ-02 AC-1, AC-5)
- .spec/prds/web-client/10-technical-requirements/03-data-schema.md
- .spec/prds/web-client/11-e2e-testing-criteria.md

### Capabilities

- CAP-AUTH-02

### Coding standards

- Follow the file's existing house style: a versioned block comment naming the change and its motivation, exported deterministic constants, messages_log lines for every distinct write.
- Use sql.unsafe with a positional parameter array exactly as the existing documents INSERT does — no string interpolation of values.
- readFileSync + join(import.meta.dir-equivalent, 'fixtures', ...) matching how the PNG fixtures are located; a missing fixture must throw at seed time, never fall back to a synthesized body.
- ON CONFLICT (id) DO UPDATE for both the document and the citation, matching the existing upsert style so a non-reset run converges.
- Biome formatting; no new dependency.

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "PLAT-005",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seed_command": "pnpm seed:e2e --json  (alias for: bun packages/platform/src/cli/holo.ts seed:e2e --reset)",
    "seed_entrypoint": "packages/platform/src/db/seed-e2e.ts \u2014 the ONLY sanctioned writer of documents and citations rows. Any other write path is a forbidden seed pattern under .spec/e2e-policy/coldboot.json.",
    "refs": {
      "long-form-document": {
        "start_ref": "long-form-document",
        "table": "documents",
        "share_token": "share-e2e-long",
        "title": "Edge Inference Cost Curves",
        "published_at": "2026-03-12T00:00:00.000Z",
        "date": "2026-03-12",
        "is_public": true,
        "status": "published",
        "body_source": "packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md",
        "body_invariants": {
          "min_words": 4200,
          "h1_lines": 0,
          "h2_lines": 14,
          "exact_sentence": "Batch size above 32 stops improving throughput on the smaller node"
        },
        "resolved_by_flows": [
          "UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen",
          "UC-READ-02/first-paint-on-a-cold-cache-is-text-with-nothing-asked-of-the-reader",
          "journeys/j-cold-forward"
        ]
      },
      "long-form-citation": {
        "start_ref": "long-form-citation",
        "table": "citations",
        "document_id": "the deterministic uuid of the share-e2e-long document",
        "source_url": "one committed absolute https URL, the same literal that appears as a markdown link href inside the fixture body",
        "resolved_by_flows": [
          "journeys/j-cold-forward"
        ]
      },
      "frozen-comparator": {
        "start_ref": "frozen-comparator",
        "table": "documents",
        "share_token": "e2e-share-token-00000000-0000-4000-8000-000000000001",
        "invariant": "published_at IS NULL AND date IS NULL \u2014 untouched by this task, pinned by the mk6 cutover sha256"
      }
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the committed file packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md WHEN its bytes are read and split into lines THEN zero lines match /^# / and exactly fourteen lines match /^## /",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the committed fixture file WHEN its trimmed contents are split on whitespace THEN the token count is at least 4200 and the contents contain the literal string 'Batch size above 32 stops improving throughput on the smaller node'",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the committed fixture file and the seed module's exported citation source_url constant WHEN the constant is interpolated into the markdown link form '(' + constant + ')' THEN that substring occurs exactly once in the fixture body",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the exported constants of packages/platform/src/db/seed-e2e.ts with no seed executed WHEN E2E_DOCUMENT_CATEGORIES.length and the exported document-definition count are read THEN the category count is 17 and the document count is 18",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-5",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the exported token map and the explicit eighteenth document definition, with no seed executed WHEN every derived share_token is collected and sorted THEN the tokens matching /^share-e2e/ are exactly ['share-e2e-figures','share-e2e-long','share-e2e-plain'] and document 1 derives 'e2e-share-token-00000000-0000-4000-8000-000000000001'",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "A real `pnpm seed:e2e --json` against a real non-production Postgres reports documents 18, document_assets 3 and categories 17.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm seed:e2e --json | jq -r '[.documents, .document_assets, .categories] | @tsv'   # expects: 18\\t3\\t17"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "After a real reset seed, the share-e2e token set in Postgres is exactly the three expected tokens in alphabetical order.",
      "maps_to_ac": "AC-5",
      "verify": "psql \"$DATABASE_URL\" -tAc \"SELECT string_agg(share_token, ',' ORDER BY share_token) FROM documents WHERE share_token LIKE 'share-e2e%'\"   # expects: share-e2e-figures,share-e2e-long,share-e2e-plain"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "After a real reset seed, the share-e2e-long row in Postgres carries the title and publication date the fixture map declares.",
      "maps_to_ac": "AC-2",
      "verify": "psql \"$DATABASE_URL\" -tAc \"SELECT title, published_at::date, date FROM documents WHERE share_token = 'share-e2e-long'\"   # expects: Edge Inference Cost Curves|2026-03-12|2026-03-12"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The body actually stored in Postgres \u2014 not just the file on disk \u2014 carries 0 h1 lines, 14 h2 lines, 4,200+ words and the exact throughput sentence.",
      "maps_to_ac": "AC-1",
      "verify": "psql \"$DATABASE_URL\" -tAc \"SELECT array_length(regexp_split_to_array(trim(content), '\\s+'), 1) >= 4200, (SELECT count(*) FROM regexp_matches(content, '^# ', 'gn')), (SELECT count(*) FROM regexp_matches(content, '^## ', 'gn')), content LIKE '%Batch size above 32 stops improving throughput on the smaller node%' FROM documents WHERE share_token = 'share-e2e-long'\"   # expects: t|0|14|t"
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "A real citations row exists for the document and the stored body links that exact source_url.",
      "maps_to_ac": "AC-3",
      "verify": "psql \"$DATABASE_URL\" -tAc \"SELECT c.source_url, d.content LIKE '%(' || c.source_url || ')%' FROM citations c JOIN documents d ON d.id = c.document_id WHERE d.share_token = 'share-e2e-long'\"   # expects exactly one line ending in |t"
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "The mk6 cutover gate's frozen comparator row gained no field values.",
      "maps_to_ac": "AC-5",
      "verify": "psql \"$DATABASE_URL\" -tAc \"SELECT (published_at IS NULL) AND (date IS NULL) FROM documents WHERE share_token = 'e2e-share-token-00000000-0000-4000-8000-000000000001'\"   # expects: t"
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "Two consecutive real reset seeds converge to the same counts, the same token order and the same fingerprint.",
      "maps_to_ac": "AC-4",
      "verify": "A=$(pnpm seed:e2e --json | jq -r '[.documents,.seed_fingerprint]|@tsv'); B=$(pnpm seed:e2e --json | jq -r '[.documents,.seed_fingerprint]|@tsv'); [ \"$A\" = \"$B\" ] && echo CONVERGED   # expects: CONVERGED"
    },
    {
      "id": "TC-8",
      "type": "test_criterion",
      "description": "Both existing Sprint 01 test files pass against the reconciled counts with every assertion still a hard equality.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts   # expects: 0 failed, 0 skipped, 0 todo"
    },
    {
      "id": "TC-9",
      "type": "test_criterion",
      "description": "The public reader route answers 200 for the new token through the built Worker, where it answers 404 today.",
      "maps_to_ac": "AC-5",
      "verify": "curl -s -o /dev/null -w '%{http_code}\\n' http://127.0.0.1:8788/d/share-e2e-long   # expects: 200 (RED baseline at 33112a31: 404)"
    }
  ]
}
-->

## Amendments

### AMEND-1 (orchestrator, cycle 2): TC-8 runs with file-level sequencing — probe-proven

- **Original criterion:** TC-8 verify command `pnpm vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts` under vitest's default parallel file execution.
- **Probe evidence (PLAT-005 cycle 2, reproduced twice):** with the repo-global `fileParallelism: false` reverted as out-of-scope (cycle-1 review finding), the two pinned files run concurrently, both execute `holo seed:e2e --reset` against the same `holocron_nonprod` database, and collide on `duplicate key value violates unique constraint "file_objects_pkey"` (`sprint01-seeded-public-article.test.ts:171`). Each file passes in isolation (5 and 14 tests respectively). Carrying `fileParallelism: false` in this task's diff was rejected by the cycle-1 review as out-of-scope (it alters every lane repo-wide).
- **Replacement real criterion:** the same two files run with vitest's CLI-level `--no-file-parallelism` flag (no repository config change), both passing against real Postgres with 0 failed / 0 skipped / 0 todo. Substance unchanged: both suites still prove the seed against the real service; only the artificial same-database race between the two files is removed.
- **Recorded by the orchestrator** per the kb-run-sprint judgment table (requirement unmeetable as written against the real service; probe attached). A per-suite database-namespacing infra task remains the durable fix and may be dispatched as follow-up work.
