# Task PLAT-002: Attach real image assets to seeded document 12
> Status: ✅ Completed
> Commit: 7f5f7adc
> Reviewer: mastra-reviewer
> Completed: 2026-09-01T07:14:46Z

## What this does

A real reset seed reports 17 documents and 3 document_assets; Postgres joins exactly 3 assets to `share-e2e-figures`; the origin serves all three fixture-equal PNGs; the plain token serves none.

## Why

Turn document 12 into the reference five-figure fixture by storing three real local PNG assets, two remote references and exact relational metadata through existing platform paths.

## How to verify

`PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-1'`

## Scope

- packages/platform/src/db/seed-e2e.ts (MODIFY)
- packages/platform/src/cli/holo.ts (MODIFY)
- packages/platform/src/cli/__tests__/seed-e2e.test.ts (MODIFY)
- packages/platform/src/db/fixtures/e2e-chart-2400x1600.png (NEW)
- packages/platform/src/db/fixtures/e2e-figure-a-1200x800.png (NEW)
- packages/platform/src/db/fixtures/e2e-figure-b-1200x800.png (NEW)
- packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts (NEW)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 01](./SPRINT.md)
> Status: Backlog
> Assignee: `mastra-implementer`
> Priority: P0
> Points: 3
> Wave: B
> Task type: FEATURE
> Proposed by: `mastra-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Runtime commands

- **Test:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-1'`
- **Typecheck:** `pnpm --dir packages/platform typecheck`
- **Lint:** `pnpm exec biome check packages/platform/src/db/seed-e2e.ts packages/platform/src/cli/holo.ts packages/platform/src/cli/__tests__/seed-e2e.test.ts packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts`

## Outcome

A real reset seed reports 17 documents and 3 document_assets; Postgres joins exactly 3 assets to `share-e2e-figures`; the origin serves all three fixture-equal PNGs; the plain token serves none.

## Critical constraints

- MUST write actual nonempty PNG bytes through BlobStore and verify hashes and sizes against the committed files.
- MUST reuse `upsertFileObject` and the existing document_assets schema rather than hand-roll a parallel asset registry.
- MUST add `document_assets: 3` to the real `seed:e2e --json` report and fingerprint inputs.
- MUST prove the existing asset HTTP route returns fixture-equal bytes from real Postgres and the real filesystem.
- NEVER use base64 placeholders, one-pixel transparent files, synthetic success responses, mocked BlobStore/Postgres/fetch, skipped tests or runtime-gated assertions.
- NEVER change the frozen comparator, add an eighteenth document or attach assets to `share-e2e-plain`.
- NEVER recursively clear the configured blob root.
- STRICTLY use three committed fixtures: one 2400x1600 PNG and two 1200x800 PNGs.

## Done when

- [ ] AC-1: document 12 has exactly 3 assets whose database hashes and byte sizes match 3 real PNG files
- [ ] AC-2: the figures document has 5 captioned image references and 3 assets while the plain document has image-marker count 1 (hostile `javascript:` payload from the WEB-005 rescope) and asset-row count 0
- [ ] AC-3: all 3 responses are 200 image/png with bytes exactly equal to their committed fixture
- [ ] AC-4: the seed still reports 3 assets with no extra fixture blobs, and the cross-token request returns 404
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Specification

**Objective:** Turn document 12 into the reference five-figure fixture by storing three real local PNG assets, two remote references and exact relational metadata through existing platform paths.

**Success state:** A real reset seed reports 17 documents and 3 document_assets; Postgres joins exactly 3 assets to `share-e2e-figures`; the origin serves all three fixture-equal PNGs; the plain token serves none.

## Acceptance criteria

### AC-1: The seed writes three relational assets and three real blobs [PRIMARY]

- **GIVEN:** the shared `seeded_figure_document` fixture with an empty isolated blob root
- **WHEN:** `pnpm seed:e2e --reset --json` runs
- **THEN:** document 12 has exactly 3 assets whose database hashes and byte sizes match 3 real PNG files
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real seed:e2e CLI, real Postgres and real BlobStore filesystem
- **TDD_STATE:** `none`
- **VERIFY:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-1'`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "integration",
  "primary": true,
  "verification_service": "real seed:e2e CLI, real Postgres and real BlobStore filesystem",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "mutation control: rename one seeded blob on the real filesystem after the CLI exits; `blob_file_present_count` becomes 2 instead of 3 and the AC fails",
      "mutation control: replace one persisted blob with a different nonempty PNG; `digest_match_count` becomes 2 instead of 3 and the AC fails",
      "mutation control: truncate one persisted blob by 1 byte; `byte_length_match_count` becomes 2 instead of 3 and the AC fails"
    ]
  },
  "evidence": {
    "artifact_type": "file_artifact",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_figure_document",
      "action": {
        "actor": "cli_user",
        "steps": [
          "run the real reset seed with an isolated writable HOLO_BLOB_ROOT",
          "join documents, document_assets and file_objects for `share-e2e-figures`",
          "read each referenced blob and each committed PNG fixture from the real filesystem"
        ]
      },
      "end_state": {
        "must_observe": [
          "`document_asset_row_count:3`",
          "`distinct_content_hash_count:3`",
          "`blob_file_present_count:3`",
          "`nonzero_blob_count:3`",
          "`byte_length_match_count:3` after comparing each real blob's integer byte length with its committed fixture",
          "`digest_match_count:3` after comparing each real blob SHA-256 with both its fixture SHA-256 and file_objects.content_hash"
        ],
        "must_not_observe": [
          "`document_asset_row_count:0`",
          "`blob_file_present_count:0`",
          "`nonzero_blob_count:0` or an empty blob file",
          "`byte_length_match_count:2`",
          "`digest_match_count:2`",
          "`document_asset_row_count:4`"
        ]
      }
    }
  ],
  "id": "SC-PLAT-002-1"
}
```

### AC-2: The figures document carries five images and the plain document carries the hostile marker only

- **GIVEN:** the shared seeded fixture in real Postgres
- **WHEN:** the raw content and asset joins for both readable fixture tokens are queried
- **THEN:** the figures document has 5 captioned image references and 3 assets while the plain document has image-marker count 1 (hostile `javascript:` payload) and asset-row count 0
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real seed:e2e CLI and real Postgres holocron_nonprod
- **TDD_STATE:** `none`
- **VERIFY:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-2'`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "integration",
  "primary": false,
  "verification_service": "real seed:e2e CLI and real Postgres holocron_nonprod",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "mutation control: remove one local image node from document 12 in real Postgres after seed; `figures_image_marker_count` becomes 4 instead of 5 and the AC fails",
      "mutation control: rewrite one local asset destination to `https://example.invalid/placeholder.png`; `local_asset_destination_count` becomes 2 instead of 3 and the AC fails",
      "mutation control: insert one document_assets row for document 11; `plain_asset_row_count` becomes 1 instead of 0 and the AC fails"
    ]
  },
  "evidence": {
    "artifact_type": "db_query",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_figure_document",
      "action": {
        "actor": "cli_user",
        "steps": [
          "query content for `share-e2e-figures` and count Markdown image nodes",
          "classify their destinations as document-relative or absolute HTTPS",
          "query content and document_assets for `share-e2e-plain`"
        ]
      },
      "end_state": {
        "must_observe": [
          "`share-e2e-figures` contains exactly 5 `![` markers",
          "exactly 3 destinations are document-relative asset references",
          "exactly 2 destinations begin `https://`",
          "all 5 image nodes have nonempty caption text",
          "`share-e2e-plain` has image-marker count 1 (hostile javascript: payload) and asset-row count 0"
        ],
        "must_not_observe": [
          "`figures_image_marker_count:0`",
          "an empty caption on any of the 5 nodes",
          "a sixth image marker",
          "`plain_asset_row_count:1`"
        ]
      }
    }
  ],
  "id": "SC-PLAT-002-2"
}
```

### AC-3: The real origin serves all three fixture-equal PNGs

- **GIVEN:** the shared fixture and a real Hono service booted against its database and blob root
- **WHEN:** each seeded asset URL is requested under `share-e2e-figures`
- **THEN:** all 3 responses are 200 image/png with bytes exactly equal to their committed fixture
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real Hono HTTP server, real Postgres and real BlobStore filesystem
- **TDD_STATE:** `none`
- **VERIFY:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-3'`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "integration",
  "primary": false,
  "verification_service": "real Hono HTTP server, real Postgres and real BlobStore filesystem",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "HTTP fetch is mocked",
      "the route returns a static one-pixel image for every id",
      "the file_objects row exists but BlobStore bytes are absent"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_figure_document",
      "action": {
        "actor": "anonymous_reader",
        "steps": [
          "start the real platform service",
          "request `/article/share-e2e-figures/assets/<id>` for each of the 3 joined file-object ids",
          "compare each response body digest and length with its committed fixture"
        ]
      },
      "end_state": {
        "must_observe": [
          "exactly 3 HTTP responses have status 200",
          "all 3 Content-Type headers begin `image/png`",
          "all 3 response bodies have nonzero byte length",
          "all 3 response digests equal their committed fixture digests"
        ],
        "must_not_observe": [
          "a 200 response with 0 bytes",
          "a broken or empty image body",
          "Content-Type `text/html` for an asset"
        ]
      }
    }
  ],
  "id": "SC-PLAT-002-3"
}
```

### AC-4: Reset is convergent and cross-token asset access fails closed

- **GIVEN:** the shared fixture has been seeded and served once
- **WHEN:** the reset seed runs again and a figures asset id is requested under `share-e2e-plain`
- **THEN:** the seed still reports 3 assets with no extra fixture blobs, and the cross-token request returns 404
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real seed:e2e CLI, real Hono HTTP server, real Postgres and real BlobStore filesystem
- **TDD_STATE:** `none`
- **VERIFY:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-4'`

#### Scenario contract

```json
{
  "tier": "visible",
  "test_tier": "integration",
  "primary": false,
  "verification_service": "real seed:e2e CLI, real Hono HTTP server, real Postgres and real BlobStore filesystem",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the second seed appends duplicate asset rows or orphan blobs",
      "the asset route omits token scoping",
      "the test accepts a 200 response with an empty body as failure"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_figure_document",
      "action": {
        "actor": "anonymous_reader",
        "steps": [
          "capture the first seed JSON, asset ids and isolated blob-root file set",
          "run the real reset seed a second time",
          "request one figures asset id under `/article/share-e2e-plain/assets/<id>`"
        ]
      },
      "end_state": {
        "must_observe": [
          "both reports contain `documents` = 17 and `document_assets` = 3",
          "both runs expose the same 3 asset ids and content hashes",
          "the second blob-root fixture set contains exactly 3 referenced fixture blobs",
          "the cross-token request returns HTTP 404"
        ],
        "must_not_observe": [
          "document_assets count 0",
          "a fourth fixture blob",
          "HTTP 200 for the cross-token request",
          "an unrelated blob removed from the isolated root"
        ]
      }
    }
  ],
  "id": "SC-PLAT-002-4"
}
```

## Test criteria

| ID | Maps to | Boolean criterion | Verify |
|---|---|---|---|
| TC-1 | AC-1 | The real seed produces exactly 3 joined asset rows and fixture-equal blobs. | `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-1'` |
| TC-2 | AC-2 | The figures document stores 5 captioned image nodes and the plain document stores 0. | `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-2'` |
| TC-3 | AC-3 | The live origin serves 3 fixture-equal PNG responses. | `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-3'` |
| TC-4 | AC-4 | A second reset converges and a cross-token asset request returns 404. | `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-4'` |

## Reading list

1. `packages/platform/src/db/seed-e2e.ts` — [PRIMARY PATTERN] Existing transaction, deterministic ids, content generation, reset and fingerprint.
2. `packages/platform/src/blob/store.ts` — Real filesystem content-addressed BlobStore put/read/delete behavior.
3. `packages/platform/src/blob/file-objects.ts` — Existing content-hash-safe `upsertFileObject`; reuse it.
4. `packages/platform/src/http/article.ts` — Existing document_assets/file_objects token-scoped join.
5. `packages/platform/tests/integration/service/harness.ts` — Real Bun subprocess, Postgres and HTTP service integration pattern.

## Guardrails

### WRITE-ALLOWED

- packages/platform/src/db/seed-e2e.ts (MODIFY)
- packages/platform/src/cli/holo.ts (MODIFY)
- packages/platform/src/cli/__tests__/seed-e2e.test.ts (MODIFY)
- packages/platform/src/db/fixtures/e2e-chart-2400x1600.png (NEW)
- packages/platform/src/db/fixtures/e2e-figure-a-1200x800.png (NEW)
- packages/platform/src/db/fixtures/e2e-figure-b-1200x800.png (NEW)
- packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts (NEW)

### WRITE-PROHIBITED

- packages/platform/src/db/schema/**
- packages/platform/src/db/migrations/**
- packages/platform/src/http/hono-app.ts
- packages/platform/src/http/article.ts
- packages/web/**
- packages/mobile/**
- Any file not listed in write_allowed

## Code pattern and design

### References

- .spec/prds/web-client/11-e2e-testing-criteria.md — five-figure and plain negative-control fixtures

### Pattern

Committed PNG bytes → BlobStore.put → upsertFileObject → document_assets → document-relative Markdown.

**Pattern source:** packages/platform/src/blob/store.ts and packages/platform/src/blob/file-objects.ts

### Interaction notes

- Generate Markdown after real file-object ids are returned, so local asset references use the same ids persisted in document_assets. One local image title carries the committed `#wide` marker; no ratio heuristic is added.

**Anti-pattern:** Hardcoded image responses or database rows that point to nonexistent filesystem objects.

## Agent instructions

For each acceptance criterion:

1. **RED:** Write the smallest real test for the criterion, run its exact verify command, and preserve the failing output.
2. **GREEN:** Implement only enough production behavior to make that test pass against the named real service.
3. **REFACTOR:** Keep the criterion green while removing duplication or clarifying the touched code.
4. Commit the validated task on the assigned branch. Never merge, push to trunk, remove worktrees, skip hooks, or report stubbed behavior as complete.

## Orchestrator verification protocol

1. Verify recorded RED evidence fails for the intended missing behavior.
2. Re-run each AC and TC verify command independently.
3. Run the Evidence Gates and reject skipped, mocked, empty, static-shell, or disconnected-service proof.
4. Compare `git diff --name-only` with WRITE-ALLOWED.
5. Validate the embedded REQUIREMENT-CONTRACT and scenario evidence before review.

## Agent assignment

- **Implementer:** `mastra-implementer`
- **Planner provenance:** `mastra-planner`
- **Rationale:** This task crosses the real Bun seed CLI, Postgres asset joins, BlobStore filesystem and existing public HTTP asset route owned by the device-platform Mastra triad.
- **Reviewer:** Use the matching project-local reviewer; use `security-reviewer` for security-boundary changes.

## Evidence gates

- **AC-1:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-1'`
- **AC-2:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-2'`
- **AC-3:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-3'`
- **AC-4:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-4'`
- **real-seeded-reader-integration:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts` — exit 0 with 0 skipped and all real HTTP, Postgres and filesystem assertions executed
- **seed-live-regression:** `PLATFORM_IT=1 DATABASE_URL="${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}" pnpm vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts` — exit 0
- **typecheck:** `pnpm --dir packages/platform typecheck` — exit 0
- **lint:** `pnpm exec biome check packages/platform/src/db/seed-e2e.ts packages/platform/src/cli/holo.ts packages/platform/src/cli/__tests__/seed-e2e.test.ts packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts` — exit 0
- **stub-scan:** `rg -n 'mock|stub|skip|todo|fake success|placeholder' packages/platform/src/db/seed-e2e.ts packages/platform/src/cli/holo.ts packages/platform/src/cli/__tests__/seed-e2e.test.ts packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts` — No newly introduced mocked, skipped, placeholder or fake-success path

The embedded scenario contract was validated during planning with `validate_scenario.py`; the durable task charter is validated with `~/Projects/brain/scripts/surface/surface charter validate <task-file>`.

## Review criteria

- Every AC has real RED evidence and independently reproducible GREEN evidence.
- Tests exercise the named real service and fail if that integration breaks.
- No core behavior is mocked, stubbed, skipped, or replaced with test-only instrumentation.
- The implementation stays within WRITE-ALLOWED and preserves every critical constraint.
- The reviewer records `APPROVED` or actionable `NEEDS_FIXES` findings tied to evidence.

## Dependencies

### Depends on

- PLAT-001

### Blocks

- WEB-004
- WEB-006
- WEB-010

## Notes

### PRD references

- .spec/prds/web-client/README.md — blocking prerequisite 4
- .spec/prds/web-client/06-uc-read.md — UC-READ-01 AC-1, AC-2 and AC-4
- .spec/prds/web-client/11-e2e-testing-criteria.md — T-READ-001, T-READ-002 and T-READ-028
- .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/SPRINT.md — gate steps 2, 6, 7, 12, 17, 19 and 31

### Boundary contracts

- Document 12 remains an existing row and receives exactly 3 document_assets rows; the documents count remains 17.
- The three local assets must be committed PNG files and written through the real BlobStore and file-object persistence helpers.
- Document 12 content contains exactly 5 Markdown image references: 3 document-relative asset references and 2 absolute HTTPS references, each with nonempty caption text.
- Document 11 remains the zero-image negative control with 0 document_assets and 0 Markdown image references.
- Reset cleanup may delete only blob objects previously linked to the deterministic E2E documents; it must never delete the blob root or unrelated objects.

### Provides

- three-real-seeded-png-blobs
- three-document-assets-for-share-e2e-figures
- five-image-markdown-fixture
- zero-image-share-e2e-plain-negative-control
- seed-json-document-assets-count

### Consumes

- PLAT-001 share-e2e-figures token
- PLAT-001 share-e2e-plain token
- existing BlobStore.put and file-object upsert helpers
- existing GET /article/:shareToken/assets/:fileObjectId route

### Capabilities

- CAP-EDGE-01
- CAP-AUTH-02

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "PLAT-002",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seeded_figure_document": {
      "description": "Document 12 after PLAT-001, seeded through the real CLI into real Postgres with an isolated real HOLO_BLOB_ROOT.",
      "seed_method": "cli",
      "records": [
        "document id `00000000-0000-4000-8000-b0000000000c` has token `share-e2e-figures`",
        "document id `00000000-0000-4000-8000-b0000000000b` has token `share-e2e-plain`",
        "fixture `e2e-chart-2400x1600.png` has dimensions 2400x1600 and nonzero bytes",
        "fixtures `e2e-figure-a-1200x800.png` and `e2e-figure-b-1200x800.png` have dimensions 1200x800 and nonzero bytes",
        "the test boots the real Hono service against the same Postgres database and blob root"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "document 12 has exactly 3 assets whose database hashes and byte sizes match 3 real PNG files",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-1'",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": true,
        "verification_service": "real seed:e2e CLI, real Postgres and real BlobStore filesystem",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "mutation control: rename one seeded blob on the real filesystem after the CLI exits; `blob_file_present_count` becomes 2 instead of 3 and the AC fails",
            "mutation control: replace one persisted blob with a different nonempty PNG; `digest_match_count` becomes 2 instead of 3 and the AC fails",
            "mutation control: truncate one persisted blob by 1 byte; `byte_length_match_count` becomes 2 instead of 3 and the AC fails"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_figure_document",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run the real reset seed with an isolated writable HOLO_BLOB_ROOT",
                "join documents, document_assets and file_objects for `share-e2e-figures`",
                "read each referenced blob and each committed PNG fixture from the real filesystem"
              ]
            },
            "end_state": {
              "must_observe": [
                "`document_asset_row_count:3`",
                "`distinct_content_hash_count:3`",
                "`blob_file_present_count:3`",
                "`nonzero_blob_count:3`",
                "`byte_length_match_count:3` after comparing each real blob's integer byte length with its committed fixture",
                "`digest_match_count:3` after comparing each real blob SHA-256 with both its fixture SHA-256 and file_objects.content_hash"
              ],
              "must_not_observe": [
                "`document_asset_row_count:0`",
                "`blob_file_present_count:0`",
                "`nonzero_blob_count:0` or an empty blob file",
                "`byte_length_match_count:2`",
                "`digest_match_count:2`",
                "`document_asset_row_count:4`"
              ]
            }
          }
        ],
        "id": "SC-PLAT-002-1"
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "the figures document has 5 captioned image references and 3 assets while the plain document has image-marker count 1 (hostile javascript: payload) and asset-row count 0",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-2'",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "verification_service": "real seed:e2e CLI and real Postgres holocron_nonprod",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "mutation control: remove one local image node from document 12 in real Postgres after seed; `figures_image_marker_count` becomes 4 instead of 5 and the AC fails",
            "mutation control: rewrite one local asset destination to `https://example.invalid/placeholder.png`; `local_asset_destination_count` becomes 2 instead of 3 and the AC fails",
            "mutation control: insert one document_assets row for document 11; `plain_asset_row_count` becomes 1 instead of 0 and the AC fails"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_figure_document",
            "action": {
              "actor": "cli_user",
              "steps": [
                "query content for `share-e2e-figures` and count Markdown image nodes",
                "classify their destinations as document-relative or absolute HTTPS",
                "query content and document_assets for `share-e2e-plain`"
              ]
            },
            "end_state": {
              "must_observe": [
                "`share-e2e-figures` contains exactly 5 `![` markers",
                "exactly 3 destinations are document-relative asset references",
                "exactly 2 destinations begin `https://`",
                "all 5 image nodes have nonempty caption text",
                "`share-e2e-plain` has image-marker count 1 (hostile javascript: payload) and asset-row count 0"
              ],
              "must_not_observe": [
                "`figures_image_marker_count:0`",
                "an empty caption on any of the 5 nodes",
                "a sixth image marker",
                "`plain_asset_row_count:1`"
              ]
            }
          }
        ],
        "id": "SC-PLAT-002-2"
      }
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "all 3 responses are 200 image/png with bytes exactly equal to their committed fixture",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-3'",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "verification_service": "real Hono HTTP server, real Postgres and real BlobStore filesystem",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "HTTP fetch is mocked",
            "the route returns a static one-pixel image for every id",
            "the file_objects row exists but BlobStore bytes are absent"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_figure_document",
            "action": {
              "actor": "anonymous_reader",
              "steps": [
                "start the real platform service",
                "request `/article/share-e2e-figures/assets/<id>` for each of the 3 joined file-object ids",
                "compare each response body digest and length with its committed fixture"
              ]
            },
            "end_state": {
              "must_observe": [
                "exactly 3 HTTP responses have status 200",
                "all 3 Content-Type headers begin `image/png`",
                "all 3 response bodies have nonzero byte length",
                "all 3 response digests equal their committed fixture digests"
              ],
              "must_not_observe": [
                "a 200 response with 0 bytes",
                "a broken or empty image body",
                "Content-Type `text/html` for an asset"
              ]
            }
          }
        ],
        "id": "SC-PLAT-002-3"
      }
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "the seed still reports 3 assets with no extra fixture blobs, and the cross-token request returns 404",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-4'",
      "maps_to_ac": null,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "verification_service": "real seed:e2e CLI, real Hono HTTP server, real Postgres and real BlobStore filesystem",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the second seed appends duplicate asset rows or orphan blobs",
            "the asset route omits token scoping",
            "the test accepts a 200 response with an empty body as failure"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_figure_document",
            "action": {
              "actor": "anonymous_reader",
              "steps": [
                "capture the first seed JSON, asset ids and isolated blob-root file set",
                "run the real reset seed a second time",
                "request one figures asset id under `/article/share-e2e-plain/assets/<id>`"
              ]
            },
            "end_state": {
              "must_observe": [
                "both reports contain `documents` = 17 and `document_assets` = 3",
                "both runs expose the same 3 asset ids and content hashes",
                "the second blob-root fixture set contains exactly 3 referenced fixture blobs",
                "the cross-token request returns HTTP 404"
              ],
              "must_not_observe": [
                "document_assets count 0",
                "a fourth fixture blob",
                "HTTP 200 for the cross-token request",
                "an unrelated blob removed from the isolated root"
              ]
            }
          }
        ],
        "id": "SC-PLAT-002-4"
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "primary": false,
      "description": "The real seed produces exactly 3 joined asset rows and fixture-equal blobs.",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-1'",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "The figures document stores 5 captioned image nodes and the plain document stores 0.",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-2'",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "The live origin serves 3 fixture-equal PNG responses.",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-3'",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "A second reset converges and a cross-token asset request returns 404.",
      "verify": "PLATFORM_IT=1 DATABASE_URL=\"${DATABASE_URL:-postgres://127.0.0.1:5432/holocron_nonprod}\" pnpm vitest run --project integration packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts -t 'PLAT-002 AC-4'",
      "maps_to_ac": "AC-4"
    }
  ]
}
-->

</details>
