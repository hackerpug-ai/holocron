# TASK: PLAT-014 — Retoken eight seeded documents into grammar-valid circulating fixtures and give share-e2e-legacy a figure-bearing body

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** mastra-implementer · **Type:** MIGRATION · **Points:** 5 · **Wave:** A
> **Status:** ✅ Completed
> **Commit:** 3b278e24a12dbda863d69397bc4c1728c128bc39
> **Priority:** P0 · **Assignee:** mastra-implementer · **Proposed by:** mastra-planner
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

Add eight entries to `E2E_RETOKENED_SHARE_TOKENS` for documents 2-9 so twelve seeded documents carry tokens BOTH readers accept, spanning all four incumbent shapes; give document 7 the token `share-e2e-legacy` and a three-figure body whose image destinations are BARE fileObjectIds; attach the three already-committed PNG file_objects to document 7 as three more `document_assets` rows; bump `E2E_SEED_VERSION` 18 → 19; retire the pins that assume four `share-e2e%` tokens and three `document_assets`.

## Why

Of the nineteen documents the seed declares, only five carry a token either reader accepts, and one of those five is the deliberately revocable fixture. The core flow needs twelve simultaneously-resolvable circulating tokens, and the gate needs one of them to prove figures resolve from RELATIVE references — something document 12 structurally cannot prove, because two of its five images are absolute origin URLs that `resolveAssetSrc:14` passes straight through to the origin, bypassing the Worker entirely.

## How to verify

- **AC-1:** `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-014 AC-1"` — exit 0, 1 passed
- **AC-2:** `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-014 AC-2"` — exit 0, 1 passed
- **AC-3:** `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-014 AC-3"` — exit 0, 1 passed
- **AC-4:** `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-014 AC-4"` — exit 0, 1 passed
- **AC-5:** `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts` — exit 0, 0 failed

## Scope

**WRITE-ALLOWED:**

- `packages/platform/src/db/seed-e2e.ts`
- `packages/platform/src/cli/__tests__/seed-e2e.test.ts`
- `scripts/lib/e2e-web/harness.mjs`

**WRITE-PROHIBITED:**

- packages/docs-reader/src/reader.ts and packages/web/lib/share-token.ts — the grammar is CONSUMED UNCHANGED
- packages/platform/tests/fixtures/sprint29/** — the frozen cutover comparator
- packages/web/e2e/** — other tasks' lanes
- Any file not explicitly listed in WRITE-ALLOWED

**SUPERSEDES** (existing files this task deliberately changes):

- `packages/platform/src/cli/__tests__/seed-e2e.test.ts`
- `scripts/lib/e2e-web/harness.mjs`

## CRITICAL CONSTRAINTS (Never tier)

- MUST add exactly EIGHT entries, documents 2-9, and no others: doc 2 `00000000-0000-4000-8000-f00000000002`, doc 3 `…f00000000003` (bare uuid); doc 4 `share-00000000-0000-4000-8000-f00000000004`, doc 5 `share-…f00000000005` (`share-<uuid>`); doc 6 `mcp-00000000-0000-4000-8000-f00000000006`, doc 9 `mcp-…f00000000009` (`mcp-<uuid>`); doc 7 `share-e2e-legacy`, doc 8 `share-e2e-forwarded` (`share-<a>-<b>`). The `f` nibble tag keeps token uuids visibly distinct from the `b`-tagged `documents.id` values.

- NEVER retoken document 1. It keeps `e2e-share-token-00000000-0000-4000-8000-000000000001` and its pinned `created_at`: it is the frozen Sprint-29 cutover comparator, byte-pinned by `packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json`, and it doubles as the negative fixture at `packages/web/scripts/verify-share-token-boundary.mjs:100`. Retokening it breaks two suites in a different sprint.

- NEVER put document 19 (`share-e2e-revoked`) inside the circulating twelve. READ06-002 must be free to revoke it while READ06-001 asserts 200 on all twelve — they run in adjacent waves and a shared row makes the lane run-order-dependent and unable to pass twice.

- NEVER touch the share-token grammar. `packages/docs-reader/src/reader.ts:9-13` and `packages/web/lib/share-token.ts:24-26` are byte-identical and are CONSUMED UNCHANGED — not one character of either regex may move. Widening the grammar to rescue a stale fixture name would accept hostile path text before a privileged origin URL is formed.

- STRICTLY: document 7's three Markdown image destinations are BARE fileObjectIds. Do NOT copy document 12's pattern — two of its five images are absolute origin URLs, and `resolveAssetSrc:14` returns an absolute `https?://` source UNCHANGED, so the browser would fetch the origin directly and the Worker's own asset route would never be exercised. A destination carrying an `assets/` prefix makes `resolveAssetSrc` double the segment and all three images 404.

- STRICTLY: REUSE the three committed PNG fixtures. No new bytes, no new `file_objects` rows — only three additional `document_assets` rows, so `document_assets` moves 3 → 6 while `file_objects` stays at 3. Synthesising placeholder pixels instead of reading the committed fixtures is forbidden.

- MUST update `scripts/lib/e2e-web/harness.mjs:162` `EXPECTED_SEED` to `{ documents: 19, document_assets: 6 }`. Leaving it at 3 makes `pnpm e2e:web` refuse to boot against a correctly seeded database. `E2E_DOCUMENT_COUNT` is NOT changed — this task adds no rows.

- NEVER write documents or document_assets rows from a test file. The only seed path is the real `bun packages/platform/src/cli/holo.ts seed:e2e --reset` entrypoint.

## SPECIFICATION

**Objective.** Twelve grammar-valid circulating tokens exist in the seeded corpus, spanning every shape the incumbent ever served, one of them figure-bearing through the Worker's own token-scoped asset route.

**Success state.** `pnpm seed:e2e --reset --json` reports `seed_version: 19`, `documents: 19`, `document_assets: 6`; the grammar-regex count query prints `13`; document 1 still carries its frozen `e2e-share-token-…000000000001` literal; `share-e2e-legacy` serves three relative figures and the first asset returns `200 image/png`.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — PRIMARY

GIVEN the working database stale at 18 documents WHEN `pnpm seed:e2e --reset --json` runs THEN the grammar-valid token count is exactly 13, twelve of them public circulating fixtures and one `share-e2e-revoked`, and document 1 still carries its frozen literal.

- **TDD_STATE:** n/a (tdd_mode skipped)
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/platform/src/cli/__tests__/seed-e2e.test.ts`
- **TEST_FUNCTION:** `PLAT-014 AC-1: eight retokens raise the grammar-valid corpus to 13 with document 1 frozen`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real Postgres (holocron_nonprod) seeded through the real `bun packages/platform/src/cli/holo.ts seed:e2e --reset` entrypoint
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-014 AC-1"`
- **GATE STEPS:** 1

**SCENARIO**

```json
{
  "id": "PLAT-014/eight-retokens-produce-a-thirteen-token-grammar-valid-corpus",
  "primary": true,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real Postgres via the real seed CLI",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the retoken map is left unchanged at five entries, so the count query returns 5 instead of 13",
      "document 1 is retokened, so the Sprint-29 comparator's frozen literal is absent and article-baseline-pre-freeze.json stops reproducing",
      "the eight new strings are hardcoded into a spec fixture instead of the seed, so psql returns 5 while the JSON file claims 12"
    ]
  },
  "evidence": {
    "artifact_type": "db_query",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "stale-db-as-found",
      "action": {
        "actor": "cli",
        "steps": [
          "Run `pnpm seed:e2e --reset --json`",
          "Query the grammar-valid token count and document 1's token with psql"
        ]
      },
      "end_state": {
        "must_observe": [
          "the grammar-valid count query returns exactly `13`",
          "exactly `12` of those rows are public circulating fixtures and `1` is `share-e2e-revoked`",
          "document 1's token is the literal `e2e-share-token-00000000-0000-4000-8000-000000000001`",
          "`share-e2e-legacy` and `share-e2e-forwarded` each return exactly `1` row"
        ],
        "must_not_observe": [
          "a grammar-valid count of `5` or any value below `13`",
          "`0` rows for `share-e2e-legacy`",
          "`share-e2e-revoked` appearing inside the circulating twelve"
        ]
      }
    },
    {
      "start_ref": "seeded-corpus-v19",
      "action": {
        "actor": "cli",
        "steps": [
          "Re-run `pnpm seed:e2e --reset --json` a second time",
          "Re-query the grammar-valid token count"
        ]
      },
      "end_state": {
        "must_observe": [
          "the count query still returns exactly `13` on the second run",
          "`\"documents\"` is `19` on both runs \u2014 no row was added"
        ],
        "must_not_observe": [
          "a count that drifts to `14` or more across runs",
          "a `\"documents\"` value of `20`",
          "a grammar-valid count of 0, or an empty result set"
        ]
      }
    }
  ]
}
```

### AC-2

GIVEN the seeded corpus WHEN `E2E_CIRCULATING_SHARE_TOKENS` is read THEN it exports exactly twelve entries, excludes `share-e2e-revoked`, and sorted-equals the live grammar-valid public set minus that token with zero differences.

- **TDD_STATE:** n/a (tdd_mode skipped)
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/platform/src/cli/__tests__/seed-e2e.test.ts`
- **TEST_FUNCTION:** `PLAT-014 AC-2: the exported circulating corpus is twelve and is the one derivation`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real Postgres via the real seed CLI, cross-checked against the exported module constant
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-014 AC-2"`
- **GATE STEPS:** 1, 2

**SCENARIO**

```json
{
  "id": "PLAT-014/the-exported-corpus-is-the-only-derivation-of-the-twelve",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real Postgres via the real seed CLI",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the corpus is hardcoded as a second literal list, so a retoken map edit leaves the two disagreeing",
      "`share-e2e-revoked` is left in the corpus, so READ06-002's revocation deletes a token READ06-001 asserts 200 on",
      "e2eDerivedShareToken is bypassed for the new entries, so the seed writes tokens the unit suite never sees"
    ]
  },
  "evidence": {
    "artifact_type": "db_query",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded-corpus-v19",
      "action": {
        "actor": "cli",
        "steps": [
          "Read the exported E2E_CIRCULATING_SHARE_TOKENS constant",
          "Query the live grammar-valid public token set with psql and compare the two sorted lists"
        ]
      },
      "end_state": {
        "must_observe": [
          "the exported constant has exactly `12` entries",
          "the sorted database set minus `share-e2e-revoked` equals the sorted constant, `0` differences",
          "`e2eDerivedShareToken(n)` agrees with the retoken map for all `19` values of n"
        ],
        "must_not_observe": [
          "`share-e2e-revoked` present in the exported constant",
          "any nonzero count of tokens in the database that the constant omits",
          "an empty exported constant"
        ]
      }
    }
  ]
}
```

### AC-3

GIVEN document 7 seeded under `share-e2e-legacy` WHEN the origin serves it and its first asset is fetched THEN the body carries exactly three Markdown image destinations, none beginning `http`, and the asset returns 200 `image/png` over 1000 bytes from three reused file_objects.

- **TDD_STATE:** n/a (tdd_mode skipped)
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/platform/src/cli/__tests__/seed-e2e.test.ts`
- **TEST_FUNCTION:** `PLAT-014 AC-3: share-e2e-legacy carries three relative figures over three reused file_objects`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real Postgres plus the real Hono origin's `GET /article/share-e2e-legacy` JSON branch and its `/assets/<fileObjectId>` route over real BlobStore bytes
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-014 AC-3"`
- **GATE STEPS:** 3

**SCENARIO**

```json
{
  "id": "PLAT-014/share-e2e-legacy-serves-three-relative-figures-through-the-token-scoped-route",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real Hono origin over real Postgres and real committed PNG bytes",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the figure section is copied from document 12, so 2 of the destinations are absolute origin URLs that resolveAssetSrc passes through unchanged and the Worker's asset route is never exercised",
      "the destinations carry an `assets/` prefix, so resolveAssetSrc doubles the segment and all 3 images 404",
      "the document_assets rows are omitted, so the asset route's join finds no row and every figure returns 404 with an empty body",
      "placeholder pixels are synthesised instead of reading the committed PNG fixtures"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "legacy-figure-document",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET `/article/share-e2e-legacy` from the real origin with `Accept: application/json`",
          "Extract every Markdown image destination from the returned content",
          "GET the first destination as `/article/share-e2e-legacy/assets/<fileObjectId>`"
        ]
      },
      "end_state": {
        "must_observe": [
          "exactly `3` Markdown image destinations in the body",
          "`0` of those destinations begin with `http`",
          "the first asset fetch returns HTTP `200` with content type `image/png` and a body longer than `1000` bytes",
          "`SELECT count(*) FROM document_assets WHERE document_id = <doc 7>` returns `3`"
        ],
        "must_not_observe": [
          "`0` image destinations, or a body carrying literal `![caption](` text with no resolvable target",
          "any destination containing the substring `assets/` before the fileObjectId",
          "an asset response with an empty body or `404`",
          "a `file_objects` count above `3`"
        ]
      }
    },
    {
      "start_ref": "seeded-corpus-v19",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET `/article/share-e2e-figures` from the real origin and count its image destinations"
        ]
      },
      "end_state": {
        "must_observe": [
          "document 12 still carries exactly `5` image destinations, `2` of them absolute",
          "its `#wide` full-bleed marker is still present exactly `1` time"
        ],
        "must_not_observe": [
          "document 12 reduced to `3` destinations",
          "`0` occurrences of the `#wide` marker"
        ]
      }
    }
  ]
}
```

### AC-4

GIVEN the retoken and the new asset rows WHEN the seed report and the managed harness constant are compared THEN both read `documents: 19` and `document_assets: 6`, and `seed_version` is 19.

- **TDD_STATE:** n/a (tdd_mode skipped)
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/platform/src/cli/__tests__/seed-e2e.test.ts`
- **TEST_FUNCTION:** `PLAT-014 AC-4: the seed report and the managed harness agree`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real seed CLI report compared against the harness constant read from disk
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-014 AC-4"`
- **GATE STEPS:** 1

**SCENARIO**

```json
{
  "id": "PLAT-014/the-seed-report-and-the-harness-agree",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real seed CLI report plus the harness constant read from disk",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "harness.mjs:162 is left at document_assets: 3, so `pnpm e2e:web` refuses to boot against a correctly seeded database",
      "E2E_DOCUMENT_COUNT is changed, adding rows this task must not add",
      "the harness constant is asserted from a hardcoded copy in the test rather than read from the real file"
    ]
  },
  "evidence": {
    "artifact_type": "file_artifact",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded-corpus-v19",
      "action": {
        "actor": "cli",
        "steps": [
          "Run `pnpm seed:e2e --reset --json` and read its report",
          "Read EXPECTED_SEED from scripts/lib/e2e-web/harness.mjs on disk"
        ]
      },
      "end_state": {
        "must_observe": [
          "the report reads `\"seed_version\": 19`, `\"documents\": 19`, `\"document_assets\": 6`",
          "the harness constant read from disk equals `{ documents: 19, document_assets: 6 }`"
        ],
        "must_not_observe": [
          "a harness constant of `{ documents: 19, document_assets: 3 }`",
          "a `\"documents\"` value of `20`",
          "an empty EXPECTED_SEED value, or no documents reported at all"
        ]
      }
    }
  ]
}
```

### AC-5

GIVEN the retoken WHEN the whole seed-e2e live suite runs at seed_version 19 THEN every pre-existing pin passes and the `share-e2e%` prefix count is asserted as 6, not 4.

- **TDD_STATE:** n/a (tdd_mode skipped)
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/platform/src/cli/__tests__/seed-e2e.test.ts`
- **TEST_FUNCTION:** `PLAT-014 AC-5: the share-e2e prefix count is six and every pre-existing pin passes`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real Postgres via the real seed CLI
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts`
- **GATE STEPS:** 1

**SCENARIO**

```json
{
  "id": "PLAT-014/every-four-token-pin-is-retired",
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "real Postgres via the real seed CLI",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the four-literal enumeration at seed-e2e.test.ts:1189-1195 is left in place, so the assertion fails for the PREFIX rather than for a real reason",
      "a pin is deleted instead of retired, removing the guardrail",
      "the prefix count is asserted as 4 while the database holds 6"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded-corpus-v19",
      "action": {
        "actor": "cli",
        "steps": [
          "Run the whole seed-e2e live suite at seed_version 19",
          "Read the `share-e2e%` prefix count assertion"
        ]
      },
      "end_state": {
        "must_observe": [
          "the suite reports `0 failed`",
          "the `share-e2e%` prefix count is asserted as `6`",
          "the assertion is written over the exported `12` tokens rather than a hand-written list, so a `grep -c` for hard-coded token literals in the spec prints `0`"
        ],
        "must_not_observe": [
          "a `share-e2e%` count asserted as `4`",
          "any pre-existing pin deleted rather than updated",
          "`0` tests collected from the file"
        ]
      }
    }
  ]
}
```

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify |
|----|---------|-------------------|--------|
| TC-1 | AC-1 | The grammar-valid count query returns 13 and document 1's frozen literal survives a --reset from the stale database. | `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-014 AC-1"` |
| TC-2 | AC-1 | A second --reset is idempotent: 13 again, documents still 19, no row added. | `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-014 AC-1"` |
| TC-3 | AC-2 | The exported corpus sorted-equals the live set minus share-e2e-revoked with zero differences. | `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-014 AC-2"` |
| TC-4 | AC-3 | share-e2e-legacy serves 3 relative figures and the first asset returns 200 image/png over 1000 bytes. | `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-014 AC-3"` |
| TC-5 | AC-3 | 3 document_assets rows for document 7 reuse document 12's file_object_ids; file_objects stays at 3. | `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-014 AC-3"` |
| TC-6 | AC-3 | Document 12 is unchanged: 5 destinations, 2 absolute, one #wide marker. | `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-014 AC-3"` |
| TC-7 | AC-4 | The seed report and harness.mjs EXPECTED_SEED both read 19 documents and 6 document_assets. | `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-014 AC-4"` |
| TC-8 | AC-5 | The full seed-e2e live suite passes at seed_version 19 with a share-e2e% count of 6. | `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts` |

## READING LIST

- `packages/platform/src/db/seed-e2e.ts:156-175` — `E2E_RETOKENED_SHARE_TOKENS` and `e2eDerivedShareToken` — the seam this task extends. Read before writing.
- `packages/web/lib/document-body/resolve-asset-src.ts:14` — Why document 7's destinations must be BARE ids: an absolute `https?://` source is returned unchanged, bypassing the Worker's asset route.
- `packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json` — The frozen comparator that makes document 1 untouchable.
- `scripts/lib/e2e-web/harness.mjs:162` — `EXPECTED_SEED` — the document_assets 3 → 6 literal this task must move.
- `packages/platform/src/cli/__tests__/seed-e2e.test.ts:900,1189-1195` — The four-token `share-e2e%` enumerations this task retires.

## DESIGN

**Pattern.** Extend the existing retoken seam rather than adding rows: `E2E_RETOKENED_SHARE_TOKENS` maps document NUMBER to token, so retokening existing rows leaves `E2E_DOCUMENT_COUNT` and every count pinned on it untouched.

**Anti-pattern.** Seeding twelve NEW documents to reach twelve circulating tokens. That pays a document-count knock-on across ~9 pinned test places for nothing — the rows already exist, only their tokens are wrong.

**Interaction notes.**

- The eighth entry is doc 9 as a SECOND `mcp-<uuid>` on purpose: `share_document` mints `mcp-${randomUUID()}` at executor.ts:1769, so that shape is the overwhelming majority of links actually in circulation. Weighting toward it keeps the corpus representative rather than merely symmetrical. Final spread: 3 × mcp-<uuid>, 2 × bare uuid, 2 × share-<uuid>, 5 × share-<a>-<b>.
- `scripts/lib/e2e-web/harness.mjs` is ALSO written by EDGE-005 (the run-scoped `.dev.vars` writer near line 345) and READ06-003 (the quarantine removal at line 1128). The three edits are in different regions and different waves — A, B and D. EDGE-005 was moved A → B at expansion precisely to remove the same-wave collision with this task.

## AGENT INSTRUCTIONS (TDD flow per AC)

`tdd_mode: skipped` — no RED→GREEN ceremony. The integration/real-services proof is NOT waived: every AC below is verified against real services and its evidence captured under `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/`.

**RED PROOF.** `tdd_mode: skipped` — this is a MIGRATION task with no RED→GREEN ceremony. The real-services proof is not waived: AC-1's count query is reproducible TODAY against the stale database and prints `4`, and after a `--reset` at the CURRENT seed version 18 it prints `5`. Twelve is unreachable either way, and `SELECT share_token FROM documents WHERE share_token = 'share-e2e-legacy'` returns zero rows in both states. Capture both counts to `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/PLAT-014-corpus.pre.log` so a later reader cannot reproduce the baseline against the wrong state.

## VERIFICATION GATES

- **seed report:** `pnpm seed:e2e --reset --json` — exit 0; `"seed_version": 19`, `"documents": 19`, `"document_assets": 6`
- **grammar-valid corpus:** `psql "$DATABASE_URL" -tAc "SELECT count(*) FROM documents WHERE share_token ~ '^(mcp-|share-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR share_token ~ '^share-[A-Za-z0-9]+-[A-Za-z0-9]+$'"` — prints exactly `13`
- **frozen comparator:** `psql "$DATABASE_URL" -tAc "SELECT share_token FROM documents WHERE id = '00000000-0000-4000-8000-000000000001'"` — prints `e2e-share-token-00000000-0000-4000-8000-000000000001`
- **live seed suite:** `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts` — exit 0, 0 failed
- **typecheck:** `pnpm --filter platform typecheck` — exit 0

## REVIEW CRITERIA

- Confirm EXACTLY eight entries were added and document 1 is untouched — retokening it breaks `article-baseline-pre-freeze.json` and `verify-share-token-boundary.mjs:100` in a different sprint.
- Confirm `share-e2e-revoked` is NOT in the exported twelve. If it is, READ06-001 and READ06-002 destroy each other and the lane cannot pass twice.
- Confirm document 7's image destinations are BARE fileObjectIds — grep the seeded body for `http` and expect zero hits among the three destinations.
- Confirm `file_objects` is still 3 rows: the three committed PNGs are REUSED, not duplicated.
- Confirm neither share-token regex moved by a single character.
- Confirm `harness.mjs` EXPECTED_SEED reads `{ documents: 19, document_assets: 6 }` and that `E2E_DOCUMENT_COUNT` was NOT changed.

## DEPENDENCIES

- **Depends on:** —
- **Blocks:** EDGE-005, PLAT-015, READ06-001, READ06-002

## NOTES

- DECLARED DEVIATION carried from the sprint charter: the locked scenario's `seed_method: migration_fixture` names a seeder that does not exist. The corpus is built by RETOKENING existing seeded rows through the existing seam. No document was 'minted by the previous standalone reader' — that reader never minted a token in its life; the platform mints them via `share_document`.

- COORDINATION: `packages/web/e2e/sprint-06/fixtures/circulating-tokens.json` (read by gate step 2) is owned by READ06-001 and MUST be GENERATED from this task's exported `E2E_CIRCULATING_SHARE_TOKENS`, never hand-written. A second hand-maintained list is how the fixture and the database drift the first time this map changes.

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "PLAT-014",
  "tdd_mode": "skipped",
  "supersedes": ["packages/platform/src/cli/__tests__/seed-e2e.test.ts"],
  "verification_policy": {
    "requires_tests": false,
    "requires_red_evidence": false,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "stale-db-as-found": {
      "description": "The working database as a stranger finds it before any command is run: stale at 18 documents, predating the current seed.",
      "seed_method": "cli",
      "records": [
        "`SELECT count(*) FROM documents` returns 18",
        "`SELECT count(*) FROM documents WHERE id = '00000000-0000-4000-8000-b00000000013'` returns 0 \u2014 the revocable fixture row is ABSENT, not null-tokened",
        "the grammar-valid public token count is 4"
      ]
    },
    "seeded-corpus-v19": {
      "description": "The database after `pnpm seed:e2e --reset --json` at seed_version 19, driven through the real CLI entrypoint against real Postgres.",
      "seed_method": "cli",
      "records": [
        "`\"seed_version\": 19`, `\"documents\": 19`, `\"document_assets\": 6` in the CLI's own JSON report",
        "13 rows match the incumbent token grammar; 12 are public circulating fixtures and 1 is `share-e2e-revoked`",
        "document 1 still carries `e2e-share-token-00000000-0000-4000-8000-000000000001`",
        "3 file_objects rows for the committed PNG fixtures \u2014 unchanged from seed_version 18"
      ]
    },
    "legacy-figure-document": {
      "description": "Seeded document 7 under the token `share-e2e-legacy`, body carrying three captioned images whose Markdown destinations are bare fileObjectIds.",
      "seed_method": "cli",
      "records": [
        "3 document_assets rows join document 7 to the same 3 file_object_ids document 12 uses",
        "the body contains 3 Markdown image destinations and 0 of them begin with `http`",
        "no `#wide` marker in document 7's image titles \u2014 full-bleed remains document 12's assertion alone"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the working database stale at 18 documents WHEN `pnpm seed:e2e --reset --json` runs THEN the grammar-valid token count is exactly 13, twelve of them public circulating fixtures and one `share-e2e-revoked`, and document 1 still carries its frozen literal.",
      "flow_ref": null,
      "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
      "test_function": "PLAT-014 AC-1: eight retokens raise the grammar-valid corpus to 13 with document 1 frozen",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-014 AC-1\"",
      "test_tier": "integration",
      "verification_service": "real Postgres (holocron_nonprod) seeded through the real `bun packages/platform/src/cli/holo.ts seed:e2e --reset` entrypoint",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "PLAT-014/eight-retokens-produce-a-thirteen-token-grammar-valid-corpus",
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real Postgres via the real seed CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the retoken map is left unchanged at five entries, so the count query returns 5 instead of 13",
            "document 1 is retokened, so the Sprint-29 comparator's frozen literal is absent and article-baseline-pre-freeze.json stops reproducing",
            "the eight new strings are hardcoded into a spec fixture instead of the seed, so psql returns 5 while the JSON file claims 12"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "stale-db-as-found",
            "action": {
              "actor": "cli",
              "steps": [
                "Run `pnpm seed:e2e --reset --json`",
                "Query the grammar-valid token count and document 1's token with psql"
              ]
            },
            "end_state": {
              "must_observe": [
                "the grammar-valid count query returns exactly `13`",
                "exactly `12` of those rows are public circulating fixtures and `1` is `share-e2e-revoked`",
                "document 1's token is the literal `e2e-share-token-00000000-0000-4000-8000-000000000001`",
                "`share-e2e-legacy` and `share-e2e-forwarded` each return exactly `1` row"
              ],
              "must_not_observe": [
                "a grammar-valid count of `5` or any value below `13`",
                "`0` rows for `share-e2e-legacy`",
                "`share-e2e-revoked` appearing inside the circulating twelve"
              ]
            }
          },
          {
            "start_ref": "seeded-corpus-v19",
            "action": {
              "actor": "cli",
              "steps": [
                "Re-run `pnpm seed:e2e --reset --json` a second time",
                "Re-query the grammar-valid token count"
              ]
            },
            "end_state": {
              "must_observe": [
                "the count query still returns exactly `13` on the second run",
                "`\"documents\"` is `19` on both runs \u2014 no row was added"
              ],
              "must_not_observe": [
                "a count that drifts to `14` or more across runs",
                "a `\"documents\"` value of `20`",
                "a grammar-valid count of 0, or an empty result set"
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
      "description": "GIVEN the seeded corpus WHEN `E2E_CIRCULATING_SHARE_TOKENS` is read THEN it exports exactly twelve entries, excludes `share-e2e-revoked`, and sorted-equals the live grammar-valid public set minus that token with zero differences.",
      "flow_ref": null,
      "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
      "test_function": "PLAT-014 AC-2: the exported circulating corpus is twelve and is the one derivation",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-014 AC-2\"",
      "test_tier": "integration",
      "verification_service": "real Postgres via the real seed CLI, cross-checked against the exported module constant",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "PLAT-014/the-exported-corpus-is-the-only-derivation-of-the-twelve",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real Postgres via the real seed CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the corpus is hardcoded as a second literal list, so a retoken map edit leaves the two disagreeing",
            "`share-e2e-revoked` is left in the corpus, so READ06-002's revocation deletes a token READ06-001 asserts 200 on",
            "e2eDerivedShareToken is bypassed for the new entries, so the seed writes tokens the unit suite never sees"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded-corpus-v19",
            "action": {
              "actor": "cli",
              "steps": [
                "Read the exported E2E_CIRCULATING_SHARE_TOKENS constant",
                "Query the live grammar-valid public token set with psql and compare the two sorted lists"
              ]
            },
            "end_state": {
              "must_observe": [
                "the exported constant has exactly `12` entries",
                "the sorted database set minus `share-e2e-revoked` equals the sorted constant, `0` differences",
                "`e2eDerivedShareToken(n)` agrees with the retoken map for all `19` values of n"
              ],
              "must_not_observe": [
                "`share-e2e-revoked` present in the exported constant",
                "any nonzero count of tokens in the database that the constant omits",
                "an empty exported constant"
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
      "description": "GIVEN document 7 seeded under `share-e2e-legacy` WHEN the origin serves it and its first asset is fetched THEN the body carries exactly three Markdown image destinations, none beginning `http`, and the asset returns 200 `image/png` over 1000 bytes from three reused file_objects.",
      "flow_ref": null,
      "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
      "test_function": "PLAT-014 AC-3: share-e2e-legacy carries three relative figures over three reused file_objects",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-014 AC-3\"",
      "test_tier": "integration",
      "verification_service": "real Postgres plus the real Hono origin's `GET /article/share-e2e-legacy` JSON branch and its `/assets/<fileObjectId>` route over real BlobStore bytes",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "PLAT-014/share-e2e-legacy-serves-three-relative-figures-through-the-token-scoped-route",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real Hono origin over real Postgres and real committed PNG bytes",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the figure section is copied from document 12, so 2 of the destinations are absolute origin URLs that resolveAssetSrc passes through unchanged and the Worker's asset route is never exercised",
            "the destinations carry an `assets/` prefix, so resolveAssetSrc doubles the segment and all 3 images 404",
            "the document_assets rows are omitted, so the asset route's join finds no row and every figure returns 404 with an empty body",
            "placeholder pixels are synthesised instead of reading the committed PNG fixtures"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "legacy-figure-document",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET `/article/share-e2e-legacy` from the real origin with `Accept: application/json`",
                "Extract every Markdown image destination from the returned content",
                "GET the first destination as `/article/share-e2e-legacy/assets/<fileObjectId>`"
              ]
            },
            "end_state": {
              "must_observe": [
                "exactly `3` Markdown image destinations in the body",
                "`0` of those destinations begin with `http`",
                "the first asset fetch returns HTTP `200` with content type `image/png` and a body longer than `1000` bytes",
                "`SELECT count(*) FROM document_assets WHERE document_id = <doc 7>` returns `3`"
              ],
              "must_not_observe": [
                "`0` image destinations, or a body carrying literal `![caption](` text with no resolvable target",
                "any destination containing the substring `assets/` before the fileObjectId",
                "an asset response with an empty body or `404`",
                "a `file_objects` count above `3`"
              ]
            }
          },
          {
            "start_ref": "seeded-corpus-v19",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET `/article/share-e2e-figures` from the real origin and count its image destinations"
              ]
            },
            "end_state": {
              "must_observe": [
                "document 12 still carries exactly `5` image destinations, `2` of them absolute",
                "its `#wide` full-bleed marker is still present exactly `1` time"
              ],
              "must_not_observe": [
                "document 12 reduced to `3` destinations",
                "`0` occurrences of the `#wide` marker"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the retoken and the new asset rows WHEN the seed report and the managed harness constant are compared THEN both read `documents: 19` and `document_assets: 6`, and `seed_version` is 19.",
      "flow_ref": null,
      "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
      "test_function": "PLAT-014 AC-4: the seed report and the managed harness agree",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-014 AC-4\"",
      "test_tier": "integration",
      "verification_service": "real seed CLI report compared against the harness constant read from disk",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "PLAT-014/the-seed-report-and-the-harness-agree",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real seed CLI report plus the harness constant read from disk",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "harness.mjs:162 is left at document_assets: 3, so `pnpm e2e:web` refuses to boot against a correctly seeded database",
            "E2E_DOCUMENT_COUNT is changed, adding rows this task must not add",
            "the harness constant is asserted from a hardcoded copy in the test rather than read from the real file"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded-corpus-v19",
            "action": {
              "actor": "cli",
              "steps": [
                "Run `pnpm seed:e2e --reset --json` and read its report",
                "Read EXPECTED_SEED from scripts/lib/e2e-web/harness.mjs on disk"
              ]
            },
            "end_state": {
              "must_observe": [
                "the report reads `\"seed_version\": 19`, `\"documents\": 19`, `\"document_assets\": 6`",
                "the harness constant read from disk equals `{ documents: 19, document_assets: 6 }`"
              ],
              "must_not_observe": [
                "a harness constant of `{ documents: 19, document_assets: 3 }`",
                "a `\"documents\"` value of `20`",
                "an empty EXPECTED_SEED value, or no documents reported at all"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-5",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the retoken WHEN the whole seed-e2e live suite runs at seed_version 19 THEN every pre-existing pin passes and the `share-e2e%` prefix count is asserted as 6, not 4.",
      "flow_ref": null,
      "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
      "test_function": "PLAT-014 AC-5: the share-e2e prefix count is six and every pre-existing pin passes",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts",
      "test_tier": "integration",
      "verification_service": "real Postgres via the real seed CLI",
      "surface_policy": null,
      "unit_test_justified": null,
      "scenario": {
        "id": "PLAT-014/every-four-token-pin-is-retired",
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "real Postgres via the real seed CLI",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the four-literal enumeration at seed-e2e.test.ts:1189-1195 is left in place, so the assertion fails for the PREFIX rather than for a real reason",
            "a pin is deleted instead of retired, removing the guardrail",
            "the prefix count is asserted as 4 while the database holds 6"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded-corpus-v19",
            "action": {
              "actor": "cli",
              "steps": [
                "Run the whole seed-e2e live suite at seed_version 19",
                "Read the `share-e2e%` prefix count assertion"
              ]
            },
            "end_state": {
              "must_observe": [
                "the suite reports `0 failed`",
                "the `share-e2e%` prefix count is asserted as `6`",
                "the assertion is written over the exported `12` tokens rather than a hand-written list, so a `grep -c` for hard-coded token literals in the spec prints `0`"
              ],
              "must_not_observe": [
                "a `share-e2e%` count asserted as `4`",
                "any pre-existing pin deleted rather than updated",
                "`0` tests collected from the file"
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
      "description": "The grammar-valid count query returns 13 and document 1's frozen literal survives a --reset from the stale database.",
      "maps_to_ac": "AC-1",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-014 AC-1\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "A second --reset is idempotent: 13 again, documents still 19, no row added.",
      "maps_to_ac": "AC-1",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-014 AC-1\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The exported corpus sorted-equals the live set minus share-e2e-revoked with zero differences.",
      "maps_to_ac": "AC-2",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-014 AC-2\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "share-e2e-legacy serves 3 relative figures and the first asset returns 200 image/png over 1000 bytes.",
      "maps_to_ac": "AC-3",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-014 AC-3\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "3 document_assets rows for document 7 reuse document 12's file_object_ids; file_objects stays at 3.",
      "maps_to_ac": "AC-3",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-014 AC-3\""
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "Document 12 is unchanged: 5 destinations, 2 absolute, one #wide marker.",
      "maps_to_ac": "AC-3",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-014 AC-3\""
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "The seed report and harness.mjs EXPECTED_SEED both read 19 documents and 6 document_assets.",
      "maps_to_ac": "AC-4",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-014 AC-4\""
    },
    {
      "id": "TC-8",
      "type": "test_criterion",
      "description": "The full seed-e2e live suite passes at seed_version 19 with a share-e2e% count of 6.",
      "maps_to_ac": "AC-5",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts"
    }
  ]
}
-->

## Correction (GATE06-AMEND cycle 4, 2026-09-12)

This task's WRITE-ALLOWED modified a file that already existed at sprint planning time (packages/platform/src/cli/__tests__/seed-e2e.test.ts), which its own REQUIREMENT-CONTRACT never declared in `supersedes`. `flow_coverage_check.py --task-plan` correctly flagged this as `SUPERSEDE_UNDECLARED` when GATE06-AMEND's cycle-4 reconstruction script checked existence against SPRINT.md's own `planned_from_source_sha` rather than inferring from current disk state. The `supersedes` field above has been added retroactively to close the finding; no behavior, code, or acceptance criterion in this task changes.
