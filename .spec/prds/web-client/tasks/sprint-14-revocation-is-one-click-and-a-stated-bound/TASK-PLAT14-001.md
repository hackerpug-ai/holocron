# PLAT14-001 — Pin permanent, idempotent revocation at the device boundary: a withdrawn token 404s for its page and every figure, repeated and concurrent unshares are no-ops, and no re-share (of a seeded or a minted link) ever brings a withdrawn token back

> Sprint: [`sprint-14-revocation-is-one-click-and-a-stated-bound`](./SPRINT.md) · Sequence: 14 · Wave: A
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P0
> Status: ⬜ Pending
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
Proposed By: mastra-planner

## BACKGROUND

**Problem.** Revocation is permanent by operator decision (2026-09-30): an unshare nulls the token and a re-share mints a new one. The device already does exactly this (executor.ts:1983-1999, 1936-1981) and production runs it (release 199515f3b), but nothing pins it at the device boundary. The only share/unshare lane, packages/platform/tests/integration/public-share-mcp-tools.test.ts, stops after one unshare, and no lane proves that a withdrawn token's figures die with it or that a MINTED link cannot be re-armed.

**Why it matters.** UC-SHARE-03 AC-4 and AC-5: a recipient's saved link must stay withdrawn, and a re-share must issue a new link. The reuse branch at executor.ts:1954-1958 hands back an `mcp-` token still on the row, so the whole guarantee rests on the unshare UPDATE nulling it. One dropped `share_token = null` would let a re-share revive every withdrawn minted link with no UI change and no failing test today. The doc-200 flows carry no figures, so this lane is also the sprint's only proof of AC-5's figure clause.

**Current.** `packages/platform/tests/integration/sprint-14/` does not exist; gate step 5 prints `No test files found, exiting with code 1`, and gate step 6 prints `jq: error: Could not open file .tmp/PLAT14-001/permanent-revocation.json: No such file or directory`.

**Desired.** One lane on its own database drives document 7 through the real /mcp wire and the public article routes: the withdrawn link is dead for the page and all 3 figures; repeat and concurrent unshares are no-ops; a re-share serves the same figure bytes under a new token; withdrawing a minted link then re-sharing issues a third token; nothing dormant remains. Zero product code changes.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST seed the lane database only through the real `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` subprocess with a lane-private HOLO_BLOB_ROOT (`/tmp/holocron-s14-revoke-blobs`), and drive every share and unshare through POST /mcp on createHonoApp served by a spawned `bun -e` Bun.serve child under a per-run lane web key (the sprint-11 spawnApp pattern).
- NEVER: NEVER commit a change to packages/platform/src/** (operator decision 2026-09-30: the device's revocation behaviour stays as it is); the RED mutant is applied and reverted inside one command, never staged. Never call executePostgresMcpTool directly, and never INSERT or UPDATE documents in the lane: psql is SELECT-only.
- NEVER: NEVER open holocron_test_s14_gate, holocron_nonprod or the shared 5432 cluster: refuse any DATABASE_URL other than postgres://127.0.0.1:55414/holocron_test_s14_revoke before any connection that can write and before the seed subprocess.
- STRICTLY: STRICTLY gate the lane PLAT11-003-style: without PLATFORM_IT=1 every test fails on its first line with `PLAT14-001 permanent-revocation refuses to run without PLATFORM_IT=1 (never in CI)`; under CI=true exactly one closed-gate test passes; no it.skip, test.skip or .todo anywhere.
- STRICTLY: STRICTLY write .tmp/PLAT14-001/permanent-revocation.json only at the end of an invocation in which AC-1..AC-6 all ran and passed, as ONE line with exactly gate step 6's keys in its order; per-AC records go to .tmp/PLAT14-001/green/AC-N.json on every run, and a partial `-t` run never rewrites the one-line file.

## SPECIFICATION

**Objective:** Pin, at the device boundary and against real services, that a withdrawn share link is dead for its page and every figure, that unsharing is idempotent even under concurrency, and that no share after an unshare can ever bring back a withdrawn token, seeded or minted.

**Success state:** On holocron_test_s14_revoke's 19-document world, gate step 5 exits 0 with `Test Files  1 passed (1)`, and gate step 6 prints exactly `{"subject":"00000000-0000-4000-8000-b00000000007","seeded_article":200,"unshare":{"isPublic":false,"isError":false,"keys":["documentId","isPublic"]},"row_after_unshare":"f|NULL","withdrawn_article":404,"withdrawn_assets":[404,404,404],"repeat_unshare":{"isPublic":false,"isError":false},"concurrent_unshares":[{"isPublic":false,"isError":false},{"isPublic":false,"isError":false}],"reshare_token_shape":"mcp-uuid","reshare_token_differs":true,"reshare_article":200,"reshare_assets":[200,200,200],"reshare_asset_bytes_equal":true,"seeded_article_after_reshare":404,"second_share_same_token":true,"minted_token_withdrawn_article":404,"third_token_differs_from_both":true,"private_rows_with_token":0,"rows_holding_lane_tokens":1}`, with no line of packages/platform/src changed.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **s14_private_pg** (cli): This gate's private Postgres 18 cluster on 127.0.0.1:55414 (/tmp/holocron-s14-pg), started by gate step 2. The lane creates its own database holocron_test_s14_revoke on it through the /postgres admin URL when absent. The name is not holocron_nonprod, so the MCP tools and the article routes need HOLO_DANGEROUS_ALLOW_PROD_DB=1 (connection.ts:123-141).
  - gate step 2 prints `holocron_test_s14_gate:55414`
  - `select current_database() || ':' || current_setting('port')` on the lane URL prints `holocron_test_s14_revoke:55414`
- **full_world_19** (cli): The lane database after beforeAll ran the REAL seed CLI as a subprocess: `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` with HOLO_BLOB_ROOT=/tmp/holocron-s14-revoke-blobs and HOLO_DANGEROUS_ALLOW_PROD_DB=1 (no --search-corpus, no fleet). The lane writes no INSERT or UPDATE; every share change goes through share_document / unshare_document.
  - seed report `ok: true`, documents `19`, document_assets `6`
  - document 7 `00000000-0000-4000-8000-b00000000007` titled `E2E Document 7 (academic)` reads `t|share-e2e-legacy` (seed-e2e.ts:200, 820-829)
  - document 7's 3 document_assets are `00000000-0000-77cf-a990-297acca9f8ce`, `00000000-0000-78ef-ac20-a38380222349`, `00000000-0000-737e-9d49-1dffb4c2ef28` with sha256 `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6`, `2f0e7d034a5d6f1b76c8c300d4c5149d1e1b86494e67a3c7d76b4c1b854c6dfa`, `ae4b4abb62ac2aa7908db935b40fef9ba3d0915cc6f4f9afca66dbfce2f9da47` (the sprint-11 lane's CHART/FIGA/FIGB constants, document-asset-route.test.ts:60-66)
  - `select count(*) from documents where not coalesce(is_public,false) and share_token is not null` prints `0`
- **unknown_document** (cli): full_world_19 holds no documents row for `00000000-0000-4000-8000-0000000000ff` (the sprint-11 lane's UNKNOWN_DOC constant).
  - `select count(*) from documents where id='00000000-0000-4000-8000-0000000000ff'` prints `0`
  - `select count(*) from documents` prints `19`
- **wrong_target** (cli): Two child invocations of this lane: one with PLATFORM_IT=1 and DATABASE_URL naming the held gate database holocron_test_s14_gate (created by gate step 2, seeded by gate step 7), one with PLATFORM_IT removed. Neither may reach a write.
  - child (a) env: `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_gate`
  - child (b) env: PLATFORM_IT absent, DATABASE_URL naming holocron_test_s14_revoke

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — an unshare withdraws the seeded link at once: the page and all three figures 404 at the origin, and the row holds no token

**GIVEN** full_world_19, with document 7 (`00000000-0000-4000-8000-b00000000007`) public at `share-e2e-legacy` and its article and 3 asset routes answering 200  
**WHEN** the lane calls unshare_document {documentId: '00000000-0000-4000-8000-b00000000007'} through POST /mcp under the lane web key  
**THEN** the answer's structuredContent keys are exactly [documentId, isPublic] with isPublic false and isError false, psql reads document 7 as `f|NULL`, and the very next GET /article/share-e2e-legacy and GETs of its 3 asset routes each return 404

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts` |
| Test function | `PLAT14-001 AC-1` |
| Tier | `integration` |
| Verification service | real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql
- **negative control** — would fail if:
  - unshare_document is a no-op (the UPDATE removed), so /article/share-e2e-legacy keeps answering 200
  - the UPDATE omits `share_token = null` (executor.ts:1997), so psql reads `f|share-e2e-legacy` (the mutant RED)
  - the asset route stops checking is_public (article.ts:67-68), so a withdrawn token still serves its 3 figures
  - the answer is a stub `{isPublic:false}` while Postgres stays `t|share-e2e-legacy`
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `full_world_19` · actor: api_client
  - step: GET /article/share-e2e-legacy and its 3 asset routes (the pre-state; each must answer 200)
  - step: POST /mcp tools/call unshare_document {documentId:'00000000-0000-4000-8000-b00000000007'} with `Authorization: Bearer <lane web key>`
  - step: psql `select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000007'`
  - step: GET /article/share-e2e-legacy and the same 3 asset routes again, immediately
  - must_observe: pre-state: article `200` and assets `[200,200,200]`
  - must_observe: structuredContent keys `["documentId","isPublic"]` with `isPublic: false` and isError `false`
  - must_observe: psql `f|NULL`
  - must_observe: article `404` and assets `[404,404,404]` on the first requests after the unshare returns
  - must_not_observe: psql `t|share-e2e-legacy` or `f|share-e2e-legacy`
  - must_not_observe: a `shareToken` or `shareUrl` key in the answer
  - must_not_observe: any `200` from the article or an asset route after the unshare
  - must_not_observe: an empty answer with no structuredContent

</details>

### AC-2 — unsharing again, and twice at the same instant, is a no-op with no error

**GIVEN** document 7 private with no token (the lane first calls unshare_document itself, so this AC also runs alone)  
**WHEN** the lane calls unshare_document once more, then issues two unshare_document calls together with Promise.all  
**THEN** all three answers are exactly {documentId: '00000000-0000-4000-8000-b00000000007', isPublic: false} with isError false, psql still reads `f|NULL`, and the documents table still counts 19 rows

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts` |
| Test function | `PLAT14-001 AC-2` |
| Tier | `integration` |
| Verification service | real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql
- **negative control** — would fail if:
  - an already-private row returns an error (`isError: true`), so the repeat and the concurrent pair fail
  - the idempotent branch (executor.ts:1993-1995) is removed and a second UPDATE races into a NOT_FOUND
  - a stub answers without reaching Postgres, so psql parity is absent
- **evidence**: api_response (capture required: True)
- **case 1** — start `full_world_19` · actor: api_client
  - step: POST /mcp tools/call unshare_document {documentId:'00000000-0000-4000-8000-b00000000007'} (arrange: ensures private)
  - step: the same call again (the repeat)
  - step: two of the same call issued together with Promise.all (the concurrent pair)
  - step: psql `select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000007'` and `select count(*) from documents`
  - must_observe: repeat answer `{"documentId":"00000000-0000-4000-8000-b00000000007","isPublic":false}` with isError `false`
  - must_observe: both concurrent answers `isPublic: false` with isError `false`
  - must_observe: psql `f|NULL` and document count `19`
  - must_not_observe: isError `true` on any of the 3 calls
  - must_not_observe: a `NOT_FOUND` or `INTERNAL_SERVER_ERROR` code
  - must_not_observe: psql `t|` for document 7
  - must_not_observe: no answer at all (a timeout or an empty body)

</details>

### AC-3 — a re-share mints a new link that serves the page and the same three figure bytes, the withdrawn link stays dead, and a second share keeps that one link

**GIVEN** document 7 private with no token after its seeded link share-e2e-legacy was withdrawn (arranged through unshare_document, so this AC also runs alone)  
**WHEN** the lane calls share_document on document 7, fetches the new token's article and 3 asset routes and the old token's article, then calls share_document again  
**THEN** the first share returns a token matching `^mcp-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$` that differs from `share-e2e-legacy` and equals psql's share_token; /article/<new> returns 200 containing `E2E Document 7 (academic)`; its 3 assets return 200 with sha256 equal to the seeded constants; /article/share-e2e-legacy still returns 404; and the second share returns the same token

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts` |
| Test function | `PLAT14-001 AC-3` |
| Tier | `integration` |
| Verification service | real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql
- **negative control** — would fail if:
  - share_document restores the seeded token (a token-preserving re-share), so /article/share-e2e-legacy answers 200 again
  - the asset route is hardcoded to the seeded token, so the new token's figures 404
  - a stub returns a static token that psql does not hold
  - the second share mints another token (the idempotent branch removed), so the row's link changes under the operator
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `full_world_19` · actor: api_client
  - step: POST /mcp tools/call unshare_document {documentId:'00000000-0000-4000-8000-b00000000007'} (arrange: ensures the seeded link is withdrawn)
  - step: POST /mcp tools/call share_document {documentId:'00000000-0000-4000-8000-b00000000007'}
  - step: psql `select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000007'`
  - step: GET /article/<new>, its 3 asset routes (sha256 of each body), and /article/share-e2e-legacy
  - step: share_document again
  - must_observe: new token matches `^mcp-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$` and `!==` `share-e2e-legacy`
  - must_observe: psql `t|<the new token>`
  - must_observe: `/article/<new>` `200` containing `E2E Document 7 (academic)`; assets `[200,200,200]` with sha256 `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6`, `2f0e7d034a5d6f1b76c8c300d4c5149d1e1b86494e67a3c7d76b4c1b854c6dfa`, `ae4b4abb62ac2aa7908db935b40fef9ba3d0915cc6f4f9afca66dbfce2f9da47`
  - must_observe: `/article/share-e2e-legacy` `404`
  - must_observe: second share token `===` the first
  - must_not_observe: `/article/share-e2e-legacy` `200`
  - must_not_observe: an asset `404` under the new token
  - must_not_observe: psql share_token `NULL` or `share-e2e-legacy` after the share
  - must_not_observe: an empty shareUrl

</details>

### AC-4 — withdrawing a MINTED link and sharing again issues a third token: no unshare-then-share re-arms a withdrawn link, and nothing dormant remains

**GIVEN** document 7 public at a minted `mcp-<uuid>` token M1 (arranged through unshare_document then share_document when the row does not already hold one, so this AC also runs alone)  
**WHEN** the lane calls unshare_document, then share_document, and fetches /article/M1 and /article/M2  
**THEN** the new token M2 differs from M1 and from `share-e2e-legacy`, /article/M1 returns 404, /article/M2 returns 200, psql counts 0 rows where not is_public and share_token is not null, and exactly 1 row holds any of `share-e2e-legacy`, M1, M2

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts` |
| Test function | `PLAT14-001 AC-4` |
| Tier | `integration` |
| Verification service | real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql
- **negative control** — would fail if:
  - unshare omits `share_token = null` (executor.ts:1997), so the private row keeps M1 and the reuse branch (executor.ts:1954-1958) hands M1 back: M2 `===` M1 and /article/M1 answers 200 (the mutant RED)
  - share_document COALESCEs a leftover token instead of minting, so a withdrawn minted link returns
  - a stub reports a fresh token that psql does not hold
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `full_world_19` · actor: api_client
  - step: arrange: if psql shows no `mcp-` token on document 7, unshare_document then share_document; record M1 from psql
  - step: POST /mcp tools/call unshare_document {documentId:'00000000-0000-4000-8000-b00000000007'}
  - step: POST /mcp tools/call share_document {documentId:'00000000-0000-4000-8000-b00000000007'}; record M2
  - step: GET /article/<M1> and /article/<M2>
  - step: psql `select count(*) from documents where not coalesce(is_public,false) and share_token is not null` and `select count(*) from documents where share_token in ('share-e2e-legacy','<M1>','<M2>')`
  - must_observe: M2 `!==` M1 and M2 `!==` `share-e2e-legacy`
  - must_observe: `/article/<M1>` `404` and `/article/<M2>` `200`
  - must_observe: psql private rows holding a token `0`
  - must_observe: psql rows holding any of the three lane tokens `1` (document 7 at M2)
  - must_not_observe: M2 `===` M1
  - must_not_observe: `/article/<M1>` `200`
  - must_not_observe: a private row still holding M1 (private-with-token count `1`)
  - must_not_observe: no token on document 7 after the second share (`NULL`)

</details>

### AC-5 — an unshare or a share of a document that does not exist is a named NOT_FOUND and changes nothing

**GIVEN** full_world_19 and unknown_document (no row for `00000000-0000-4000-8000-0000000000ff`)  
**WHEN** the lane calls unshare_document and share_document with documentId `00000000-0000-4000-8000-0000000000ff`  
**THEN** both answers carry isError true with code NOT_FOUND, neither carries isPublic or shareUrl, and psql still counts 19 documents and 0 rows for that id

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts` |
| Test function | `PLAT14-001 AC-5` |
| Tier | `integration` |
| Verification service | real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-5"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql
- **negative control** — would fail if:
  - unshare_document answers `{isPublic:false}` for a missing row (a fake success the operator would read as a revocation)
  - the NOT_FOUND check (executor.ts:1990-1992) is removed and the UPDATE silently touches no row
  - a stub answers success without reading Postgres
- **evidence**: api_response (capture required: True)
- **case 1** — start `unknown_document` · actor: api_client
  - step: POST /mcp tools/call unshare_document {documentId:'00000000-0000-4000-8000-0000000000ff'}
  - step: POST /mcp tools/call share_document {documentId:'00000000-0000-4000-8000-0000000000ff'}
  - step: psql `select count(*) from documents` and `select count(*) from documents where id='00000000-0000-4000-8000-0000000000ff'`
  - must_observe: unshare isError `true` with code `NOT_FOUND`
  - must_observe: share isError `true` with code `NOT_FOUND`
  - must_observe: psql document count `19`; rows for the unknown id `0`
  - must_not_observe: `isPublic: false` in the unshare answer
  - must_not_observe: a `shareUrl` in the share answer
  - must_not_observe: a new row (document count `20`)
  - must_not_observe: an empty error text

</details>

### AC-6 — the lane never writes outside its own database and never runs ungated

**GIVEN** the gate's database holocron_test_s14_gate on the same cluster, and an environment without PLATFORM_IT  
**WHEN** the lane spawns itself (a) with PLATFORM_IT=1 and DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_gate selecting `PLAT14-001 AC-1`, and (b) with PLATFORM_IT removed over the whole file  
**THEN** run (a) exits non-zero with `PLAT14-001 lane refuses database 'holocron_test_s14_gate'` before any connection that can write and before any seed subprocess, and run (b) exits non-zero with 6 failed tests, each carrying `PLAT14-001 permanent-revocation refuses to run without PLATFORM_IT=1 (never in CI)`, 0 passed and 0 skipped

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts` |
| Test function | `PLAT14-001 AC-6` |
| Tier | `integration` |
| Verification service | real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-6"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql
- **negative control** — would fail if:
  - the database check is removed, so run (a) re-seeds (`--reset`) the held gate world
  - the gate is an it.skip, so run (b) reports skipped tests instead of failures
  - the refusal is swallowed (empty output) and the child exits 0
- **evidence**: stdout (capture required: True)
- **case 1** — start `wrong_target` · actor: api_client
  - step: spawn `./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-1"` with PLATFORM_IT=1 and DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_gate
  - step: spawn `./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts` with PLATFORM_IT removed
  - step: read the lane source for skip and todo calls
  - must_observe: run (a) exit `!== 0` and output contains `PLAT14-001 lane refuses database 'holocron_test_s14_gate'`
  - must_observe: run (b) `6 failed` and the PLATFORM_IT refusal printed `6` times
  - must_observe: the lane source holds `0` occurrences of `it.skip`, `test.skip` and `.todo`
  - must_not_observe: run (a) printing a seed report (`"documents"`)
  - must_not_observe: `skipped` in run (b)
  - must_not_observe: exit `0` from either child
  - must_not_observe: an empty child output

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | unshare_document returns exactly the keys documentId and isPublic when document 7 is public at share-e2e-legacy. | AC-1 | happy_path | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-1"` |
| TC-2 | GET /article/share-e2e-legacy returns 404 on the first request after the unshare returns. | AC-1 | happy_path | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-1"` |
| TC-3 | Each of the 3 asset routes under share-e2e-legacy returns 404 after the unshare. | AC-1 | happy_path | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-1"` |
| TC-4 | A repeat unshare_document on private document 7 returns isPublic false with isError false. | AC-2 | edge_case | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-2"` |
| TC-5 | Two concurrent unshare_document calls on document 7 both return isPublic false with isError false. | AC-2 | edge_case | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-2"` |
| TC-6 | share_document on private document 7 returns an mcp-<uuid v4> token different from share-e2e-legacy. | AC-3 | happy_path | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-3"` |
| TC-7 | The 3 asset routes under the re-shared token return bytes whose sha256 equal the seeded constants. | AC-3 | happy_path | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-3"` |
| TC-8 | A second share_document on public document 7 returns the token the first share returned. | AC-3 | edge_case | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-3"` |
| TC-9 | The minted token M1 answers 404 on /article after it is withdrawn and document 7 is shared again. | AC-4 | edge_case | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-4"` |
| TC-10 | The token issued after withdrawing M1 differs from M1 and from share-e2e-legacy. | AC-4 | edge_case | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-4"` |
| TC-11 | Postgres counts 0 private rows holding a share token after the lane's writes. | AC-4 | edge_case | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-4"` |
| TC-12 | unshare_document on 00000000-0000-4000-8000-0000000000ff returns isError true with code NOT_FOUND. | AC-5 | error | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-5"` |
| TC-13 | The documents row count stays 19 after the refused calls. | AC-5 | error | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-5"` |
| TC-14 | The lane exits non-zero with the named database refusal when DATABASE_URL names holocron_test_s14_gate. | AC-6 | error | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-6"` |
| TC-15 | Every lane test fails with the PLATFORM_IT refusal when PLATFORM_IT is unset. | AC-6 | error | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t "PLAT14-001 AC-6"` |

## READING LIST (canonical pattern first)

- `packages/platform/src/mcp/executor.ts` :1936-1999 — share_document (reuse branch 1955-1966, mint 1958) and unshare_document (NOT_FOUND 1990-1992, idempotent branch 1993-1995, token-nulling UPDATE 1996-1999): the behaviour this lane pins and never changes
- `packages/platform/src/http/article.ts` :30-72 — selectPublicArticle / selectPublicArticleAsset: both authorize on share_token AND is_public
- `packages/platform/tests/integration/sprint-11/document-asset-route.test.ts` :1-126, 156-300, 380-400 — the house lane to copy: header, lane-database refusal, ensureLaneDatabase, freePort + spawnApp (createHonoApp in a bun -e Bun.serve child with lane keys and a lane blob root), the seed subprocess, document 7's asset ids and sha256 constants (60-66)
- `packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts` :1-120 — the PLATFORM_IT refusal-not-skip gate, the CI closed gate and the lane-database refusal
- `packages/platform/src/http/middleware/scoped-key.ts` :80-110 — isScopeAllowedForPath: the web scope is admitted to /mcp (the BFF's key class)
- `packages/platform/src/mcp/gateway.ts` :52-68 — how a thrown `NOT_FOUND: ...` becomes isError with content text `{code,message}`
- `packages/platform/src/db/seed-e2e.ts` :194-208, 816-829, 1827-1836 — document 7's seeded token and bare-fileObjectId figures; the reset blob cleanup that never deletes the committed PNGs

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts (NEW)
- .tmp/PLAT14-001/ (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/** in any commit: the device's revocation behaviour is fixed by operator decision (2026-09-30); the RED mutant is a one-command sed-and-restore that is never staged (verification gate RED 2 proves the restore)
- packages/platform/src/db/** (no seed or migration change)
- packages/web/** (no BFF, UI or script change)
- packages/platform/tests/integration/sprint-1[0-3]/** and every earlier lane (nothing is superseded)
- the held gate database holocron_test_s14_gate and the shared holocron_nonprod (never opened for writing)

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: device-revocation-proof: unshare_document nulls the token and is a no-op when repeated or concurrent; share_document after any unshare mints a never-used mcp-<uuid>; a withdrawn token 404s for the article and every asset at the origin; figures are served under the new token
- **consume**: seed:e2e --reset full world (seed v19, document 7 with 3 document_assets) on holocron_test_s14_revoke
- **consume**: landed unshare_document / share_document executors (executor.ts:1936-1999) behind the MCP gateway
- **boundary_contract**: unshare_document answers exactly {documentId, isPublic:false}, never a shareToken or shareUrl key; the BFF's fail-closed parseDeviceUnshare (packages/web/server/device/mcp.ts:708) refuses anything else
- **boundary_contract**: after an unshare the row holds share_token NULL, and the origin's /article/:token and /article/:token/assets/:fileObjectId authorize only on share_token AND is_public (packages/platform/src/http/article.ts:43-44, 67-68), so a withdrawn token 404s for the page and every figure
- **boundary_contract**: share_document on a private row always mints a new mcp-<uuid>; on a public row that holds a minted token it returns that token (executor.ts:1955-1966); the reuse branch never sees a withdrawn token because unshare nulls it
- **boundary_contract**: an unknown documentId is isError with code NOT_FOUND through the gateway envelope (gateway.ts:52-68), never a success shape

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/07-uc-share.md (UC-SHARE-03 AC-4, AC-5; operator decision 2026-09-30)
- .spec/prds/web-client/10-technical-requirements/09-capability-chains.md (CAP-BFF-04 boundary contracts)
- .spec/prds/web-client/tasks/sprint-14-revocation-is-one-click-and-a-stated-bound/SPRINT.md (gate steps 2, 5, 6; Deferred: world ruling, latent reuse branch)

**Interaction notes**

- WORLD: beforeAll = assertLaneOpen (PLATFORM_IT, not CI) → assertLaneDatabase (exact URL postgres://127.0.0.1:55414/holocron_test_s14_revoke, else throw the named refusal) → port 55414 open, else fail naming gate step 2 → ensureLaneDatabase → seed subprocess (env HOLO_BLOB_ROOT=/tmp/holocron-s14-revoke-blobs, HOLO_DANGEROUS_ALLOW_PROD_DB=1) → expect ok/19/6 → spawnApp with four random per-run keys and the same blob root.
- TOOL CALL: one helper `tool(name, args)` → fetch POST `${base}/mcp`, headers `authorization: Bearer ${KEYS.web}`, `content-type: application/json`, `accept: application/json, text/event-stream`, body `{jsonrpc:'2.0', id, method:'tools/call', params:{name, arguments}}`; decode the SSE `data:` line or the JSON body into `{isError, structured, code}` (code parsed from content[0].text JSON).
- STATE-TOLERANT ARRANGE so every `-t "PLAT14-001 AC-N"` run passes alone: ensurePrivate() = unshare_document accepting either answer; ensureMinted() = if psql's token is not `^mcp-` then ensurePrivate() + share_document. Never assume the previous AC ran.
- ASSETS: GET `${base}/article/${token}/assets/${id}` for the three sprint-11 ids; compare sha256 of the body to the constants. PAGE: GET `${base}/article/${token}` (text/html): a 200 contains `E2E Document 7 (academic)`; a 404 is the withdrawn page.
- EVIDENCE: a module-level record with gate step 6's keys in order, filled by AC-1..AC-4; afterAll writes the one line only when all six ACs passed in this invocation; each AC also writes .tmp/PLAT14-001/green/AC-N.json (ids, statuses, booleans and token SHAPES; minted tokens are recorded only as `mcp-uuid`).
- AC-6 spawns vitest children with the exact selectors in its steps; child (a) must fail inside beforeAll's database check, before ensureLaneDatabase or the seed subprocess can run.

**Pattern:** Real-service regression pin over an unchanged executor: a lane that drives the same /mcp wire the BFF drives and the same public routes a stranger hits, with a SELECT-only psql oracle and state-tolerant arranges.

**Pattern source:** `packages/platform/tests/integration/sprint-11/document-asset-route.test.ts:242-300 (spawnApp) and :380-400 (seed subprocess)`

**Anti-pattern:** Calling executePostgresMcpTool in-process (skips the gateway and the scoped-key gate). Writing is_public or share_token with SQL to arrange a state. Asserting only the tool's answer without psql parity or a real GET. Pointing the lane at holocron_test_s14_gate or at any document-200 lane's world. Chaining ACs so AC-3 only passes after AC-1 ran. Widening an assertion (e.g. accepting 200 or 404) to get green. Staging or committing the RED mutant.

## AGENT INSTRUCTIONS (TDD Flow)

Write the lane FIRST. Capture RED 1 (the absence) before the file exists. Capture RED 2 by running the finished lane against a one-line mutant of the unshare UPDATE and restoring the file in the SAME command (verification gate RED 2: sed, run, `git checkout -- packages/platform/src/mcp/executor.ts`, `git diff --exit-code -- packages/platform/src`). Save both logs under `.tmp/PLAT14-001/cycle-1/red/`. The mutant is never staged or committed. Then run the lane GREEN against the unchanged tree. The cluster must be up (gate step 2); if port 55414 is closed the lane fails in beforeAll naming gate step 2 and never skips. Run it before the gate stack is held (gate step 5) or at any time after: it never touches holocron_test_s14_gate. Commit the lane, and the evidence with `git add -f .tmp/PLAT14-001` (the directory is gitignored; PLAT13-002 precedent).

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED 1 (the lane does not exist) | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts` | before the file exists: `No test files found, exiting with code 1`, exit 1 (gate step 5's TODAY); output saved to .tmp/PLAT14-001/cycle-1/red/absent.log |
| RED 2 (the lane catches the breakage it guards) | `sed -i '' 's/SET is_public = false, share_token = null/SET is_public = false/' packages/platform/src/mcp/executor.ts && (env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts; echo "lane exit $?"); git checkout -- packages/platform/src/mcp/executor.ts && git diff --exit-code -- packages/platform/src` | `lane exit 1`: AC-1 fails on psql `f\|share-e2e-legacy` and AC-4 fails on M2 `===` M1 with /article/M1 200; then the restore leaves `git diff --exit-code -- packages/platform/src` at exit 0. Output saved to .tmp/PLAT14-001/cycle-1/red/mutant-unshare-keeps-token.log. The mutant is never staged. |
| GREEN (gate step 5) | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts` | exit 0 and `Test Files  1 passed (1)` |
| evidence (gate step 6) | `jq -c . .tmp/PLAT14-001/permanent-revocation.json` | exactly the one line in SPECIFICATION's success state |
| device untouched | `git diff --name-only main... -- packages/platform/src` | no output |
| CI closed gate | `env CI=true PLATFORM_IT=1 ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts` | exit 0 with exactly `1 passed` and no database connection |
| lint + typecheck + boundaries (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts && pnpm typecheck && pnpm fallow:boundaries` | exit 0 |
| scope | `git diff --name-only main...` | a subset of WRITE-ALLOWED (evidence force-added under .tmp/PLAT14-001/) |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The platform device's MCP executor, its public article routes and its seeded e2e world are the mastra suite's surface (PLAT11-002, PLAT12-001, PLAT13-001 precedent). The lane drives the real createHonoApp over loopback HTTP against real Postgres, exactly as the sprint-11 document-asset lane does. INFRA supporting task: no locked flow replays a device-boundary AC, so every AC is task-local (flow_ref null); the lane has TC-N criteria and real behaviour, so tdd_mode is red_first, with the RED sealed by a transient, reverted mutant (see AGENT INSTRUCTIONS).

## EVIDENCE GATES

- RED 1 and RED 2 logs under `.tmp/PLAT14-001/cycle-1/red/`; GREEN log and per-AC JSON under `.tmp/PLAT14-001/green/`
- `.tmp/PLAT14-001/permanent-revocation.json` equal byte-for-byte to gate step 6's expected line
- No stub, no mock, no skipped test, no SQL write to documents, and no packages/platform/src change anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against the real Hono app over loopback HTTP, real Postgres and the real seed CLI; no executePostgresMcpTool import in the lane
- RED 2 genuinely fails the stated way (AC-1 on `f|share-e2e-legacy`, AC-4 on M2 `===` M1): the reviewer re-runs the same sed-run-restore command and confirms `git diff --exit-code -- packages/platform/src` afterwards
- Each AC passes alone under its `-t` selector (state-tolerant arranges), and the full file passes in declaration order
- The lane refuses holocron_test_s14_gate before the seed subprocess (AC-6 child (a) output shows no seed report)
- Scope held: `git diff --name-only main...` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: none
- Blocks: none

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/RED-FIRST-TEST-GATE.md

## NOTES

PROOF ONLY: no product code. The operator's 2026-09-30 decision keeps the device as is; this lane is the regression pin for it at the layer that implements it. || WORLD (ruling D, seed owner mastra-planner): this is the ONLY sprint-14 lane that revokes a seeded token, and only on its own database holocron_test_s14_revoke, re-seeded with --reset on every run. It never touches holocron_test_s14_gate, where every browser/BFF lane writes only document 200. The lane-private HOLO_BLOB_ROOT (/tmp/holocron-s14-revoke-blobs) keeps its blobs apart from the held gate world, so it may run while the gate stack is held. || AC-5 FIGURE CLAUSE: document 200 has no figures, so the flows (E2E14-002/003) assert status and heading only; AC-3 here carries UC-SHARE-03 AC-5's figures (all 3 of document 7's figures, same bytes, under the new token). Document 12's five figures cannot be used: two are absolute URLs bound to share-e2e-figures (seed-e2e.ts:795-803). || RED WITHOUT WORKTREE LIFECYCLE: subagents may not add or remove git worktrees (subagent-git-guard), so the mutant RED is a sed-run-restore inside the task's own worktree, proved clean by `git diff --exit-code -- packages/platform/src` in the same command. || LATENT, NOT FIXED: share_document's reuse branch (executor.ts:1954-1958) does not check is_public; a private row holding an mcp token would be re-armed. No writer produces one (production measured 0 on 2026-09-30); AC-4's `private_rows_with_token: 0` and gate step 42 pin the invariant that keeps it unreachable. || TYPING: INFRA, all ACs task-local (flow_ref null), exactly one primary (AC-4, the load-bearing permanent-revocation assertion); tdd_mode red_first because the task has TC-N criteria and real behaviour. || EVIDENCE: .tmp/PLAT14-001/ is in WRITE-ALLOWED and gitignored; force-add it. || human_test_hook: withdrawn-link-stays-dead-after-reshare

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version":"1","task_id":"PLAT14-001","tdd_mode":"red_first","verification_policy":{"requires_tests":true,"requires_red_evidence":true,"requires_seeded_evidence":true},"fixtures":{"s14_private_pg":{"description":"This gate's private Postgres 18 cluster on 127.0.0.1:55414 (/tmp/holocron-s14-pg), started by gate step 2. The lane creates its own database holocron_test_s14_revoke on it through the /postgres admin URL when absent. The name is not holocron_nonprod, so the MCP tools and the article routes need HOLO_DANGEROUS_ALLOW_PROD_DB=1 (connection.ts:123-141).","seed_method":"cli","records":["gate step 2 prints `holocron_test_s14_gate:55414`","`select current_database() || ':' || current_setting('port')` on the lane URL prints `holocron_test_s14_revoke:55414`"]},"full_world_19":{"description":"The lane database after beforeAll ran the REAL seed CLI as a subprocess: `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` with HOLO_BLOB_ROOT=/tmp/holocron-s14-revoke-blobs and HOLO_DANGEROUS_ALLOW_PROD_DB=1 (no --search-corpus, no fleet). The lane writes no INSERT or UPDATE; every share change goes through share_document / unshare_document.","seed_method":"cli","records":["seed report `ok: true`, documents `19`, document_assets `6`","document 7 `00000000-0000-4000-8000-b00000000007` titled `E2E Document 7 (academic)` reads `t|share-e2e-legacy` (seed-e2e.ts:200, 820-829)","document 7's 3 document_assets are `00000000-0000-77cf-a990-297acca9f8ce`, `00000000-0000-78ef-ac20-a38380222349`, `00000000-0000-737e-9d49-1dffb4c2ef28` with sha256 `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6`, `2f0e7d034a5d6f1b76c8c300d4c5149d1e1b86494e67a3c7d76b4c1b854c6dfa`, `ae4b4abb62ac2aa7908db935b40fef9ba3d0915cc6f4f9afca66dbfce2f9da47` (the sprint-11 lane's CHART/FIGA/FIGB constants, document-asset-route.test.ts:60-66)","`select count(*) from documents where not coalesce(is_public,false) and share_token is not null` prints `0`"]},"unknown_document":{"description":"full_world_19 holds no documents row for `00000000-0000-4000-8000-0000000000ff` (the sprint-11 lane's UNKNOWN_DOC constant).","seed_method":"cli","records":["`select count(*) from documents where id='00000000-0000-4000-8000-0000000000ff'` prints `0`","`select count(*) from documents` prints `19`"]},"wrong_target":{"description":"Two child invocations of this lane: one with PLATFORM_IT=1 and DATABASE_URL naming the held gate database holocron_test_s14_gate (created by gate step 2, seeded by gate step 7), one with PLATFORM_IT removed. Neither may reach a write.","seed_method":"cli","records":["child (a) env: `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_gate`","child (b) env: PLATFORM_IT absent, DATABASE_URL naming holocron_test_s14_revoke"]}},"requirements":[{"id":"AC-1","type":"acceptance_criterion","primary":false,"description":"GIVEN full_world_19, with document 7 (`00000000-0000-4000-8000-b00000000007`) public at `share-e2e-legacy` and its article and 3 asset routes answering 200 WHEN the lane calls unshare_document {documentId: '00000000-0000-4000-8000-b00000000007'} through POST /mcp under the lane web key THEN the answer's structuredContent keys are exactly [documentId, isPublic] with isPublic false and isError false, psql reads document 7 as `f|NULL`, and the very next GET /article/share-e2e-legacy and GETs of its 3 asset routes each return 404","flow_ref":null,"test_file":"packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts","test_function":"PLAT14-001 AC-1","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-1\"","test_tier":"integration","verification_service":"real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql","unit_test_justified":null,"surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"integration","verification_service":"real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql","topology":"single-node","negative_control":{"would_fail_if":["unshare_document is a no-op (the UPDATE removed), so /article/share-e2e-legacy keeps answering 200","the UPDATE omits `share_token = null` (executor.ts:1997), so psql reads `f|share-e2e-legacy` (the mutant RED)","the asset route stops checking is_public (article.ts:67-68), so a withdrawn token still serves its 3 figures","the answer is a stub `{isPublic:false}` while Postgres stays `t|share-e2e-legacy`"]},"evidence":{"artifact_type":"file_artifact","required_capture":true},"cases":[{"start_ref":"full_world_19","action":{"actor":"api_client","steps":["GET /article/share-e2e-legacy and its 3 asset routes (the pre-state; each must answer 200)","POST /mcp tools/call unshare_document {documentId:'00000000-0000-4000-8000-b00000000007'} with `Authorization: Bearer <lane web key>`","psql `select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000007'`","GET /article/share-e2e-legacy and the same 3 asset routes again, immediately"]},"end_state":{"must_observe":["pre-state: article `200` and assets `[200,200,200]`","structuredContent keys `[\"documentId\",\"isPublic\"]` with `isPublic: false` and isError `false`","psql `f|NULL`","article `404` and assets `[404,404,404]` on the first requests after the unshare returns"],"must_not_observe":["psql `t|share-e2e-legacy` or `f|share-e2e-legacy`","a `shareToken` or `shareUrl` key in the answer","any `200` from the article or an asset route after the unshare","an empty answer with no structuredContent"]}}]},"maps_to_ac":null},{"id":"AC-2","type":"acceptance_criterion","primary":false,"description":"GIVEN document 7 private with no token (the lane first calls unshare_document itself, so this AC also runs alone) WHEN the lane calls unshare_document once more, then issues two unshare_document calls together with Promise.all THEN all three answers are exactly {documentId: '00000000-0000-4000-8000-b00000000007', isPublic: false} with isError false, psql still reads `f|NULL`, and the documents table still counts 19 rows","flow_ref":null,"test_file":"packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts","test_function":"PLAT14-001 AC-2","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-2\"","test_tier":"integration","verification_service":"real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql","unit_test_justified":null,"surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"integration","verification_service":"real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql","topology":"single-node","negative_control":{"would_fail_if":["an already-private row returns an error (`isError: true`), so the repeat and the concurrent pair fail","the idempotent branch (executor.ts:1993-1995) is removed and a second UPDATE races into a NOT_FOUND","a stub answers without reaching Postgres, so psql parity is absent"]},"evidence":{"artifact_type":"api_response","required_capture":true},"cases":[{"start_ref":"full_world_19","action":{"actor":"api_client","steps":["POST /mcp tools/call unshare_document {documentId:'00000000-0000-4000-8000-b00000000007'} (arrange: ensures private)","the same call again (the repeat)","two of the same call issued together with Promise.all (the concurrent pair)","psql `select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000007'` and `select count(*) from documents`"]},"end_state":{"must_observe":["repeat answer `{\"documentId\":\"00000000-0000-4000-8000-b00000000007\",\"isPublic\":false}` with isError `false`","both concurrent answers `isPublic: false` with isError `false`","psql `f|NULL` and document count `19`"],"must_not_observe":["isError `true` on any of the 3 calls","a `NOT_FOUND` or `INTERNAL_SERVER_ERROR` code","psql `t|` for document 7","no answer at all (a timeout or an empty body)"]}}]},"maps_to_ac":null},{"id":"AC-3","type":"acceptance_criterion","primary":false,"description":"GIVEN document 7 private with no token after its seeded link share-e2e-legacy was withdrawn (arranged through unshare_document, so this AC also runs alone) WHEN the lane calls share_document on document 7, fetches the new token's article and 3 asset routes and the old token's article, then calls share_document again THEN the first share returns a token matching `^mcp-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$` that differs from `share-e2e-legacy` and equals psql's share_token; /article/<new> returns 200 containing `E2E Document 7 (academic)`; its 3 assets return 200 with sha256 equal to the seeded constants; /article/share-e2e-legacy still returns 404; and the second share returns the same token","flow_ref":null,"test_file":"packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts","test_function":"PLAT14-001 AC-3","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-3\"","test_tier":"integration","verification_service":"real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql","unit_test_justified":null,"surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"integration","verification_service":"real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql","topology":"single-node","negative_control":{"would_fail_if":["share_document restores the seeded token (a token-preserving re-share), so /article/share-e2e-legacy answers 200 again","the asset route is hardcoded to the seeded token, so the new token's figures 404","a stub returns a static token that psql does not hold","the second share mints another token (the idempotent branch removed), so the row's link changes under the operator"]},"evidence":{"artifact_type":"file_artifact","required_capture":true},"cases":[{"start_ref":"full_world_19","action":{"actor":"api_client","steps":["POST /mcp tools/call unshare_document {documentId:'00000000-0000-4000-8000-b00000000007'} (arrange: ensures the seeded link is withdrawn)","POST /mcp tools/call share_document {documentId:'00000000-0000-4000-8000-b00000000007'}","psql `select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000007'`","GET /article/<new>, its 3 asset routes (sha256 of each body), and /article/share-e2e-legacy","share_document again"]},"end_state":{"must_observe":["new token matches `^mcp-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$` and `!==` `share-e2e-legacy`","psql `t|<the new token>`","`/article/<new>` `200` containing `E2E Document 7 (academic)`; assets `[200,200,200]` with sha256 `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6`, `2f0e7d034a5d6f1b76c8c300d4c5149d1e1b86494e67a3c7d76b4c1b854c6dfa`, `ae4b4abb62ac2aa7908db935b40fef9ba3d0915cc6f4f9afca66dbfce2f9da47`","`/article/share-e2e-legacy` `404`","second share token `===` the first"],"must_not_observe":["`/article/share-e2e-legacy` `200`","an asset `404` under the new token","psql share_token `NULL` or `share-e2e-legacy` after the share","an empty shareUrl"]}}]},"maps_to_ac":null},{"id":"AC-4","type":"acceptance_criterion","primary":true,"description":"GIVEN document 7 public at a minted `mcp-<uuid>` token M1 (arranged through unshare_document then share_document when the row does not already hold one, so this AC also runs alone) WHEN the lane calls unshare_document, then share_document, and fetches /article/M1 and /article/M2 THEN the new token M2 differs from M1 and from `share-e2e-legacy`, /article/M1 returns 404, /article/M2 returns 200, psql counts 0 rows where not is_public and share_token is not null, and exactly 1 row holds any of `share-e2e-legacy`, M1, M2","flow_ref":null,"test_file":"packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts","test_function":"PLAT14-001 AC-4","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-4\"","test_tier":"integration","verification_service":"real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql","unit_test_justified":null,"surface_policy":null,"scenario":{"primary":true,"tier":"visible","test_tier":"integration","verification_service":"real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql","topology":"single-node","negative_control":{"would_fail_if":["unshare omits `share_token = null` (executor.ts:1997), so the private row keeps M1 and the reuse branch (executor.ts:1954-1958) hands M1 back: M2 `===` M1 and /article/M1 answers 200 (the mutant RED)","share_document COALESCEs a leftover token instead of minting, so a withdrawn minted link returns","a stub reports a fresh token that psql does not hold"]},"evidence":{"artifact_type":"file_artifact","required_capture":true},"cases":[{"start_ref":"full_world_19","action":{"actor":"api_client","steps":["arrange: if psql shows no `mcp-` token on document 7, unshare_document then share_document; record M1 from psql","POST /mcp tools/call unshare_document {documentId:'00000000-0000-4000-8000-b00000000007'}","POST /mcp tools/call share_document {documentId:'00000000-0000-4000-8000-b00000000007'}; record M2","GET /article/<M1> and /article/<M2>","psql `select count(*) from documents where not coalesce(is_public,false) and share_token is not null` and `select count(*) from documents where share_token in ('share-e2e-legacy','<M1>','<M2>')`"]},"end_state":{"must_observe":["M2 `!==` M1 and M2 `!==` `share-e2e-legacy`","`/article/<M1>` `404` and `/article/<M2>` `200`","psql private rows holding a token `0`","psql rows holding any of the three lane tokens `1` (document 7 at M2)"],"must_not_observe":["M2 `===` M1","`/article/<M1>` `200`","a private row still holding M1 (private-with-token count `1`)","no token on document 7 after the second share (`NULL`)"]}}]},"maps_to_ac":null},{"id":"AC-5","type":"acceptance_criterion","primary":false,"description":"GIVEN full_world_19 and unknown_document (no row for `00000000-0000-4000-8000-0000000000ff`) WHEN the lane calls unshare_document and share_document with documentId `00000000-0000-4000-8000-0000000000ff` THEN both answers carry isError true with code NOT_FOUND, neither carries isPublic or shareUrl, and psql still counts 19 documents and 0 rows for that id","flow_ref":null,"test_file":"packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts","test_function":"PLAT14-001 AC-5","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-5\"","test_tier":"integration","verification_service":"real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql","unit_test_justified":null,"surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"integration","verification_service":"real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql","topology":"single-node","negative_control":{"would_fail_if":["unshare_document answers `{isPublic:false}` for a missing row (a fake success the operator would read as a revocation)","the NOT_FOUND check (executor.ts:1990-1992) is removed and the UPDATE silently touches no row","a stub answers success without reading Postgres"]},"evidence":{"artifact_type":"api_response","required_capture":true},"cases":[{"start_ref":"unknown_document","action":{"actor":"api_client","steps":["POST /mcp tools/call unshare_document {documentId:'00000000-0000-4000-8000-0000000000ff'}","POST /mcp tools/call share_document {documentId:'00000000-0000-4000-8000-0000000000ff'}","psql `select count(*) from documents` and `select count(*) from documents where id='00000000-0000-4000-8000-0000000000ff'`"]},"end_state":{"must_observe":["unshare isError `true` with code `NOT_FOUND`","share isError `true` with code `NOT_FOUND`","psql document count `19`; rows for the unknown id `0`"],"must_not_observe":["`isPublic: false` in the unshare answer","a `shareUrl` in the share answer","a new row (document count `20`)","an empty error text"]}}]},"maps_to_ac":null},{"id":"AC-6","type":"acceptance_criterion","primary":false,"description":"GIVEN the gate's database holocron_test_s14_gate on the same cluster, and an environment without PLATFORM_IT WHEN the lane spawns itself (a) with PLATFORM_IT=1 and DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_gate selecting `PLAT14-001 AC-1`, and (b) with PLATFORM_IT removed over the whole file THEN run (a) exits non-zero with `PLAT14-001 lane refuses database 'holocron_test_s14_gate'` before any connection that can write and before any seed subprocess, and run (b) exits non-zero with 6 failed tests, each carrying `PLAT14-001 permanent-revocation refuses to run without PLATFORM_IT=1 (never in CI)`, 0 passed and 0 skipped","flow_ref":null,"test_file":"packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts","test_function":"PLAT14-001 AC-6","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-6\"","test_tier":"integration","verification_service":"real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql","unit_test_justified":null,"surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"integration","verification_service":"real createHonoApp (POST /mcp under a lane web key; public /article routes) in a bun child on real Postgres 18 at 127.0.0.1:55414/holocron_test_s14_revoke, seeded by the real seed CLI; SELECT-only psql","topology":"single-node","negative_control":{"would_fail_if":["the database check is removed, so run (a) re-seeds (`--reset`) the held gate world","the gate is an it.skip, so run (b) reports skipped tests instead of failures","the refusal is swallowed (empty output) and the child exits 0"]},"evidence":{"artifact_type":"stdout","required_capture":true},"cases":[{"start_ref":"wrong_target","action":{"actor":"api_client","steps":["spawn `./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-1\"` with PLATFORM_IT=1 and DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_gate","spawn `./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts` with PLATFORM_IT removed","read the lane source for skip and todo calls"]},"end_state":{"must_observe":["run (a) exit `!== 0` and output contains `PLAT14-001 lane refuses database 'holocron_test_s14_gate'`","run (b) `6 failed` and the PLATFORM_IT refusal printed `6` times","the lane source holds `0` occurrences of `it.skip`, `test.skip` and `.todo`"],"must_not_observe":["run (a) printing a seed report (`\"documents\"`)","`skipped` in run (b)","exit `0` from either child","an empty child output"]}}]},"maps_to_ac":null},{"id":"TC-1","type":"test_criterion","description":"unshare_document returns exactly the keys documentId and isPublic when document 7 is public at share-e2e-legacy.","maps_to_ac":"AC-1","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-1\""},{"id":"TC-2","type":"test_criterion","description":"GET /article/share-e2e-legacy returns 404 on the first request after the unshare returns.","maps_to_ac":"AC-1","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-1\""},{"id":"TC-3","type":"test_criterion","description":"Each of the 3 asset routes under share-e2e-legacy returns 404 after the unshare.","maps_to_ac":"AC-1","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-1\""},{"id":"TC-4","type":"test_criterion","description":"A repeat unshare_document on private document 7 returns isPublic false with isError false.","maps_to_ac":"AC-2","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-2\""},{"id":"TC-5","type":"test_criterion","description":"Two concurrent unshare_document calls on document 7 both return isPublic false with isError false.","maps_to_ac":"AC-2","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-2\""},{"id":"TC-6","type":"test_criterion","description":"share_document on private document 7 returns an mcp-<uuid v4> token different from share-e2e-legacy.","maps_to_ac":"AC-3","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-3\""},{"id":"TC-7","type":"test_criterion","description":"The 3 asset routes under the re-shared token return bytes whose sha256 equal the seeded constants.","maps_to_ac":"AC-3","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-3\""},{"id":"TC-8","type":"test_criterion","description":"A second share_document on public document 7 returns the token the first share returned.","maps_to_ac":"AC-3","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-3\""},{"id":"TC-9","type":"test_criterion","description":"The minted token M1 answers 404 on /article after it is withdrawn and document 7 is shared again.","maps_to_ac":"AC-4","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-4\""},{"id":"TC-10","type":"test_criterion","description":"The token issued after withdrawing M1 differs from M1 and from share-e2e-legacy.","maps_to_ac":"AC-4","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-4\""},{"id":"TC-11","type":"test_criterion","description":"Postgres counts 0 private rows holding a share token after the lane's writes.","maps_to_ac":"AC-4","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-4\""},{"id":"TC-12","type":"test_criterion","description":"unshare_document on 00000000-0000-4000-8000-0000000000ff returns isError true with code NOT_FOUND.","maps_to_ac":"AC-5","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-5\""},{"id":"TC-13","type":"test_criterion","description":"The documents row count stays 19 after the refused calls.","maps_to_ac":"AC-5","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-5\""},{"id":"TC-14","type":"test_criterion","description":"The lane exits non-zero with the named database refusal when DATABASE_URL names holocron_test_s14_gate.","maps_to_ac":"AC-6","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-6\""},{"id":"TC-15","type":"test_criterion","description":"Every lane test fails with the PLATFORM_IT refusal when PLATFORM_IT is unset.","maps_to_ac":"AC-6","verify":"env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55414/holocron_test_s14_revoke ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-14/permanent-revocation.test.ts -t \"PLAT14-001 AC-6\""}]}
-->
