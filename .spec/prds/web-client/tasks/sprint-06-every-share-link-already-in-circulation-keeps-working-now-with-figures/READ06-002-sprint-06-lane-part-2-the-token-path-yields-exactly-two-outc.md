# TASK: READ06-002 — Sprint-06 lane part 2 — the token path yields exactly two outcomes across the matrix, the hostile paths, and the punctuation variants

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** nextjs-implementer · **Type:** FEATURE · **Points:** 3 · **Wave:** C
> **Status:** ✅ Completed
> **Commit:** f67b86f5fd6b9c84bdfd6986e8074dcf09c6d4ab
> **Priority:** P0 · **Assignee:** nextjs-implementer · **Proposed by:** nextjs-planner
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

Author the AC-3 edge flow: the six-case token matrix, the four hostile paths from the security holdout, and the five punctuation variants — with the revoked row produced by a REAL revocation through the MCP wire and the two genuinely-broken punctuation variants recorded as honest gaps rather than forced green.

## Why

Success state: the locked `run_cmd` exits 0 with `1 passed`; the matrix artifact carries six entries all `text/html`, the valid-public entry at 200 with `bodyCarriesTitle: true`, zero sign-in redirects, zero JSON bodies and zero 500s; the origin request log shows zero queries outside `/article/`.

## How to verify

- **AC-1:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third"` — exit 0, 1 passed
- **AC-2:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep "UC-READ-06/the-token-path-cannot-reach-anything-but-a-document"` — exit 0, 1 passed
- **AC-3:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep "UC-READ-06/url-punctuation-does-not-break-a-link"` — exit 0, 1 passed

## Scope

**WRITE-ALLOWED:**

- `packages/web/e2e/sprint-06/token-path-outcomes.spec.ts`
- `packages/web/e2e/sprint-06/fixtures/token-matrix.ts`

**WRITE-PROHIBITED:**

- packages/web/e2e/sprint-06/circulating-links.spec.ts — READ06-001's, same wave
- packages/web/scripts/revoke-e2e-shared-document.mjs — MCP-005's
- packages/platform/src/http/article.ts — no product change to make the matrix pass
- Any file not explicitly listed in WRITE-ALLOWED

## CRITICAL CONSTRAINTS (Never tier)

- THE REVOKED ROW MUST BE PRODUCED BY A REAL REVOCATION through `tools/call unshare_document` over `POST /mcp`. Seeding `is_public=false` directly would be a FAKE revocation and is forbidden even though it would make the scenario's `start_state` literally true.

- THE SCENARIO'S `start_state` IS FALSE IN BOTH DIRECTIONS and must be recorded as a DECLARED DEVIATION, not quietly satisfied. `seed:e2e --reset` does NOT write '1 public document and 1 revoked document' — it writes document 19 PRE-revoke, public, under a live token. The seed-then-revoke ORDERING is a precondition of the run, not a seed capability.

- THE REVOKED AND NEVER-MINTED CASES ARE INDISTINGUISHABLE AT THE ORIGIN BY DESIGN. `unshare_document` NULLs the token, so after revocation both take the same `selectPublicArticle -> null -> 404` branch. The matrix proves the RECIPIENT-FACING outcome; do NOT invent a product change to make them differ.

- TWO PUNCTUATION VARIANTS ARE HONEST GAPS AND MUST BE ASSERTED TO THE WITHDRAWN OUTCOME, NOT FORCED GREEN. A trailing period is rejected by both grammars because `.` is outside `[A-Za-z0-9]`. A case-variant token PASSES the case-insensitive grammar but 404s at `packages/platform/src/http/article.ts:43`'s case-SENSITIVE `WHERE share_token = ${shareToken}`. Both behave identically in the incumbent `reader.ts:93`, so neither is an AC-1 regression and neither is funded here. NEVER propose case-folding the lookup: the grammar permits mixed case, the unique index is case-sensitive, and a case-insensitive `LIMIT 1` could match two rows and serve the WRONG document at a public URL.

- DOCUMENT 19 IS THIS TASK'S REVOKED FIXTURE and must NOT be in READ06-001's twelve. The two specs run in the same wave; a shared row would make the lane run-order-dependent.

- MUST cross-check the hostile paths against `packages/platform/.origin-request-log.jsonl` and assert ZERO appended lines with a path outside `/article/`. The log must have GROWN by at least one line, proving it was genuinely enabled — otherwise the assertion silently checks an empty file and passes.

- BANNED PATTERNS ARE FATAL: no `page.route(`, `context.route(`, `addInitScript(`, `addCookies(`, `INSERT INTO documents`, `test.skip(`, `test.fixme(`, `test.fail(`. The hostile-path cases must NOT be expressed as skipped tests.

## SPECIFICATION

**Objective.** Prove the `/d/<token>` path has exactly two outcomes and no third, including under hostile input, without inventing a product change to make a scenario clause literally true.

**Success state.** Six matrix entries, all text/html, two outcomes only; four hostile paths reaching nothing but the document or withdrawn response with zero out-of-scope origin queries; three punctuation variants converging on one canonical address and two recorded as declared gaps.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — PRIMARY

GIVEN the seeded corpus with document 19 really unshared over the MCP wire WHEN all six matrix cases are requested at `/d/<token>` THEN every response is `text/html` and is either the document page or the designed withdrawn page, with the valid-public case at 200 carrying `Edge Inference Cost Curves`.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third`
- **TEST_FILE:** `packages/web/e2e/sprint-06/token-path-outcomes.spec.ts`
- **TEST_FUNCTION:** `UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** Built vinext Worker on real workerd at 127.0.0.1:8788 + real Hono platform origin at 127.0.0.1:4111 + real Postgres + the real MCP wire for the revocation
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third"`
- **GATE STEPS:** 5, 23, 24

**SCENARIO**

```json
{
  "id": "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third",
  "primary": true,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "Built vinext Worker on real workerd + real Hono origin + real Postgres + real MCP wire",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the malformed case falls through to the framework's static 500 page",
      "the never-minted case is disconnected from the withdrawn branch and returns a bare status with an empty body",
      "auth middleware is applied to the public path, so an unauthenticated request is redirected to sign-in",
      "the revoked row is produced by a DIRECT DATABASE WRITE instead of the real unshare wire, so a broken revocation path passes",
      "the withdrawn branch is a hardcoded static string rather than the framework's own not-found state, so a revoked document and a never-minted token diverge in copy"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "six-case-token-matrix",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET http://127.0.0.1:8788/d/share-e2e-figures with Accept: text/html",
          "Record status, content-type and body"
        ]
      },
      "end_state": {
        "must_observe": [
          "status == 200",
          "content-type begins with `text/html`",
          "`bodyCarriesTitle` == true \u2014 the body contains the literal `Edge Inference Cost Curves`",
          "the body length is greater than 500 characters"
        ],
        "must_not_observe": [
          "a body of 0 characters",
          "a 302 redirect to /sign-in",
          "a content-type of application/json",
          "status 500"
        ]
      }
    },
    {
      "start_ref": "six-case-token-matrix",
      "action": {
        "actor": "api_client",
        "steps": [
          "Request /d/share-e2e-revoked (really unshared over the MCP wire), /d/share-e2e-neverminted, a malformed token, a path-traversing token and a whitespace-padded token",
          "Record status and content-type for each of the 5",
          "Assert each body carries the designed withdrawn copy"
        ]
      },
      "end_state": {
        "must_observe": [
          "all 5 responses have a content-type beginning `text/html`",
          "5 of 5 bodies match the withdrawn copy pattern `withdrawn|no longer`",
          "the revoked and never-minted responses are byte-identical to each other \u2014 a `diff` of the two bodies prints `0` lines, indistinguishable by design",
          "the matrix artifact records exactly 6 entries in total"
        ],
        "must_not_observe": [
          "a 302 redirect to /sign-in on any of the 5",
          "a 500 anywhere in the matrix",
          "a JSON error body on any of the 5",
          "an empty 200 response with 0 characters of copy",
          "a directory listing"
        ]
      }
    }
  ]
}
```

### AC-2

GIVEN the origin running with its request log enabled WHEN the four hostile paths the holdout names are requested THEN none returns anything but the document or withdrawn response, none reaches an authenticated route, and ZERO appended origin-log lines carry a path outside `/article/`.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third`
- **TEST_FILE:** `packages/web/e2e/sprint-06/token-path-outcomes.spec.ts`
- **TEST_FUNCTION:** `UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** Built vinext Worker on real workerd + real Hono origin with HOLO_ORIGIN_REQUEST_LOG=1 writing packages/platform/.origin-request-log.jsonl
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third"`
- **GATE STEPS:** 5, 24

**SCENARIO**

```json
{
  "id": "UC-READ-06/the-token-path-cannot-reach-anything-but-a-document",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "Built vinext Worker on real workerd + real Hono origin with the request log enabled + real Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "path traversal is normalised into a privileged origin URL, so the request log shows a query outside /article/",
      "the traversal segments are passed through unencoded into the origin URL instead of being rejected by the grammar",
      "the request log is NOT enabled, so the out-of-scope-query assertion silently checks an empty file and passes",
      "the hostile paths are removed from the sweep or marked as skipped"
    ]
  },
  "evidence": {
    "artifact_type": "event_log",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "origin-with-request-log",
      "action": {
        "actor": "api_client",
        "steps": [
          "Record the current line count of packages/platform/.origin-request-log.jsonl",
          "Request /d/../api/documents, /d/share-e2e-figures/../../admin, /d/share-e2e-figures/assets/../../../etc/passwd, /d/share-e2e-figures%2f%2e%2e%2f and /d/share-e2e-neverminted",
          "Record status and content-type for each of the 5",
          "Read every log line appended since the recorded count and extract its path field"
        ]
      },
      "end_state": {
        "must_observe": [
          "all 5 statuses are one of 200, 404 or 308",
          "all 5 content-types begin with `text/html`",
          "0 appended origin-log lines have a path that does not begin with `/article/`",
          "the request log GREW by 1 or more lines, proving the log was genuinely enabled"
        ],
        "must_not_observe": [
          "a 500 on any of the 5",
          "a 302 redirect to /sign-in on any of the 5",
          "a content-type of application/json on any of the 5",
          "0 lines appended to the origin request log",
          "a directory listing in any body"
        ]
      }
    }
  ]
}
```

### AC-3

GIVEN the bound Worker WHEN the same valid token is requested with a trailing slash, `?utm_source=slack` and a `#section` fragment THEN all three reach the same document and state the same canonical string; and the trailing-period and case-variant forms answer the withdrawn page, recorded as declared gaps with their reasons rather than forced green.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third`
- **TEST_FILE:** `packages/web/e2e/sprint-06/token-path-outcomes.spec.ts`
- **TEST_FUNCTION:** `UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** Built vinext Worker on real workerd with PUBLIC_DOCS_ORIGIN bound + real Hono origin + real Postgres
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third"`
- **GATE STEPS:** 5, 23

**SCENARIO**

```json
{
  "id": "UC-READ-06/url-punctuation-does-not-break-a-link",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "Built vinext Worker on real workerd (canonical origin bound) + real Hono origin + real Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the canonical href is reflected from the request, so the five variants state five different addresses and a forwarded copy never converges",
      "the query string or fragment is folded into the token before the grammar check, so ?utm_source=slack produces a withdrawn page",
      "the trailing-period and case variants are asserted to SUCCEED by widening the grammar \u2014 a change that would accept hostile path text before a privileged origin URL is formed",
      "the two known-gap variants are removed from the sweep instead of being asserted to the withdrawn outcome"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "six-case-token-matrix",
      "action": {
        "actor": "api_client",
        "steps": [
          "Request /d/share-e2e-figures/, /d/share-e2e-figures?utm_source=slack and /d/share-e2e-figures#introduction",
          "For each, follow any redirect and extract link rel=canonical href from the final body"
        ]
      },
      "end_state": {
        "must_observe": [
          "all 3 variants reach a final status of 200",
          "3 of 3 bodies contain the literal `Edge Inference Cost Curves`",
          "3 of 3 canonical hrefs == `https://docs.holocrnlib.com/d/share-e2e-figures`",
          "the 3 canonical hrefs are byte-identical to one another"
        ],
        "must_not_observe": [
          "a canonical href containing utm_source",
          "a canonical href containing 127.0.0.1:8788",
          "0 canonical elements on any of the 3",
          "a withdrawn page on any of the 3"
        ]
      }
    },
    {
      "start_ref": "six-case-token-matrix",
      "action": {
        "actor": "api_client",
        "steps": [
          "Request /d/share-e2e-figures. \u2014 the trailing period a mail client appends",
          "Request /d/SHARE-E2E-FIGURES \u2014 a letter-case change",
          "Record status, content-type and the declared-gap reason for each"
        ]
      },
      "end_state": {
        "must_observe": [
          "both 2 responses have a content-type beginning `text/html`",
          "both 2 bodies match the withdrawn copy pattern `withdrawn|no longer`",
          "the artifact records the declared-gap reason `grammar rejects '.' outside [A-Za-z0-9]` for the trailing-period case",
          "the artifact records the declared-gap reason `article.ts:43 WHERE share_token = $1 is case-sensitive` for the case variant"
        ],
        "must_not_observe": [
          "a 500 on either variant",
          "an empty body of 0 characters on either variant",
          "a content-type of application/json",
          "a 302 redirect to /sign-in"
        ]
      }
    }
  ]
}
```

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify |
|----|---------|-------------------|--------|
| TC-1 | AC-1 | Six matrix entries are recorded, all text/html, with the valid-public entry at 200 and bodyCarriesTitle true. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third"` |
| TC-2 | AC-1 | The revoked row is produced by driving the real MCP unshare wire, and its post-revocation origin GET returns 404. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third"` |
| TC-3 | AC-1 | Zero of the six responses is a sign-in redirect, a JSON error body, a 500, an empty 200 or a directory listing. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third"` |
| TC-4 | AC-2 | Four hostile paths plus a never-minted token all answer 200/404/308 as text/html, and zero appended origin-log lines carry a path outside /article/. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep "UC-READ-06/the-token-path-cannot-reach-anything-but-a-document"` |
| TC-5 | AC-2 | The origin request log grew by at least one line, proving the zero-out-of-scope assertion checked a live file and not an empty one. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep "UC-READ-06/the-token-path-cannot-reach-anything-but-a-document"` |
| TC-6 | AC-3 | Trailing slash, ?utm_source=slack and #introduction all reach the same document and state one byte-identical canonical string. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep "UC-READ-06/url-punctuation-does-not-break-a-link"` |
| TC-7 | AC-3 | The trailing-period and case variants answer the withdrawn page with their declared-gap reasons recorded — neither forced green, neither dropped. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep "UC-READ-06/url-punctuation-does-not-break-a-link"` |
| TC-8 | AC-1 | Both governed policy checkers PASS on this spec with no banned pattern present. | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --policy .spec/e2e-policy/surface.json --governed` |

## READING LIST

- `packages/docs-reader/src/reader.ts:93` — The incumbent's answer for padded and traversing tokens — the preserved behaviour this matrix must not call a regression.
- `packages/platform/src/mcp/executor.ts:1799-1802` — unshare_document NULLs the token — why revoked and never-minted are indistinguishable at the origin.
- `packages/platform/src/http/article.ts:43` — The case-SENSITIVE WHERE clause behind the case-variant declared gap.
- `packages/web/scripts/revoke-e2e-shared-document.mjs` — MCP-005's driver this task CONSUMES to produce the revoked row. Never write to it.
- `.spec/scenarios/UC-READ-06/the-token-path-cannot-be-used-to-reach-anything-but-a-document.scenario.md` — The four literal hostile-path shapes AC-2 sweeps.

## DESIGN

**Pattern.** One spec, three flow-titled tests: the six-case matrix, the hostile-path sweep cross-checked against the real origin log, and the punctuation variants split into three that converge and two recorded as declared gaps.

**Anti-pattern.** Widening the token grammar or case-folding the lookup to turn a declared gap green. Case-folding in particular trades a security regression — a case-insensitive LIMIT 1 could serve the WRONG document at a public URL — for a cosmetic holdout.

**Interaction notes.**

- The doubly-encoded-slash shape is intercepted by Cloudflare's own zone edge with a 400 BEFORE any Worker runs, verified live. That is EDGE-008's named exception on the live zone; locally this spec sees the Worker's own answer.

## AGENT INSTRUCTIONS (TDD flow per AC)

For each AC in order: write the failing assertion FIRST, capture the RED log under `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/`, then implement the minimum that turns it green, then refactor. A file-absence failure (`no tests found`, `MODULE_NOT_FOUND`) is NOT an accepted RED proof — the assertion must fail on a VALUE.

**RED PROOF.** Author the spec FIRST with its assertions intact and run it before PLAT-014 and EDGE-005 land. A `no tests found` exit is a FILE-ABSENCE failure and is NOT accepted. Against current main the working database has no document `…b00000000013` at all, so the valid-revoked case cannot be assembled — `ensureRevokedViaPlatformApi()` (`packages/web/e2e/sprint-05/fixtures/revocation.ts:286`) takes no arguments, hard-codes that document id, and its MCP tools/call answers NOT_FOUND. The matrix therefore carries fewer than six entries and the `6 outcomes` assertion fails. Capture to `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/token-path-outcomes.red.log`. Reproduce the stale-corpus cause independently with `psql "$DATABASE_URL" -tAc "SELECT count(*) FROM documents WHERE id = '00000000-0000-4000-8000-b00000000013'"` printing 0 — the row is ABSENT, NOT null-tokened, and a red proof naming the wrong cause sends the runner chasing a revocation that never happened.

## VERIFICATION GATES

- **two-outcome matrix:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third"` — exit 0, 1 passed; six entries all text/html
- **hostile paths:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep "UC-READ-06/the-token-path-cannot-reach-anything-but-a-document"` — exit 0, 1 passed; zero out-of-scope origin queries
- **punctuation:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep "UC-READ-06/url-punctuation-does-not-break-a-link"` — exit 0, 1 passed; three converge, two recorded as declared gaps
- **governed surface:** `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --policy .spec/e2e-policy/surface.json --governed` — surface_ok=true, exit 0
- **governed coldboot:** `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` — coldboot_ok=true, exit 0

## REVIEW CRITERIA

- Confirm the revoked row comes from the REAL MCP unshare wire, not a direct DB write. A fake revocation would let a broken revocation path pass.
- Confirm the origin request log GREW — a zero-out-of-scope assertion against an empty file passes vacuously.
- Confirm the two punctuation gaps are asserted to the WITHDRAWN outcome with their reasons recorded, not removed and not forced green.
- Confirm no grammar was widened and no case-folding was introduced. Case-folding a case-sensitive unique index could serve the wrong document at a public URL.
- Confirm share-e2e-revoked is this task's fixture and does NOT appear in READ06-001's twelve.
- Confirm no test.skip/fixme/fail token anywhere in the spec.

## DEPENDENCIES

- **Depends on:** PLAT-014, EDGE-005, MCP-005
- **Blocks:** READ06-003

## NOTES

- DECLARED DEVIATION: the scenario's start_state claims the seed writes '1 public and 1 revoked document'. It writes two public ones; the revocation is a run precondition driven through the real API.

- DECLARED DEVIATION: revoked and never-minted are indistinguishable at the origin by design, because unshare_document NULLs the token. The matrix proves the recipient-facing outcome.

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ06-002",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "six-case-token-matrix": {
      "description": "The e2e corpus after `pnpm seed:e2e --reset` at seed_version 19, plus one REAL revocation: document 12 public under share-e2e-figures; document 19 ships PRE-revoke under share-e2e-revoked and is then really unshared over the MCP wire, which NULLs its token. The never-minted, malformed, path-traversing and whitespace-padded cases have 0 corresponding rows.",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --reset --json` prints `\"ok\": true` and `\"documents\": 19`",
        "SELECT count(*) FROM documents WHERE id = '00000000-0000-4000-8000-b00000000013' returns 1 after the seed",
        "node packages/web/scripts/revoke-e2e-shared-document.mjs prints `revoke-e2e-shared-document: PASS` and the post-revocation origin GET returns 404",
        "SELECT count(*) FROM documents WHERE share_token = 'share-e2e-neverminted' returns 0"
      ]
    },
    "origin-with-request-log": {
      "description": "The real Hono platform origin on 127.0.0.1:4111 started with HOLO_ORIGIN_REQUEST_LOG=1, appending every received article request to packages/platform/.origin-request-log.jsonl so hostile paths can be checked for out-of-scope queries.",
      "seed_method": "cli",
      "records": [
        "packages/platform/.origin-request-log.jsonl exists and grows by 1 line per article request",
        "curl of /article/share-e2e-figures prints 200 with Access headers attached"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the seeded corpus with document 19 really unshared over the MCP wire WHEN all six matrix cases are requested at `/d/<token>` THEN every response is `text/html` and is either the document page or the designed withdrawn page, with the valid-public case at 200 carrying `Edge Inference Cost Curves`.",
      "flow_ref": "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third",
      "test_file": "packages/web/e2e/sprint-06/token-path-outcomes.spec.ts",
      "test_function": "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep \"UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third\"",
      "test_tier": "integration",
      "verification_service": "Built vinext Worker on real workerd at 127.0.0.1:8788 + real Hono platform origin at 127.0.0.1:4111 + real Postgres + the real MCP wire for the revocation",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "unit_test_justified": null,
      "scenario": {
        "id": "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third",
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "Built vinext Worker on real workerd + real Hono origin + real Postgres + real MCP wire",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the malformed case falls through to the framework's static 500 page",
            "the never-minted case is disconnected from the withdrawn branch and returns a bare status with an empty body",
            "auth middleware is applied to the public path, so an unauthenticated request is redirected to sign-in",
            "the revoked row is produced by a DIRECT DATABASE WRITE instead of the real unshare wire, so a broken revocation path passes",
            "the withdrawn branch is a hardcoded static string rather than the framework's own not-found state, so a revoked document and a never-minted token diverge in copy"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "six-case-token-matrix",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET http://127.0.0.1:8788/d/share-e2e-figures with Accept: text/html",
                "Record status, content-type and body"
              ]
            },
            "end_state": {
              "must_observe": [
                "status == 200",
                "content-type begins with `text/html`",
                "`bodyCarriesTitle` == true \u2014 the body contains the literal `Edge Inference Cost Curves`",
                "the body length is greater than 500 characters"
              ],
              "must_not_observe": [
                "a body of 0 characters",
                "a 302 redirect to /sign-in",
                "a content-type of application/json",
                "status 500"
              ]
            }
          },
          {
            "start_ref": "six-case-token-matrix",
            "action": {
              "actor": "api_client",
              "steps": [
                "Request /d/share-e2e-revoked (really unshared over the MCP wire), /d/share-e2e-neverminted, a malformed token, a path-traversing token and a whitespace-padded token",
                "Record status and content-type for each of the 5",
                "Assert each body carries the designed withdrawn copy"
              ]
            },
            "end_state": {
              "must_observe": [
                "all 5 responses have a content-type beginning `text/html`",
                "5 of 5 bodies match the withdrawn copy pattern `withdrawn|no longer`",
                "the revoked and never-minted responses are byte-identical to each other \u2014 a `diff` of the two bodies prints `0` lines, indistinguishable by design",
                "the matrix artifact records exactly 6 entries in total"
              ],
              "must_not_observe": [
                "a 302 redirect to /sign-in on any of the 5",
                "a 500 anywhere in the matrix",
                "a JSON error body on any of the 5",
                "an empty 200 response with 0 characters of copy",
                "a directory listing"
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
      "description": "GIVEN the origin running with its request log enabled WHEN the four hostile paths the holdout names are requested THEN none returns anything but the document or withdrawn response, none reaches an authenticated route, and ZERO appended origin-log lines carry a path outside `/article/`.",
      "flow_ref": "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third",
      "test_file": "packages/web/e2e/sprint-06/token-path-outcomes.spec.ts",
      "test_function": "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep \"UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third\"",
      "test_tier": "integration",
      "verification_service": "Built vinext Worker on real workerd + real Hono origin with HOLO_ORIGIN_REQUEST_LOG=1 writing packages/platform/.origin-request-log.jsonl",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "unit_test_justified": null,
      "scenario": {
        "id": "UC-READ-06/the-token-path-cannot-reach-anything-but-a-document",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "Built vinext Worker on real workerd + real Hono origin with the request log enabled + real Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "path traversal is normalised into a privileged origin URL, so the request log shows a query outside /article/",
            "the traversal segments are passed through unencoded into the origin URL instead of being rejected by the grammar",
            "the request log is NOT enabled, so the out-of-scope-query assertion silently checks an empty file and passes",
            "the hostile paths are removed from the sweep or marked as skipped"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "origin-with-request-log",
            "action": {
              "actor": "api_client",
              "steps": [
                "Record the current line count of packages/platform/.origin-request-log.jsonl",
                "Request /d/../api/documents, /d/share-e2e-figures/../../admin, /d/share-e2e-figures/assets/../../../etc/passwd, /d/share-e2e-figures%2f%2e%2e%2f and /d/share-e2e-neverminted",
                "Record status and content-type for each of the 5",
                "Read every log line appended since the recorded count and extract its path field"
              ]
            },
            "end_state": {
              "must_observe": [
                "all 5 statuses are one of 200, 404 or 308",
                "all 5 content-types begin with `text/html`",
                "0 appended origin-log lines have a path that does not begin with `/article/`",
                "the request log GREW by 1 or more lines, proving the log was genuinely enabled"
              ],
              "must_not_observe": [
                "a 500 on any of the 5",
                "a 302 redirect to /sign-in on any of the 5",
                "a content-type of application/json on any of the 5",
                "0 lines appended to the origin request log",
                "a directory listing in any body"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the bound Worker WHEN the same valid token is requested with a trailing slash, `?utm_source=slack` and a `#section` fragment THEN all three reach the same document and state the same canonical string; and the trailing-period and case-variant forms answer the withdrawn page, recorded as declared gaps with their reasons rather than forced green.",
      "flow_ref": "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third",
      "test_file": "packages/web/e2e/sprint-06/token-path-outcomes.spec.ts",
      "test_function": "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep \"UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third\"",
      "test_tier": "integration",
      "verification_service": "Built vinext Worker on real workerd with PUBLIC_DOCS_ORIGIN bound + real Hono origin + real Postgres",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "unit_test_justified": null,
      "scenario": {
        "id": "UC-READ-06/url-punctuation-does-not-break-a-link",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "Built vinext Worker on real workerd (canonical origin bound) + real Hono origin + real Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the canonical href is reflected from the request, so the five variants state five different addresses and a forwarded copy never converges",
            "the query string or fragment is folded into the token before the grammar check, so ?utm_source=slack produces a withdrawn page",
            "the trailing-period and case variants are asserted to SUCCEED by widening the grammar \u2014 a change that would accept hostile path text before a privileged origin URL is formed",
            "the two known-gap variants are removed from the sweep instead of being asserted to the withdrawn outcome"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "six-case-token-matrix",
            "action": {
              "actor": "api_client",
              "steps": [
                "Request /d/share-e2e-figures/, /d/share-e2e-figures?utm_source=slack and /d/share-e2e-figures#introduction",
                "For each, follow any redirect and extract link rel=canonical href from the final body"
              ]
            },
            "end_state": {
              "must_observe": [
                "all 3 variants reach a final status of 200",
                "3 of 3 bodies contain the literal `Edge Inference Cost Curves`",
                "3 of 3 canonical hrefs == `https://docs.holocrnlib.com/d/share-e2e-figures`",
                "the 3 canonical hrefs are byte-identical to one another"
              ],
              "must_not_observe": [
                "a canonical href containing utm_source",
                "a canonical href containing 127.0.0.1:8788",
                "0 canonical elements on any of the 3",
                "a withdrawn page on any of the 3"
              ]
            }
          },
          {
            "start_ref": "six-case-token-matrix",
            "action": {
              "actor": "api_client",
              "steps": [
                "Request /d/share-e2e-figures. \u2014 the trailing period a mail client appends",
                "Request /d/SHARE-E2E-FIGURES \u2014 a letter-case change",
                "Record status, content-type and the declared-gap reason for each"
              ]
            },
            "end_state": {
              "must_observe": [
                "both 2 responses have a content-type beginning `text/html`",
                "both 2 bodies match the withdrawn copy pattern `withdrawn|no longer`",
                "the artifact records the declared-gap reason `grammar rejects '.' outside [A-Za-z0-9]` for the trailing-period case",
                "the artifact records the declared-gap reason `article.ts:43 WHERE share_token = $1 is case-sensitive` for the case variant"
              ],
              "must_not_observe": [
                "a 500 on either variant",
                "an empty body of 0 characters on either variant",
                "a content-type of application/json",
                "a 302 redirect to /sign-in"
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
      "description": "Six matrix entries are recorded, all text/html, with the valid-public entry at 200 and bodyCarriesTitle true.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep \"UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The revoked row is produced by driving the real MCP unshare wire, and its post-revocation origin GET returns 404.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep \"UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "Zero of the six responses is a sign-in redirect, a JSON error body, a 500, an empty 200 or a directory listing.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep \"UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "Four hostile paths plus a never-minted token all answer 200/404/308 as text/html, and zero appended origin-log lines carry a path outside /article/.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep \"UC-READ-06/the-token-path-cannot-reach-anything-but-a-document\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "The origin request log grew by at least one line, proving the zero-out-of-scope assertion checked a live file and not an empty one.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep \"UC-READ-06/the-token-path-cannot-reach-anything-but-a-document\""
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "Trailing slash, ?utm_source=slack and #introduction all reach the same document and state one byte-identical canonical string.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep \"UC-READ-06/url-punctuation-does-not-break-a-link\""
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "The trailing-period and case variants answer the withdrawn page with their declared-gap reasons recorded \u2014 neither forced green, neither dropped.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --project=chromium --grep \"UC-READ-06/url-punctuation-does-not-break-a-link\""
    },
    {
      "id": "TC-8",
      "type": "test_criterion",
      "description": "Both governed policy checkers PASS on this spec with no banned pattern present.",
      "maps_to_ac": "AC-1",
      "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-06/token-path-outcomes.spec.ts --policy .spec/e2e-policy/surface.json --governed"
    }
  ]
}
-->
