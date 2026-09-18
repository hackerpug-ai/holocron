# LIB10-004 — BFF documents.list forwards strict chip filters and returns totalCount and facets; documents.search returns facets; both reject unknown filter keys before any device hop

> Sprint: [`sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants`](./SPRINT.md) · Sequence: 10 · Wave: C
> AGENT: planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer
> POINTS: 5 · TYPE: INFRA · PRIORITY: P1
> Status: ✅ Completed

Commit: 1b56bddf67602c7e806c46dc0fcf0a5aa0cd386d
> PROPOSED-BY: trpc-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-17) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer

## BACKGROUND

Carry the chips across the BFF seam without interpreting them. Extract one strict filters schema: category, researchType and status are z.string().min(1).optional(); isPublic is z.boolean().optional(); the object is .strict().default({}). Use it on both procedures. Add filters to documents.list and forward them through fetchDocumentList the same way fetchDocumentSearch does, omitting the key when no entry is set. Parse totalCount, facets and the two new list-row fields fail-closed, and add facets to the search result. parseDeviceList and parseDeviceSearch must check the rows and the totalCount/facets block separately, so each check can fail on its own.

Write bff-010 on bff-009's private-stack boot shape: fleet preflight; a run-scoped PG18 cluster with a holocron_test* database; the real `seed:e2e --reset --search-corpus --json` (PLAT10-001's overlay); HOLO_DANGEROUS_ALLOW_PROD_DB=1 on the origin; workerd D1 plus a real BetterAuth sign-in; the real mounted /api/trpc. The real origin sits behind two taps:
- the shared wire-capture fixture, which counts /mcp entries structurally (LIB09-003);
- a lane-local HTTP pass-through that forwards every request and every streamed response to the real origin unchanged, and records each tools/call's params.arguments.

Every list leg passes limit:50 (the page's LIBRARY_LIST_INPUT) unless it says otherwise.

List legs:
- {limit:50}: totalCount 200 and 50 rows. Facets hold 19 categories, researchType [deep, quick, web] and status [archived, draft, published].
- {} with the default limit: 25 rows and totalCount 200. The default stays unchanged for bff-003 and plat-017.
- {category:'deep-research'}: totalCount 1, document 2.
- {category:'research'}: 104. The 50 ids equal the Postgres prefix ordered by created_at DESC, id DESC.
- {category:'research', researchType:'deep', status:'published'}: 35, exactly the Postgres ids.
- {isPublic:true}: 26, exactly the Postgres ids.
- {isPublic:false}: 174, and all 50 rows are private in Postgres.

Search legs:
- 'latency' with the three filters returns 20 rows. They match a direct mcpCallTool call (throwOnError, identical arguments) in ids, order, totalResults and facets. Every returned id's Postgres row also satisfies all three predicates.
- Adding isPublic:true returns 7 rows, equal to the Postgres four-predicate set and to the direct call.

Recorded-argument legs:
- The no-chip search's argument keys are exactly {limit, query, scope}.
- The no-chip list's argument keys are exactly {limit}.
- Each filtered call carries exactly the filters object the lane sent.

Zod runs before the device hop. On either procedure, an unknown filter key ({tag:'x'}) or a non-boolean isPublic ('true') returns BAD_REQUEST with zero new /mcp entries.

Fail-closed parsing uses a stand-in HTTP responder that answers in place of the device, for these four legs only. Each returns BAD_GATEWAY:
- a well-formed list answer missing totalCount;
- facets.category sent as a string;
- a search answer with valid facets and one half-row;
- a search answer with valid rows and no facets.

RED today: the list legs return the unfiltered page with no totalCount, and the unknown-key legs return 200. Seal RED under .tmp/LIB10-004/. Re-run bff-003 and bff-009 unmodified; both must still pass. Command: `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs` → `0 fail`.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST omit the `filters` tool argument when no entry is defined (isPublic:false counts as defined), so no-chip list and search calls stay byte-identical to today and sprint 09's parity and POST window hold.
- MUST: MUST run the lane on its own run-scoped private cluster (database holocron_test_s10_lib10_004, HOLO_DANGEROUS_ALLOW_PROD_DB=1 on the lane origin only). Never use holocron_nonprod or the held gate database holocron_test_s10_gate.
- NEVER: NEVER filter, count, sort, default, or derive facets in the BFF. totalCount, facets, and row order leave exactly as the device sent them, and a missing or malformed totalCount or facets block is BAD_GATEWAY, never `0`, rows.length, or `[]`.
- NEVER: NEVER let the lane-local malformed-answer responder answer a success leg. Only the four fail-closed parsing legs use it; every list, search, parity, and argument leg runs against the real origin, real Postgres, and the real fleet.
- STRICTLY: STRICTLY validate one strict filters Zod object on BOTH procedures before any device hop. An unknown key or a non-boolean isPublic is BAD_REQUEST with zero /mcp POSTs.

## SPECIFICATION

**Objective:** Carry the Library's chip filters across the BFF seam without interpreting them. documents.list gains the strict filters object and returns the device's own filtered totalCount, archive-wide facets, and each row's category and researchType. documents.search gains strictness and the same facets. Both reject bad filter input before the device hop and fail closed on any malformed device answer. Prove it with the bff-010 bun lane over a private real stack seeded with PLAT10-001's facet world.

**Success state:** `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs` exits 0 with a summary reading `0 fail`, and every leg is green: list totals 200 / 1 / 104 / 35 / 26 / 174 equal psql, with facets of 19 categories, [deep, quick, web], and [archived, draft, published]; the procedure default returns 25 rows; both chip searches (20 rows, then 7) equal the direct hybrid_search call in ids, order, totalResults, and facets, with 0 predicate violations; the tap records {limit, query, scope} and {limit} for no-chip calls and the exact filters object on filtered calls; the 4 bad-input calls are BAD_REQUEST with a 0 /mcp POST delta; the 4 malformed-answer legs are BAD_GATEWAY. RED and GREEN evidence live under .tmp/LIB10-004/. bff-003 and bff-009 still pass unmodified. `pnpm typecheck` and biome are clean in packages/web. `git diff --name-only` stays inside guardrails.write_allowed.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **facet_search_world** (cli): A run-scoped PRIVATE Postgres 18 + pgvector cluster started by the lane itself on a random loopback port (database holocron_test_s10_lib10_004; never the shared :5432 holocron_nonprod, never the held gate database), seeded by the REAL CLI entrypoint `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json`, which carries PLAT10-001's facet overlay and embeds every passage through the real fleet. The seed self-report must read documents=200, document_assets=6, nullEmbeddingCount=0, or the lane fails closed in beforeAll.
  - seed self-report: documents=200, document_assets=6, nullEmbeddingCount=0
  - psql over the lane cluster prints `104|68|35|26|174|1` for research / +deep / +published / is_public / not is_public / category deep-research
  - category `deep-research` holds exactly 1 row: id `00000000-0000-4000-8000-b00000000002`, title `E2E Document 2 (deep-research)`, is_public true
  - distinct research_type = `deep,quick,web`; distinct status = `archived,draft,published`; 19 distinct categories
  - 7 public rows sit inside the 35-row research + deep + published cell; 6 cell documents have a passage matching websearch_to_tsquery('english','latency')
- **signed_in_operator** (public_api): An operator account created and signed in through the REAL mounted /api/auth routes over the lane's workerd-local D1 (getPlatformProxy + BetterAuth migrations), yielding a real better-auth session cookie for every /api/trpc call. Never addCookies, never INSERT INTO.
  - operator@holocron.local signed up and signed in via /api/auth/sign-up/email then /api/auth/sign-in/email
  - 1 better-auth session cookie jar driving documents.list and documents.search over /api/trpc

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — documents.list forwards the chip filters and returns the device's filtered totalCount, rows, and facet vocabulary

**GIVEN** the bff-010 lane is booted on facet_search_world (private cluster, real seed CLI, real fleet), the real origin sits behind the wire-capture fixture and the lane's body-recording tap, and signed_in_operator holds a real session cookie  
**WHEN** documents.list is driven over the real mounted /api/trpc with {limit:50}, {limit:50, filters:{category:'deep-research'}}, {limit:50, filters:{category:'research'}}, {limit:50, filters:{category:'research', researchType:'deep', status:'published'}}, and {} (the procedure default), and each answer is compared with a psql query over the same cluster using the same predicates and ORDER BY created_at DESC, id DESC  
**THEN** totalCount reads 200, 1, 104, and 35; the rows equal the Postgres set or first-50 prefix; facets list 19 categories; {} returns 25 rows

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-10/bff-010-filters.test.mjs` |
| Test function | `LIB10-004/list filters — totalCount, rows and facets equal Postgres` |
| Tier | `integration` |
| Verification service | run-scoped private Postgres 18 + pgvector (database holocron_test_s10_lib10_004) seeded by the real `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` with PLAT10-001's facet overlay; the real Hono origin (list_documents / hybrid_search) behind the real origin-wire-capture fixture and a lane-local body-recording pass-through tap; the real LiteLLM fleet at 127.0.0.1:4545; workerd-local D1 + a real BetterAuth session; the real mounted /api/trpc route driven over HTTP |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t "LIB10-004/list filters"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real seed CLI + real Postgres + real origin MCP tools + real LiteLLM fleet + real BetterAuth session over the lane's mounted /api/trpc
- **negative control** — would fail if:
  - the BFF strips or ignores `filters` (today's non-strict tRPC input), so the device answers the unfiltered question and returns the 50-row unfiltered page
  - totalCount is hardcoded, defaulted, or replaced by the page length (rows.length) instead of the device's count(*)
  - facets are derived from the loaded rows, or are an empty static list, instead of the device's archive-wide vocabulary
  - the BFF is disconnected from the device and serves a stub list
  - the default limit is silently changed from 25
- **evidence**: api_response (capture required: True)
- **case 1** — start `facet_search_world` · actor: api_client
  - step: driveTrpc('documents.list', {limit:50}, sessionCookie)
  - step: psql: SELECT count(*) FROM documents; SELECT id FROM documents ORDER BY created_at DESC, id DESC LIMIT 50; SELECT DISTINCT category / research_type / status (non-null, JS-sorted)
  - must_observe: HTTP `200` with result.data.totalCount == 200
  - must_observe: `50` rows whose ids equal the psql first-50 prefix in order (mismatches: 0)
  - must_observe: facets.category has `19` entries including "deep-research" and "research"
  - must_observe: facets.researchType deep-equals ["deep","quick","web"] and facets.status deep-equals ["archived","draft","published"]
  - must_observe: every row carries a `category` key and a `researchType` key (string or null)
  - must_not_observe: totalCount absent, `undefined`, or `0`
  - must_not_observe: facets missing or an empty `[]` array
  - must_not_observe: `0` rows (the empty start signature)
- **case 2** — start `facet_search_world` · actor: api_client
  - step: driveTrpc('documents.list', {limit:50, filters:{category:'deep-research'}}, sessionCookie)
  - step: psql: SELECT id FROM documents WHERE category = 'deep-research'
  - must_observe: result.data.totalCount == 1
  - must_observe: exactly `1` row, id `00000000-0000-4000-8000-b00000000002`, title "E2E Document 2 (deep-research)", category "deep-research"
  - must_observe: the rendered id set equals the psql set of `1` id
  - must_not_observe: `50` rows (the unfiltered page) or totalCount `200`
  - must_not_observe: totalCount `0` or an empty result for a category Postgres holds
- **case 3** — start `facet_search_world` · actor: api_client
  - step: driveTrpc('documents.list', {limit:50, filters:{category:'research'}}, sessionCookie)
  - step: driveTrpc('documents.list', {limit:50, filters:{category:'research', researchType:'deep', status:'published'}}, sessionCookie)
  - step: psql: count(*) and ids under the same predicates, ORDER BY created_at DESC, id DESC
  - must_observe: category research: totalCount == 104 with `50` rows equal to the psql first-50 prefix in order
  - must_observe: three chips: totalCount == 35 with `35` rows whose id set equals the psql 35-id set
  - must_observe: predicate violations: 0 (every row has category "research", researchType "deep", status "published" in Postgres)
  - must_not_observe: totalCount `50` for the 104-row filter (the page length standing in for the count)
  - must_not_observe: totalCount `200` (filters ignored)
  - must_not_observe: any row whose Postgres category is not "research"
  - must_not_observe: `0` rows or an empty result for the 35-row cell
- **case 4** — start `facet_search_world` · actor: api_client
  - step: driveTrpc('documents.list', {}, sessionCookie) (the procedure default)
  - must_observe: `25` rows (default limit unchanged) with totalCount == 200
  - must_not_observe: `50` rows (the page's LIBRARY_LIST_INPUT leaking into the procedure default)
  - must_not_observe: `0` rows

</details>

### AC-2 — The share-state filter reaches the device: isPublic true lists exactly the public set, isPublic false lists only private rows

**GIVEN** the same booted lane on facet_search_world with signed_in_operator  
**WHEN** documents.list is driven with {limit:50, filters:{isPublic:true}} and {limit:50, filters:{isPublic:false}}, and each answer is compared with psql `SELECT id FROM documents WHERE is_public` and `WHERE NOT is_public`  
**THEN** isPublic true returns totalCount 26 with the exact public id set; isPublic false returns totalCount 174 and 50 rows, none of them public

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-10/bff-010-filters.test.mjs` |
| Test function | `LIB10-004/share state — isPublic filters the list to exactly the public or private set` |
| Tier | `integration` |
| Verification service | run-scoped private Postgres 18 + pgvector (database holocron_test_s10_lib10_004) seeded by the real `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` with PLAT10-001's facet overlay; the real Hono origin (list_documents / hybrid_search) behind the real origin-wire-capture fixture and a lane-local body-recording pass-through tap; the real LiteLLM fleet at 127.0.0.1:4545; workerd-local D1 + a real BetterAuth session; the real mounted /api/trpc route driven over HTTP |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t "LIB10-004/share state"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real seed CLI + real Postgres + real origin MCP tools + real LiteLLM fleet + real BetterAuth session over the lane's mounted /api/trpc
- **negative control** — would fail if:
  - the BFF strips or ignores `filters` (today's non-strict tRPC input), so the device answers the unfiltered question, so the Shared chip lists all 200 documents
  - isPublic is coerced to a string or omitted when false (a falsy-value sieve), so the Unshared request goes out unfiltered
  - the share filter is applied client-side over a static page instead of in the device query
- **evidence**: api_response (capture required: True)
- **case 1** — start `facet_search_world` · actor: api_client
  - step: driveTrpc('documents.list', {limit:50, filters:{isPublic:true}}, sessionCookie)
  - step: psql: SELECT id FROM documents WHERE is_public ORDER BY created_at DESC, id DESC
  - must_observe: result.data.totalCount == 26
  - must_observe: `26` rows whose id set equals the psql public set (set difference: 0)
  - must_observe: every row has isPublic: true
  - must_not_observe: totalCount `200` (filter dropped) or `0`
  - must_not_observe: any row with isPublic: false
- **case 2** — start `facet_search_world` · actor: api_client
  - step: driveTrpc('documents.list', {limit:50, filters:{isPublic:false}}, sessionCookie)
  - step: psql: SELECT count(*) FROM documents WHERE NOT is_public; SELECT id FROM documents WHERE is_public
  - must_observe: result.data.totalCount == 174
  - must_observe: `50` rows, every id absent from the psql public set (public rows leaked: 0)
  - must_observe: every row has isPublic: false
  - must_not_observe: a row with isPublic: true (a public document leaking into the Unshared list)
  - must_not_observe: totalCount `200` or `0`
  - must_not_observe: an empty rows array

</details>

### AC-3 — documents.search with chips returns the device's hybrid answer verbatim, every row satisfies the chips, and facets ride the same answer

**GIVEN** the same booted lane on facet_search_world with signed_in_operator, and the fleet answering query embeddings  
**WHEN** documents.search is driven with {query:'latency', limit:20, filters:{category:'research', researchType:'deep', status:'published'}} and again with isPublic:true added; each is also issued directly through mcpCallTool (packages/web/scripts/lib/platform-mcp-call.mjs, throwOnError:true) as hybrid_search with byte-identical arguments {query, limit:20, scope:'documents', filters}  
**THEN** the three-chip search returns 20 rows and the four-chip search returns 7, both equal to the direct call in ids, order, totalResults, and facets, with zero predicate violations in Postgres

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-10/bff-010-filters.test.mjs` |
| Test function | `LIB10-004/search chips — hybrid answer equals the direct call and every row satisfies the chips` |
| Tier | `integration` |
| Verification service | run-scoped private Postgres 18 + pgvector (database holocron_test_s10_lib10_004) seeded by the real `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` with PLAT10-001's facet overlay; the real Hono origin (list_documents / hybrid_search) behind the real origin-wire-capture fixture and a lane-local body-recording pass-through tap; the real LiteLLM fleet at 127.0.0.1:4545; workerd-local D1 + a real BetterAuth session; the real mounted /api/trpc route driven over HTTP |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t "LIB10-004/search chips"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real seed CLI + real Postgres + real origin MCP tools + real LiteLLM fleet + real BetterAuth session over the lane's mounted /api/trpc
- **negative control** — would fail if:
  - the BFF drops researchType or isPublic before the hop, so its answer differs from the direct four-filter call
  - the BFF re-ranks, re-orders, filters, or merges rows, breaking id/order parity
  - facets are omitted from the search result, or fetched by a second tool call
  - the search path is disconnected from the device and returns a stub or empty page
- **evidence**: api_response (capture required: True)
- **case 1** — start `facet_search_world` · actor: api_client
  - step: driveTrpc('documents.search', {query:'latency', limit:20, filters:{category:'research', researchType:'deep', status:'published'}}, sessionCookie)
  - step: mcpCallTool({name:'hybrid_search', args:{query:'latency', limit:20, scope:'documents', filters:{category:'research', researchType:'deep', status:'published'}}, throwOnError:true})
  - step: psql: category, research_type, status for every returned id
  - must_observe: `20` rows and totalResults == 20 on both paths
  - must_observe: id and order mismatches: 0 against the direct call
  - must_observe: predicate violations: 0 (every row is research / deep / published in Postgres)
  - must_observe: result.data.facets deep-equals the direct call's facets, with `19` categories
  - must_observe: searchMethod == "hybrid"
  - must_not_observe: `0` rows or an empty results array
  - must_not_observe: a missing facets block
  - must_not_observe: any row whose Postgres research_type is not "deep"
- **case 2** — start `facet_search_world` · actor: api_client
  - step: driveTrpc('documents.search', {query:'latency', limit:20, filters:{category:'research', researchType:'deep', status:'published', isPublic:true}}, sessionCookie)
  - step: mcpCallTool with the byte-identical four-filter arguments
  - step: psql: SELECT id FROM documents WHERE category='research' AND research_type='deep' AND status='published' AND is_public
  - must_observe: `7` rows and totalResults == 7 on both paths
  - must_observe: the returned id set equals the psql four-predicate set of `7` ids (set difference: 0)
  - must_observe: id and order mismatches: 0 against the direct call
  - must_observe: every row has isPublic: true
  - must_not_observe: `20` rows (isPublic silently dropped)
  - must_not_observe: a row with isPublic: false
  - must_not_observe: `0` rows for a combination Postgres can satisfy

</details>

### AC-4 — Filters cross the seam verbatim and are omitted when empty, proven by the recorded tools/call arguments

**GIVEN** the same booted lane, with the BFF's ORIGIN_BASE_URL pointed at the lane-local body-recording tap, which forwards every request and streamed response unchanged to the real origin (through the wire-capture fixture) and records each tools/call params.arguments  
**WHEN** documents.search {query:'latency', limit:20}, documents.list {limit:50}, documents.list {limit:50, filters:{}}, and the filtered list and search calls from AC-1..AC-3 are driven, and the tap's recorded arguments for each call are read  
**THEN** no-chip search keys are exactly limit, query, scope; no-chip and empty-filter list keys are exactly limit; each filtered call carries exactly the filters object sent

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-10/bff-010-filters.test.mjs` |
| Test function | `LIB10-004/recorded arguments — filters forwarded verbatim, omitted when empty` |
| Tier | `integration` |
| Verification service | run-scoped private Postgres 18 + pgvector (database holocron_test_s10_lib10_004) seeded by the real `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` with PLAT10-001's facet overlay; the real Hono origin (list_documents / hybrid_search) behind the real origin-wire-capture fixture and a lane-local body-recording pass-through tap; the real LiteLLM fleet at 127.0.0.1:4545; workerd-local D1 + a real BetterAuth session; the real mounted /api/trpc route driven over HTTP |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t "LIB10-004/recorded arguments"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real seed CLI + real Postgres + real origin MCP tools + real LiteLLM fleet + real BetterAuth session over the lane's mounted /api/trpc
- **negative control** — would fail if:
  - the BFF sends an empty `filters: {}` object on no-chip calls, changing the sprint-09 wire arguments
  - the BFF drops, renames, defaults, or adds a filter key before the hop
  - the tap is a stub that answers instead of forwarding, so the recorded call never reached the real origin (the forwarded answer must equal AC-1's real totalCount 200)
- **evidence**: event_log (capture required: True)
- **case 1** — start `facet_search_world` · actor: api_client
  - step: driveTrpc('documents.search', {query:'latency', limit:20}, sessionCookie)
  - step: driveTrpc('documents.list', {limit:50}, sessionCookie)
  - step: driveTrpc('documents.list', {limit:50, filters:{}}, sessionCookie)
  - step: read the tap's recorded tools/call arguments for the three calls
  - must_observe: no-chip search: sorted argument keys == ["limit","query","scope"] with scope "documents"
  - must_observe: no-chip list and `filters: {}` list: sorted argument keys == ["limit"] with limit 50
  - must_observe: both list answers carry totalCount == 200 through the tap (the tap forwarded to the real origin)
  - must_not_observe: a `filters` key on any of the three calls (an empty object sent)
  - must_not_observe: `0` recorded tools/call entries (the tap never saw the traffic)
- **case 2** — start `facet_search_world` · actor: api_client
  - step: driveTrpc('documents.list', {limit:50, filters:{category:'research', researchType:'deep', status:'published'}}, sessionCookie)
  - step: driveTrpc('documents.search', {query:'latency', limit:20, filters:{category:'research', researchType:'deep', status:'published', isPublic:true}}, sessionCookie)
  - step: read the tap's recorded tools/call arguments
  - must_observe: list: arguments.filters deep-equals {"category":"research","researchType":"deep","status":"published"}
  - must_observe: search: arguments.filters deep-equals {"category":"research","researchType":"deep","status":"published","isPublic":true}
  - must_observe: `1` tools/call recorded per procedure call (no second hop for facets)
  - must_not_observe: arguments.filters missing or empty on a filtered call
  - must_not_observe: isPublic recorded as the string "true" or dropped
  - must_not_observe: `2` or more tools/call entries for one procedure call

</details>

### AC-5 — Unknown or mistyped filters are BAD_REQUEST at the tRPC input, with zero /mcp POSTs

**GIVEN** the same booted lane, with the wire-capture fixture's structural /mcp POST counter (LIB09-003 shape) calibrated by one accepted documents.list call first  
**WHEN** documents.list and documents.search are each driven with filters {tag:'x'} and with filters {isPublic:'true'}, and the /mcp POST count is read before and after each rejected call  
**THEN** all four calls answer HTTP 400 with error.data.code BAD_REQUEST, and the /mcp POST delta for each is 0

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-10/bff-010-filters.test.mjs` |
| Test function | `LIB10-004/zod before the hop — unknown or mistyped filters are BAD_REQUEST with zero /mcp POSTs` |
| Tier | `integration` |
| Verification service | run-scoped private Postgres 18 + pgvector (database holocron_test_s10_lib10_004) seeded by the real `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` with PLAT10-001's facet overlay; the real Hono origin (list_documents / hybrid_search) behind the real origin-wire-capture fixture and a lane-local body-recording pass-through tap; the real LiteLLM fleet at 127.0.0.1:4545; workerd-local D1 + a real BetterAuth session; the real mounted /api/trpc route driven over HTTP |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t "LIB10-004/zod before the hop"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real seed CLI + real Postgres + real origin MCP tools + real LiteLLM fleet + real BetterAuth session over the lane's mounted /api/trpc
- **negative control** — would fail if:
  - the tRPC filters object is non-strict (today), so {tag:'x'} is stripped and the call succeeds with a device hop
  - validation happens after the hop, so the device's isError becomes BAD_GATEWAY instead of BAD_REQUEST
  - the POST counter is static or disconnected, which the calibration leg exposes (an accepted call must add 2 or more POSTs)
- **evidence**: api_response (capture required: True)
- **case 1** — start `facet_search_world` · actor: api_client
  - step: calibrate: driveTrpc('documents.list', {limit:50}, sessionCookie) and read the /mcp POST delta
  - step: driveTrpc('documents.list', {limit:50, filters:{tag:'x'}}, sessionCookie)
  - step: driveTrpc('documents.search', {query:'latency', limit:20, filters:{tag:'x'}}, sessionCookie)
  - step: driveTrpc('documents.list', {limit:50, filters:{isPublic:'true'}}, sessionCookie)
  - step: driveTrpc('documents.search', {query:'latency', limit:20, filters:{isPublic:'true'}}, sessionCookie)
  - must_observe: calibration: the accepted list call adds >= 2 /mcp POSTs and answers totalCount == 200
  - must_observe: each of the `4` rejected calls answers HTTP `400` with error.data.code "BAD_REQUEST"
  - must_observe: /mcp POST delta == 0 for each of the 4 rejected calls
  - must_not_observe: HTTP `200` for any rejected call
  - must_not_observe: error.data.code "BAD_GATEWAY" (the device refusing what the BFF should have refused)
  - must_not_observe: a non-zero POST delta on a rejected call
  - must_not_observe: an empty error body with no `data.code`

</details>

### AC-6 — Malformed device answers fail closed as BAD_GATEWAY, with each parse check proven on its own

**GIVEN** the same booted lane plus the lane-local malformed-answer responder (initialize + tools/call over the MCP JSON shape), used ONLY for these four legs; ORIGIN_BASE_URL is pointed at it per leg and restored to the real origin in finally  
**WHEN** documents.list is driven while the responder answers (a) a well-formed list with no totalCount and (b) facets.category sent as a string; documents.search is driven while it answers (c) valid facets with one half-row missing updatedAt and (d) valid rows with no facets  
**THEN** all four answer HTTP 502 with error.data.code BAD_GATEWAY and the calm message; no totalCount, rows, or facets reach the client

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-10/bff-010-filters.test.mjs` |
| Test function | `LIB10-004/fail-closed parsing — malformed totalCount, facets or rows are BAD_GATEWAY` |
| Tier | `integration` |
| Verification service | run-scoped private Postgres 18 + pgvector (database holocron_test_s10_lib10_004) seeded by the real `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` with PLAT10-001's facet overlay; the real Hono origin (list_documents / hybrid_search) behind the real origin-wire-capture fixture and a lane-local body-recording pass-through tap; the real LiteLLM fleet at 127.0.0.1:4545; workerd-local D1 + a real BetterAuth session; the real mounted /api/trpc route driven over HTTP; for these four legs ONLY, a lane-local malformed-answer HTTP responder takes the origin's place (bff-009 precedent), because the real device cannot be made to emit a malformed answer without editing platform code |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t "LIB10-004/fail-closed parsing"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real seed CLI + real Postgres + real origin MCP tools + real LiteLLM fleet + real BetterAuth session over the lane's mounted /api/trpc + a lane-local malformed-answer responder for the four fail-closed legs only
- **negative control** — would fail if:
  - a missing totalCount is defaulted to rows.length or `0` instead of failing closed
  - a malformed facets block is replaced by an empty static list
  - parseDeviceSearch checks facets before rows, so the half-row leg passes only because facets are absent (the stand-in answers in leg c carry valid facets)
  - the BFF returns an empty 200 masquerade instead of a classified error
- **evidence**: api_response (capture required: True)
- **case 1** — start `facet_search_world` · actor: api_client
  - step: responder mode list-no-totalcount: {documents:[1 well-formed row], hasMore:false, nextCursor:null, facets:{category:['research'],researchType:['deep'],status:['published']}}; driveTrpc('documents.list', {limit:50}, sessionCookie)
  - step: responder mode list-facets-string: the same answer with totalCount:1 and facets.category:'research'; driveTrpc('documents.list', {limit:50}, sessionCookie)
  - step: responder mode search-halfrow: {results:[1 row without updatedAt], totalResults:1, searchMethod:'hybrid', facets:{valid three arrays}}; driveTrpc('documents.search', {query:'latency', limit:20}, sessionCookie)
  - step: responder mode search-no-facets: {results:[1 complete row], totalResults:1, searchMethod:'hybrid'}; driveTrpc('documents.search', {query:'latency', limit:20}, sessionCookie)
  - step: restore ORIGIN_BASE_URL and drive documents.list {limit:50} once more
  - must_observe: each of the `4` legs answers HTTP `502` with error.data.code "BAD_GATEWAY" and message "The device sent a response we could not read"
  - must_observe: the restored call answers HTTP `200` with totalCount == 200 (the lane is back on the real origin)
  - must_not_observe: HTTP `200` on any malformed leg
  - must_not_observe: a totalCount of `0` or `1` fabricated from the rows
  - must_not_observe: an empty facets `[]` default in any response body

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | documents.list {limit:50} answers totalCount === 200, 50 rows, and facets.researchType deep-equal to ["deep","quick","web"] | AC-1 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t "LIB10-004/list filters"` |
| TC-2 | documents.list {filters:{category:'deep-research'}} answers totalCount === 1 with the single id 00000000-0000-4000-8000-b00000000002 | AC-1 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t "LIB10-004/list filters"` |
| TC-3 | The three-chip documents.list answers totalCount === 35 and its id set equals the psql 35-id set with 0 predicate violations | AC-1 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t "LIB10-004/list filters"` |
| TC-4 | documents.list {} answers 25 rows (the procedure default is unchanged) | AC-1 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t "LIB10-004/list filters"` |
| TC-5 | documents.list {filters:{isPublic:false}} answers totalCount === 174 and 0 of its 50 ids are in the psql public set | AC-2 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t "LIB10-004/share state"` |
| TC-6 | Both chip searches have 0 id mismatches and 0 order mismatches against the direct hybrid_search call, and 0 predicate violations | AC-3 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t "LIB10-004/search chips"` |
| TC-7 | The four-chip search answers exactly 7 rows whose id set equals the psql four-predicate set, and its facets deep-equal the direct call's | AC-3 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t "LIB10-004/search chips"` |
| TC-8 | The tap records sorted argument keys === ["limit","query","scope"] for the no-chip search and ["limit"] for both no-chip list calls | AC-4 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t "LIB10-004/recorded arguments"` |
| TC-9 | The tap records arguments.filters deep-equal to the sent object on both filtered calls, with exactly 1 tools/call per procedure call | AC-4 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t "LIB10-004/recorded arguments"` |
| TC-10 | All 4 rejected calls answer HTTP 400 BAD_REQUEST with a /mcp POST delta === 0, after a calibration call added >= 2 POSTs | AC-5 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t "LIB10-004/zod before the hop"` |
| TC-11 | All 4 malformed-answer legs answer HTTP 502 BAD_GATEWAY, and the half-row leg's stand-in answer carries valid facets | AC-6 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t "LIB10-004/fail-closed parsing"` |
| TC-12 | After the malformed legs, ORIGIN_BASE_URL is restored and documents.list answers totalCount === 200 from the real origin | AC-6 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t "LIB10-004/fail-closed parsing"` |

## READING LIST (canonical pattern first)

- `.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md` :Human Testing Gate; steps 14-22; Deferred 1-7; DEPLOY ORDER; LATENT EDGES — The authoritative gate. Steps 15-22 are the counts this task's totalCount and facets feed (`50 of 200 documents`, `1 document`, `50 of 104 documents`, `50 of 68 documents`, `35 documents`, `20 documents`, `7 documents`, `0 documents`). Step 14 is this lane.
- `packages/web/server/device/mcp.ts` :37-81, 182-224, 234-295, 301-414 — [PRIMARY PATTERN] DocumentRow and DocumentSearchFilters types (37-81); the fail-closed mappers mapDeviceRow and parseDeviceList (182-224), which gain category/researchType (string|null), required totalCount, and required facets; mapSearchRow and parseDeviceSearch (234-295), which gain required facets, checked separately from rows; fetchDocumentList (301-351), which gains filters with the same omit-when-empty rule fetchDocumentSearch already uses at 369-371 and 396. classifyDeviceFailure (104-136) and transportFacts (150-172) are consumed unmodified.
- `packages/web/server/trpc/routers/documents.ts` :1-63 — list (27-39) and search (41-62). Extract ONE strict filters object used by both. Keep the list default limit at 25 and the search query cap at 512. Update the header comment: filters are now forwarded on list (the sprint-07 'deliberately NOT forwarded' note is superseded).
- `packages/web/server/trpc/trpc.ts` :13-28 — errorFormatter: the client sees data.code and data.httpStatus only. AC-5 asserts BAD_REQUEST/400 and AC-6 asserts BAD_GATEWAY/502 through this exact shape.
- `packages/web/e2e/sprint-09/bff-009-search.test.mjs` :82-300, 296-725, 738-1178 — The lane shape to copy: pg18Bin, spawnDetached, killChildren, waitFor, writeEvidence (evidence env var LIB10_004_EVIDENCE_DIR), the structural mcpChannelEntries/mcpPostCount counters (182-226), setOriginBaseUrl/healthyOriginBaseUrl, driveTrpc, the direct mcpCallTool helper (266-294), the private-cluster and seed boot with the holocron_test* + HOLO_DANGEROUS_ALLOW_PROD_DB note (448-560), the wire capture and origin spawn (562-620), the responder server pattern (330-446), and the test-per-leg layout.
- `packages/web/e2e/fixtures/origin-wire-capture.mjs` :1-34, 85-100 — Records request LINES only, never bodies (lines 9-11, 30-31). That is why the argument legs need the lane-local tap. Import-free; spawn it exactly as bff-009 does; do not edit it.
- `packages/web/scripts/lib/platform-mcp-call.mjs` :142-186 — mcpCallTool({originUrl, mcpKey, name, args, throwOnError:true}). Its default die() calls process.exit, which is fatal inside bun:test, so always pass throwOnError:true.
- `packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs` :455-525 — The landed regression the default limit protects: driveTrpc({}) must still return the 19 default-world rows and nextCursor null; limit 51 is a 400 with zero /mcp entries.
- `packages/platform/src/tools/schemas/common.ts` :documentFiltersSchema and documentFacetsSchema (added by LIB10-001) — The device contract the BFF mirrors: the same four keys, strict, and facets with exactly {category, researchType, status}. The device declares totalCount and facets optional; the BFF requires them (paired deploy).
- `packages/platform/src/mcp/executor.ts` :the list_documents and hybrid_search cases (as landed by LIB10-001 and LIB10-002) — What the device really emits: rows with category and researchType, COALESCEd isPublic, and totalCount plus facets on every list answer and every scope:'documents' answer. Read the landed code; do not assume.
- `node_modules/@modelcontextprotocol/sdk/dist/esm/server/mcp.js` :166-206 — The device hands its handler the Zod-parsed object, and a nested strict failure comes back as isError text. The BFF maps any isError to BAD_GATEWAY, so the BFF must reject bad filters itself, as BAD_REQUEST, before the hop.
- `.spec/prds/web-client/10-technical-requirements/04-api-design.md` :71-103 — documents.search and documents.list request/response contracts (filters, limit, cursor, DocumentRow).
- `.tmp/kb-sprint-tasks-plan/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/landed-handoffs.md` :the LIB09-003 and LIB09-005 handoff sections — Invocation quirks. Wire capture merges bodies under keep-alive, so count structurally. Export env before `pnpm exec`. Run biome from packages/web. The device's vector leg has no score floor. The orchestrator can double-dispatch, so check for a live session before re-running.

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/server/trpc/routers/documents.ts (MODIFY)`
- `packages/web/server/device/mcp.ts (MODIFY)`
- `packages/web/e2e/sprint-10/bff-010-filters.test.mjs (NEW)`
- `.tmp/LIB10-004/** (NEW)`

**WRITE-PROHIBITED:**

- packages/web/app/** and packages/web/components/** - LIB10-005
- packages/web/lib/trpc/client.ts - LIB10-005
- packages/web/e2e/sprint-09/** - the sprint-09 lane stays unmodified
- packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs - LIB10-003
- packages/platform/** - the device tasks own it
- scripts/lib/e2e-web/** - the harness is unchanged
- packages/web/e2e/fixtures/origin-wire-capture.mjs - shared counter fixture; spawn only
- packages/web/scripts/lib/platform-mcp-call.mjs - shared direct-call helper; import only
- packages/web/e2e/sprint-07/** - bff-003 and plat-017 must pass unmodified
- packages/web/server/trpc/trpc.ts and packages/web/server/trpc/context.ts - the protected-only builder and errorFormatter are unchanged

**SUPERSEDES:** —

## CAPABILITY CHAIN

- touches: CAP-BFF-04
- provides:
  - One strict Zod filters object {category?, researchType?, status?, isPublic?: boolean}, shared by documents.list and documents.search. Unknown keys return BAD_REQUEST with zero /mcp round trips.
  - documents.list input {limit 1-50 default 25, cursor nullish, filters default {}}, forwarded verbatim through fetchDocumentList. The filters key is omitted on the wire when it has no entries.
  - AMENDED: documents.list output {documents, nextCursor, totalCount, facets: {category: string[], researchType: string[], status: string[]}}. The list DocumentRow gains category: string | null and researchType: string | null.
  - AMENDED: documents.search output gains the same facets. totalResults passes through verbatim and keeps its meaning: the number of rows the device returned.
  - Fail-closed parsing: a missing or non-integer totalCount, or a facets block that is not three string arrays, is BAD_GATEWAY and never a defaulted value.
  - packages/web/e2e/sprint-10/bff-010-filters.test.mjs: a bun lane on bff-009's private-stack boot shape.
  - Exported types for LIB10-005 in packages/web/server/device/mcp.ts: DocumentFilters (the four optional keys) and DocumentFacets ({category, researchType, status}: string[]). The tRPC router infers the procedure input and output types from them.
- consumes:
  - LIB10-001 list_documents contract
  - LIB10-002 hybrid_search contract
  - PLAT10-001 world

**Boundary contracts:**

- One device round trip per procedure call; facets never cost a second tool call.
- No BFF-side filtering, defaulting, re-ranking, or merging; rows map 1:1 in device order.
- A search with no chips sends exactly the sprint-09 wire arguments {query, limit, scope}, so T-LIB-018 parity and the calibrated per-search POST window stay intact.
- AMENDED: totalCount and facets are REQUIRED at the BFF even though the device declares them optional, because the BFF is paired with the new device. Deploy the device (mini) before the web worker; a BFF on an old device fails closed with BAD_GATEWAY and never fabricates a count.
- AMENDED: search rows keep category required (the sprint-09 contract); list rows accept a null category. A NULL-category document in a search answer is a declared latent edge (LIB09-001 finding), not fixed here.
- Any device isError still maps to BAD_GATEWAY with no device text crossing the seam. That is exactly why the tRPC filters must be strict: an unknown key must fail as BAD_REQUEST before the hop, not as a device fault.
- A hostile HTTP responder (bff-009 precedent) is allowed ONLY for the fail-closed parsing legs. Every success leg runs against the real device over the real origin.
- Run-scoped Postgres cluster with a holocron_test* database; never the shared holocron_nonprod.
- The lane's body-recording pass-through is only an observation tap. It forwards every byte to the real origin, rewrites nothing, and never answers on its own. The shared packages/web/e2e/fixtures/origin-wire-capture.mjs stays write-prohibited and stays the /mcp entry counter.
- parseDeviceSearch checks rows and facets separately. A missing facets block is its own BAD_GATEWAY cause and must never hide the sprint-09 half-row check.
- The documents.list default limit stays 25 (routers/documents.ts:30). The page's 50 comes from LIBRARY_LIST_INPUT, not from the procedure.
- ADDED: isPublic:false is a defined filter entry. The omit-when-empty rule tests `value !== undefined` (mcp.ts:369-371 shape) and never truthiness, so the Unshared chip always reaches the device.
- ADDED: the procedures stay protectedProcedure, and the errorFormatter (server/trpc/trpc.ts:13-28) is unchanged: clients see only message, code, data.code, data.httpStatus, and data.path. No Zod issue list and no device text reach the browser.
- ADDED: the lane's tap sits between the BFF's ORIGIN_BASE_URL and the wire-capture fixture (BFF → tap → wire capture → origin), so every forwarded POST is still counted structurally. Direct mcpCallTool calls go to the wire-capture port, as in bff-009.

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md (step 14 is this lane; steps 15-22 are the operator-visible counts this task carries; Deferred 5 fixes search counts as page-sized; DEPLOY ORDER is device first)
- .spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/human-flows.json (flow 1 consumes this task's list totals and search facets; this task owns no flow)
- .spec/prds/web-client/10-technical-requirements/04-api-design.md:71-103 (documents.search and documents.list contracts)
- .spec/prds/web-client/10-technical-requirements/09-capability-chains.md CAP-BFF-04 (filters combine with the query, server-side)
- .spec/prds/web-client/10-technical-requirements/08-technical-risks.md risk #9 (no Worker-side filtering workaround)
- .spec/prds/web-client/11-e2e-testing-criteria.md T-LIB-005, T-LIB-006, T-LIB-007 (the counts and sets this seam must carry verbatim)

**Interaction notes:**

- LIB10-005 is the only consumer. It sends documents.list {limit: 50, filters} and documents.search {query, limit: 20, filters}, where `filters` is present only when a chip is set; share=shared maps to isPublic:true and share=unshared to isPublic:false. It renders `{shown} of {total}` from list totalCount and search totalResults, and builds chip groups from `facets`. Because the input objects become TanStack query keys, the procedure input shape must stay exactly {limit, cursor?, filters?} / {query, limit, filters?}, with no added defaults that would change a key. DEPLOY ORDER: device (mini) first, then the web worker. A BFF on an old device answers BAD_GATEWAY, which the page already renders as the asleep surface.

**Pattern:** Implementation: fetchDocumentSearch (one per-request client, omit-when-empty filters, verbatim passthrough) and mapDeviceRow/parseDeviceList (isRecord guards, required fields, BAD_GATEWAY via classifyDeviceFailure). Lane: bff-009 (a self-provisioned private stack with real seed CLI self-report gating, structural wire counting, setOriginBaseUrl repointing, driveTrpc over the mounted route, a real sign-in cookie, and writeEvidence), plus one new lane-local pass-through tap: a node:http server that pipes each request to the wire-capture port unchanged, streams the response back unchanged, and records JSON.parse(body).params.arguments for method tools/call.

**Pattern source:** `packages/web/server/device/mcp.ts:360-414 and :182-224; packages/web/e2e/sprint-09/bff-009-search.test.mjs:175-294, 296-725`

**Anti-pattern:** Defaulting totalCount to rows.length or 0; deriving facets from the returned rows; a second tools/call for facets; a non-strict or .passthrough() filters object; `if (value)` truthiness checks that drop isPublic:false; checking facets before rows so the half-row check is masked; asserting tool arguments through origin-wire-capture.mjs (it never sees bodies); a tap or responder that answers a success leg; hardcoding expected ids instead of reading psql; seeding the lane by INSERT or by the shared holocron_nonprod database; editing bff-003 or bff-009 to make them pass.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `red_first`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **test (this task's lane)**: `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs` — exit 0 and a bun summary line reading `0 fail`. Preconditions: `fleet-start` first (the lane preflights GET http://127.0.0.1:4545/v1/models for an embed model); postgresql@18 is resolvable via brew; the lane provisions its own cluster, seed, wire capture, tap, origin, workerd D1, and session. Set LIB10_004_EVIDENCE_DIR=/Users/justinrich/Projects/holocron/.tmp/LIB10-004/cycle-N to capture evidence.
- **RED seal**: `cd /Users/justinrich/Projects/holocron && LIB10_004_EVIDENCE_DIR=/Users/justinrich/Projects/holocron/.tmp/LIB10-004/red bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs` — Run on a base-SHA overlay: wave-C start, with LIB10-001, LIB10-002, and PLAT10-001 landed, plus only this lane file. Exit non-zero with named failures in AC-1 (list totalCount absent and the unfiltered page returned), AC-2, AC-3 (search facets missing), AC-4 (filtered list arguments carry no filters), AC-5 (rejected calls answer 200), and AC-6 (the list-no-totalcount, facets-string, and search-no-facets legs answer 200). Save the output to .tmp/LIB10-004/red/red.log.
- **regression: sprint-07 BFF list lane**: `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs` — exit 0 and `0 fail`, unmodified: 19 default-world documents and nextCursor null through the filter-aware list path.
- **regression: sprint-09 BFF search lane**: `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-09/bff-009-search.test.mjs` — exit 0 and `0 fail`, unmodified: five-query parity, the wire window, dead origin, and half-row/isError fail closed.
- **typecheck**: `cd /Users/justinrich/Projects/holocron/packages/web && pnpm typecheck` — exit 0 (tsgo --noEmit)
- **lint**: `cd /Users/justinrich/Projects/holocron/packages/web && pnpm biome check --diagnostic-level=error server/trpc/routers/documents.ts server/device/mcp.ts e2e/sprint-10/bff-010-filters.test.mjs` — exit 0 on the three touched files. Repo-wide web lint has pre-existing errors in write-prohibited files (LIB09-004 finding).
- **boundaries**: `cd /Users/justinrich/Projects/holocron/packages/web && pnpm fallow:boundaries` — exit 0: server/device/mcp.ts stays server-only; no client zone imports it.
- **scope**: `cd /Users/justinrich/Projects/holocron && git diff --name-only main...HEAD` — every path is inside guardrails.write_allowed
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: trpc-planner · implementer: trpc-implementer · reviewer: trpc-reviewer
- rationale: tRPC procedure schemas plus the BFF's per-request MCP client attach, following sprint 09's BFF task (LIB09-003, trpc). ADOPTED from nextjs-planner's LIB10-003, which closely matches trpc-planner's, with the mcp-planner amendments marked AMENDED below: totalResults keeps its meaning, facets has no total, list rows accept a null category, the lane uses the adopted world's numbers, and the deploy order is fixed. trpc-planner's round-1 amendments (explicit limit:50 list legs, a body-recording tap for argument proof, per-row predicate checks, and separate half-row and missing-facets legs) are folded into the brief and boundary contracts.

## EVIDENCE GATES

- requires_tests: True · requires_red_evidence: True · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: LIB10-001, LIB10-002, PLAT10-001 · blocks: LIB10-005, LIB10-006, LIB10-007

## CODING STANDARDS

- ~/Projects/brain/skills/coding-standards/SKILL.md
- AGENTS.md (Local Domain Experts; Network Continuity; private-cluster rule)
- packages/web/biome.json
- packages/web/tsconfig.json
- packages/web/server/trpc/trpc.ts (protected-only builder: no publicProcedure, no new error fields)
- packages/web/server/device/mcp.ts (house style: isRecord guards, no `any`, cite task/PRD ids in comments, classifyDeviceFailure consumed unmodified, no new dependency)

## NOTES

- human_test_hook: Gate steps 15-20: every count the operator reads (`50 of 200`, `1 document`, the research → deep → Published chain, `20 documents` after `latency`, `7 documents` with Shared, and `50 of 200` after Clear filters) comes from documents.list or documents.search through this task's filters, totalCount and facets. Gate step 14: `bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs` prints `0 fail`. The gate runner plays step 14 as flow 1, because it is in that flow's gate_steps.
- out of scope: Cursor paging on documents.list: the device nextCursor stays null (SPRINT.md Deferred 6).
- out of scope: A match count for search: totalResults stays the number of rows returned (fusion ruling b; Deferred 5).
- out of scope: The NULL-category search row: a declared latent edge; search rows keep category required.
- out of scope: Re-proving device-down classification for the list path: SHELL08-001's lanes own it, and this task leaves classifyDeviceFailure unmodified.
- out of scope: Any UI, URL, or count-copy change (LIB10-005).
- expansion note: Expanded faithfully from the consolidated stub, with no re-scope and no re-size. proposed_by is trpc-planner per the expansion dispatch. The human_test_hook uses `1 document`, as ruled in SPRINT.md step 16 and the coordinator's correction. The task owns no locked flow: every behavioral AC has flow_ref null and selects this task's own lane with bun test -t; AC-1 is the task's primary proof. All six scenarios were run through ~/Projects/brain/tools/validate-scenario/validate_scenario.py with the fixtures map: ok true, 6 scenarios, 0 violations. The requirements rows repeat each AC's proof fields and scenario byte for byte.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB10-004",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "facet_search_world": {
   "description": "A run-scoped PRIVATE Postgres 18 + pgvector cluster started by the lane itself on a random loopback port (database holocron_test_s10_lib10_004; never the shared :5432 holocron_nonprod, never the held gate database), seeded by the REAL CLI entrypoint `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json`, which carries PLAT10-001's facet overlay and embeds every passage through the real fleet. The seed self-report must read documents=200, document_assets=6, nullEmbeddingCount=0, or the lane fails closed in beforeAll.",
   "seed_method": "cli",
   "records": [
    "seed self-report: documents=200, document_assets=6, nullEmbeddingCount=0",
    "psql over the lane cluster prints `104|68|35|26|174|1` for research / +deep / +published / is_public / not is_public / category deep-research",
    "category `deep-research` holds exactly 1 row: id `00000000-0000-4000-8000-b00000000002`, title `E2E Document 2 (deep-research)`, is_public true",
    "distinct research_type = `deep,quick,web`; distinct status = `archived,draft,published`; 19 distinct categories",
    "7 public rows sit inside the 35-row research + deep + published cell; 6 cell documents have a passage matching websearch_to_tsquery('english','latency')"
   ]
  },
  "signed_in_operator": {
   "description": "An operator account created and signed in through the REAL mounted /api/auth routes over the lane's workerd-local D1 (getPlatformProxy + BetterAuth migrations), yielding a real better-auth session cookie for every /api/trpc call. Never addCookies, never INSERT INTO.",
   "seed_method": "public_api",
   "records": [
    "operator@holocron.local signed up and signed in via /api/auth/sign-up/email then /api/auth/sign-in/email",
    "1 better-auth session cookie jar driving documents.list and documents.search over /api/trpc"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "documents.list forwards the chip filters and returns the device's filtered totalCount, rows, and facet vocabulary. GIVEN the bff-010 lane is booted on facet_search_world (private cluster, real seed CLI, real fleet), the real origin sits behind the wire-capture fixture and the lane's body-recording tap, and signed_in_operator holds a real session cookie; WHEN documents.list is driven over the real mounted /api/trpc with {limit:50}, {limit:50, filters:{category:'deep-research'}}, {limit:50, filters:{category:'research'}}, {limit:50, filters:{category:'research', researchType:'deep', status:'published'}}, and {} (the procedure default), and each answer is compared with a psql query over the same cluster using the same predicates and ORDER BY created_at DESC, id DESC; THEN totalCount reads 200, 1, 104, and 35; the rows equal the Postgres set or first-50 prefix; facets list 19 categories; {} returns 25 rows.",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-10/bff-010-filters.test.mjs",
   "test_function": "LIB10-004/list filters — totalCount, rows and facets equal Postgres",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t \"LIB10-004/list filters\"",
   "test_tier": "integration",
   "verification_service": "run-scoped private Postgres 18 + pgvector (database holocron_test_s10_lib10_004) seeded by the real `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` with PLAT10-001's facet overlay; the real Hono origin (list_documents / hybrid_search) behind the real origin-wire-capture fixture and a lane-local body-recording pass-through tap; the real LiteLLM fleet at 127.0.0.1:4545; workerd-local D1 + a real BetterAuth session; the real mounted /api/trpc route driven over HTTP",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "id": "SC-LIB10-004-AC-1",
    "use_case_ref": "UC-LIB-02",
    "ac_ref": "AC-1",
    "primary": true,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real seed CLI + real Postgres + real origin MCP tools + real LiteLLM fleet + real BetterAuth session over the lane's mounted /api/trpc",
    "topology": "single-node",
    "start_ref": "facet_search_world",
    "negative_control": {
     "would_fail_if": [
      "the BFF strips or ignores `filters` (today's non-strict tRPC input), so the device answers the unfiltered question and returns the 50-row unfiltered page",
      "totalCount is hardcoded, defaulted, or replaced by the page length (rows.length) instead of the device's count(*)",
      "facets are derived from the loaded rows, or are an empty static list, instead of the device's archive-wide vocabulary",
      "the BFF is disconnected from the device and serves a stub list",
      "the default limit is silently changed from 25"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "facet_search_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "driveTrpc('documents.list', {limit:50}, sessionCookie)",
        "psql: SELECT count(*) FROM documents; SELECT id FROM documents ORDER BY created_at DESC, id DESC LIMIT 50; SELECT DISTINCT category / research_type / status (non-null, JS-sorted)"
       ]
      },
      "end_state": {
       "must_observe": [
        "HTTP `200` with result.data.totalCount == 200",
        "`50` rows whose ids equal the psql first-50 prefix in order (mismatches: 0)",
        "facets.category has `19` entries including \"deep-research\" and \"research\"",
        "facets.researchType deep-equals [\"deep\",\"quick\",\"web\"] and facets.status deep-equals [\"archived\",\"draft\",\"published\"]",
        "every row carries a `category` key and a `researchType` key (string or null)"
       ],
       "must_not_observe": [
        "totalCount absent, `undefined`, or `0`",
        "facets missing or an empty `[]` array",
        "`0` rows (the empty start signature)"
       ]
      }
     },
     {
      "start_ref": "facet_search_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "driveTrpc('documents.list', {limit:50, filters:{category:'deep-research'}}, sessionCookie)",
        "psql: SELECT id FROM documents WHERE category = 'deep-research'"
       ]
      },
      "end_state": {
       "must_observe": [
        "result.data.totalCount == 1",
        "exactly `1` row, id `00000000-0000-4000-8000-b00000000002`, title \"E2E Document 2 (deep-research)\", category \"deep-research\"",
        "the rendered id set equals the psql set of `1` id"
       ],
       "must_not_observe": [
        "`50` rows (the unfiltered page) or totalCount `200`",
        "totalCount `0` or an empty result for a category Postgres holds"
       ]
      }
     },
     {
      "start_ref": "facet_search_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "driveTrpc('documents.list', {limit:50, filters:{category:'research'}}, sessionCookie)",
        "driveTrpc('documents.list', {limit:50, filters:{category:'research', researchType:'deep', status:'published'}}, sessionCookie)",
        "psql: count(*) and ids under the same predicates, ORDER BY created_at DESC, id DESC"
       ]
      },
      "end_state": {
       "must_observe": [
        "category research: totalCount == 104 with `50` rows equal to the psql first-50 prefix in order",
        "three chips: totalCount == 35 with `35` rows whose id set equals the psql 35-id set",
        "predicate violations: 0 (every row has category \"research\", researchType \"deep\", status \"published\" in Postgres)"
       ],
       "must_not_observe": [
        "totalCount `50` for the 104-row filter (the page length standing in for the count)",
        "totalCount `200` (filters ignored)",
        "any row whose Postgres category is not \"research\"",
        "`0` rows or an empty result for the 35-row cell"
       ]
      }
     },
     {
      "start_ref": "facet_search_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "driveTrpc('documents.list', {}, sessionCookie) (the procedure default)"
       ]
      },
      "end_state": {
       "must_observe": [
        "`25` rows (default limit unchanged) with totalCount == 200"
       ],
       "must_not_observe": [
        "`50` rows (the page's LIBRARY_LIST_INPUT leaking into the procedure default)",
        "`0` rows"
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
   "description": "The share-state filter reaches the device: isPublic true lists exactly the public set, isPublic false lists only private rows. GIVEN the same booted lane on facet_search_world with signed_in_operator; WHEN documents.list is driven with {limit:50, filters:{isPublic:true}} and {limit:50, filters:{isPublic:false}}, and each answer is compared with psql `SELECT id FROM documents WHERE is_public` and `WHERE NOT is_public`; THEN isPublic true returns totalCount 26 with the exact public id set; isPublic false returns totalCount 174 and 50 rows, none of them public.",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-10/bff-010-filters.test.mjs",
   "test_function": "LIB10-004/share state — isPublic filters the list to exactly the public or private set",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t \"LIB10-004/share state\"",
   "test_tier": "integration",
   "verification_service": "run-scoped private Postgres 18 + pgvector (database holocron_test_s10_lib10_004) seeded by the real `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` with PLAT10-001's facet overlay; the real Hono origin (list_documents / hybrid_search) behind the real origin-wire-capture fixture and a lane-local body-recording pass-through tap; the real LiteLLM fleet at 127.0.0.1:4545; workerd-local D1 + a real BetterAuth session; the real mounted /api/trpc route driven over HTTP",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "id": "SC-LIB10-004-AC-2",
    "use_case_ref": "UC-LIB-02",
    "ac_ref": "AC-2",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real seed CLI + real Postgres + real origin MCP tools + real LiteLLM fleet + real BetterAuth session over the lane's mounted /api/trpc",
    "topology": "single-node",
    "start_ref": "facet_search_world",
    "negative_control": {
     "would_fail_if": [
      "the BFF strips or ignores `filters` (today's non-strict tRPC input), so the device answers the unfiltered question, so the Shared chip lists all 200 documents",
      "isPublic is coerced to a string or omitted when false (a falsy-value sieve), so the Unshared request goes out unfiltered",
      "the share filter is applied client-side over a static page instead of in the device query"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "facet_search_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "driveTrpc('documents.list', {limit:50, filters:{isPublic:true}}, sessionCookie)",
        "psql: SELECT id FROM documents WHERE is_public ORDER BY created_at DESC, id DESC"
       ]
      },
      "end_state": {
       "must_observe": [
        "result.data.totalCount == 26",
        "`26` rows whose id set equals the psql public set (set difference: 0)",
        "every row has isPublic: true"
       ],
       "must_not_observe": [
        "totalCount `200` (filter dropped) or `0`",
        "any row with isPublic: false"
       ]
      }
     },
     {
      "start_ref": "facet_search_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "driveTrpc('documents.list', {limit:50, filters:{isPublic:false}}, sessionCookie)",
        "psql: SELECT count(*) FROM documents WHERE NOT is_public; SELECT id FROM documents WHERE is_public"
       ]
      },
      "end_state": {
       "must_observe": [
        "result.data.totalCount == 174",
        "`50` rows, every id absent from the psql public set (public rows leaked: 0)",
        "every row has isPublic: false"
       ],
       "must_not_observe": [
        "a row with isPublic: true (a public document leaking into the Unshared list)",
        "totalCount `200` or `0`",
        "an empty rows array"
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
   "description": "documents.search with chips returns the device's hybrid answer verbatim, every row satisfies the chips, and facets ride the same answer. GIVEN the same booted lane on facet_search_world with signed_in_operator, and the fleet answering query embeddings; WHEN documents.search is driven with {query:'latency', limit:20, filters:{category:'research', researchType:'deep', status:'published'}} and again with isPublic:true added; each is also issued directly through mcpCallTool (packages/web/scripts/lib/platform-mcp-call.mjs, throwOnError:true) as hybrid_search with byte-identical arguments {query, limit:20, scope:'documents', filters}; THEN the three-chip search returns 20 rows and the four-chip search returns 7, both equal to the direct call in ids, order, totalResults, and facets, with zero predicate violations in Postgres.",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-10/bff-010-filters.test.mjs",
   "test_function": "LIB10-004/search chips — hybrid answer equals the direct call and every row satisfies the chips",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t \"LIB10-004/search chips\"",
   "test_tier": "integration",
   "verification_service": "run-scoped private Postgres 18 + pgvector (database holocron_test_s10_lib10_004) seeded by the real `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` with PLAT10-001's facet overlay; the real Hono origin (list_documents / hybrid_search) behind the real origin-wire-capture fixture and a lane-local body-recording pass-through tap; the real LiteLLM fleet at 127.0.0.1:4545; workerd-local D1 + a real BetterAuth session; the real mounted /api/trpc route driven over HTTP",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "id": "SC-LIB10-004-AC-3",
    "use_case_ref": "UC-LIB-02",
    "ac_ref": "AC-3",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real seed CLI + real Postgres + real origin MCP tools + real LiteLLM fleet + real BetterAuth session over the lane's mounted /api/trpc",
    "topology": "single-node",
    "start_ref": "facet_search_world",
    "negative_control": {
     "would_fail_if": [
      "the BFF drops researchType or isPublic before the hop, so its answer differs from the direct four-filter call",
      "the BFF re-ranks, re-orders, filters, or merges rows, breaking id/order parity",
      "facets are omitted from the search result, or fetched by a second tool call",
      "the search path is disconnected from the device and returns a stub or empty page"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "facet_search_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "driveTrpc('documents.search', {query:'latency', limit:20, filters:{category:'research', researchType:'deep', status:'published'}}, sessionCookie)",
        "mcpCallTool({name:'hybrid_search', args:{query:'latency', limit:20, scope:'documents', filters:{category:'research', researchType:'deep', status:'published'}}, throwOnError:true})",
        "psql: category, research_type, status for every returned id"
       ]
      },
      "end_state": {
       "must_observe": [
        "`20` rows and totalResults == 20 on both paths",
        "id and order mismatches: 0 against the direct call",
        "predicate violations: 0 (every row is research / deep / published in Postgres)",
        "result.data.facets deep-equals the direct call's facets, with `19` categories",
        "searchMethod == \"hybrid\""
       ],
       "must_not_observe": [
        "`0` rows or an empty results array",
        "a missing facets block",
        "any row whose Postgres research_type is not \"deep\""
       ]
      }
     },
     {
      "start_ref": "facet_search_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "driveTrpc('documents.search', {query:'latency', limit:20, filters:{category:'research', researchType:'deep', status:'published', isPublic:true}}, sessionCookie)",
        "mcpCallTool with the byte-identical four-filter arguments",
        "psql: SELECT id FROM documents WHERE category='research' AND research_type='deep' AND status='published' AND is_public"
       ]
      },
      "end_state": {
       "must_observe": [
        "`7` rows and totalResults == 7 on both paths",
        "the returned id set equals the psql four-predicate set of `7` ids (set difference: 0)",
        "id and order mismatches: 0 against the direct call",
        "every row has isPublic: true"
       ],
       "must_not_observe": [
        "`20` rows (isPublic silently dropped)",
        "a row with isPublic: false",
        "`0` rows for a combination Postgres can satisfy"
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
   "description": "Filters cross the seam verbatim and are omitted when empty, proven by the recorded tools/call arguments. GIVEN the same booted lane, with the BFF's ORIGIN_BASE_URL pointed at the lane-local body-recording tap, which forwards every request and streamed response unchanged to the real origin (through the wire-capture fixture) and records each tools/call params.arguments; WHEN documents.search {query:'latency', limit:20}, documents.list {limit:50}, documents.list {limit:50, filters:{}}, and the filtered list and search calls from AC-1..AC-3 are driven, and the tap's recorded arguments for each call are read; THEN no-chip search keys are exactly limit, query, scope; no-chip and empty-filter list keys are exactly limit; each filtered call carries exactly the filters object sent.",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-10/bff-010-filters.test.mjs",
   "test_function": "LIB10-004/recorded arguments — filters forwarded verbatim, omitted when empty",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t \"LIB10-004/recorded arguments\"",
   "test_tier": "integration",
   "verification_service": "run-scoped private Postgres 18 + pgvector (database holocron_test_s10_lib10_004) seeded by the real `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` with PLAT10-001's facet overlay; the real Hono origin (list_documents / hybrid_search) behind the real origin-wire-capture fixture and a lane-local body-recording pass-through tap; the real LiteLLM fleet at 127.0.0.1:4545; workerd-local D1 + a real BetterAuth session; the real mounted /api/trpc route driven over HTTP",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "id": "SC-LIB10-004-AC-4",
    "use_case_ref": "UC-LIB-02",
    "ac_ref": "AC-4",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real seed CLI + real Postgres + real origin MCP tools + real LiteLLM fleet + real BetterAuth session over the lane's mounted /api/trpc",
    "topology": "single-node",
    "start_ref": "facet_search_world",
    "negative_control": {
     "would_fail_if": [
      "the BFF sends an empty `filters: {}` object on no-chip calls, changing the sprint-09 wire arguments",
      "the BFF drops, renames, defaults, or adds a filter key before the hop",
      "the tap is a stub that answers instead of forwarding, so the recorded call never reached the real origin (the forwarded answer must equal AC-1's real totalCount 200)"
     ]
    },
    "evidence": {
     "artifact_type": "event_log",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "facet_search_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "driveTrpc('documents.search', {query:'latency', limit:20}, sessionCookie)",
        "driveTrpc('documents.list', {limit:50}, sessionCookie)",
        "driveTrpc('documents.list', {limit:50, filters:{}}, sessionCookie)",
        "read the tap's recorded tools/call arguments for the three calls"
       ]
      },
      "end_state": {
       "must_observe": [
        "no-chip search: sorted argument keys == [\"limit\",\"query\",\"scope\"] with scope \"documents\"",
        "no-chip list and `filters: {}` list: sorted argument keys == [\"limit\"] with limit 50",
        "both list answers carry totalCount == 200 through the tap (the tap forwarded to the real origin)"
       ],
       "must_not_observe": [
        "a `filters` key on any of the three calls (an empty object sent)",
        "`0` recorded tools/call entries (the tap never saw the traffic)"
       ]
      }
     },
     {
      "start_ref": "facet_search_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "driveTrpc('documents.list', {limit:50, filters:{category:'research', researchType:'deep', status:'published'}}, sessionCookie)",
        "driveTrpc('documents.search', {query:'latency', limit:20, filters:{category:'research', researchType:'deep', status:'published', isPublic:true}}, sessionCookie)",
        "read the tap's recorded tools/call arguments"
       ]
      },
      "end_state": {
       "must_observe": [
        "list: arguments.filters deep-equals {\"category\":\"research\",\"researchType\":\"deep\",\"status\":\"published\"}",
        "search: arguments.filters deep-equals {\"category\":\"research\",\"researchType\":\"deep\",\"status\":\"published\",\"isPublic\":true}",
        "`1` tools/call recorded per procedure call (no second hop for facets)"
       ],
       "must_not_observe": [
        "arguments.filters missing or empty on a filtered call",
        "isPublic recorded as the string \"true\" or dropped",
        "`2` or more tools/call entries for one procedure call"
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
   "description": "Unknown or mistyped filters are BAD_REQUEST at the tRPC input, with zero /mcp POSTs. GIVEN the same booted lane, with the wire-capture fixture's structural /mcp POST counter (LIB09-003 shape) calibrated by one accepted documents.list call first; WHEN documents.list and documents.search are each driven with filters {tag:'x'} and with filters {isPublic:'true'}, and the /mcp POST count is read before and after each rejected call; THEN all four calls answer HTTP 400 with error.data.code BAD_REQUEST, and the /mcp POST delta for each is 0.",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-10/bff-010-filters.test.mjs",
   "test_function": "LIB10-004/zod before the hop — unknown or mistyped filters are BAD_REQUEST with zero /mcp POSTs",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t \"LIB10-004/zod before the hop\"",
   "test_tier": "integration",
   "verification_service": "run-scoped private Postgres 18 + pgvector (database holocron_test_s10_lib10_004) seeded by the real `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` with PLAT10-001's facet overlay; the real Hono origin (list_documents / hybrid_search) behind the real origin-wire-capture fixture and a lane-local body-recording pass-through tap; the real LiteLLM fleet at 127.0.0.1:4545; workerd-local D1 + a real BetterAuth session; the real mounted /api/trpc route driven over HTTP",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "id": "SC-LIB10-004-AC-5",
    "use_case_ref": "UC-LIB-02",
    "ac_ref": "AC-5",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real seed CLI + real Postgres + real origin MCP tools + real LiteLLM fleet + real BetterAuth session over the lane's mounted /api/trpc",
    "topology": "single-node",
    "start_ref": "facet_search_world",
    "negative_control": {
     "would_fail_if": [
      "the tRPC filters object is non-strict (today), so {tag:'x'} is stripped and the call succeeds with a device hop",
      "validation happens after the hop, so the device's isError becomes BAD_GATEWAY instead of BAD_REQUEST",
      "the POST counter is static or disconnected, which the calibration leg exposes (an accepted call must add 2 or more POSTs)"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "facet_search_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "calibrate: driveTrpc('documents.list', {limit:50}, sessionCookie) and read the /mcp POST delta",
        "driveTrpc('documents.list', {limit:50, filters:{tag:'x'}}, sessionCookie)",
        "driveTrpc('documents.search', {query:'latency', limit:20, filters:{tag:'x'}}, sessionCookie)",
        "driveTrpc('documents.list', {limit:50, filters:{isPublic:'true'}}, sessionCookie)",
        "driveTrpc('documents.search', {query:'latency', limit:20, filters:{isPublic:'true'}}, sessionCookie)"
       ]
      },
      "end_state": {
       "must_observe": [
        "calibration: the accepted list call adds >= 2 /mcp POSTs and answers totalCount == 200",
        "each of the `4` rejected calls answers HTTP `400` with error.data.code \"BAD_REQUEST\"",
        "/mcp POST delta == 0 for each of the 4 rejected calls"
       ],
       "must_not_observe": [
        "HTTP `200` for any rejected call",
        "error.data.code \"BAD_GATEWAY\" (the device refusing what the BFF should have refused)",
        "a non-zero POST delta on a rejected call",
        "an empty error body with no `data.code`"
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
   "description": "Malformed device answers fail closed as BAD_GATEWAY, with each parse check proven on its own. GIVEN the same booted lane plus the lane-local malformed-answer responder (initialize + tools/call over the MCP JSON shape), used ONLY for these four legs; ORIGIN_BASE_URL is pointed at it per leg and restored to the real origin in finally; WHEN documents.list is driven while the responder answers (a) a well-formed list with no totalCount and (b) facets.category sent as a string; documents.search is driven while it answers (c) valid facets with one half-row missing updatedAt and (d) valid rows with no facets; THEN all four answer HTTP 502 with error.data.code BAD_GATEWAY and the calm message; no totalCount, rows, or facets reach the client.",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-10/bff-010-filters.test.mjs",
   "test_function": "LIB10-004/fail-closed parsing — malformed totalCount, facets or rows are BAD_GATEWAY",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t \"LIB10-004/fail-closed parsing\"",
   "test_tier": "integration",
   "verification_service": "run-scoped private Postgres 18 + pgvector (database holocron_test_s10_lib10_004) seeded by the real `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` with PLAT10-001's facet overlay; the real Hono origin (list_documents / hybrid_search) behind the real origin-wire-capture fixture and a lane-local body-recording pass-through tap; the real LiteLLM fleet at 127.0.0.1:4545; workerd-local D1 + a real BetterAuth session; the real mounted /api/trpc route driven over HTTP; for these four legs ONLY, a lane-local malformed-answer HTTP responder takes the origin's place (bff-009 precedent), because the real device cannot be made to emit a malformed answer without editing platform code",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "id": "SC-LIB10-004-AC-6",
    "use_case_ref": "UC-LIB-02",
    "ac_ref": "AC-6",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real seed CLI + real Postgres + real origin MCP tools + real LiteLLM fleet + real BetterAuth session over the lane's mounted /api/trpc + a lane-local malformed-answer responder for the four fail-closed legs only",
    "topology": "single-node",
    "start_ref": "facet_search_world",
    "negative_control": {
     "would_fail_if": [
      "a missing totalCount is defaulted to rows.length or `0` instead of failing closed",
      "a malformed facets block is replaced by an empty static list",
      "parseDeviceSearch checks facets before rows, so the half-row leg passes only because facets are absent (the stand-in answers in leg c carry valid facets)",
      "the BFF returns an empty 200 masquerade instead of a classified error"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "facet_search_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "responder mode list-no-totalcount: {documents:[1 well-formed row], hasMore:false, nextCursor:null, facets:{category:['research'],researchType:['deep'],status:['published']}}; driveTrpc('documents.list', {limit:50}, sessionCookie)",
        "responder mode list-facets-string: the same answer with totalCount:1 and facets.category:'research'; driveTrpc('documents.list', {limit:50}, sessionCookie)",
        "responder mode search-halfrow: {results:[1 row without updatedAt], totalResults:1, searchMethod:'hybrid', facets:{valid three arrays}}; driveTrpc('documents.search', {query:'latency', limit:20}, sessionCookie)",
        "responder mode search-no-facets: {results:[1 complete row], totalResults:1, searchMethod:'hybrid'}; driveTrpc('documents.search', {query:'latency', limit:20}, sessionCookie)",
        "restore ORIGIN_BASE_URL and drive documents.list {limit:50} once more"
       ]
      },
      "end_state": {
       "must_observe": [
        "each of the `4` legs answers HTTP `502` with error.data.code \"BAD_GATEWAY\" and message \"The device sent a response we could not read\"",
        "the restored call answers HTTP `200` with totalCount == 200 (the lane is back on the real origin)"
       ],
       "must_not_observe": [
        "HTTP `200` on any malformed leg",
        "a totalCount of `0` or `1` fabricated from the rows",
        "an empty facets `[]` default in any response body"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "documents.list {limit:50} answers totalCount === 200, 50 rows, and facets.researchType deep-equal to [\"deep\",\"quick\",\"web\"]",
   "maps_to_ac": "AC-1",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t \"LIB10-004/list filters\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "documents.list {filters:{category:'deep-research'}} answers totalCount === 1 with the single id 00000000-0000-4000-8000-b00000000002",
   "maps_to_ac": "AC-1",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t \"LIB10-004/list filters\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The three-chip documents.list answers totalCount === 35 and its id set equals the psql 35-id set with 0 predicate violations",
   "maps_to_ac": "AC-1",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t \"LIB10-004/list filters\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "documents.list {} answers 25 rows (the procedure default is unchanged)",
   "maps_to_ac": "AC-1",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t \"LIB10-004/list filters\""
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "documents.list {filters:{isPublic:false}} answers totalCount === 174 and 0 of its 50 ids are in the psql public set",
   "maps_to_ac": "AC-2",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t \"LIB10-004/share state\""
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "Both chip searches have 0 id mismatches and 0 order mismatches against the direct hybrid_search call, and 0 predicate violations",
   "maps_to_ac": "AC-3",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t \"LIB10-004/search chips\""
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "The four-chip search answers exactly 7 rows whose id set equals the psql four-predicate set, and its facets deep-equal the direct call's",
   "maps_to_ac": "AC-3",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t \"LIB10-004/search chips\""
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "The tap records sorted argument keys === [\"limit\",\"query\",\"scope\"] for the no-chip search and [\"limit\"] for both no-chip list calls",
   "maps_to_ac": "AC-4",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t \"LIB10-004/recorded arguments\""
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "The tap records arguments.filters deep-equal to the sent object on both filtered calls, with exactly 1 tools/call per procedure call",
   "maps_to_ac": "AC-4",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t \"LIB10-004/recorded arguments\""
  },
  {
   "id": "TC-10",
   "type": "test_criterion",
   "description": "All 4 rejected calls answer HTTP 400 BAD_REQUEST with a /mcp POST delta === 0, after a calibration call added >= 2 POSTs",
   "maps_to_ac": "AC-5",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t \"LIB10-004/zod before the hop\""
  },
  {
   "id": "TC-11",
   "type": "test_criterion",
   "description": "All 4 malformed-answer legs answer HTTP 502 BAD_GATEWAY, and the half-row leg's stand-in answer carries valid facets",
   "maps_to_ac": "AC-6",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t \"LIB10-004/fail-closed parsing\""
  },
  {
   "id": "TC-12",
   "type": "test_criterion",
   "description": "After the malformed legs, ORIGIN_BASE_URL is restored and documents.list answers totalCount === 200 from the real origin",
   "maps_to_ac": "AC-6",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs -t \"LIB10-004/fail-closed parsing\""
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LIB10-004",
  "commit_sha": "1b56bddf67602c7e806c46dc0fcf0a5aa0cd386d",
  "done": "LIB10-004 landed on the lane branch at 1b56bddf6 (merged to main as 46b002333a): packages/web/server/device/mcp.ts now forwards the strict chip filters through fetchDocumentList with the omit-when-empty rule, requires the device's filtered totalCount and archive-wide facets fail-closed (BAD_GATEWAY, rows and count/facets checked separately), adds null-tolerant category/researchType to list rows, facets to the search result, and exports the renamed DocumentFilters plus new DocumentFacets types; packages/web/server/trpc/routers/documents.ts carries the ONE strict Zod filters schema (.strict().default({}), documents.ts:38) on both procedures so unknown keys and non-boolean isPublic are BAD_REQUEST with zero /mcp POSTs; packages/web/e2e/sprint-10/bff-010-filters.test.mjs is the six-AC bun lane on bff-009's private-stack boot shape (real cluster holocron_test_s10_lib10_004, real seed:e2e --search-corpus, real fleet, real BetterAuth, real /api/trpc) with a lane-local body-recording pass-through tap (BFF -> tap -> wire capture -> origin) and a four-mode malformed-answer responder used only for the fail-closed legs; RED sealed at 6 fail / 29 expects / exit 1, GREEN at 6 pass / 0 fail / 507 expects, bff-003 (3 pass) and bff-009 (4 pass) unmodified, tsgo/biome/fallow clean, evidence committed under .tmp/LIB10-004/cycle-1/.",
  "deviations": [
    "In the AC-5 test the calibration leg's totalCount == 200 assertion sits after the four reject legs instead of before them (all must_observe assertions still run on GREEN), so the RED evidence names the task's declared failure mode (rejected calls answering 200) rather than dying earlier on the missing totalCount.",
    "The exported type DocumentSearchFilters was renamed to DocumentFilters because the capability chain names DocumentFilters as LIB10-005's import; the rename is contained to the two write-allowed files since documents.ts was the only importer.",
    "The tap is a node:http server that forwards via fetch and pumps the upstream body through a reader rather than raw socket byte-piping; it still forwards every request and streams every response byte-unchanged and answers nothing itself, matching the task's observation-only contract."
  ],
  "concerns": [
    "The lane boots its whole stack per run and gates on the live fleet (preflight at 127.0.0.1:4545 and 200 real embeddings per seed), so a fleet hiccup shows up as a beforeAll failure that looks like a code red — check fleet-start before reading a bff-010 failure.",
    "AC-2's psql truth uses bare is_public/NOT is_public while the device predicate is COALESCE(is_public, false) (packages/platform/src/mcp/executor.ts:1720); they agree only because this seed world has no NULL is_public (26+174=200), so a future fixture that seeds NULL is_public would make AC-2 unpassable as written.",
    "pnpm exec biome inside packages/web resolves to a broken wrapper in this environment (npm error 'could not determine executable to run' plus a non-biome 'Lint: N errors' banner), so anyone re-running the lint gate must use BIOME_DAEMON_DISABLED=true ../../node_modules/.bin/biome from packages/web, not pnpm exec."
  ],
  "findings": [
    "The private-stack boot is far cheaper than the deadlines imply: with a warm fleet the full bff-010 boot including the 200-document seed embedding ran in about 30 seconds (bff-003's 19-document world in about 3), so lane iteration is nearly free despite the 600-second SEED_DEADLINE budget.",
    "The paired-deploy claim was verified, not assumed: bff-009 passes unmodified with the now-REQUIRED search facets purely because LIB10-002's device already attaches facets to every scope:'documents' answer, and bff-003 passes with REQUIRED list totalCount/facets because list_documents always emits both.",
    "readDocumentFacets sorts every facet array with the JS default sort, so psql DISTINCT plus a JS sort in the lane reproduces the device's facet order exactly and deep-equal assertions need no order contract.",
    "biome's only working binary in this workspace is at the root node_modules (../../node_modules/.bin/biome from packages/web); the landed handoffs' note 'run biome from packages/web' is incomplete without that path and the BIOME_DAEMON_DISABLED guard."
  ],
  "scope_impact": [
    {
      "target": "LIB10-005",
      "found": "The plan's LIB10-005 import surface should reference server/device/mcp.ts's exported DocumentFilters and DocumentFacets; the previous DocumentSearchFilters name no longer exists.",
      "change": "Have LIB10-005 import { DocumentFilters, DocumentFacets } from server/device/mcp (or infer procedure input/output from the router) and send documents.list {limit:50, filters} / documents.search {query, limit, filters} with filters present only when a chip is set, rendering {shown} of {total} from list totalCount and search totalResults."
    }
  ],
  "feedback": [
    "The lint verify command as written (pnpm biome check --diagnostic-level=error ... at task line 492) does not work in this workspace — pnpm has no biome script and pnpm exec biome hits a broken wrapper — so task files should specify the exact working invocation (BIOME_DAEMON_DISABLED=true ../../node_modules/.bin/biome check ... from packages/web).",
    "AC-2's psql queries assume no NULL is_public without stating it; future fixture records should carry that premise explicitly so the bare is_public truth queries stay valid.",
    "Otherwise the task file was exceptionally precise — the bff-009 pattern anchors, device line references, expected world counts (200/104/35/26/174/1), and the declared RED failure modes all matched reality on the first run, and the lane needed no re-scoping."
  ]
}
```
