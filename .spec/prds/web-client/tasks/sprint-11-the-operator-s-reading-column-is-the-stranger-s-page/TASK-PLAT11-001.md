# PLAT11-001 — Device get_document returns category, researchType, publishedAt, updatedAt and the device-built shareUrl, never a null isPublic, and keeps not-found a bare null with no output schema advertised

> Sprint: [`sprint-11-the-operator-s-reading-column-is-the-stranger-s-page`](./SPRINT.md) · Sequence: 11 · Wave: A
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: 1e6ca25c9e9015df3a2e8fa4aeb6c687fb6fb624
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-18) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

## BACKGROUND

Extend the get_document case (executor.ts:1672-1695): the second SELECT gains category, research_type AS "researchType", published_at AS "publishedAt" and updated_at AS "updatedAt", and is_public becomes COALESCE(is_public, false) AS "isPublic". The result gains shareUrl from buildPublicShareUrl when isPublic is true and shareToken is non-empty, else null. Nothing else moves: the observed-plane read, the legacy documents_<suffix> resolution and both `return null` paths stay byte-identical, and the output schema, registry and gateway are not touched. LANE get-document-reading-fields.test.ts over REAL HTTP (in-process transports keep Date objects): create holocron_test_s11_getdoc on the private cluster, seed it with the real seed CLI, serve createHonoApp through Bun.serve({ port: 0 }) and drive it with the MCP SDK client under the web key. AC-1 (guard): tools/list shows get_document with NO outputSchema key. AC-2 (RED today): for documents 12 and 18 the new fields and shareToken/isPublic equal psql, content is byte-equal, shareUrl is https://docs.holocrnlib.com/d/<token>, the ten existing keys remain; document 18 reads category research, researchType null, publishedAt 2026-03-12T12:00:00.000Z. AC-3 (guard): an absent uuid and 'not-a-document-id' return content exactly [{type:'text',text:'null'}], no structuredContent, isError falsy, without the primed client throwing. AC-4: after the real unshare_document, document 7 returns its body with isPublic false and shareUrl null. AC-5 (RED): a row inserted in the lane's own database with is_public NULL reads isPublic false. AC-6 (guard): the cutover soak fence still accepts the answer (soak-fence.ts:2180, :2467, :2648). Re-run sprint33-mcp-01-get-document-data-plane.test.ts unmodified and pnpm test:lanes. Proof: gate steps 7, 8, 9, 16 and 57.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Drive every leg over real HTTP: createHonoApp served by Bun.serve in a spawned bun child (sprint33-mcp-01-get-document-data-plane.test.ts:120-175) and called through the MCP SDK Client under the lane web key. Never InMemoryTransport (it keeps Date objects) and never executePostgresMcpTool directly.
- NEVER: Never edit getDocumentOutputSchema, the registry or the gateway: a z.object output schema makes the SDK reject every not-found (server/mcp.js:200, client/index.js:493-494).
- NEVER: Never write to any database except holocron_test_s11_getdoc on a private Postgres 18 cluster: the lane refuses any other DATABASE_URL name before it writes (never the gate's holocron_nonprod, never the shared 5432 cluster).
- STRICTLY: Only the get_document case changes: the observed-plane read, the legacy documents_<suffix> resolution and both `return null` paths stay byte-identical.

## SPECIFICATION

**Objective:** Give the reading column's provenance band and the future share control their data from the one device read: get_document gains category, researchType, publishedAt, updatedAt and a device-built shareUrl, reports isPublic as a boolean, and keeps the exact not-found shape and the un-advertised output schema that five MCP consumers rely on.

**Success state:** Over real HTTP, tools/list still shows get_document with no output schema; documents 12 and 18 return the five new fields equal to Postgres with content byte-equal and the ten old keys intact; an absent or malformed id is a bare null that a tools/list-primed client accepts; an unshared document reads in full with shareUrl null; a NULL is_public row reads false; the soak fence's own verdict is ok. Gate steps 7, 8 and 9 print their expected lines.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **getdoc_default_world** (cli): holocron_test_s11_getdoc, created by the lane on the private Postgres 18 cluster named by DATABASE_URL when missing (the LIB10-001 ensureLaneDatabase pattern), migrated with applyMigrations, then seeded by the real seed CLI `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` with DATABASE_URL_OWNER=DATABASE_URL and a lane-private HOLO_BLOB_ROOT. A spawned bun child serves createHonoApp({keys: {rn, mcp, control, web}}) with lane keys (web `plat11-001-lane-web-key`, mcp `plat11-001-lane-mcp-key`), HOLO_SECRETS_PATH pointing at a lane secrets file with `HOLO_DATA_PLANE: postgres`, and HOLO_DANGEROUS_ALLOW_PROD_DB=1.
  - seed report `ok: true`, `documents: 19`, `document_assets: 6`
  - document 12 `00000000-0000-4000-8000-b0000000000c`: title `Edge Inference Cost Curves`, category `ai-roi`, research_type NULL, published_at NULL, is_public true, share_token `share-e2e-figures`
  - document 18 `00000000-0000-4000-8000-b00000000012`: title `Edge Inference Cost Curves`, category `research`, research_type NULL, published_at `2026-03-12T12:00:00.000Z`, date `2026-03-12`, is_public true, share_token `share-e2e-long`
  - document 7 `00000000-0000-4000-8000-b00000000007`: `E2E Document 7 (academic)`, category `academic`, share_token `share-e2e-legacy`, 3 document_assets rows, 3 image nodes in its body
  - `00000000-0000-4000-8000-b000000000ff` exists in no table
- **getdoc_doc7_unshared** (public_api): getdoc_default_world after the lane calls the real unshare_document tool for document 7 over the same HTTP gateway under the lane mcp key.
  - unshare_document answers `{documentId: '00000000-0000-4000-8000-b00000000007', isPublic: false}`
  - psql for document 7 reads `is_public = false` and `share_token IS NULL`; its content and 3 document_assets rows are unchanged
- **getdoc_null_share_row** (migration_fixture): getdoc_default_world plus one row the lane writes with its own INSERT into its own database only (no product writer produces a NULL is_public; the column is nullable, db/schema/documents.ts:47, the LIB10-001 L22 precedent).
  - id `00000000-0000-4000-8000-c11000000001`, title `PLAT11-001 legacy row with no share flag`, content `A legacy body whose share flag was never written.`, status `published`, is_public NULL, share_token `plat11-001-orphan-token`, category `research`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — tools/list still advertises get_document with its input schema and no output schema

**GIVEN** getdoc_default_world served over real HTTP  
**WHEN** an MCP SDK Client connected with the lane web key calls tools/list  
**THEN** get_document is listed with inputSchema {documentId: string, minLength 1, required ['documentId']} and no outputSchema key, while list_documents still advertises its outputSchema

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts` |
| Test function | `PLAT11-001 AC-1 tools/list advertises no output schema for get_document` |
| Tier | `integration` |
| Verification service | real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t "PLAT11-001 AC-1 tools/list advertises no output schema for get_document"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key
- **negative control** — would fail if:
  - getDocumentOutputSchema is replaced by a strict z.object, so gateway.ts:22 advertises it
  - the gateway registration is removed or stubbed, so tools/list is empty or lacks get_document
- **evidence**: api_response (capture required: True)
- **case 1** — start `getdoc_default_world` · actor: api_client
  - step: connect the SDK Client (StreamableHTTPClientTransport to `<origin>/mcp`, `Authorization: Bearer plat11-001-lane-web-key`)
  - step: call `client.listTools()` and write the answer to `.tmp/PLAT11-001/green/tools-list.json`
  - must_observe: the tools/list answer names at least `40` tools, including `get_document` and `list_documents`
  - must_observe: `'outputSchema' in getDocumentTool` is `false`
  - must_observe: `getDocumentTool.inputSchema.required` deep-equals `['documentId']` and `properties.documentId.minLength` is `1`
  - must_observe: `listDocumentsTool.outputSchema.properties.documents` is defined (the listing is the real registry)
  - must_not_observe: an `outputSchema` key on get_document (a declared z.object would make every not-found throw `Output validation error`)
  - must_not_observe: an empty tools/list (`0` tools)

</details>

### AC-2 — The five reading fields equal Postgres for documents 12 and 18, and the ten existing keys remain

**GIVEN** getdoc_default_world and the tools/list-primed SDK Client from AC-1  
**WHEN** the client calls get_document for document 18 and for document 12 and the lane reads the same rows with read-only psql  
**THEN** category, researchType, publishedAt, updatedAt, shareToken and isPublic equal psql, content is byte-equal, shareUrl is https://docs.holocrnlib.com/d/<token>, and all ten pre-change keys are still present

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts` |
| Test function | `PLAT11-001 AC-2 reading fields equal Postgres for documents 12 and 18` |
| Tier | `integration` |
| Verification service | real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t "PLAT11-001 AC-2 reading fields equal Postgres for documents 12 and 18"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key
- **negative control** — would fail if:
  - the get_document SELECT omits the new columns, so the fields are absent
  - a hardcoded or static category or shareUrl, which cannot equal psql on both rows
  - shareUrl built from another row's token or another origin
- **evidence**: db_query (capture required: True)
- **case 1** — start `getdoc_default_world` · actor: api_client
  - step: call get_document `{documentId: '00000000-0000-4000-8000-b00000000012'}` through the primed client
  - step: read `category, research_type, to_json(published_at), to_json(updated_at), is_public, share_token, md5(content)` for the same id with read-only psql
  - must_observe: `structuredContent.category` is `'research'` and `researchType` is `null`
  - must_observe: `publishedAt` is `'2026-03-12T12:00:00.000Z'` and `updatedAt` equals psql `to_json(updated_at)` for the row
  - must_observe: `shareUrl` is `'https://docs.holocrnlib.com/d/share-e2e-long'` and `shareToken` is `'share-e2e-long'`
  - must_observe: md5 of `content` equals psql `md5(content)`
  - must_observe: all ten keys `documentId, title, content, status, isPublic, shareToken, date, createdAt, data_plane, source` are present
  - must_not_observe: a structuredContent carrying `0` of the five new keys (the pre-change start signature)
  - must_not_observe: a shareUrl on any origin other than `https://docs.holocrnlib.com`
- **case 2** — start `getdoc_default_world` · actor: api_client
  - step: call get_document `{documentId: '00000000-0000-4000-8000-b0000000000c'}` through the same client
  - step: read the same columns for document 12 with read-only psql
  - must_observe: `documentId` is `'00000000-0000-4000-8000-b0000000000c'` and `title` is `'Edge Inference Cost Curves'`
  - must_observe: `category` is `'ai-roi'`, `researchType` is `null`, `publishedAt` is `null`
  - must_observe: `shareUrl` is `'https://docs.holocrnlib.com/d/share-e2e-figures'` and `isPublic` is `true`
  - must_not_observe: `category: 'research'` for document 12 (the two rows share a title; an id mix-up shows document 18's values)
  - must_not_observe: `isPublic: null`
  - must_not_observe: an empty `category` string

</details>

### AC-3 — A missing or malformed document stays a bare null that a tools/list-primed client accepts

**GIVEN** getdoc_default_world and the tools/list-primed SDK Client  
**WHEN** the client calls get_document for an absent uuid, for 'not-a-document-id', and, on the same connection, for document 12  
**THEN** both misses resolve without throwing to content exactly [{type:'text',text:'null'}] with no structuredContent and a falsy isError, while document 12 still returns its record

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts` |
| Test function | `PLAT11-001 AC-3 not-found stays a bare null the primed client accepts` |
| Tier | `integration` |
| Verification service | real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t "PLAT11-001 AC-3 not-found stays a bare null the primed client accepts"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key
- **negative control** — would fail if:
  - getDocumentOutputSchema becomes a z.object, so the SDK server or the primed client throws on the null answer
  - the not-found path is changed to return an empty `{}` record or an isError result
  - every call is stubbed to null, which the document 12 control would catch
- **evidence**: api_response (capture required: True)
- **case 1** — start `getdoc_default_world` · actor: api_client
  - step: call get_document `{documentId: '00000000-0000-4000-8000-b000000000ff'}`
  - step: call get_document `{documentId: 'not-a-document-id'}`
  - step: call get_document for document 12 on the same connection
  - must_observe: both misses resolve and `result.content` deep-equals `[{type: 'text', text: 'null'}]`
  - must_observe: `'structuredContent' in result` is `false` and `result.isError` is falsy for both misses
  - must_observe: the document 12 call returns `structuredContent.title` `'Edge Inference Cost Curves'`
  - must_not_observe: a thrown `McpError` containing `Output validation error` or `did not return structured content`
  - must_not_observe: `isError: true` for a miss (a not-found reported as a failure)
  - must_not_observe: a structuredContent object for the absent id (an empty fabricated document)

</details>

### AC-4 — An unshared document is still read in full, with isPublic false and no share URL

**GIVEN** getdoc_doc7_unshared  
**WHEN** the client calls get_document for document 7 after the real unshare_document  
**THEN** the body is returned byte-equal to psql with its 3 image nodes, isPublic false, shareToken null and shareUrl null: the read is never share-gated

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts` |
| Test function | `PLAT11-001 AC-4 an unshared document reads in full with shareUrl null` |
| Tier | `integration` |
| Verification service | real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t "PLAT11-001 AC-4 an unshared document reads in full with shareUrl null"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key
- **negative control** — would fail if:
  - get_document gains an is_public or share_token predicate, so a private document reads as missing
  - shareUrl is computed from a stale or hardcoded token instead of the row's current state
- **evidence**: db_query (capture required: True)
- **case 1** — start `getdoc_doc7_unshared` · actor: api_client
  - step: call unshare_document `{documentId: '00000000-0000-4000-8000-b00000000007'}` under the lane mcp key
  - step: call get_document for document 7 through the primed web-key client
  - step: read `is_public, share_token, md5(content), regexp_count(content, chr(33) || '\[')` for the row with read-only psql
  - must_observe: `title` is `'E2E Document 7 (academic)'` and md5 of `content` equals psql
  - must_observe: the payload content holds `3` image nodes, equal to psql `regexp_count`
  - must_observe: `isPublic` is `false`, `shareToken` is `null`, `shareUrl` is `null`
  - must_not_observe: a bare `null` answer for document 7 (no document returned: the read wrongly share-gated)
  - must_not_observe: `shareUrl: 'https://docs.holocrnlib.com/d/share-e2e-legacy'` after the unshare (a stale public link)

</details>

### AC-5 — A NULL is_public row reads isPublic false and gets no share URL

**GIVEN** getdoc_null_share_row  
**WHEN** the client calls get_document for 00000000-0000-4000-8000-c11000000001  
**THEN** isPublic is the boolean false (COALESCE, the LIB10-001 rule), shareToken passes through as 'plat11-001-orphan-token', and shareUrl is null because the row is not public

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts` |
| Test function | `PLAT11-001 AC-5 a NULL is_public row reads isPublic false` |
| Tier | `integration` |
| Verification service | real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t "PLAT11-001 AC-5 a NULL is_public row reads isPublic false"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key
- **negative control** — would fail if:
  - is_public is selected raw without COALESCE, so the NULL reaches the wire unchanged
  - shareUrl keys on shareToken alone and ignores isPublic
- **evidence**: api_response (capture required: True)
- **case 1** — start `getdoc_null_share_row` · actor: api_client
  - step: call get_document `{documentId: '00000000-0000-4000-8000-c11000000001'}` through the primed client
  - must_observe: `isPublic` is `false` and `typeof isPublic` is `'boolean'`
  - must_observe: `shareToken` is `'plat11-001-orphan-token'`
  - must_observe: `shareUrl` is `null`
  - must_observe: `title` is `'PLAT11-001 legacy row with no share flag'`
  - must_not_observe: `isPublic: null` (the pre-change start signature: no boolean at all)
  - must_not_observe: `shareUrl: 'https://docs.holocrnlib.com/d/plat11-001-orphan-token'` (a share link for a document that is not public)

</details>

### AC-6 — The cutover soak fence still accepts the changed get_document answer

**GIVEN** getdoc_default_world  
**WHEN** the lane feeds the live get_document answer for document 18 to the soak fence's own exported oracle and verdict functions  
**THEN** selectPostgresOracleForTool returns the row and evaluateReadToolSuccess reports ok, schema_valid, postgres_backed and correspondence_matched all true

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts` |
| Test function | `PLAT11-001 AC-6 the soak fence accepts the changed answer` |
| Tier | `integration` |
| Verification service | real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key; soak-fence.ts in-process |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t "PLAT11-001 AC-6 the soak fence accepts the changed answer"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key; soak-fence.ts in-process
- **negative control** — would fail if:
  - the output schema is tightened so NullableRecordSchema no longer parses the payload
  - title or content is rewritten or stubbed, so the oracle correspondence fails
- **evidence**: api_response (capture required: True)
- **case 1** — start `getdoc_default_world` · actor: api_client
  - step: call get_document for document 18 over HTTP and keep `structuredContent` plus the raw `content[0].text`
  - step: call `selectPostgresOracleForTool('get_document', seeds, {databaseUrl})` with `seeds.documentId` document 18
  - step: call `evaluateReadToolSuccess('get_document', {status: 200, isError: false, payload, rawByteLength, raw}, {oracle, seeds, oracleOk: true})`
  - must_observe: the oracle is `{ok: true}` with `oracle.title` `'Edge Inference Cost Curves'`
  - must_observe: the verdict is exactly `{ok: true, schema_valid: true, postgres_backed: true, correspondence_matched: true}`
  - must_not_observe: `schema_valid: false` (the payload no longer parses under NullableRecordSchema)
  - must_not_observe: `correspondence_matched: false`
  - must_not_observe: an oracle of `null` (no row read)

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | tools/list lists get_document with inputSchema.required ['documentId'] and no outputSchema key. | AC-1 | `cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t "PLAT11-001 AC-1 tools/list advertises no output schema for get_document"` |
| TC-2 | Document 18 answers category 'research', researchType null, publishedAt '2026-03-12T12:00:00.000Z' and shareUrl 'https://docs.holocrnlib.com/d/share-e2e-long', each equal to psql. | AC-2 | `cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t "PLAT11-001 AC-2 reading fields equal Postgres for documents 12 and 18"` |
| TC-3 | Documents 12 and 18 each still carry all ten pre-change keys, and content is byte-equal to documents.content. | AC-2 | `cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t "PLAT11-001 AC-2 reading fields equal Postgres for documents 12 and 18"` |
| TC-4 | An absent uuid and 'not-a-document-id' each resolve to content [{type:'text',text:'null'}] with no structuredContent and a falsy isError, without the primed client throwing. | AC-3 | `cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t "PLAT11-001 AC-3 not-found stays a bare null the primed client accepts"` |
| TC-5 | After the real unshare_document, document 7 reads with isPublic false, shareToken null, shareUrl null and its 3 image nodes. | AC-4 | `cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t "PLAT11-001 AC-4 an unshared document reads in full with shareUrl null"` |
| TC-6 | A NULL is_public row reads isPublic false (a boolean), shareToken 'plat11-001-orphan-token' and shareUrl null. | AC-5 | `cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t "PLAT11-001 AC-5 a NULL is_public row reads isPublic false"` |
| TC-7 | evaluateReadToolSuccess reports ok, schema_valid, postgres_backed and correspondence_matched true for the live document 18 answer. | AC-6 | `cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t "PLAT11-001 AC-6 the soak fence accepts the changed answer"` |

## READING LIST (canonical pattern first)

- `.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md` :steps 7-9, 16, 57 — the literal device, lane and byId checks this task must satisfy
- `packages/platform/src/mcp/executor.ts` :16, 1672-1695, 1875-1905 — the get_document case to change; buildPublicShareUrl as share_document already uses it
- `packages/platform/src/mcp/gateway.ts` :12-73 — :22 registers an outputSchema only for a ZodObject; :48-52 text plus structuredContent only for records, so null is text-only
- `packages/platform/src/tools/schemas/documents.ts` :72-76 — getDocumentOutputSchema = NullableRecordSchema (common.ts:101-102); read-only for this task
- `node_modules/@modelcontextprotocol/sdk/dist/cjs/server/mcp.js` :190-210 — why a declared output schema breaks the null answer server-side
- `node_modules/@modelcontextprotocol/sdk/dist/cjs/client/index.js` :485-505, 529-561 — why a tools/list-primed client would reject it client-side
- `packages/platform/tests/integration/sprint33-mcp-01-get-document-data-plane.test.ts` :66-80, 120-175, 260-300, 490-548 — [PRIMARY PATTERN] the postgres-plane secrets file, the bun-child Bun.serve gateway, the SSE-aware mcpCall, and the existing null-shape assertions
- `packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts` :44-52, 123-159, 528-560 — itLive, the refuse-other-database guard, ensureLaneDatabase, and the real seed CLI call
- `packages/platform/src/cutover/soak-fence.ts` :1733-1743, 2157-2190, 2431-2500, 2648-2720 — VerifyToolSeeds, the get_document oracle, correspondence and the verdict AC-6 calls
- `packages/platform/src/db/schema/documents.ts` :36-56 — category, research_type, is_public (nullable), published_at, updated_at column types
- `packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs` :237-330 — a tools/list-primed SDK Client leg (LIB10-003 Leg A)

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/platform/src/mcp/executor.ts (MODIFY — the get_document case only)`
- `packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts (NEW)`
- `.tmp/PLAT11-001/** (NEW — RED/GREEN evidence)`

**WRITE-PROHIBITED:**

- packages/platform/src/tools/schemas/**
- packages/platform/src/tools/registry.ts
- packages/platform/src/mcp/gateway.ts
- any other executor case
- packages/web/**

**SUPERSEDES:** —

## CAPABILITY CHAIN

- touches: CAP-EDGE-01, CAP-BFF-05
- provides:
  - get_document structuredContent + {category, researchType, publishedAt, updatedAt, shareUrl}; isPublic never null
  - packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts: the real-HTTP surface pin (no output schema advertised, bare null accepted by a primed client, soak fence green)
- consumes:
  - buildPublicShareUrl (executor.ts:1885)
  - readDocumentFromObservedPlane (unchanged)
  - the real seed CLI default world (19 documents)

**Boundary contracts:**

- getDocumentOutputSchema stays NullableRecordSchema: a z.object would make the SDK throw on every not-found (sdk server/mcp.js:200) and break every tools/list-primed client
- additive keys only; the ten existing keys keep their names; the only value change is a NULL is_public reading false (COALESCE, the LIB10-001 rule)
- shareUrl = buildPublicShareUrl(shareToken) only when isPublic is true and shareToken is non-empty, else null; the read is never share-gated
- semver MINOR; no separate LIB10-003-style surface-contract task (mcp-planner ruling)
- downstream: LIB11-001 maps only this exact not-found shape (content [{type:'text',text:'null'}], no structuredContent, isError falsy) to NOT_FOUND, so the shape is pinned by AC-3 and must never change
- timestamps reach the wire as ISO strings through the gateway's JSON serialization (the same toISOString articleDocFromRow uses); publishedAt for document 18 is '2026-03-12T12:00:00.000Z'

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md
- .tmp/kb-sprint-tasks-plan/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/promotion.consolidated.json
- .spec/prds/web-client/10-technical-requirements/04-api-design.md
- ~/Projects/brain/docs/mcp-rules/maintenance.md

**Interaction notes:**

- Wave A, no dependencies. LIB11-001 (byId) consumes the new fields and keys NOT_FOUND on AC-3's exact shape; PLAT11-003 deploys this change to the holocron host. The lane runs on the gate's private cluster (127.0.0.1:55411) in its own database, never the held gate database. The gateway child needs HOLO_DANGEROUS_ALLOW_PROD_DB=1 (the runtime guard otherwise demands the name holocron_nonprod, connection.ts:124-140) and a secrets file with `HOLO_DATA_PLANE: postgres`, or get_document answers RETIRED_DATA_PLANE. Use the mcp key for unshare_document and the web key for every read. Reviewer regression, outside this task's own gates: sprint33-mcp-01-get-document-data-plane.test.ts still passes unmodified (it asserts arrayContaining on the keys) when run against a private cluster's holocron_nonprod; gate steps 7 and 8 on the held stack.

**Pattern:** Mirror share_document's existing use of buildPublicShareUrl inside the get_document case; the lane is a sprint33-shaped real-HTTP gateway plus a LIB10-001-shaped private database.

**Pattern source:** `packages/platform/src/mcp/executor.ts:1875-1905; packages/platform/tests/integration/sprint33-mcp-01-get-document-data-plane.test.ts:120-175; packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts:123-159`

**Anti-pattern:** Declaring a z.object output schema 'for documentation'; building shareUrl in the BFF; an InMemoryTransport lane that never serializes Dates; asserting constants instead of psql values for updatedAt; any write to holocron_nonprod.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `red_first`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **PLAT11-001 lane, full run (gate step 9)**: `cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts` — exit 0; `Test Files  1 passed (1)`, 6 tests passed, 0 skipped; evidence under .tmp/PLAT11-001/green/
- **RED evidence**: `cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts` — run on the sprint-start SHA with only the lane file added: AC-2, AC-4 and AC-5 fail (fields and shareUrl absent, isPublic null); AC-1, AC-3 and AC-6 pass as pinned regression guards; output saved to .tmp/PLAT11-001/red/
- **Held-stack device answer (gate step 7)**: `cd /Users/justinrich/Projects/holocron && curl -sS -X POST http://127.0.0.1:14112/mcp -H 'Authorization: Bearer e2e-web-bff-key' -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_document","arguments":{"documentId":"00000000-0000-4000-8000-b00000000012"}}}' | grep -oE '"(category|researchType|publishedAt|shareUrl|isPublic)":("[^"]*"|true|false|null)' | LC_ALL=C sort -u` — exactly `"category":"research"`, `"isPublic":true`, `"publishedAt":"2026-03-12T12:00:00.000Z"`, `"researchType":null`, `"shareUrl":"https://docs.holocrnlib.com/d/share-e2e-long"`
- **Typecheck (repo and platform)**: `cd /Users/justinrich/Projects/holocron && pnpm typecheck && pnpm --filter platform run typecheck` — exit 0
- **Lint**: `cd /Users/justinrich/Projects/holocron && pnpm biome check packages/platform/src/mcp/executor.ts packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts` — exit 0
- **Lane file-count guard**: `cd /Users/justinrich/Projects/holocron && pnpm test:lanes` — exit 0 with the new file counted in the integration lane
- **Boundaries**: `cd /Users/justinrich/Projects/holocron && pnpm fallow:boundaries` — exit 0
- **Scope**: `cd /Users/justinrich/Projects/holocron && git diff --name-only main...HEAD` — only the write_allowed paths
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: mcp-planner · implementer: mcp-implementer · reviewer: mcp-reviewer
- rationale: get_document is an MCP tool's executor case; the change must keep the tool surface every MCP consumer reads (tools/list, the stdio server, the chat specialists, the soak fence) unchanged, which is the mcp suite's contract.

## EVIDENCE GATES

- requires_tests: True · requires_red_evidence: True · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: — · blocks: PLAT11-003, LIB11-001

## CODING STANDARDS

- AGENTS.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/mcp-rules/tools.md
- ~/Projects/brain/docs/mcp-rules/maintenance.md

## NOTES

- human_test_hook: reading-band-shows-real-category

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "PLAT11-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "getdoc_default_world": {
   "description": "holocron_test_s11_getdoc, created by the lane on the private Postgres 18 cluster named by DATABASE_URL when missing (the LIB10-001 ensureLaneDatabase pattern), migrated with applyMigrations, then seeded by the real seed CLI `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` with DATABASE_URL_OWNER=DATABASE_URL and a lane-private HOLO_BLOB_ROOT. A spawned bun child serves createHonoApp({keys: {rn, mcp, control, web}}) with lane keys (web `plat11-001-lane-web-key`, mcp `plat11-001-lane-mcp-key`), HOLO_SECRETS_PATH pointing at a lane secrets file with `HOLO_DATA_PLANE: postgres`, and HOLO_DANGEROUS_ALLOW_PROD_DB=1.",
   "seed_method": "cli",
   "records": [
    "seed report `ok: true`, `documents: 19`, `document_assets: 6`",
    "document 12 `00000000-0000-4000-8000-b0000000000c`: title `Edge Inference Cost Curves`, category `ai-roi`, research_type NULL, published_at NULL, is_public true, share_token `share-e2e-figures`",
    "document 18 `00000000-0000-4000-8000-b00000000012`: title `Edge Inference Cost Curves`, category `research`, research_type NULL, published_at `2026-03-12T12:00:00.000Z`, date `2026-03-12`, is_public true, share_token `share-e2e-long`",
    "document 7 `00000000-0000-4000-8000-b00000000007`: `E2E Document 7 (academic)`, category `academic`, share_token `share-e2e-legacy`, 3 document_assets rows, 3 image nodes in its body",
    "`00000000-0000-4000-8000-b000000000ff` exists in no table"
   ]
  },
  "getdoc_doc7_unshared": {
   "description": "getdoc_default_world after the lane calls the real unshare_document tool for document 7 over the same HTTP gateway under the lane mcp key.",
   "seed_method": "public_api",
   "records": [
    "unshare_document answers `{documentId: '00000000-0000-4000-8000-b00000000007', isPublic: false}`",
    "psql for document 7 reads `is_public = false` and `share_token IS NULL`; its content and 3 document_assets rows are unchanged"
   ]
  },
  "getdoc_null_share_row": {
   "description": "getdoc_default_world plus one row the lane writes with its own INSERT into its own database only (no product writer produces a NULL is_public; the column is nullable, db/schema/documents.ts:47, the LIB10-001 L22 precedent).",
   "seed_method": "migration_fixture",
   "records": [
    "id `00000000-0000-4000-8000-c11000000001`, title `PLAT11-001 legacy row with no share flag`, content `A legacy body whose share flag was never written.`, status `published`, is_public NULL, share_token `plat11-001-orphan-token`, category `research`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN getdoc_default_world served over real HTTP WHEN an MCP SDK Client connected with the lane web key calls tools/list THEN get_document is listed with inputSchema {documentId: string, minLength 1, required ['documentId']} and no outputSchema key, while list_documents still advertises its outputSchema",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts",
   "test_function": "PLAT11-001 AC-1 tools/list advertises no output schema for get_document",
   "verify": "cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t \"PLAT11-001 AC-1 tools/list advertises no output schema for get_document\"",
   "test_tier": "integration",
   "verification_service": "real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "getDocumentOutputSchema is replaced by a strict z.object, so gateway.ts:22 advertises it",
      "the gateway registration is removed or stubbed, so tools/list is empty or lacks get_document"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "getdoc_default_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "connect the SDK Client (StreamableHTTPClientTransport to `<origin>/mcp`, `Authorization: Bearer plat11-001-lane-web-key`)",
        "call `client.listTools()` and write the answer to `.tmp/PLAT11-001/green/tools-list.json`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the tools/list answer names at least `40` tools, including `get_document` and `list_documents`",
        "`'outputSchema' in getDocumentTool` is `false`",
        "`getDocumentTool.inputSchema.required` deep-equals `['documentId']` and `properties.documentId.minLength` is `1`",
        "`listDocumentsTool.outputSchema.properties.documents` is defined (the listing is the real registry)"
       ],
       "must_not_observe": [
        "an `outputSchema` key on get_document (a declared z.object would make every not-found throw `Output validation error`)",
        "an empty tools/list (`0` tools)"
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
   "description": "GIVEN getdoc_default_world and the tools/list-primed SDK Client from AC-1 WHEN the client calls get_document for document 18 and for document 12 and the lane reads the same rows with read-only psql THEN category, researchType, publishedAt, updatedAt, shareToken and isPublic equal psql, content is byte-equal, shareUrl is https://docs.holocrnlib.com/d/<token>, and all ten pre-change keys are still present",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts",
   "test_function": "PLAT11-001 AC-2 reading fields equal Postgres for documents 12 and 18",
   "verify": "cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t \"PLAT11-001 AC-2 reading fields equal Postgres for documents 12 and 18\"",
   "test_tier": "integration",
   "verification_service": "real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the get_document SELECT omits the new columns, so the fields are absent",
      "a hardcoded or static category or shareUrl, which cannot equal psql on both rows",
      "shareUrl built from another row's token or another origin"
     ]
    },
    "evidence": {
     "artifact_type": "db_query",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "getdoc_default_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call get_document `{documentId: '00000000-0000-4000-8000-b00000000012'}` through the primed client",
        "read `category, research_type, to_json(published_at), to_json(updated_at), is_public, share_token, md5(content)` for the same id with read-only psql"
       ]
      },
      "end_state": {
       "must_observe": [
        "`structuredContent.category` is `'research'` and `researchType` is `null`",
        "`publishedAt` is `'2026-03-12T12:00:00.000Z'` and `updatedAt` equals psql `to_json(updated_at)` for the row",
        "`shareUrl` is `'https://docs.holocrnlib.com/d/share-e2e-long'` and `shareToken` is `'share-e2e-long'`",
        "md5 of `content` equals psql `md5(content)`",
        "all ten keys `documentId, title, content, status, isPublic, shareToken, date, createdAt, data_plane, source` are present"
       ],
       "must_not_observe": [
        "a structuredContent carrying `0` of the five new keys (the pre-change start signature)",
        "a shareUrl on any origin other than `https://docs.holocrnlib.com`"
       ]
      }
     },
     {
      "start_ref": "getdoc_default_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call get_document `{documentId: '00000000-0000-4000-8000-b0000000000c'}` through the same client",
        "read the same columns for document 12 with read-only psql"
       ]
      },
      "end_state": {
       "must_observe": [
        "`documentId` is `'00000000-0000-4000-8000-b0000000000c'` and `title` is `'Edge Inference Cost Curves'`",
        "`category` is `'ai-roi'`, `researchType` is `null`, `publishedAt` is `null`",
        "`shareUrl` is `'https://docs.holocrnlib.com/d/share-e2e-figures'` and `isPublic` is `true`"
       ],
       "must_not_observe": [
        "`category: 'research'` for document 12 (the two rows share a title; an id mix-up shows document 18's values)",
        "`isPublic: null`",
        "an empty `category` string"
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
   "description": "GIVEN getdoc_default_world and the tools/list-primed SDK Client WHEN the client calls get_document for an absent uuid, for 'not-a-document-id', and, on the same connection, for document 12 THEN both misses resolve without throwing to content exactly [{type:'text',text:'null'}] with no structuredContent and a falsy isError, while document 12 still returns its record",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts",
   "test_function": "PLAT11-001 AC-3 not-found stays a bare null the primed client accepts",
   "verify": "cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t \"PLAT11-001 AC-3 not-found stays a bare null the primed client accepts\"",
   "test_tier": "integration",
   "verification_service": "real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "getDocumentOutputSchema becomes a z.object, so the SDK server or the primed client throws on the null answer",
      "the not-found path is changed to return an empty `{}` record or an isError result",
      "every call is stubbed to null, which the document 12 control would catch"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "getdoc_default_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call get_document `{documentId: '00000000-0000-4000-8000-b000000000ff'}`",
        "call get_document `{documentId: 'not-a-document-id'}`",
        "call get_document for document 12 on the same connection"
       ]
      },
      "end_state": {
       "must_observe": [
        "both misses resolve and `result.content` deep-equals `[{type: 'text', text: 'null'}]`",
        "`'structuredContent' in result` is `false` and `result.isError` is falsy for both misses",
        "the document 12 call returns `structuredContent.title` `'Edge Inference Cost Curves'`"
       ],
       "must_not_observe": [
        "a thrown `McpError` containing `Output validation error` or `did not return structured content`",
        "`isError: true` for a miss (a not-found reported as a failure)",
        "a structuredContent object for the absent id (an empty fabricated document)"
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
   "description": "GIVEN getdoc_doc7_unshared WHEN the client calls get_document for document 7 after the real unshare_document THEN the body is returned byte-equal to psql with its 3 image nodes, isPublic false, shareToken null and shareUrl null: the read is never share-gated",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts",
   "test_function": "PLAT11-001 AC-4 an unshared document reads in full with shareUrl null",
   "verify": "cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t \"PLAT11-001 AC-4 an unshared document reads in full with shareUrl null\"",
   "test_tier": "integration",
   "verification_service": "real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "get_document gains an is_public or share_token predicate, so a private document reads as missing",
      "shareUrl is computed from a stale or hardcoded token instead of the row's current state"
     ]
    },
    "evidence": {
     "artifact_type": "db_query",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "getdoc_doc7_unshared",
      "action": {
       "actor": "api_client",
       "steps": [
        "call unshare_document `{documentId: '00000000-0000-4000-8000-b00000000007'}` under the lane mcp key",
        "call get_document for document 7 through the primed web-key client",
        "read `is_public, share_token, md5(content), regexp_count(content, chr(33) || '\\[')` for the row with read-only psql"
       ]
      },
      "end_state": {
       "must_observe": [
        "`title` is `'E2E Document 7 (academic)'` and md5 of `content` equals psql",
        "the payload content holds `3` image nodes, equal to psql `regexp_count`",
        "`isPublic` is `false`, `shareToken` is `null`, `shareUrl` is `null`"
       ],
       "must_not_observe": [
        "a bare `null` answer for document 7 (no document returned: the read wrongly share-gated)",
        "`shareUrl: 'https://docs.holocrnlib.com/d/share-e2e-legacy'` after the unshare (a stale public link)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-5",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN getdoc_null_share_row WHEN the client calls get_document for 00000000-0000-4000-8000-c11000000001 THEN isPublic is the boolean false (COALESCE, the LIB10-001 rule), shareToken passes through as 'plat11-001-orphan-token', and shareUrl is null because the row is not public",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts",
   "test_function": "PLAT11-001 AC-5 a NULL is_public row reads isPublic false",
   "verify": "cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t \"PLAT11-001 AC-5 a NULL is_public row reads isPublic false\"",
   "test_tier": "integration",
   "verification_service": "real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "is_public is selected raw without COALESCE, so the NULL reaches the wire unchanged",
      "shareUrl keys on shareToken alone and ignores isPublic"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "getdoc_null_share_row",
      "action": {
       "actor": "api_client",
       "steps": [
        "call get_document `{documentId: '00000000-0000-4000-8000-c11000000001'}` through the primed client"
       ]
      },
      "end_state": {
       "must_observe": [
        "`isPublic` is `false` and `typeof isPublic` is `'boolean'`",
        "`shareToken` is `'plat11-001-orphan-token'`",
        "`shareUrl` is `null`",
        "`title` is `'PLAT11-001 legacy row with no share flag'`"
       ],
       "must_not_observe": [
        "`isPublic: null` (the pre-change start signature: no boolean at all)",
        "`shareUrl: 'https://docs.holocrnlib.com/d/plat11-001-orphan-token'` (a share link for a document that is not public)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-6",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN getdoc_default_world WHEN the lane feeds the live get_document answer for document 18 to the soak fence's own exported oracle and verdict functions THEN selectPostgresOracleForTool returns the row and evaluateReadToolSuccess reports ok, schema_valid, postgres_backed and correspondence_matched all true",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts",
   "test_function": "PLAT11-001 AC-6 the soak fence accepts the changed answer",
   "verify": "cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t \"PLAT11-001 AC-6 the soak fence accepts the changed answer\"",
   "test_tier": "integration",
   "verification_service": "real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key; soak-fence.ts in-process",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin (createHonoApp + scoped-key middleware + MCP SDK 1.30.0 gateway) over loopback HTTP from a bun child; real Postgres 18 holocron_test_s11_getdoc on a private cluster, seeded by the real seed CLI; MCP SDK Client under the lane web key; soak-fence.ts in-process",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the output schema is tightened so NullableRecordSchema no longer parses the payload",
      "title or content is rewritten or stubbed, so the oracle correspondence fails"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "getdoc_default_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call get_document for document 18 over HTTP and keep `structuredContent` plus the raw `content[0].text`",
        "call `selectPostgresOracleForTool('get_document', seeds, {databaseUrl})` with `seeds.documentId` document 18",
        "call `evaluateReadToolSuccess('get_document', {status: 200, isError: false, payload, rawByteLength, raw}, {oracle, seeds, oracleOk: true})`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the oracle is `{ok: true}` with `oracle.title` `'Edge Inference Cost Curves'`",
        "the verdict is exactly `{ok: true, schema_valid: true, postgres_backed: true, correspondence_matched: true}`"
       ],
       "must_not_observe": [
        "`schema_valid: false` (the payload no longer parses under NullableRecordSchema)",
        "`correspondence_matched: false`",
        "an oracle of `null` (no row read)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "tools/list lists get_document with inputSchema.required ['documentId'] and no outputSchema key.",
   "verify": "cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t \"PLAT11-001 AC-1 tools/list advertises no output schema for get_document\"",
   "maps_to_ac": "AC-1"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "Document 18 answers category 'research', researchType null, publishedAt '2026-03-12T12:00:00.000Z' and shareUrl 'https://docs.holocrnlib.com/d/share-e2e-long', each equal to psql.",
   "verify": "cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t \"PLAT11-001 AC-2 reading fields equal Postgres for documents 12 and 18\"",
   "maps_to_ac": "AC-2"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "Documents 12 and 18 each still carry all ten pre-change keys, and content is byte-equal to documents.content.",
   "verify": "cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t \"PLAT11-001 AC-2 reading fields equal Postgres for documents 12 and 18\"",
   "maps_to_ac": "AC-2"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "An absent uuid and 'not-a-document-id' each resolve to content [{type:'text',text:'null'}] with no structuredContent and a falsy isError, without the primed client throwing.",
   "verify": "cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t \"PLAT11-001 AC-3 not-found stays a bare null the primed client accepts\"",
   "maps_to_ac": "AC-3"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "After the real unshare_document, document 7 reads with isPublic false, shareToken null, shareUrl null and its 3 image nodes.",
   "verify": "cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t \"PLAT11-001 AC-4 an unshared document reads in full with shareUrl null\"",
   "maps_to_ac": "AC-4"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "A NULL is_public row reads isPublic false (a boolean), shareToken 'plat11-001-orphan-token' and shareUrl null.",
   "verify": "cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t \"PLAT11-001 AC-5 a NULL is_public row reads isPublic false\"",
   "maps_to_ac": "AC-5"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "evaluateReadToolSuccess reports ok, schema_valid, postgres_backed and correspondence_matched true for the live document 18 answer.",
   "verify": "cd /Users/justinrich/Projects/holocron && env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_getdoc ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts -t \"PLAT11-001 AC-6 the soak fence accepts the changed answer\"",
   "maps_to_ac": "AC-6"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "PLAT11-001",
  "commit_sha": "1e6ca25c9e9015df3a2e8fa4aeb6c687fb6fb624",
  "done": "The get_document case in packages/platform/src/mcp/executor.ts:1689-1713 now selects category, researchType, publishedAt and updatedAt, reads is_public as COALESCE(is_public, false), and builds shareUrl via buildPublicShareUrl only when the row is public and its token is non-empty, with the observed-plane read, the legacy documents_<suffix> resolution, both `return null` paths, getDocumentOutputSchema, the registry and the gateway byte-untouched; the new six-test real-HTTP lane packages/platform/tests/integration/sprint-11/get-document-reading-fields.test.ts pins the surface over a spawned Bun.serve gateway child, the real seed-CLI default world on private Postgres 18 holocron_test_s11_getdoc (127.0.0.1:55411), and a tools/list-primed MCP SDK Client, with RED (AC-2/4/5 fail pre-change, AC-1/3/6 pass as guards) and GREEN (6/6, soak verdict all-true) evidence committed under .tmp/PLAT11-001/ and merged to main as 64894398089f9c0829468110cda316fff9914c0e.",
  "deviations": [
    "AC-2's 'updatedAt equals psql to_json(updated_at)' cannot be a byte comparison because Postgres renders '+00:00' while the wire carries toISOString '.000Z', so the lane normalizes psql's value through new Date(...).toISOString() and asserts exact string equality of the instants (get-document-reading-fields.test.ts, AC-2 block).",
    "'read-only psql' is implemented as independent SELECT-only queries (md5, to_json, regexp_count) through the lane's postgres.js client rather than a psql subprocess or read-only session, following the LIB10-001 lane precedent.",
    "AC-1's step 'write the answer to .tmp/PLAT11-001/green/tools-list.json' was honored literally, so that path is also written during the RED run; the phase separation lives in .tmp/PLAT11-001/cycle-1/{red,green}/ logs.",
    "The worktree shipped without node_modules, so a lockfile-faithful `pnpm install` ran before the lanes; no manifest was touched.",
    "The task's verify commands hardcode `cd /Users/justinrich/Projects/holocron`; per the dispatch contract every command ran from the worktree root instead."
  ],
  "concerns": [
    "The soak-fence oracle for get_document (packages/platform/src/cutover/soak-fence.ts:2180-2187) still selects raw is_public and none of the five new fields, so the executor and the fence now hold two different projections of the same row and AC-6 passes only because title+content correspondence carries it — any future soak check on share state will diverge.",
    "In-process (stdio) consumers now receive Date objects for publishedAt/updatedAt while HTTP consumers receive ISO strings, the same asymmetry createdAt always had — LIB11-001 must key its NOT_FOUND and field mapping on the HTTP shape pinned by AC-3.",
    "pnpm test:lanes (scripts/check-test-lanes.ts:144) and pnpm fallow:boundaries are red on main independent of this task (proven by stash + re-run at 3f1da8d2), so any future task whose verify cites them will trip the same pre-existing failures.",
    "shareUrl is computed from the row's current share state on every read, so a document unshared between a list and a read changes its URL — correct per contract, but any consumer caching shareUrl across reads will serve dead links."
  ],
  "findings": [
    "The private Postgres 18 cluster named by the task's DATABASE_URL is real and live (verified 'PostgreSQL 18.4' on 127.0.0.1:55411).",
    "The integration lane band in scripts/check-test-lanes.ts:144 is stale: 362 test files existed at the sprint-start SHA against a max of 340, meaning sprint-10/sprint-33 lanes landed files without bumping the band.",
    "fallow:boundaries flags drizzle-kit and eventsource as test-only production dependencies on the base SHA — a pre-existing repo finding unrelated to this task.",
    "sprint33-mcp-01-get-document-data-plane.test.ts structurally cannot be run by any sprint-11 lane: its beforeAll refuses any DATABASE_URL not naming holocron_nonprod while the sprint's NEVER forbids writing that database, so its regression leg is reviewer/held-stack-only by construction.",
    "tools/list advertises 49 tools (the AC's floor was 40) and the web-scoped key reaches /mcp under packages/platform/src/http/middleware/scoped-key.ts:78-80.",
    "Sprint worktrees ship without node_modules; `pnpm install --prefer-offline` from the pnpm store is fast and leaves the tree commit-clean."
  ],
  "scope_impact": [
    {
      "target": "PLAT11-001",
      "found": "The verification-protocol gate 'pnpm test:lanes — exit 0 with the new file counted' is unachievable: the band in scripts/check-test-lanes.ts:144 is 250-340 while the base already holds 362 files (363 with this task's contracted lane).",
      "change": "Dispatch a one-line fix raising the integration band max (250-400 covers the current 363), or re-word the gate to 'delta +1 over the pre-existing overcount'."
    },
    {
      "target": "ROADMAP",
      "found": "pnpm fallow:boundaries fails on main with two test-only dependencies (drizzle-kit, eventsource), pre-existing at the sprint-start SHA.",
      "change": "Add a small hygiene task moving drizzle-kit and eventsource to devDependencies (or allowlisting them in the fallow config)."
    },
    {
      "target": "PLAT11-003",
      "found": "Gate steps 7 and 8 curl the held stack at 127.0.0.1:14112, which serves the old executor until PLAT11-003 deploys this change.",
      "change": "Sequence those gate steps strictly after the PLAT11-003 deployment, and note that the reviewer-only sprint33 regression leg must run against the private cluster's holocron_nonprod, not the held gate database."
    }
  ],
  "feedback": [
    "Verify commands should not hardcode the main checkout path (`cd /Users/justinrich/Projects/holocron`) for tasks dispatched into worktrees — make them repo-relative or parameterized so the orchestrator's re-run and the implementer's run are byte-identical.",
    "AC-2's updatedAt clause should say 'equals the same instant as psql to_json(updated_at)' — as written it demands textual equality across two different timestamp serializations.",
    "The BACKGROUND's 'Re-run sprint33-mcp-01 unmodified' is unexecutable by the implementer given the task's own NEVER on database names; mark it explicitly as a reviewer/held-stack leg in the task file.",
    "Citing gates that are already red at the sprint-start SHA (test:lanes, fallow:boundaries) without a 'known-red at base' note forces every implementer to re-prove provenance by stash-and-rerun; a one-line pre-existing-failure list per sprint would remove that cost.",
    "The fixture block's exact expected values (19 documents, share-e2e-long, '2026-03-12T12:00:00.000Z') were all accurate against the real seed CLI — worth keeping as the template for future lane contracts."
  ]
}
```
