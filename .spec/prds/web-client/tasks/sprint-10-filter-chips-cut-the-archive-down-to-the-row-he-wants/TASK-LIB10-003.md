# LIB10-003 — MCP surface contract lane: the changed list_documents and hybrid_search stay correct for every non-web consumer (tools/list-validating clients, the packages/mcp stdio server, the chat aliases, and the soak-fence oracle)

> Sprint: [`sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants`](./SPRINT.md) · Sequence: 10 · Wave: C
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P1
> Status: ✅ Completed

Commit: f68aa9399b9179aa57cd5ce1c3a120efe6531441
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-17) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

## BACKGROUND

Prove that the changed tool surface is safe for every consumer the web lanes never touch. Write the six legs in provides as one bun:test file against the held search stack. Leg A matters because a spec-following client (Inspector, Claude Desktop) that has seen tools/list rejects any undeclared top-level output field, even though the server-side SDK check passes. mcp-planner reproduced that on 2026-09-16: 'data must NOT have additional properties'. Leg C pins the real error shape. SDK Zod failures arrive as plain text `MCP error -32602: Input validation error: Invalid arguments for tool <name>: …`, not the gateway's JSON {code, message}. Leg D is the only end-to-end proof that the packages/mcp stdio server still works: its hybrid_search sends a top-level `category`, which must stay stripped, not rejected. Leg E proves the chat knowledge specialist's aliases see the new filters through Mastra's own validator (@mastra/core Tool.execute → validateToolInput). Leg F proves the cutover soak probe's optional-field and id-correspondence assumptions. RED: before LIB10-001/LIB10-002 land, Legs A (filters schema), B (no facets on documents answers), C (unknown keys accepted), and E (the category filter ignored) fail; capture that under .tmp/LIB10-003/red/ on a base-SHA overlay. GREEN: run gate step 13 twice and save contract.json.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Run every leg against the held facet world through real entrypoints: the HTTP origin with the real web and mcp keys, a spawned unmodified packages/mcp stdio process, and the platform's own registry, Mastra, and soak-fence code. No mock, stand-in responder, or in-memory server.
- NEVER: Never write to the held gate database or call a mutating tool. Every psql helper runs with PGOPTIONS='-c default_transaction_read_only=on', and every leg asserts an unchanged documents fingerprint.
- NEVER: Never import packages/platform from packages/web product code; the platform imports stay inside this lane file.
- STRICTLY: Assert Zod failures by the SDK or Mastra plain-text message. A JSON `code` is never asserted for a validation failure.

## SPECIFICATION

**Objective:** Prove, against the held facet world and through each non-web consumer's real entrypoint, that the sprint's list_documents and hybrid_search changes are declared and strict where they must be, lenient at the top level, and still accepted by the stdio server, the chat aliases, and the soak-fence oracle.

**Success state:** The full lane run passes all six legs (`0 fail`) twice. contract.json records six true legs plus the captured SDK and Mastra error texts. The held documents fingerprint is unchanged. The RED run on the sprint-start SHA fails Legs A, B, C, and E for the named contract gaps, while the D and F regression guards pass on both sides.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **held_facet_world** (cli): The stack held by gate steps 1-3: `E2E_SEED_MODE=search E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` on the private database holocron_test_s10_gate. The harness runs the real `holo.ts seed:e2e --reset --search-corpus` with PLAT10-001's facet overlay and the real fleet embedding pass. The origin serves /mcp on http://127.0.0.1:14112 with web key e2e-web-bff-key and MCP-scope key e2e-revoke-mcp-key.
  - `200` documents; gate step 4's psql prints `104|68|35|26|174|1`
  - category research + researchType deep + status published + is_public true = `7` documents; the same cell without is_public = `35`, of which `6` have a passage matching websearch_to_tsquery('english','latency')
  - `19` distinct categories in JS sort order: academic, ai-roi, business, cli, competitive-analysis, database, deep-research, digest, factual, framework, general, libraries, patterns, platforms, research, service, technical-analysis, tool, transcript
  - research types `deep,quick,web` and statuses `archived,draft,published` (gate step 5)
  - category deep-research = `1` row, document 2, titled `E2E Document 2 (deep-research)`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A tools/list-validating client accepts every changed answer and sees strict filters

**GIVEN** the held facet world and an MCP SDK 1.30.0 Client connected to the origin over Streamable HTTP with the web key  
**WHEN** the client calls tools/list first, then list_documents three times and hybrid_search three times  
**THEN** both tools advertise filters with additionalProperties false, the list_documents description names filters, totalCount, and facets, and all six answers pass the client's own output-schema validation with counts 50/200, 5/200, 50/104, 5, 20, and 7

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs` |
| Test function | `LIB10-003 AC-1 Leg A` |
| Tier | `integration` |
| Verification service | real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545; client-side output validation by the SDK Client after tools/list |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t "LIB10-003 AC-1 Leg A"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545; client-side output validation by the SDK Client after tools/list
- **negative control** — would fail if:
  - the nested filters schema is absent or non-strict, so tools/list advertises no `additionalProperties: false` under filters
  - an output field (totalCount or facets) is emitted but undeclared, so the listTools-primed client rejects the payload
  - the registry description is unchanged from `List documents with pagination`
  - the device answer is a stub or a hardcoded page, so the counts differ from psql (`200`, `104`, `7`)
- **evidence**: api_response (capture required: True)
- **case 1** — start `held_facet_world` · actor: api_client
  - step: connect the SDK Client (StreamableHTTPClientTransport, Authorization: Bearer e2e-web-bff-key) and call `tools/list`
  - step: call list_documents `{}`, then `{limit: 5}`, then `{limit: 50, filters: {category: 'research'}}`
  - step: run `SELECT count(*) FROM documents` and `SELECT count(*) FROM documents WHERE category = 'research'` through the read-only psql helper
  - must_observe: `list_documents.inputSchema.properties.filters.additionalProperties === false`
  - must_observe: the list_documents description contains `filters`, `totalCount`, and `facets`
  - must_observe: `{}` returns `50` rows with `totalCount: 200`, equal to psql `count(*)`
  - must_observe: `{limit: 5}` returns `5` rows with `totalCount: 200`
  - must_observe: `{limit: 50, filters: {category: 'research'}}` returns `50` rows, every row `category: 'research'`, with `totalCount: 104`
  - must_observe: client-side output-schema rejections across the `3` list calls: `0`
  - must_not_observe: `Structured content does not match the tool's output schema` thrown by the client
  - must_not_observe: the old description `List documents with pagination`
  - must_not_observe: an empty filters slot: `list_documents.inputSchema.properties.filters` is undefined (the pre-change start signature)
  - must_not_observe: a different documents fingerprint after the leg than before it (the lane wrote to the held world)
- **case 2** — start `held_facet_world` · actor: api_client
  - step: on the same connection, call hybrid_search `{query: 'latency', limit: 5}`
  - step: call hybrid_search `{query: 'latency', limit: 20, scope: 'documents'}`
  - step: call hybrid_search `{query: 'latency', limit: 20, scope: 'documents', filters: {category: 'research', researchType: 'deep', status: 'published', isPublic: true}}`
  - must_observe: `hybrid_search.inputSchema.properties.filters.additionalProperties === false`
  - must_observe: scope omitted returns `5` rows with `searchMethod: 'hybrid'`
  - must_observe: scope documents returns `20` rows with `totalResults: 20`
  - must_observe: the four-filter call returns `7` rows with `totalResults: 7`, every row `isPublic: true` and `category: 'research'`
  - must_not_observe: `totalResults: 20` on the four-filter call (the silent-strip start signature)
  - must_not_observe: a row with `isPublic: false` under `isPublic: true`
  - must_not_observe: an isError result or `0` rows on any of the `3` search calls
  - must_not_observe: a different documents fingerprint after the leg than before it (the lane wrote to the held world)

</details>

### AC-2 — Every live answer parses under the strict declared output schema, with facets exactly where they belong

**GIVEN** the held facet world  
**WHEN** the lane makes the same six calls as raw JSON-RPC through mcpCallTool and parses each structuredContent with getTool(id).outputSchema.strict()  
**THEN** all six parse; the five list and documents-scope answers carry facets whose keys are category, researchType, and status and whose values equal psql DISTINCT; the scope-omitted answer carries no facets and only source-row keys

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs` |
| Test function | `LIB10-003 AC-2 Leg B` |
| Tier | `integration` |
| Verification service | real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545; strict parse with the platform registry's own Zod output schemas (in-process import of packages/platform/src/tools/registry.ts) |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t "LIB10-003 AC-2 Leg B"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545; strict parse with the platform registry's own Zod output schemas (in-process import of packages/platform/src/tools/registry.ts)
- **negative control** — would fail if:
  - an undeclared top-level field is emitted, so `.strict()` fails
  - facets are derived from the returned page, so the `{limit: 5}` answer lists fewer than `19` categories
  - facets are emitted on the scope-omitted path, changing the four-field sources shape
  - facets are hardcoded or empty instead of read from the whole documents table
- **evidence**: api_response (capture required: True)
- **case 1** — start `held_facet_world` · actor: api_client
  - step: call list_documents `{}`, `{limit: 5}`, and `{limit: 50, filters: {category: 'research'}}` through mcpCallTool with the web key
  - step: call hybrid_search `{query: 'latency', limit: 5}`, `{query: 'latency', limit: 20, scope: 'documents'}`, and the same with the four filters
  - step: parse each `result.structuredContent` with `getTool(<tool>).outputSchema.strict().safeParse`
  - step: read `SELECT DISTINCT category`, `research_type`, and `status` (non-null) through psql and JS-sort them
  - must_observe: strict-parse failures across the `6` live answers: `0`
  - must_observe: `Object.keys(facets).sort()` equals `['category', 'researchType', 'status']` on each of the `5` answers that carry facets
  - must_observe: `facets.category` equals the `19`-value psql list from `academic` to `transcript`, including on the `{limit: 5}` answer
  - must_observe: `facets.researchType` equals `['deep', 'quick', 'web']`, and `facets.status` equals `['archived', 'draft', 'published']`
  - must_observe: every scope-omitted row's keys are a subset of `['_id', 'content', 'score', 'title']`
  - must_not_observe: a `facets` key on the scope-omitted hybrid_search answer
  - must_not_observe: an undeclared key such as `total`, or an `isPublic` array, inside facets
  - must_not_observe: an empty `facets.category` array (`[]`)
  - must_not_observe: a different documents fingerprint after the leg than before it (the lane wrote to the held world)

</details>

### AC-3 — Nested strictness refuses unknown and mistyped filter keys by name, while top-level keys stay stripped

**GIVEN** the held facet world  
**WHEN** each tool is called over the web key with filters {tag:'x'}, with filters {isPublic:'true'}, and with a top-level category  
**THEN** the first two return isError:true carrying the SDK plain text that names the offending path, and the top-level category call succeeds with an unfiltered answer

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs` |
| Test function | `LIB10-003 AC-3 Leg C` |
| Tier | `integration` |
| Verification service | real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545; the SDK's own input validation in McpServer (no gateway JSON wrapper) |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t "LIB10-003 AC-3 Leg C"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545; the SDK's own input validation in McpServer (no gateway JSON wrapper)
- **negative control** — would fail if:
  - the nested filters object is non-strict, so the unknown key is stripped and the call returns `50` or `20` unfiltered rows
  - strictness is applied at the top level, so the stdio-shaped `category` call errors
  - the lane asserts a JSON `code` that the SDK never sends (a stubbed expectation)
- **evidence**: api_response (capture required: True)
- **case 1** — start `held_facet_world` · actor: api_client
  - step: call list_documents `{limit: 50, filters: {tag: 'x'}}` through mcpCallTool with `allowIsError: true`
  - step: call list_documents `{limit: 50, filters: {isPublic: 'true'}}` the same way
  - step: call list_documents `{limit: 50, category: 'digest'}` (the top-level browse_category shape)
  - must_observe: `{filters: {tag: 'x'}}` returns `isError: true` with text containing `Unrecognized key: "tag" at filters`
  - must_observe: `{filters: {isPublic: 'true'}}` returns `isError: true` with text containing `at filters.isPublic`
  - must_observe: top-level `{category: 'digest'}` is not an error and returns `50` rows with `totalCount: 200`
  - must_not_observe: a successful `50`-row answer for `{filters: {tag: 'x'}}` (the silent-strip start signature)
  - must_not_observe: an isError text that parses as JSON `{code, message}`
  - must_not_observe: an isError result, or `0` rows, for the top-level category call
  - must_not_observe: a different documents fingerprint after the leg than before it (the lane wrote to the held world)
- **case 2** — start `held_facet_world` · actor: api_client
  - step: call hybrid_search `{query: 'latency', limit: 20, scope: 'documents', filters: {tag: 'x'}}` with `allowIsError: true`
  - step: call hybrid_search `{query: 'latency', limit: 20, scope: 'documents', filters: {isPublic: 'true'}}` the same way
  - step: call hybrid_search `{query: 'latency', limit: 5, category: 'digest'}` (the packages/mcp stdio shape)
  - must_observe: the tag call returns `isError: true` with text containing `Unrecognized key: "tag" at filters`
  - must_observe: the string isPublic call returns `isError: true` with text containing `at filters.isPublic`
  - must_observe: the stdio-shaped call returns `5` rows with `searchMethod: 'hybrid'` and no isError
  - must_not_observe: `20` rows returned for `{filters: {tag: 'x'}}` (the silent-strip start signature)
  - must_not_observe: `Unrecognized key: "category"` on the top-level call
  - must_not_observe: an empty result (`0` rows) for the stdio-shaped call
  - must_not_observe: a different documents fingerprint after the leg than before it (the lane wrote to the held world)

</details>

### AC-4 — The unmodified packages/mcp stdio server still lists and searches through the real origin

**GIVEN** the held facet world and the unmodified packages/mcp stdio server  
**WHEN** the lane spawns the server through StdioClientTransport with PLATFORM_URL set to the origin and the MCP-scope key, lists its tools, and calls list_documents {limit:3} and hybrid_search {query:'latency', limit:3, category:'research'}  
**THEN** tools/list names both tools, list_documents returns the newest 3 documents in Postgres order, and hybrid_search returns 3 results; neither call is an error

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs` |
| Test function | `LIB10-003 AC-4 Leg D` |
| Tier | `integration` |
| Verification service | the real packages/mcp stdio server (bun, spawned child process, unmodified) → real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545, authenticated with the mcp-scope key e2e-revoke-mcp-key |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t "LIB10-003 AC-4 Leg D"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real packages/mcp stdio server (bun, spawned child process, unmodified) → real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545, authenticated with the mcp-scope key e2e-revoke-mcp-key
- **negative control** — would fail if:
  - top-level input strictness rejects the stdio server's `category`, so hybrid_search returns `INTERNAL_SERVER_ERROR: MCP error -32602`
  - the stdio server is disconnected from the origin (a wrong PLATFORM_URL or key), so the calls return `PLATFORM_UNREACHABLE`
  - the stdio server writes logs to stdout, so the JSON-RPC stream is corrupted and the client cannot connect
  - a stubbed platform client answers instead of the real origin, so the ids differ from psql
- **evidence**: api_response (capture required: True)
- **case 1** — start `held_facet_world` · actor: cli_user
  - step: spawn `bun packages/mcp/src/mastra/stdio.ts` with cwd `packages/mcp`, `PLATFORM_URL=http://127.0.0.1:14112`, and `HOLO_KEY_MCP=e2e-revoke-mcp-key` through StdioClientTransport, then connect an SDK Client
  - step: call `tools/list` on the stdio server
  - step: call list_documents `{limit: 3}` and hybrid_search `{query: 'latency', limit: 3, category: 'research'}`
  - step: read `SELECT id::text FROM documents ORDER BY created_at DESC, id DESC LIMIT 3` through psql
  - must_observe: the stdio server's `tools/list` includes `list_documents` and `hybrid_search`
  - must_observe: list_documents `{limit: 3}` returns `3` rows whose ids equal the `3` psql ids in order
  - must_observe: hybrid_search `{query: 'latency', limit: 3, category: 'research'}` returns `3` results, and `isError` is not `true`
  - must_not_observe: `isError: true` or `INTERNAL_SERVER_ERROR: MCP error -32602` from either call (a top-level strictness regression)
  - must_not_observe: an empty result list (`0` rows) from either call
  - must_not_observe: a connection failure caused by non-JSON output on the stdio server's stdout
  - must_not_observe: a different documents fingerprint after the leg than before it (the lane wrote to the held world)

</details>

### AC-5 — The chat knowledge aliases resolve to the changed tools and validate filters through Mastra

**GIVEN** the held facet world with DATABASE_URL, HOLO_DANGEROUS_ALLOW_PROD_DB=1, and FLEET_URL set in the lane process  
**WHEN** the lane runs getTool('browse_category'), getTool('knowledge_base_stats'), and getTool('search_knowledge_base') tool.execute with filter inputs, exactly as the chat knowledge specialist binds them  
**THEN** the aliases resolve to list_documents and hybrid_search, the research filter returns 104 by count with only research rows, an unknown key returns Mastra's {error: true} object, knowledge_base_stats carries the 19-category vocabulary, and the four-filter search alias returns 7 public rows

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs` |
| Test function | `LIB10-003 AC-5 Leg E` |
| Tier | `integration` |
| Verification service | platform tool registry + @mastra/core 1.50.1 Tool.execute (validateToolInput) in-process → the real Postgres executor on holocron_test_s10_gate (read tools only) + the real LiteLLM fleet 127.0.0.1:4545 for the search alias |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t "LIB10-003 AC-5 Leg E"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: platform tool registry + @mastra/core 1.50.1 Tool.execute (validateToolInput) in-process → the real Postgres executor on holocron_test_s10_gate (read tools only) + the real LiteLLM fleet 127.0.0.1:4545 for the search alias
- **negative control** — would fail if:
  - the alias map entry is removed, so getTool('browse_category') throws `unknown tool`
  - the chat path bypasses Mastra's validator, so the unknown key is silently stripped and `50` unfiltered rows return
  - list_documents ignores filters (the pre-change behavior), leaving the research call unchanged at `50` unfiltered rows with no totalCount
  - the search alias is stubbed or the fleet is disconnected (it must fail closed with `ROLE_UNAVAILABLE`, never return an empty page)
- **evidence**: stdout (capture required: True)
- **case 1** — start `held_facet_world` · actor: api_client
  - step: assert `resolveToolId('browse_category')`, `resolveToolId('knowledge_base_stats')`, and `resolveToolId('search_knowledge_base')`
  - step: run `getTool('browse_category').tool.execute({filters: {category: 'research'}})` and `SELECT count(*) FROM documents WHERE category = 'research'`
  - step: run `getTool('browse_category').tool.execute({filters: {tag: 'x'}})`
  - step: run `getTool('knowledge_base_stats').tool.execute({})`
  - step: run `getTool('search_knowledge_base').tool.execute({query: 'latency', limit: 20, scope: 'documents', filters: {category: 'research', researchType: 'deep', status: 'published', isPublic: true}})`
  - must_observe: the first two aliases resolve to `list_documents`, and `search_knowledge_base` resolves to `hybrid_search`
  - must_observe: the research filter returns `50` rows, all `category: 'research'`, with `totalCount: 104` equal to psql `count(*)`
  - must_observe: the tag input returns an object with `error: true` whose message starts `Tool input validation failed for list_documents`
  - must_observe: knowledge_base_stats returns `facets.category` equal to the `19`-value psql DISTINCT list
  - must_observe: the search alias returns `7` rows, every row `isPublic: true`
  - must_not_observe: `50` unfiltered rows with no `totalCount` for the research filter (the pre-change start signature)
  - must_not_observe: a thrown exception instead of the `{error: true}` object for the unknown key
  - must_not_observe: an empty `facets` block, or `0` rows, from knowledge_base_stats
  - must_not_observe: a different documents fingerprint after the leg than before it (the lane wrote to the held world)

</details>

### AC-6 — The cutover soak-fence oracle still accepts the new list_documents payload shape

**GIVEN** the held facet world and the sprint29 shapeOnly fixture  
**WHEN** the lane evaluates the fixture with evaluateReadToolSuccess, then checks the live {} list_documents answer against selectPostgresOracleForTool with payloadCorrespondsToPostgres and evaluateReadToolSuccess  
**THEN** the fixture stays schema_valid true, and the live payload (carrying totalCount 200 and facets) corresponds to the soak oracle, so the soak verdict is ok

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs` |
| Test function | `LIB10-003 AC-6 Leg F` |
| Tier | `integration` |
| Verification service | real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545; soak-fence evaluateReadToolSuccess / selectPostgresOracleForTool / payloadCorrespondsToPostgres in-process against the same database |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t "LIB10-003 AC-6 Leg F"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545; soak-fence evaluateReadToolSuccess / selectPostgresOracleForTool / payloadCorrespondsToPostgres in-process against the same database
- **negative control** — would fail if:
  - totalCount or facets is declared required, so the shapeOnly fixture flips to `schema_valid: false`
  - the unfiltered list order or default limit changed, so the id intersection with the soak oracle is empty
  - the payload is a stub or a hardcoded page that the independent SELECT cannot match
- **evidence**: stdout (capture required: True)
- **case 1** — start `held_facet_world` · actor: api_client
  - step: evaluate `evaluateReadToolSuccess('list_documents', {status: 200, isError: false, payload: {documents: [{id: 'x'}], hasMore: false}, rawByteLength: 40, raw: '{"documents":[{"id":"x"}],"hasMore":false}'})`
  - step: call list_documents `{}` through mcpCallTool with the web key and keep `result.structuredContent` and the raw text
  - step: call `selectPostgresOracleForTool('list_documents', seeds, {databaseUrl})` with `seeds.documentId` set to the first returned id
  - step: evaluate `payloadCorrespondsToPostgres` and `evaluateReadToolSuccess(…, {oracle, seeds, oracleOk: true})` on the live payload
  - must_observe: the shapeOnly fixture gives `schema_valid: true`, `postgres_backed: false`, `ok: false`, as sprint29-soak-flip.test.ts:1404-1413 expects
  - must_observe: the soak oracle returns `ok: true` with `50` documents
  - must_observe: `payloadCorrespondsToPostgres` returns `true` for the live payload, which carries `totalCount: 200` and a `facets` block
  - must_observe: `evaluateReadToolSuccess` on the live payload gives `ok: true`, `schema_valid: true`, `postgres_backed: true`
  - must_not_observe: `schema_valid: false` on the shapeOnly fixture (the required-field regression signature)
  - must_not_observe: `correspondence_matched: false` on the live payload
  - must_not_observe: an empty oracle (`0` documents)
  - must_not_observe: a different documents fingerprint after the leg than before it (the lane wrote to the held world)

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | tools/list advertises `additionalProperties: false` under filters for list_documents and hybrid_search, and the list_documents description contains filters, totalCount, and facets. | AC-1 | `cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t "LIB10-003 AC-1 Leg A"` |
| TC-2 | A tools/list-primed SDK Client accepts all six changed answers: 50/200, 5/200, 50/104, 5 rows, 20 rows, and 7 public research rows. | AC-1 | `cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t "LIB10-003 AC-1 Leg A"` |
| TC-3 | All six live answers parse under getTool(id).outputSchema.strict(). facets appear on the five list and documents-scope answers with exactly the psql vocabularies, and never on the scope-omitted answer. | AC-2 | `cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t "LIB10-003 AC-2 Leg B"` |
| TC-4 | On both tools, {tag:'x'} and {isPublic:'true'} return isError with `Unrecognized key: "tag" at filters` and `at filters.isPublic`, while a top-level category is stripped and the call succeeds. | AC-3 | `cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t "LIB10-003 AC-3 Leg C"` |
| TC-5 | The unmodified packages/mcp stdio server, using the mcp-scope key, lists both tools, returns the 3 newest documents in psql order, and returns 3 search results without isError. | AC-4 | `cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t "LIB10-003 AC-4 Leg D"` |
| TC-6 | The browse_category, knowledge_base_stats, and search_knowledge_base aliases resolve to the changed tools. Mastra validation applies the research filter (104), refuses an unknown key with {error: true}, and the four-filter search alias returns 7 public rows. | AC-5 | `cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t "LIB10-003 AC-5 Leg E"` |
| TC-7 | The sprint29 shapeOnly fixture stays schema_valid true, and the live {} list_documents payload corresponds to the soak-fence oracle with ok true. | AC-6 | `cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t "LIB10-003 AC-6 Leg F"` |
| TC-8 | Every leg leaves the held documents fingerprint (count plus md5 over id, status, is_public, research_type, category, and updated_at) unchanged. | AC-1 | `cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t "LIB10-003 AC-"` |

## READING LIST (canonical pattern first)

- `packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs` :1-104, 113-140, 173-200 — [PRIMARY PATTERN] a bun:test lane against the held origin: repo-root resolution, the E2E_* key resolution with harness defaults, and artifact writing that never clobbers on a partial run
- `packages/web/scripts/lib/platform-mcp-call.mjs` :130-200 — mcpCallTool (allowIsError returns the raw SDK text as message) and mcpToolsList: the raw JSON/SSE calls for Legs B, C, and F
- `node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js` :479-505, 528-557 — callTool validates structuredContent only after listTools has cached the tool's output schema; that is why Leg A calls tools/list first
- `node_modules/@modelcontextprotocol/sdk/dist/esm/server/mcp.js` :100-206 — input validation failure becomes a CallToolResult with isError:true and plain text; output validation turns a missing required field into isError
- `packages/web/server/device/mcp.ts` :300-345 — the StreamableHTTPClientTransport + Client construction with an Authorization header to reuse for Leg A (the BFF itself never calls tools/list)
- `packages/mcp/src/mastra/stdio.ts` :68-92, 230-256 — the stdio server Leg D spawns: file/stderr-only logging, passthrough schemas, list_documents and hybrid_search delegates
- `packages/mcp/src/platform/mcp-client.ts` :40-60, 77-185 — PLATFORM_URL / HOLO_KEY_MCP resolution and how a platform isError becomes `CODE: message`
- `packages/platform/src/tools/registry.ts` :55-80, 430-450 — the alias map (browse_category, knowledge_base_stats → list_documents; search_knowledge_base → hybrid_search) and getTool/resolveToolId for Legs B and E
- `node_modules/@mastra/core/dist/chunk-O5QBSZXE.js` :227-281, 500-512 — Tool.execute runs validateToolInput and RETURNS {error: true, message} instead of throwing; the message names this.id (list_documents)
- `packages/platform/src/cutover/soak-fence.ts` :2111-2150, 2154-2195, 2431-2640, 2648-2720 — extractPayloadIds, selectPostgresOracleForTool, payloadCorrespondsToPostgres, and evaluateReadToolSuccess for Leg F
- `packages/platform/tests/integration/sprint29-soak-flip.test.ts` :1368-1413 — the shapeOnly fixture and its schema_valid:true expectation that optional output fields preserve
- `packages/platform/tests/integration/mcp-production-tool-audit.test.ts` :185-197, 636-650 — strictOutputParse, the predicate Leg B reproduces because this audit cannot run locally
- `scripts/lib/e2e-web/harness.mjs` :940-956, 1540-1556 — the origin's HOLO_KEY_MCP (e2e-revoke-mcp-key) and HOLO_KEY_WEB defaults the lane relies on; gate step 2 unsets ambient values
- `.fallowrc.jsonc` :23-75 — the package-import ratchet the declared lane coupling is measured against

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs (NEW)`
- `.tmp/LIB10-003/** (NEW)`

**WRITE-PROHIBITED:**

- packages/platform/src/** - the device tasks own the surface; this lane only observes
- packages/mcp/** - the stdio consumer must pass unmodified
- packages/web/scripts/lib/platform-mcp-call.mjs - import only
- packages/web/e2e/sprint-10/bff-010-filters.test.mjs - LIB10-004
- packages/web/playwright.config.ts - LIB10-006

**SUPERSEDES:** —

## CAPABILITY CHAIN

- touches: CAP-BFF-04
- provides:
  - packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs (bun:test). It runs READ-ONLY against the held search stack and is configured by E2E_ORIGIN_URL (default http://127.0.0.1:14112), E2E_HOLO_KEY_WEB (default e2e-web-bff-key), E2E_HOLO_KEY_MCP (default e2e-revoke-mcp-key, the harness origin's MCP-scope key, harness.mjs:948), DATABASE_URL (SELECT only), and FLEET_URL. It reuses packages/web/scripts/lib/platform-mcp-call.mjs for raw calls, which handles JSON and SSE framing.
  - Leg A (listTools-validating client): an SDK Client over StreamableHTTPClientTransport with the web key calls tools/list FIRST, which turns on the SDK client's output-schema validation (sdk/dist/esm/client/index.js:486-505). It asserts list_documents and hybrid_search both advertise filters with additionalProperties:false, and that list_documents has the new description. It then calls list_documents as {}, {limit:5}, and {limit:50, filters:{category:'research'}}, and hybrid_search as {query:'latency',limit:5}, {query:'latency',limit:20,scope:'documents'}, and the same plus filters {category:'research',researchType:'deep',status:'published',isPublic:true}. Every call returns without isError and without the client's 'Structured content does not match the tool's output schema' rejection.
  - Leg B (audit stand-in): every structuredContent from Leg A parses under getTool(id).outputSchema.strict(), the exact strictOutputParse predicate (mcp-production-tool-audit.test.ts:192-197). facets appear only on documents-scope answers, and scope-omitted rows carry exactly the keys {_id, title, content, score}.
  - Leg C (strictness shape): on both tools, filters {tag:'x'} and {isPublic:'true'} return isError:true, with text containing `Unrecognized key: "tag" at filters` and `at filters.isPublic` respectively. A top-level {category:'digest'} is NOT an error on either tool.
  - Leg D (packages/mcp stdio consumer, unmodified): spawn `bun packages/mcp/src/mastra/stdio.ts` with cwd packages/mcp, PLATFORM_URL=E2E_ORIGIN_URL, and HOLO_KEY_MCP=E2E_HOLO_KEY_MCP, through the SDK's StdioClientTransport. list_documents {limit:3} and hybrid_search {query:'latency', limit:3, category:'research'} return without isError. Clean stdout is implied: the SDK client cannot parse a polluted stream.
  - Leg E (chat aliases): with DATABASE_URL and HOLO_DANGEROUS_ALLOW_PROD_DB set, getTool('browse_category').tool.execute({filters:{category:'research'}}) returns only research rows with totalCount equal to a psql count. getTool('browse_category').tool.execute({filters:{tag:'x'}}) returns Mastra's {error: true} validation object rather than throwing. getTool('knowledge_base_stats').tool.execute({}) returns facets.category equal to the psql DISTINCT list.
  - Leg F (soak-fence): evaluateReadToolSuccess('list_documents', the shapeOnly fixture from sprint29-soak-flip.test.ts:1404-1413) has schema_valid true. payloadCorrespondsToPostgres('list_documents', the live {} payload, the soak oracle SELECT from soak-fence.ts:2189-2195, seeds whose documentId is the newest document id) returns true.
  - .tmp/LIB10-003/contract.json: one boolean per leg plus the captured isError texts.
  - EXPANDED: one bun test per leg, titled exactly `LIB10-003 AC-<n> Leg <X>` (the AC's test_function), so `-t "LIB10-003 AC-<n> Leg <X>"` selects exactly that leg. Each leg opens its own connections and makes its own calls, so any single selection is self-sufficient. Leg B uses its own raw calls rather than Leg A's state.
  - EXPANDED: Leg E also runs getTool('search_knowledge_base').tool.execute with the four filters (the search alias path that FLEET_URL serves) and checks resolveToolId for all three aliases. Leg F calls the exported selectPostgresOracleForTool (soak-fence.ts:2158) for the oracle, not a copy of its SQL.
  - EXPANDED: a read-only guard helper. Each leg reads a documents fingerprint through psql before and after its calls and asserts the two are equal.
- consumes:
  - LIB10-001 and LIB10-002 device surface
  - PLAT10-001 held world
  - the scoped-key middleware's web and mcp scopes on the held origin (packages/platform/src/http/middleware/scoped-key.ts:121-146)

**Boundary contracts:**

- Read-only: no store/update/share/unshare call and no SQL write. The lane runs against the held gate database without disturbing the flows.
- An observed failure is a FIX for LIB10-001 or LIB10-002. This lane never edits platform or stdio code to go green.
- No mocks: real origin, real middleware, real stdio process, real Postgres, and real fleet for the search alias path.
- Zod failures are asserted by their real plain text, never by a JSON `code`. The SDK path gives `isError: true` with `Unrecognized key: "<key>" at filters` or `… at filters.isPublic`. The Mastra path returns `{error: true}` whose message starts `Tool input validation failed for list_documents`; Mastra names the canonical id, not the alias.
- Legs A, B, C, and F make their MCP calls through the real HTTP origin and scoped-key middleware with the web key. Leg D goes through the mcp-scope key. Only Legs B, E, and F run platform code in-process (getTool, Mastra Tool.execute, and the soak-fence functions), because those predicates exist nowhere else.
- Declared cross-package coupling: the lane imports packages/platform/src/tools/registry.ts and packages/platform/src/cutover/soak-fence.ts by relative path. Precedent: plat-017, a packages/web lane, imports scripts/lib/e2e-web/devvars.mjs. `pnpm fallow:boundaries` exits 0 because bun `.test.mjs` lanes are discovered files but not fallow entry points (checked 2026-09-17: plat-017 and bff-009 are listed files, not entry points). No packages/web product source (app/, components/, server/, lib/) may import platform. If fallow ever starts analyzing bun lanes, the fix is a harness-zone allow-list change for the config owner, not a string-eval workaround.
- Counts are cross-checked against psql at run time. If the world differs from PLAT10-001's pins (200 documents, 104 research, 26 public, a 7-document four-filter cell, 19 categories), the lane fails closed with a message naming `E2E_SEED_MODE=search` and the private database.
- .tmp/LIB10-003/contract.json is written only by a full-file run that executed all six legs. A `-t` single-leg run writes nothing, following plat-017's last-writer-wins rule.

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md
- .tmp/kb-sprint-tasks-plan/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/promotion.consolidated.json
- .tmp/kb-sprint-tasks-plan/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/expansion/mastra-planner.json
- .spec/prds/web-client/10-technical-requirements/04-api-design.md
- .spec/prds/web-client/10-technical-requirements/09-capability-chains.md
- ~/Projects/brain/docs/mcp-rules/README.md

**Interaction notes:**

- Wave C, after LIB10-001, LIB10-002, and PLAT10-001 have merged. Gate step 13 runs it against the stack held by steps 1-3; it boots nothing itself. It targets the device contract exactly as mastra-planner expanded it: LIB10-001 AC-4 and AC-6 (SDK texts, facets keys {category, researchType, status}, a description containing filters/totalCount/facets, the shapeOnly parse) and LIB10-002 AC-5 and AC-6 (a stripped top-level category, facets on every documents answer, totalResults equal to results.length). If a device lane and this lane disagree, the device task is wrong and gets a FIX. LIB10-004 runs in the same wave but writes a different file and boots its own private stack. Import paths from the lane: `../../scripts/lib/platform-mcp-call.mjs`, `../../../platform/src/tools/registry.ts`, and `../../../platform/src/cutover/soak-fence.ts`; the repo root is four levels up. Leg D's stdio server appends to /tmp/holocron-mcp.log, which is outside the repo and expected.

**Pattern:** A plat-017-shaped bun:test lane against the held origin. Pinned env uses the harness defaults. Raw JSON-RPC goes through platform-mcp-call.mjs, a listTools-primed SDK Client handles client-side validation, and a StdioClientTransport spawns the real stdio server. In-process platform calls appear only where no wire equivalent exists.

**Pattern source:** `packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs:44-104,173-190; packages/web/scripts/lib/platform-mcp-call.mjs:142-186; packages/web/server/device/mcp.ts:300-345`

**Anti-pattern:** Asserting a JSON `code` for a Zod failure; calling executePostgresMcpTool directly for a strictness leg; an in-memory server or a stand-in responder instead of the held origin; a mocked stdio platform client; writing contract.json from a partial `-t` run; any SQL write on the held database; hiding the platform import behind a string eval.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `red_first`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **LIB10-003 lane, full run (gate step 13)**: `cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs` — exit 0; `6 pass`, `0 fail`; run twice, with logs saved to .tmp/LIB10-003/green/run-1.log and run-2.log
- **Contract artifact**: `jq -c '[.legs.A, .legs.B, .legs.C, .legs.D, .legs.E, .legs.F]' /Users/justinrich/Projects/holocron/.tmp/LIB10-003/contract.json` — `[true,true,true,true,true,true]`; the file also carries the captured `Unrecognized key` and `Tool input validation failed for list_documents` texts
- **Read-only proof**: `psql "$DATABASE_URL" -Atc "select count(*), md5(string_agg(id::text||status||coalesce(is_public::text,'-')||coalesce(research_type,'-')||coalesce(category,'-')||updated_at::text, ',' order by id)) from documents"` — the same line before and after the full run, starting `200|`; both lines saved to .tmp/LIB10-003/readonly.txt
- **RED evidence**: `` R=/Users/justinrich/Projects/holocron/.claude/worktrees/lib10-003-red; git -C /Users/justinrich/Projects/holocron worktree add --detach $R 1de3fb793 && mkdir -p $R/packages/web/e2e/sprint-10 /Users/justinrich/Projects/holocron/.tmp/LIB10-003/red && cp /Users/justinrich/Projects/holocron/packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs $R/packages/web/e2e/sprint-10/ && (cd $R && pnpm install --frozen-lockfile) && createdb -h 127.0.0.1 -p 5432 holocron_test_s10_lib10_003_red; then, with no other stack held, run in $R terminal 1: `DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_lib10_003_red HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_SEED_MODE=search E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold`; and in $R terminal 2: the full-run command with DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_lib10_003_red, piped to `tee /Users/justinrich/Projects/holocron/.tmp/LIB10-003/red/lane.log`; then stop the stack with Ctrl-C. The worktree's cleanup belongs to the orchestrator, because subagents may not change worktree lifecycle. `` — the lane exits non-zero. AC-1 fails on the missing `filters` in the advertised schema, AC-2 on missing facets on documents answers, AC-3 on `{tag: 'x'}` being accepted, and AC-5 on the ignored research filter (50 unfiltered rows, no totalCount). AC-4 and AC-6 pass as regression guards. No contract.json is written on a failing run.
- **Lint (the web pre-commit glob skips .mjs, so name the file)**: `pnpm --filter @holocron/web exec biome check e2e/sprint-10/mcp-010-surface-contract.test.mjs` — exit 0
- **Package boundaries**: `pnpm fallow:boundaries` — exit 0; `fallow list --entry-points | grep mcp-010` prints nothing, which records why the declared lane coupling is not an edge
- **Scope**: `git diff --name-only main...HEAD` — only packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs and .tmp/LIB10-003/**; `git diff --name-only main...HEAD -- packages/mcp packages/platform` prints nothing
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: mcp-planner · implementer: mcp-implementer · reviewer: mcp-reviewer
- rationale: Protocol-level verification is MCP-suite work: SDK validation error shapes, client-side output-schema validation after tools/list, the stdio transport, and alias resolution. This lane stands in for mcp-production-tool-audit.test.ts, which cannot run on this laptop: it needs HOLO_KEY_MCP and names holocron_nonprod (test:218-231; LIB09-001 finding). None of the other four proposals verifies these consumers, and each one breaks differently if a device task gets the contract wrong; see seam_validation.

## EVIDENCE GATES

- requires_tests: True · requires_red_evidence: True · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: LIB10-001, LIB10-002, PLAT10-001 · blocks: —

## CODING STANDARDS

- AGENTS.md
- packages/web/AGENTS.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/mcp-rules/README.md

## NOTES

- human_test_hook: Gate step 13: `bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs` prints `0 fail`.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB10-003",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "held_facet_world": {
   "description": "The stack held by gate steps 1-3: `E2E_SEED_MODE=search E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` on the private database holocron_test_s10_gate. The harness runs the real `holo.ts seed:e2e --reset --search-corpus` with PLAT10-001's facet overlay and the real fleet embedding pass. The origin serves /mcp on http://127.0.0.1:14112 with web key e2e-web-bff-key and MCP-scope key e2e-revoke-mcp-key.",
   "seed_method": "cli",
   "records": [
    "`200` documents; gate step 4's psql prints `104|68|35|26|174|1`",
    "category research + researchType deep + status published + is_public true = `7` documents; the same cell without is_public = `35`, of which `6` have a passage matching websearch_to_tsquery('english','latency')",
    "`19` distinct categories in JS sort order: academic, ai-roi, business, cli, competitive-analysis, database, deep-research, digest, factual, framework, general, libraries, patterns, platforms, research, service, technical-analysis, tool, transcript",
    "research types `deep,quick,web` and statuses `archived,draft,published` (gate step 5)",
    "category deep-research = `1` row, document 2, titled `E2E Document 2 (deep-research)`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the held facet world and an MCP SDK 1.30.0 Client connected to the origin over Streamable HTTP with the web key WHEN the client calls tools/list first, then list_documents three times and hybrid_search three times THEN both tools advertise filters with additionalProperties false, the list_documents description names filters, totalCount, and facets, and all six answers pass the client's own output-schema validation with counts 50/200, 5/200, 50/104, 5, 20, and 7",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs",
   "test_function": "LIB10-003 AC-1 Leg A",
   "verify": "cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t \"LIB10-003 AC-1 Leg A\"",
   "test_tier": "integration",
   "verification_service": "real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545; client-side output validation by the SDK Client after tools/list",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545; client-side output validation by the SDK Client after tools/list",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the nested filters schema is absent or non-strict, so tools/list advertises no `additionalProperties: false` under filters",
      "an output field (totalCount or facets) is emitted but undeclared, so the listTools-primed client rejects the payload",
      "the registry description is unchanged from `List documents with pagination`",
      "the device answer is a stub or a hardcoded page, so the counts differ from psql (`200`, `104`, `7`)"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "held_facet_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "connect the SDK Client (StreamableHTTPClientTransport, Authorization: Bearer e2e-web-bff-key) and call `tools/list`",
        "call list_documents `{}`, then `{limit: 5}`, then `{limit: 50, filters: {category: 'research'}}`",
        "run `SELECT count(*) FROM documents` and `SELECT count(*) FROM documents WHERE category = 'research'` through the read-only psql helper"
       ]
      },
      "end_state": {
       "must_observe": [
        "`list_documents.inputSchema.properties.filters.additionalProperties === false`",
        "the list_documents description contains `filters`, `totalCount`, and `facets`",
        "`{}` returns `50` rows with `totalCount: 200`, equal to psql `count(*)`",
        "`{limit: 5}` returns `5` rows with `totalCount: 200`",
        "`{limit: 50, filters: {category: 'research'}}` returns `50` rows, every row `category: 'research'`, with `totalCount: 104`",
        "client-side output-schema rejections across the `3` list calls: `0`"
       ],
       "must_not_observe": [
        "`Structured content does not match the tool's output schema` thrown by the client",
        "the old description `List documents with pagination`",
        "an empty filters slot: `list_documents.inputSchema.properties.filters` is undefined (the pre-change start signature)",
        "a different documents fingerprint after the leg than before it (the lane wrote to the held world)"
       ]
      }
     },
     {
      "start_ref": "held_facet_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "on the same connection, call hybrid_search `{query: 'latency', limit: 5}`",
        "call hybrid_search `{query: 'latency', limit: 20, scope: 'documents'}`",
        "call hybrid_search `{query: 'latency', limit: 20, scope: 'documents', filters: {category: 'research', researchType: 'deep', status: 'published', isPublic: true}}`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`hybrid_search.inputSchema.properties.filters.additionalProperties === false`",
        "scope omitted returns `5` rows with `searchMethod: 'hybrid'`",
        "scope documents returns `20` rows with `totalResults: 20`",
        "the four-filter call returns `7` rows with `totalResults: 7`, every row `isPublic: true` and `category: 'research'`"
       ],
       "must_not_observe": [
        "`totalResults: 20` on the four-filter call (the silent-strip start signature)",
        "a row with `isPublic: false` under `isPublic: true`",
        "an isError result or `0` rows on any of the `3` search calls",
        "a different documents fingerprint after the leg than before it (the lane wrote to the held world)"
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
   "description": "GIVEN the held facet world WHEN the lane makes the same six calls as raw JSON-RPC through mcpCallTool and parses each structuredContent with getTool(id).outputSchema.strict() THEN all six parse; the five list and documents-scope answers carry facets whose keys are category, researchType, and status and whose values equal psql DISTINCT; the scope-omitted answer carries no facets and only source-row keys",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs",
   "test_function": "LIB10-003 AC-2 Leg B",
   "verify": "cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t \"LIB10-003 AC-2 Leg B\"",
   "test_tier": "integration",
   "verification_service": "real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545; strict parse with the platform registry's own Zod output schemas (in-process import of packages/platform/src/tools/registry.ts)",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545; strict parse with the platform registry's own Zod output schemas (in-process import of packages/platform/src/tools/registry.ts)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "an undeclared top-level field is emitted, so `.strict()` fails",
      "facets are derived from the returned page, so the `{limit: 5}` answer lists fewer than `19` categories",
      "facets are emitted on the scope-omitted path, changing the four-field sources shape",
      "facets are hardcoded or empty instead of read from the whole documents table"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "held_facet_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call list_documents `{}`, `{limit: 5}`, and `{limit: 50, filters: {category: 'research'}}` through mcpCallTool with the web key",
        "call hybrid_search `{query: 'latency', limit: 5}`, `{query: 'latency', limit: 20, scope: 'documents'}`, and the same with the four filters",
        "parse each `result.structuredContent` with `getTool(<tool>).outputSchema.strict().safeParse`",
        "read `SELECT DISTINCT category`, `research_type`, and `status` (non-null) through psql and JS-sort them"
       ]
      },
      "end_state": {
       "must_observe": [
        "strict-parse failures across the `6` live answers: `0`",
        "`Object.keys(facets).sort()` equals `['category', 'researchType', 'status']` on each of the `5` answers that carry facets",
        "`facets.category` equals the `19`-value psql list from `academic` to `transcript`, including on the `{limit: 5}` answer",
        "`facets.researchType` equals `['deep', 'quick', 'web']`, and `facets.status` equals `['archived', 'draft', 'published']`",
        "every scope-omitted row's keys are a subset of `['_id', 'content', 'score', 'title']`"
       ],
       "must_not_observe": [
        "a `facets` key on the scope-omitted hybrid_search answer",
        "an undeclared key such as `total`, or an `isPublic` array, inside facets",
        "an empty `facets.category` array (`[]`)",
        "a different documents fingerprint after the leg than before it (the lane wrote to the held world)"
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
   "description": "GIVEN the held facet world WHEN each tool is called over the web key with filters {tag:'x'}, with filters {isPublic:'true'}, and with a top-level category THEN the first two return isError:true carrying the SDK plain text that names the offending path, and the top-level category call succeeds with an unfiltered answer",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs",
   "test_function": "LIB10-003 AC-3 Leg C",
   "verify": "cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t \"LIB10-003 AC-3 Leg C\"",
   "test_tier": "integration",
   "verification_service": "real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545; the SDK's own input validation in McpServer (no gateway JSON wrapper)",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545; the SDK's own input validation in McpServer (no gateway JSON wrapper)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the nested filters object is non-strict, so the unknown key is stripped and the call returns `50` or `20` unfiltered rows",
      "strictness is applied at the top level, so the stdio-shaped `category` call errors",
      "the lane asserts a JSON `code` that the SDK never sends (a stubbed expectation)"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "held_facet_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call list_documents `{limit: 50, filters: {tag: 'x'}}` through mcpCallTool with `allowIsError: true`",
        "call list_documents `{limit: 50, filters: {isPublic: 'true'}}` the same way",
        "call list_documents `{limit: 50, category: 'digest'}` (the top-level browse_category shape)"
       ]
      },
      "end_state": {
       "must_observe": [
        "`{filters: {tag: 'x'}}` returns `isError: true` with text containing `Unrecognized key: \"tag\" at filters`",
        "`{filters: {isPublic: 'true'}}` returns `isError: true` with text containing `at filters.isPublic`",
        "top-level `{category: 'digest'}` is not an error and returns `50` rows with `totalCount: 200`"
       ],
       "must_not_observe": [
        "a successful `50`-row answer for `{filters: {tag: 'x'}}` (the silent-strip start signature)",
        "an isError text that parses as JSON `{code, message}`",
        "an isError result, or `0` rows, for the top-level category call",
        "a different documents fingerprint after the leg than before it (the lane wrote to the held world)"
       ]
      }
     },
     {
      "start_ref": "held_facet_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call hybrid_search `{query: 'latency', limit: 20, scope: 'documents', filters: {tag: 'x'}}` with `allowIsError: true`",
        "call hybrid_search `{query: 'latency', limit: 20, scope: 'documents', filters: {isPublic: 'true'}}` the same way",
        "call hybrid_search `{query: 'latency', limit: 5, category: 'digest'}` (the packages/mcp stdio shape)"
       ]
      },
      "end_state": {
       "must_observe": [
        "the tag call returns `isError: true` with text containing `Unrecognized key: \"tag\" at filters`",
        "the string isPublic call returns `isError: true` with text containing `at filters.isPublic`",
        "the stdio-shaped call returns `5` rows with `searchMethod: 'hybrid'` and no isError"
       ],
       "must_not_observe": [
        "`20` rows returned for `{filters: {tag: 'x'}}` (the silent-strip start signature)",
        "`Unrecognized key: \"category\"` on the top-level call",
        "an empty result (`0` rows) for the stdio-shaped call",
        "a different documents fingerprint after the leg than before it (the lane wrote to the held world)"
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
   "description": "GIVEN the held facet world and the unmodified packages/mcp stdio server WHEN the lane spawns the server through StdioClientTransport with PLATFORM_URL set to the origin and the MCP-scope key, lists its tools, and calls list_documents {limit:3} and hybrid_search {query:'latency', limit:3, category:'research'} THEN tools/list names both tools, list_documents returns the newest 3 documents in Postgres order, and hybrid_search returns 3 results; neither call is an error",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs",
   "test_function": "LIB10-003 AC-4 Leg D",
   "verify": "cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t \"LIB10-003 AC-4 Leg D\"",
   "test_tier": "integration",
   "verification_service": "the real packages/mcp stdio server (bun, spawned child process, unmodified) → real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545, authenticated with the mcp-scope key e2e-revoke-mcp-key",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real packages/mcp stdio server (bun, spawned child process, unmodified) → real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545, authenticated with the mcp-scope key e2e-revoke-mcp-key",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "top-level input strictness rejects the stdio server's `category`, so hybrid_search returns `INTERNAL_SERVER_ERROR: MCP error -32602`",
      "the stdio server is disconnected from the origin (a wrong PLATFORM_URL or key), so the calls return `PLATFORM_UNREACHABLE`",
      "the stdio server writes logs to stdout, so the JSON-RPC stream is corrupted and the client cannot connect",
      "a stubbed platform client answers instead of the real origin, so the ids differ from psql"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "held_facet_world",
      "action": {
       "actor": "cli_user",
       "steps": [
        "spawn `bun packages/mcp/src/mastra/stdio.ts` with cwd `packages/mcp`, `PLATFORM_URL=http://127.0.0.1:14112`, and `HOLO_KEY_MCP=e2e-revoke-mcp-key` through StdioClientTransport, then connect an SDK Client",
        "call `tools/list` on the stdio server",
        "call list_documents `{limit: 3}` and hybrid_search `{query: 'latency', limit: 3, category: 'research'}`",
        "read `SELECT id::text FROM documents ORDER BY created_at DESC, id DESC LIMIT 3` through psql"
       ]
      },
      "end_state": {
       "must_observe": [
        "the stdio server's `tools/list` includes `list_documents` and `hybrid_search`",
        "list_documents `{limit: 3}` returns `3` rows whose ids equal the `3` psql ids in order",
        "hybrid_search `{query: 'latency', limit: 3, category: 'research'}` returns `3` results, and `isError` is not `true`"
       ],
       "must_not_observe": [
        "`isError: true` or `INTERNAL_SERVER_ERROR: MCP error -32602` from either call (a top-level strictness regression)",
        "an empty result list (`0` rows) from either call",
        "a connection failure caused by non-JSON output on the stdio server's stdout",
        "a different documents fingerprint after the leg than before it (the lane wrote to the held world)"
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
   "description": "GIVEN the held facet world with DATABASE_URL, HOLO_DANGEROUS_ALLOW_PROD_DB=1, and FLEET_URL set in the lane process WHEN the lane runs getTool('browse_category'), getTool('knowledge_base_stats'), and getTool('search_knowledge_base') tool.execute with filter inputs, exactly as the chat knowledge specialist binds them THEN the aliases resolve to list_documents and hybrid_search, the research filter returns 104 by count with only research rows, an unknown key returns Mastra's {error: true} object, knowledge_base_stats carries the 19-category vocabulary, and the four-filter search alias returns 7 public rows",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs",
   "test_function": "LIB10-003 AC-5 Leg E",
   "verify": "cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t \"LIB10-003 AC-5 Leg E\"",
   "test_tier": "integration",
   "verification_service": "platform tool registry + @mastra/core 1.50.1 Tool.execute (validateToolInput) in-process → the real Postgres executor on holocron_test_s10_gate (read tools only) + the real LiteLLM fleet 127.0.0.1:4545 for the search alias",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "platform tool registry + @mastra/core 1.50.1 Tool.execute (validateToolInput) in-process → the real Postgres executor on holocron_test_s10_gate (read tools only) + the real LiteLLM fleet 127.0.0.1:4545 for the search alias",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the alias map entry is removed, so getTool('browse_category') throws `unknown tool`",
      "the chat path bypasses Mastra's validator, so the unknown key is silently stripped and `50` unfiltered rows return",
      "list_documents ignores filters (the pre-change behavior), leaving the research call unchanged at `50` unfiltered rows with no totalCount",
      "the search alias is stubbed or the fleet is disconnected (it must fail closed with `ROLE_UNAVAILABLE`, never return an empty page)"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "held_facet_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "assert `resolveToolId('browse_category')`, `resolveToolId('knowledge_base_stats')`, and `resolveToolId('search_knowledge_base')`",
        "run `getTool('browse_category').tool.execute({filters: {category: 'research'}})` and `SELECT count(*) FROM documents WHERE category = 'research'`",
        "run `getTool('browse_category').tool.execute({filters: {tag: 'x'}})`",
        "run `getTool('knowledge_base_stats').tool.execute({})`",
        "run `getTool('search_knowledge_base').tool.execute({query: 'latency', limit: 20, scope: 'documents', filters: {category: 'research', researchType: 'deep', status: 'published', isPublic: true}})`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the first two aliases resolve to `list_documents`, and `search_knowledge_base` resolves to `hybrid_search`",
        "the research filter returns `50` rows, all `category: 'research'`, with `totalCount: 104` equal to psql `count(*)`",
        "the tag input returns an object with `error: true` whose message starts `Tool input validation failed for list_documents`",
        "knowledge_base_stats returns `facets.category` equal to the `19`-value psql DISTINCT list",
        "the search alias returns `7` rows, every row `isPublic: true`"
       ],
       "must_not_observe": [
        "`50` unfiltered rows with no `totalCount` for the research filter (the pre-change start signature)",
        "a thrown exception instead of the `{error: true}` object for the unknown key",
        "an empty `facets` block, or `0` rows, from knowledge_base_stats",
        "a different documents fingerprint after the leg than before it (the lane wrote to the held world)"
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
   "description": "GIVEN the held facet world and the sprint29 shapeOnly fixture WHEN the lane evaluates the fixture with evaluateReadToolSuccess, then checks the live {} list_documents answer against selectPostgresOracleForTool with payloadCorrespondsToPostgres and evaluateReadToolSuccess THEN the fixture stays schema_valid true, and the live payload (carrying totalCount 200 and facets) corresponds to the soak oracle, so the soak verdict is ok",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs",
   "test_function": "LIB10-003 AC-6 Leg F",
   "verify": "cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t \"LIB10-003 AC-6 Leg F\"",
   "test_tier": "integration",
   "verification_service": "real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545; soak-fence evaluateReadToolSuccess / selectPostgresOracleForTool / payloadCorrespondsToPostgres in-process against the same database",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real held origin http://127.0.0.1:14112 (Hono + scoped-key middleware + MCP SDK 1.30.0 stateless gateway) over Streamable HTTP, backed by real Postgres (holocron_test_s10_gate, read-only) and the real LiteLLM fleet 127.0.0.1:4545; soak-fence evaluateReadToolSuccess / selectPostgresOracleForTool / payloadCorrespondsToPostgres in-process against the same database",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "totalCount or facets is declared required, so the shapeOnly fixture flips to `schema_valid: false`",
      "the unfiltered list order or default limit changed, so the id intersection with the soak oracle is empty",
      "the payload is a stub or a hardcoded page that the independent SELECT cannot match"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "held_facet_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "evaluate `evaluateReadToolSuccess('list_documents', {status: 200, isError: false, payload: {documents: [{id: 'x'}], hasMore: false}, rawByteLength: 40, raw: '{\"documents\":[{\"id\":\"x\"}],\"hasMore\":false}'})`",
        "call list_documents `{}` through mcpCallTool with the web key and keep `result.structuredContent` and the raw text",
        "call `selectPostgresOracleForTool('list_documents', seeds, {databaseUrl})` with `seeds.documentId` set to the first returned id",
        "evaluate `payloadCorrespondsToPostgres` and `evaluateReadToolSuccess(…, {oracle, seeds, oracleOk: true})` on the live payload"
       ]
      },
      "end_state": {
       "must_observe": [
        "the shapeOnly fixture gives `schema_valid: true`, `postgres_backed: false`, `ok: false`, as sprint29-soak-flip.test.ts:1404-1413 expects",
        "the soak oracle returns `ok: true` with `50` documents",
        "`payloadCorrespondsToPostgres` returns `true` for the live payload, which carries `totalCount: 200` and a `facets` block",
        "`evaluateReadToolSuccess` on the live payload gives `ok: true`, `schema_valid: true`, `postgres_backed: true`"
       ],
       "must_not_observe": [
        "`schema_valid: false` on the shapeOnly fixture (the required-field regression signature)",
        "`correspondence_matched: false` on the live payload",
        "an empty oracle (`0` documents)",
        "a different documents fingerprint after the leg than before it (the lane wrote to the held world)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "tools/list advertises `additionalProperties: false` under filters for list_documents and hybrid_search, and the list_documents description contains filters, totalCount, and facets.",
   "verify": "cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t \"LIB10-003 AC-1 Leg A\"",
   "maps_to_ac": "AC-1"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "A tools/list-primed SDK Client accepts all six changed answers: 50/200, 5/200, 50/104, 5 rows, 20 rows, and 7 public research rows.",
   "verify": "cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t \"LIB10-003 AC-1 Leg A\"",
   "maps_to_ac": "AC-1"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "All six live answers parse under getTool(id).outputSchema.strict(). facets appear on the five list and documents-scope answers with exactly the psql vocabularies, and never on the scope-omitted answer.",
   "verify": "cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t \"LIB10-003 AC-2 Leg B\"",
   "maps_to_ac": "AC-2"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "On both tools, {tag:'x'} and {isPublic:'true'} return isError with `Unrecognized key: \"tag\" at filters` and `at filters.isPublic`, while a top-level category is stripped and the call succeeds.",
   "verify": "cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t \"LIB10-003 AC-3 Leg C\"",
   "maps_to_ac": "AC-3"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The unmodified packages/mcp stdio server, using the mcp-scope key, lists both tools, returns the 3 newest documents in psql order, and returns 3 search results without isError.",
   "verify": "cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t \"LIB10-003 AC-4 Leg D\"",
   "maps_to_ac": "AC-4"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The browse_category, knowledge_base_stats, and search_knowledge_base aliases resolve to the changed tools. Mastra validation applies the research filter (104), refuses an unknown key with {error: true}, and the four-filter search alias returns 7 public rows.",
   "verify": "cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t \"LIB10-003 AC-5 Leg E\"",
   "maps_to_ac": "AC-5"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "The sprint29 shapeOnly fixture stays schema_valid true, and the live {} list_documents payload corresponds to the soak-fence oracle with ok true.",
   "verify": "cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t \"LIB10-003 AC-6 Leg F\"",
   "maps_to_ac": "AC-6"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "Every leg leaves the held documents fingerprint (count plus md5 over id, status, is_public, research_type, category, and updated_at) unchanged.",
   "verify": "cd /Users/justinrich/Projects/holocron && env DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs -t \"LIB10-003 AC-\"",
   "maps_to_ac": "AC-1"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LIB10-003",
  "commit_sha": "f68aa9399b9179aa57cd5ce1c3a120efe6531441",
  "done": "Landed packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs (834 lines, bun:test) plus committed RED/GREEN evidence under .tmp/LIB10-003/ in commit f68aa9399 (merged to main as 7c8f650ce): a read-only six-leg lane with per-leg documents-fingerprint guards that proves the changed list_documents/hybrid_search surface through every non-web consumer — tools/list-primed SDK Client over Streamable HTTP (Leg A: strict filters advertised additionalProperties:false, six answers 50/200, 5/200, 50/104, 5, 20, 7, zero client output-schema rejections), strict registry output parses with facets exactly on the five list/documents answers and absent on scope-omitted (Leg B), SDK plain-text nested strictness with stripped top-level category (Leg C), the unmodified packages/mcp stdio server spawned via StdioClientTransport through the real origin on the mcp-scope key (Leg D), the chat aliases through Mastra validateToolInput in-process (Leg E), and the soak-fence oracle guards (Leg F); RED was captured on a 1de3fb793 overlay with private database holocron_test_s10_lib10_003_red (A/B/C/E fail on the named start signatures, D/F pass), GREEN ran twice 6 pass/0 fail over the held origin on holocron_test_s10_gate with contract.json all six legs true and an unchanged fingerprint 200|782d52c2b378930fe15134abc6c36531 across both runs.",
  "deviations": [
    "Leg F drops the AC-6 prose's live-payload observations (totalCount 200 and a facets block, mcp-010-surface-contract.test.mjs:774-780 now asserts documents length 50 instead) because the task's own success state requires 'the D and F regression guards pass on both sides' and those assertions fail on the pre-change base SHA — the observations stay covered by Leg A (totalCount 200) and Leg B (facets).",
    "contract.json carries more than the required legs-plus-error-texts: per-leg capture digests (counts, facet vocabularies, stdio ids, verdict objects) were added to satisfy the AC evidence 'api_response capture required' flags without a second artifact file.",
    "RED/GREEN evidence was duplicated into the worktree's .tmp/LIB10-003/cycle-1/ layout (in addition to the orchestrator-protocol paths under the main repo's .tmp/LIB10-003/) so the committed evidence obeys the worktree-only write rule."
  ],
  "concerns": [
    "Any future boot of the held gate stack inherits the session's ambient HOLO_KEY_MCP=replace-me-mcp-key, and the harness lets ambient win (scripts/lib/e2e-web/harness.mjs:948), which makes the mcp-scope key e2e-revoke-mcp-key 401 on /mcp and fails Leg D for infrastructure reasons — boots must use `env -u HOLO_KEY_MCP -u HOLO_KEY_WEB` (I hit and diagnosed exactly this).",
    "The readonly.txt proof compares fingerprints within one boot only; every boot re-runs seed:e2e --reset, which rewrites updated_at and changes the md5, so a fingerprint taken across two different boots will legitimately differ and must not be read as a write.",
    "Leg D spawns the stdio server with a minimal env allowlist {PATH, HOME, PLATFORM_URL, HOLO_KEY_MCP} (mcp-010-surface-contract.test.mjs:617-625); if packages/mcp/src/mastra/stdio.ts ever requires another env var to boot, the leg fails at connect rather than naming the missing variable.",
    "Leg B/F reproduce the audit's strictOutputParse by feature-detecting .strict() on the Zod schema (mcp-010-surface-contract.test.mjs:237-244); a future registry migration to z.strictObject()-only schemas without a .strict() method silently degrades those legs to non-strict parses."
  ],
  "findings": [
    "psql does not read the DATABASE_URL environment variable — a helper that only exports it silently connects to the local socket with the OS username as database (failed as `database \"justinrich\" does not exist`); the URL must be the first connection argument, now documented at mcp-010-surface-contract.test.mjs:88.",
    "A fresh worktree cannot hold the e2e stack until D1 auth tables exist: `npx wrangler d1 migrations apply DB --local` from packages/web (migration packages/web/migrations/0001_auth_tables.sql, documented at packages/web/wrangler.jsonc:46-47) — without it the operator credential bootstrap answers 500 (missing user/session/account/verification/rateLimit tables) and the harness exits 5 instead of holding; the task's RED protocol omits this step and I applied it in both worktrees.",
    "`pnpm e2e:web --hold` under a task runner releases and cleans up instantly because the background process's stdin is closed at spawn; the documented `(sleep 7200) |` prefix (packages/web/e2e/sprint-07/plat-017-web-scope-first-contact.test.mjs:18) is mandatory for held boots.",
    "The origin's /health reported status:\"degraded\" while db.ready, postgres.ready and fleet.ready were all true and the world pins verified (200/104/7) — degraded is the fleet-roles label, not a blocker, and does not affect the lane.",
    "Confirmed end to end that SDK input-validation failures surface as plain text `MCP error -32602: Input validation error: Invalid arguments for tool <name>: <issue> at <path>` (issue formatting in node_modules/@modelcontextprotocol/sdk/dist/esm/server/zod-compat.js:141-152) and Mastra returns {error:true} whose message names the canonical id, never the alias — captured verbatim in the committed contract.json."
  ],
  "scope_impact": [
    {
      "target": "TASK-LIB10-003",
      "found": "The ORCHESTRATOR VERIFICATION PROTOCOL's RED command sequence boots the overlay stack without two setup steps that are load-bearing: the packages/web D1 local migration and unsetting ambient HOLO_KEY_MCP/HOLO_KEY_WEB.",
      "change": "Insert `npx wrangler d1 migrations apply DB --local` (from packages/web) after `pnpm install --frozen-lockfile`, and prefix both the terminal-1 hold command and the terminal-2 lane command with `env -u HOLO_KEY_MCP -u HOLO_KEY_WEB`; also note the `(sleep 7200) |` stdin prefix for any scripted hold."
    },
    {
      "target": "GATE:sprint-10 gate step 13 (and any rerun of steps 1-3)",
      "found": "The held-stack boot that gate step 13 depends on will silently bind the wrong MCP key if an ambient HOLO_KEY_MCP is exported, turning Leg D into a 401 failure that looks like a device regression.",
      "change": "Make the gate's stack-boot step explicitly unset HOLO_KEY_MCP/HOLO_KEY_WEB (the gate step 2 unset rule) and record the origin's key fingerprints in the gate evidence so a wrong-key boot is detectable."
    }
  ],
  "feedback": [
    "AC-6's literal prose ('the live payload, which carries totalCount 200 and a facets block') contradicts the success state's 'D and F regression guards pass on both sides' — write regression-guard ACs without GREEN-only field observations, or split the guard leg from the device-contract probe leg.",
    "The RED protocol should enumerate environment setup exhaustively (D1 migration, ambient key unset, stdin-hold pattern); a literal first run fails with a bootstrap 500 and a Leg D 401, which read like broken device code rather than missing infra and cost a full diagnose cycle.",
    "Everything else in the task file held up under execution: the pinned counts (200/104/7, 19 categories, deep/quick/web, archived/draft/published), the SDK and Mastra error-text pins, the psql verify strings, the reading-list line references, and the per-leg `-t` self-sufficiency were all accurate, and the WRITE-ALLOWED boundary needed no widening."
  ]
}
```
