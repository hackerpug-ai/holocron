# TOOL-007 — Deploy the full catalog to the preview door and pass reference flow 2 live, retired-tool leg included, with `search_vector` advertising its documented required space

> Sprint: [`sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door`](./SPRINT.md) · Sequence: 2 · Wave: D
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** Every gate step calls the preview door, and until this task it serves Sprint 01's seven tools. Nothing proves the `scheduled` export finishes a job on a deployed Worker. Separately, that first deploy advertised `search_vector`'s `embeddingSpaceId` as optional: the listed `inputSchema.required` came out as `['embedding']` alone, while `04-api-design.md:79` promises the input *gains required* `embeddingSpaceId` and the row's own listed description tells an agent the space id is required.

**Why it matters.** PRD reference flow 2 is the door's proof, and DOOR-018 left its retired-tool leg for this sprint. A request-started embedding run can be evicted, and then only the cron finishes the job. The advertised mismatch blocks the sprint for the opposite reason: the holdout case `retr02-rename-positive` reads the deployed door's `tools/list` and failed on exactly that `required` list, so a deployed door that lists the pre-split input is a door this sprint may not land.

**Current.** DOOR-018 deployed the seven-tool door. EMB-001 prepared the preview index, bindings and migration, and EMB-002 wrote the worker and the `scheduled` handler. The listing is derived, never written: `endpoint.ts:127-137` converts the `RegisteredTool.inputSchema` that `registerTool` returned (`endpoint.ts:230`) into the advertised JSON at `:274`, and `tools/vector.ts:74-80` declares `embeddingSpaceId` `.optional()` on purpose. One registered Zod schema cannot both advertise the member as required and let an absent one reach the handler, because `registerTool` validates before the handler runs.

**Desired.** The preview door serves all 50 names and passes reference flow 2 live; a pending job with no request behind it reads `complete` inside 300 seconds; the same deploy lists `search_vector` with both members required, and a caller who changed only the address and the key still reads the named refusal.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Record the Current Version ID from `wrangler versions list --env preview` in the evidence JSON before deploying, so a rollback target exists.
- MUST: Deploy with `wrangler deploy --env preview`, and read the door address from `DOOR_URL` in `env.preview`.
- MUST: Issue a run-scoped client with `holo clients issue --env preview` and run reference flow 2: initialize, `tools/list`, `store_document`, `hybrid_search` hit, the filtered no-match, `add_subscription`, bad key.
- MUST: In the cron proof, save through the door, wait for `complete`, set only that one job row back to `pending` with the attempt fields cleared, send no /mcp request, and poll for at most 300 seconds.
- MUST: Carry the listed input schema on the catalog row (`catalog.ts`) and convert it only in `executableDefinition()` for `tools/list` (`endpoint.ts`), while `registerTool` keeps the registered one, so admission, validation and the handler all read the schema they read today.
- MUST: Build the listed schema as `searchVectorInputSchema.extend({ embeddingSpaceId: searchVectorInputSchema.shape.embeddingSpaceId.unwrap().describe(<a listing-true sentence>) })`, so its type and `minLength` are the registered property's and only its requiredness and words change.
- MUST: Keep `embeddingSpaceId` `.optional()` in `searchVectorInputSchema` in `packages/archive/src/door/tools/vector.ts`; that file is WRITE-PROHIBITED and stays byte-identical.
- MUST: For `search_vector`, the listed `inputSchema.required`, sorted, is exactly the two members `embedding` and `embeddingSpaceId`; every other surviving name's listed `required` still equals the pre-split capture's with no allowance.
- MUST: Allow exactly one required member, `embeddingSpaceId`, for `search_vector` in both surviving-shape comparisons, and change nothing else about either comparison.
- MUST: Reconcile the `search_vector` row's listed tool description in `catalog.ts` in the same edit, so no listed surface claims the schema leaves `embeddingSpaceId` optional once the listing names it required.
- MUST: Prove a legacy call on the deployed door — `search_vector` with `embedding` and `limit` and no `embeddingSpaceId` — answers `isError` true with code `EMBEDDING_SPACE_MISMATCH` naming `cf-bge-large-en-v1.5`, with no `-32602` and no `Input validation error` in the answer.
- NEVER: Deploy production: it keeps Sprint 01's door until the production proof in Sprint 08.
- NEVER: Send an /mcp request during the cron wait: `waitUntil` could then finish the job instead of the cron.
- NEVER: Write a document or passage row by SQL, or print a key or a Cloudflare credential.
- NEVER: Put a literal `workers.dev` address in the test.
- NEVER: Build the listed schema with `.required({embeddingSpaceId:true})`: measured on the real schema, that publishes the registered property's sentence about leaving the member optional beside a `required` list naming it, which is a self-contradictory listing.
- NEVER: Edit the pre-split capture: it is the oracle, not a fixture.
- NEVER: Widen either allowance into a blanket. A sorted comparison is allowed; dropping a captured member, or accepting any undocumented second member, is not.
- STRICTLY: The only write to preview D1 by SQL is the one `embedding_jobs` row of the document this test saved.
- STRICTLY: Read the job row with `wrangler d1 execute holocron-archive-preview --remote --env preview --json`.
- STRICTLY: Each proof runs on the deployed door, so it binds no local port. Give each test a timeout of 10 minutes.

## SPECIFICATION

**Objective:** Deploy the full catalog to the preview door, pass reference flow 2 live with its retired-tool leg, prove the deployed cron finishes a pending embedding job, and have that same deploy advertise `search_vector`'s documented required `embeddingSpaceId` while a legacy caller still reads the named refusal.

**Success state:** `TOOL-007-REFERENCE-FLOW` passes on the address in `env.preview` `DOOR_URL`: `tools/list` names `50` tools, `hybrid_search` finds the marker, the filtered query answers `0` with `facets`, `add_subscription` answers `TOOL_RETIRED`, a bad key answers `401` `KEY_UNKNOWN`, and the evidence JSON holds `1` Current Version ID. `TOOL-007-CRON-COMPLETES` passes: the reset row reads `complete` inside 300 seconds with `0` /mcp requests after the reset. `TOOL-007-LISTED-REQUIRED` passes: the listed `search_vector.inputSchema.required`, sorted, is exactly `embedding` and `embeddingSpaceId`; every other surviving name's listed `required` equals the capture's with no allowance; neither the listed property description nor the listed tool description claims the schema leaves it optional; a raw `search_vector` call carrying only `{embedding, limit}` answers `isError` true with `EMBEDDING_SPACE_MISMATCH` naming `cf-bge-large-en-v1.5` and no `-32602`. `door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name` is green with the one-member allowance, and `door-search-vector.e2e.test.ts -t TOOL-004-SPACE` stays green on the untightened registered schema.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **deployed_preview** (cli): The preview stack from DOOR-021 under the operator's own Cloudflare login, with Sprint 01's door deployed and the embedding record's preview index and migrations applied. The door address is read from `DOOR_URL` in `env.preview`, never from a literal.
  - preview `tools/list` names 7 tools before this deploy
  - preview D1 holds no document with the run marker
  - `tests/harness/pre-split/tools.json` records `search_vector.inputSchema.required` as the member `embedding` alone, which is also what the deployed door lists until this task changes the listing

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Reference flow 2 passes on the deployed preview door [PRIMARY]

**GIVEN** the preview stack under the operator's own Cloudflare login, with Sprint 01's door deployed and EMB-001's index and migration applied  
**WHEN** the test records the Current Version ID, deploys, issues a run-scoped client and runs initialize, `tools/list`, `store_document`, two `hybrid_search` calls, `add_subscription` and a bad key  
**THEN** `tools/list` names `50` tools; `hybrid_search` for the marker answers a row holding it; the filtered query answers `totalResults` `0` with `facets`; `add_subscription` answers `TOOL_RETIRED`; the bad key answers HTTP `401` `KEY_UNKNOWN`; the evidence JSON holds `1` Current Version ID

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts` |
| Test function | `TOOL-007-REFERENCE-FLOW` |
| Tier | `e2e` |
| Verification service | real deployed preview Worker with real D1, Workers AI and Vectorize, driven over Streamable HTTP by the official MCP SDK client; client written by the real `holo clients` CLI |
| Surface policy | `.spec/e2e-policy/archive-door-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW` |
| Positive example | after `wrangler deploy --env preview`, a client issued with `holo clients issue --env preview` runs the whole flow on the address in `env.preview` `DOOR_URL` |
| RED input | on the door Sprint 01 deployed, `tools/list` names 7 tools and `hybrid_search` answers `Tool hybrid_search not found` |

SCENARIO_SUMMARY: An agent with a run-scoped key walks reference flow 2 on the freshly deployed preview door and reads each named answer.

### AC-2 — The deployed cron finishes a pending job with no request behind it

**GIVEN** the same deployed door, with one document saved by this test and its job row reading `complete`  
**WHEN** the test sets that one row back to `pending` and sends no /mcp request  
**THEN** the row reads `complete` again inside 300 seconds, later than the reset, with `0` /mcp requests sent after it

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts` |
| Test function | `TOOL-007-CRON-COMPLETES` |
| Tier | `e2e` |
| Verification service | real deployed preview Worker with real D1, Workers AI and Vectorize, driven over Streamable HTTP by the official MCP SDK client; client written by the real `holo clients` CLI |
| Surface policy | `.spec/e2e-policy/archive-door-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-CRON-COMPLETES` |
| Positive example | a saved document's job, set back to pending with no /mcp request following it, reads `complete` again inside 300 seconds |
| RED input | on the door Sprint 01 deployed, the saved document's job never leaves `pending`, so the first wait fails after 300 seconds |

SCENARIO_SUMMARY: One job row set back to pending on the deployed door reads complete again with no request behind it, so only the cron can have finished it.

### AC-3 — The deployed door advertises `search_vector`'s required space and still names the legacy refusal

**GIVEN** the preview door this task deployed, and the pre-split capture that records `search_vector`'s `required` as the member `embedding` alone  
**WHEN** the test reads the `search_vector` row of `tools/list` on the address in `env.preview` `DOOR_URL` and then sends a raw `tools/call` for `search_vector` carrying only `{embedding, limit}` to that same deployed door  
**THEN** the listed `search_vector.inputSchema.required`, sorted, is exactly the two members `embedding` and `embeddingSpaceId`; every other surviving tool's listed `required` still equals the capture's with no allowance; neither the listed `embeddingSpaceId` description nor the listed `search_vector` tool description claims the schema leaves it optional; and the call answers `isError` true with code `EMBEDDING_SPACE_MISMATCH` naming `cf-bge-large-en-v1.5`, with no `-32602` and no `Input validation error` anywhere in the answer

The negative control is two-sided, and both sides are behavioural. The case fails if the listing keeps the property optional — the deployed door still advertises the member `embedding` alone. It also fails if the registered schema is tightened instead of the listing: a required `embeddingSpaceId` in `searchVectorInputSchema` makes the SDK answer `-32602` before the handler, so no named refusal is ever produced, and `door-search-vector.e2e.test.ts`'s TC-1 and TC-7 turn from `EMBEDDING_SPACE_MISMATCH` into an input-validation error. That is why `tools/vector.ts` is WRITE-PROHIBITED and the guard row below runs TOOL-004's own proof.

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts` |
| Test function | `TOOL-007-LISTED-REQUIRED` |
| Tier | `e2e` |
| Verification service | real deployed preview Worker with real D1, Workers AI and Vectorize, listed over Streamable HTTP by the official MCP SDK client against `DOOR_URL`; the legacy call is a raw JSON-RPC POST to the same door, read as the door answered it; client written by the real `holo clients` CLI |
| Surface policy | `.spec/e2e-policy/archive-door-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-LISTED-REQUIRED` |
| Positive example | after `wrangler deploy --env preview`, `tools/list` for `search_vector` names both `embedding` and `embeddingSpaceId` as required, and a `search_vector` call with `embedding` and `limit` only answers `EMBEDDING_SPACE_MISMATCH` naming `cf-bge-large-en-v1.5` |
| RED input | on the tree this revise starts from, the deployed door lists `required` as the member `embedding` alone and its `embeddingSpaceId` description still says the schema leaves it optional, so TC-8 fails; TC-9 passes today and is the guard against the tightening that would break TOOL-004 |

SCENARIO_SUMMARY: One client reads the deployed door's own listing for `search_vector`, finds both members required, then sends the pre-split call and reads the named refusal instead of a validation error.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `tools/list` names `50` tools when the test lists them on the deployed door. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW` |
| TC-2 | `hybrid_search` answers a row whose `content` holds the marker when the test searches for it. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW` |
| TC-3 | The filtered query answers `totalResults` `0` with `facets` when no document carries the category. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW` |
| TC-4 | `add_subscription` answers code `TOOL_RETIRED` when the test calls it. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW` |
| TC-5 | A bad key answers HTTP `401` with `KEY_UNKNOWN` when it posts to the deployed door. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW` |
| TC-6 | The evidence JSON holds `1` Current Version ID when the deploy has finished. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW` |
| TC-7 | The reset job row reads `complete` inside 300 seconds when no /mcp request follows the reset. | AC-2 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-CRON-COMPLETES` |
| TC-8 | The listed `search_vector.inputSchema.required`, sorted, is exactly the two members `embedding` and `embeddingSpaceId`, and neither the listed `embeddingSpaceId` description nor the listed tool description claims the schema leaves it optional. | AC-3 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-LISTED-REQUIRED` |
| TC-9 | A raw `tools/call` for `search_vector` with `{embedding, limit}` and no `embeddingSpaceId` answers `isError` true with code `EMBEDDING_SPACE_MISMATCH` naming `cf-bge-large-en-v1.5`, and the answer carries no `-32602` and no `Input validation error`. | AC-3 | error | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-LISTED-REQUIRED` |
| TC-10 | Every other surviving name's listed `inputSchema.required` equals the pre-split capture's exactly, with no allowance applied, so a second tightened tool fails the proof. | AC-3 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-LISTED-REQUIRED` |
| TC-11 | `door-surviving-tools.test.ts` passes with `embeddingSpaceId` allowed as a required member of the one documented input addition, and neither comparison is otherwise loosened. | AC-3 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name` |

## READING LIST (canonical pattern first)

- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md :56-59 — reference flow 2 and its retired-tool leg
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-018.md :23-36 — the deploy, version record and credential rules this repeats for preview only
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-021.md :15-30 — the preview stack
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-014.md :232-240 — the `scheduled` export and the every-minute cron that DOOR-014 adds; EMB-002 calls the worker from that same export
- packages/archive/src/door/endpoint.ts :127-152, :217-235, :272-279 — `executableDefinition()`, the registration loop and the replaced `tools/list` handler: the one place a listed input schema is produced
- packages/archive/src/door/catalog.ts :82-100, :252-266 — `CatalogRow` and the `search_vector` row whose listed input schema this task states
- packages/archive/src/door/tools/vector.ts :63-82 — why `embeddingSpaceId` is `.optional()` in the registered schema; this task reads it and does not write it
- packages/archive/tests/sprint-02/door-surviving-tools.test.ts :100-112, :740-762 — `ADDED_INPUT_PROPERTIES` and the `required` comparison this task allows one member through
- packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts :158-160, :613-642, :1020-1040 — the allowance to mirror, and the two `assertListedShape` call sites it reaches
- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md :79-82 — the promise that the input gains required `embeddingSpaceId`
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md :38, :201 — T-ARCH-012 and T-RETR-004, the named-refusal half this task must not break
- packages/archive/tests/harness/pre-split/tools.json — the capture the listed schemas are compared with; `search_vector.inputSchema.required` is `embedding` alone

## GUARDRAILS

**WRITE-ALLOWED** — exactly these four paths, and nothing else:

- packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts (MODIFY) — the deployed-door flow, now also carrying the advertised-required case (`TOOL-007-LISTED-REQUIRED`) and the one-member allowance in `assertListedShape`.
- packages/archive/src/door/catalog.ts (MODIFY) — the row-level listed input schema for `search_vector`, and the row's own description reconciled so the listing never contradicts itself.
- packages/archive/src/door/endpoint.ts (MODIFY) — `executableDefinition()` converts the row's listed schema for `tools/list` while `registerTool` keeps the registered one.
- packages/archive/tests/sprint-02/door-surviving-tools.test.ts (MODIFY) — the one-entry `required` allowance its sibling `ADDED_INPUT_PROPERTIES` map already models.

**WRITE-PROHIBITED**

- packages/archive/src/door/tools/vector.ts - FIRST, and deliberately. The registered `searchVectorInputSchema` MUST stay `.optional()` for `embeddingSpaceId`: making it required makes the SDK answer `-32602` before the handler, which breaks `12-e2e-testing-criteria.md` T-ARCH-012 and T-RETR-004, `door-search-vector.e2e.test.ts` TC-1 and TC-7, and TOOL-004's approved contract. This file must match its pre-task bytes.
- packages/archive/tests/sprint-01/** - prohibited, and not a regression signal either: `door-search.test.ts:335` (`hybrid_search stays absent`) is already failing on this trunk for an unrelated stale Sprint 01 list premise this task does not own, and `:336` never runs. Repairing that list premise is a Sprint 01 update, not this task's.
- packages/archive/src/** other than the two files named above - this task deploys what the earlier tasks landed; every handler, `tools/*.ts`, `dispositions.ts` and `src/embedding/**` stay in the write scope of the task that owns them.
- packages/archive/wrangler.jsonc and packages/archive/migrations/** - EMB-001's
- packages/archive/tests/harness/** - shared helpers and DOOR-001's capture are used as they are; the capture is the oracle, never edited
- packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts - TOOL-004's proof; the registered schema it exercises does not change
- packages/platform/** and packages/web/** - untouched

**This task re-opens one edit in each of two completed tasks' files, and that is the honest route.** It writes one row's listed input schema in `catalog.ts` (TOOL-004's file) and one allowance line in `door-surviving-tools.test.ts` (TOOL-002's file). Both tasks are completed and merged; neither boundary can carry the whole correction, because the listed-vs-registered split was never built — TOOL-002 prohibits `endpoint.ts` (`TASK-TOOL-002.md:140`), TOOL-004 prohibits `endpoint.ts` (`TASK-TOOL-004.md:110`), and TOOL-003 owns `endpoint.ts` but its proof is `door-hybrid-search.e2e.test.ts`. Reopening a completed task would re-run its review for one line each, and TOOL-007 is the task whose holdout case actually failed on this listing, so TOOL-007 is where the correction belongs. TOOL-004's approved sentence — declared optional in Zod and enforced by the handler — stays literally true, because `tools/vector.ts` is now WRITE-PROHIBITED here.

## CAPABILITY CHAIN

- **touches**: CAP-EMBD-01
- **prd**: UC-RETR-02, T-RETR-004, T-ARCH-012, CHG-013, CAP-EMBD-01
- **provide**: the deployed preview door with every tool of this sprint, the address every gate step calls
- **provide**: the proof that the deployed `scheduled` export finishes a pending embedding job with no request starting it
- **provide**: `search_vector`'s listed `inputSchema` stating `embeddingSpaceId` required beside `embedding`, carried by the catalog row and converted only for `tools/list`, with the registered Zod input untouched
- **provide**: the deployed-door proof that a legacy caller with no `embeddingSpaceId` still reads `EMBEDDING_SPACE_MISMATCH` naming the live space, never `-32602`
- **consume**: `holo clients issue --env preview` (DOOR-007); the Workers deploy path (DOOR-022); the preview stack (DOOR-021)
- **consume**: the index, bindings, cron and migration 0003 (EMB-001); the `scheduled` handler and the `waitUntil` start in `src/index.ts` (EMB-002, on DOOR-014's export)
- **consume**: `connectClient()`, `rawPost()` (DOOR-016); `holo()` (CLI-102)
- **consume**: `CatalogRow` (`catalog.ts:82-100`) and the `search_vector` row (`catalog.ts:252-266`) it now states the listed input on; `executableDefinition()` and the replaced `tools/list` handler (`endpoint.ts:127-152`, `:272-279`) it now converts that row for
- **consume**: `searchVectorInputSchema` (TOOL-004) read as it is, with `embeddingSpaceId` `.optional()`; the pre-split capture (DOOR-001); the `required` comparison sites in `door-surviving-tools.test.ts` (TOOL-002) and `door-reference-flow.e2e.test.ts`
- **boundary_contract**: preview only: production keeps Sprint 01's door until the production proof in Sprint 08
- **boundary_contract**: never print a key or a Cloudflare credential
- **boundary_contract**: the cron proof changes one `embedding_jobs` row of the document it saved, on preview only, and writes no document or passage by SQL
- **boundary_contract**: the listed schema is advertisement only; `registerTool`, admission and the handler still read the registered Zod schema
- **boundary_contract**: no other listed schema moves, and neither comparison is loosened beyond the one documented member

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md (reference flow 2)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md (Breaking changes, `search_vector`)
- AGENTS.md (Deploy Policy, Workers branch)

**Interaction notes**

- SCHEDULED: DOOR-014 adds the `scheduled` export and the every-minute cron, and EMB-002 calls `runEmbeddingJobs` from that export. If the row stays pending, the fix belongs to EMB-002's `src/index.ts`, never to this test.
- COLUMN NAMES: migration 0001 names the job columns in camelCase, so read `completedAt`, `attempts` and `lastError` by those names where this task's scenario says `completed_at`.
- LOCAL COUNTERPART: on wrangler 4.127.1, `GET /cdn-cgi/local/scheduled` fires the handler on plain `wrangler dev`. It is no substitute here, because this proof is about the deployed Worker.
- MECHANISM, ALREADY MEASURED: `required` in the listing is derived at `endpoint.ts:132-137` from the schema `registerTool` returned, so it cannot be stated anywhere but the row. Add `readonly listedInputSchema?: z.ZodType` beside `inputSchema` at `catalog.ts:87`, state it on the `search_vector` row, and have `executableDefinition()` convert `row.listedInputSchema ?? tool.inputSchema`. `executableTools` must then carry the row, not only its name, or the mapper cannot reach it.
- NOT A PRECEDENT: `catalog.ts`'s `outputSchema` is not a listed-only field — `catalog.ts:88-96` says it is passed through to `registerTool`, so it serves listing and `structuredContent` validation both, and `searchVectorListingOutputSchema` is declared at `:147`. `listedInputSchema` is a new field, and the honest justification is `catalog.ts:135-146`: the catalog already states what a row lists, independently of what the row's module declares.
- HOW TO BUILD IT: `.extend(...)` with the unwrapped property, so type and `minLength` cannot drift:
  `const searchVectorListedInputSchema = searchVectorInputSchema.extend({ embeddingSpaceId: searchVectorInputSchema.shape.embeddingSpaceId.unwrap().describe(...) });`
  Measured on the real schema: this yields `required` naming both members, keeps `minLength` 1 and the other two properties unchanged, rejects a legacy call at the listed level, accepts a correct one, and leaves the registered schema permissive.
- HOW NOT TO BUILD IT: `.required({embeddingSpaceId:true})` publishes the registered property's own sentence about leaving the member optional, right beside a `required` list naming it. The listed text must be written for the listing, and the row's tool description sentence that says the schema leaves it optional must be reconciled in the same edit.
- THE TWO SITES: only two comparisons in `tests/` read a listed input `required` against the capture — `door-surviving-tools.test.ts:757-759` and `door-reference-flow.e2e.test.ts:637-638` (called for input at `:1023`). Both already carry the property-level analogue, `ADDED_INPUT_PROPERTIES = { search_vector: ['embeddingSpaceId'] }` at `door-surviving-tools.test.ts:108-110` and `door-reference-flow.e2e.test.ts:158-160`; the required allowance mirrors it exactly. The output-side comparison keeps no allowance.
- THE LEGACY PROBE: send it with `postJson()` so the assertion reads the door's own answer, not what a client library surfaced. The SDK client does validate `structuredContent` against `outputSchema`, never arguments against `inputSchema`, so the listing change cannot alter this call's transport behaviour.
- COST: three cases now deploy preview between them, so a full-file run records the Current Version ID and moves the rollback target three times. Each case records it before it deploys.

**Pattern:**

```ts
// catalog.ts — the row states what it lists, beside what it validates with.
const searchVectorListedInputSchema = searchVectorInputSchema.extend({
  embeddingSpaceId: searchVectorInputSchema.shape.embeddingSpaceId
    .unwrap()
    .describe(listedSpaceDescription),
});
```

```ts
// endpoint.ts — the listing reads the row; registerTool keeps the registered schema.
const executableTools: { readonly row: CatalogRow; readonly tool: RegisteredTool }[] = [];
// ...
  executableTools.push({ row, tool });
// ...
  tools: executableTools.map(({ row, tool }) => executableDefinition(row, tool)),
```

```ts
// both comparisons — one documented member for one tool, sorted, nothing else loosened.
const ADDED_REQUIRED_INPUTS: Readonly<Record<string, readonly string[]>> = {
  search_vector: ['embeddingSpaceId'],
};
expect([...(gotInput.required ?? []), ...addedRequired].sort()).toEqual(
  [...(wantInput.required ?? []), ...addedRequired].sort()
);
```

```ts
const before = jobRow(documentId);
await waitFor(() => jobRow(documentId).status === 'complete', 300_000);
resetJob(documentId); // one UPDATE through `wrangler d1 execute --remote --env preview`
const resetAt = Date.now();
await waitFor(() => jobRow(documentId).status === 'complete', 300_000);
```

**Pattern source:** .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-018.md:23-36; packages/archive/src/door/endpoint.ts:127-152; packages/archive/tests/sprint-02/door-surviving-tools.test.ts:740-762

**Anti-pattern:** Skipping the deploy; a literal door address; an /mcp request during the cron wait; inserting a document or passage by SQL; a production deploy; making `embeddingSpaceId` required in the registered Zod schema; building the listed schema with `.required(...)`; editing the capture; replacing either sorted comparison with a `toContain`; asserting the refusal through a client library.

## AGENT INSTRUCTIONS (TDD Flow)

1. Write `door-reference-flow.e2e.test.ts` first and run both existing verify commands against the door Sprint 01 deployed, with the deploy step commented out for that run only: the flow fails because `tools/list` names 7 tools, and the cron proof fails because the job never leaves `pending`. Save the RED output under `.tmp/TOOL-007/cycle-N/red/`, restore the deploy step, and turn both GREEN, saving under `.tmp/TOOL-007/cycle-N/green/`.
2. Add the third case, `TOOL-007-LISTED-REQUIRED`, to the same file: record the Current Version ID, deploy with `wrangler deploy --env preview`, wait until the door lists the full catalog, read the `search_vector` entry of `tools/list`, compare every surviving name's listed `required` with the capture, then send the legacy `search_vector` call through `postJson()`. Run it before touching `src/`: it fails on the listed `required` naming `embedding` alone, on the property description that claims the schema leaves it optional, and on the tool description that says the same. Save that RED under `.tmp/TOOL-007/cycle-N/red/AC-3.log`.
3. Order the two REDs honestly. The allowance hunks fail only once the listing carries the second member, so run `door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name` with the listing fixed and the allowance absent: it fails on the capture-exact `required` comparison. Save that failure under `.tmp/TOOL-007/cycle-N/red/` before you add the allowance, then add it and re-run. Never ship an allowance without a recorded failure showing why it exists.
4. Land the mechanism in `catalog.ts` and `endpoint.ts`, deploy, and turn everything GREEN: `TOOL-007-REFERENCE-FLOW`, `TOOL-007-CRON-COMPLETES`, `TOOL-007-LISTED-REQUIRED`, and `door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name`. Save under `.tmp/TOOL-007/cycle-N/green/`.
5. Run the guard row `door-search-vector.e2e.test.ts -t TOOL-004-SPACE` and save its GREEN: it proves the registered schema is still permissive, which is the half a tightened Zod field would break. Do not mutate `vector.ts` to prove the guard bites — that file is WRITE-PROHIBITED. The measured `-32602` route is already recorded in `.kb-run-sprint/sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door/TOOL-007/evidence/implementer-cycle-3b/probe-real-schema.log`; cite it and confirm `git diff --name-only` does not list `vector.ts`.
6. Extend `evidence.json` with what the run observed: the listed `search_vector` definition as `tools/list` returned it (its `required`, its property description and its tool description), and the legacy call's raw answer.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW` | exit 0 | after `wrangler deploy --env preview`, a client issued with `holo clients issue --env preview` runs the whole flow on the address in `env.preview` `DOOR_URL` |
| GREEN AC-2 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-CRON-COMPLETES` | exit 0 | a saved document's job, set back to pending with no /mcp request following it, reads `complete` again inside 300 seconds |
| GREEN AC-3 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-LISTED-REQUIRED` | exit 0 | the deployed door lists both members required for `search_vector`, and a legacy call answers `EMBEDDING_SPACE_MISMATCH` naming `cf-bge-large-en-v1.5` with no `-32602` |
| over-tightening guard | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE` | exit 0 | the registered schema is still permissive, so a call with no space id reads `EMBEDDING_SPACE_MISMATCH` rather than an input-validation error |
| local trunk replay | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name` | exit 0 | the capture comparison passes with exactly one allowed required member for `search_vector` and the capture's lists for the other 12 names |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/door/catalog.ts packages/archive/src/door/endpoint.ts packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts packages/archive/tests/sprint-02/door-surviving-tools.test.ts` | exit 0 | the task's four files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/archive` imports nothing from `packages/platform` or `packages/web` |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the four listed paths changed, and `packages/archive/src/door/tools/vector.ts` matches its pre-task bytes |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: Reference flow 2 is the door's own proof, and it closes the retired-tool leg DOOR-018 left for this sprint. The deploy follows DOOR-018's rules for preview only. AC-3 is a tool-surface question — what the door advertises versus what it validates — resolved by one catalog field and one listing conversion, with the refusal already owned by `tools/vector.ts`.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/TOOL-007/cycle-N/`
- the evidence JSON holds the Current Version ID, the job row's before and after reads, the listed `search_vector` definition with its `required`, its property description and its tool description, and the legacy call's raw answer — and no key or credential
- `git show` of `packages/archive/src/door/tools/vector.ts` in the commit is byte-identical to the pre-task file: the registered schema was not tightened
- each allowance hunk adds one member for one tool; the capture is unchanged and the output-side comparisons keep no allowance
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- Both original proofs ran on the deployed preview door; the address came from `DOOR_URL`
- No /mcp request was sent during the cron wait, and production was not deployed
- A failure was fixed in the owning task, not worked around in this test
- The listed change reaches `tools/list` and nothing else: no admission, no handler, no alias, no second row
- The registered Zod input is unchanged: `embeddingSpaceId` is still `.optional()`, and `tools/vector.ts` is not in the diff at all
- The listing never contradicts itself: neither the listed property description nor the listed tool description claims the schema leaves the member optional, in the same commit that makes it required
- Both surviving-shape comparisons allow exactly one required member for one tool. Any wider allowance, any reordered capture, or a dropped captured member is a FAIL
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** TOOL-001 (the dead-name answers this deploy must ship), TOOL-002 (the update_document handler this deploy must ship, and the surviving-shape comparison this task allows one member through), TOOL-003 (the hybrid_search handler this deploy must ship), TOOL-004 (the search_vector handler and the catalog row this deploy must ship, with its schema left permissive), TOOL-005 (the research request handlers this deploy must ship), TOOL-006 (the research control handler this deploy must ship), EMB-001 (the index, bindings and migration this deploy must ship against), EMB-002 (the worker and scheduled handler this deploy must ship)
- **Blocks:** none

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/mcp-rules/README.md
- ~/Projects/brain/docs/mcp-rules/tools.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/mcp-rules/maintenance.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

SEED CHOICE: the cron proof saves through the real door and resets one job row. It writes no document or passage by SQL, because that would manufacture more state and the door surface policy bans it.

FOLD: if a preview deploy record is ever added beside this one, exactly one record deploys.

FOLD: if a later task needs a listed-only input schema for another row, it reuses `listedInputSchema` and adds no second mechanism.

Sprint 01 tests this task does not change: `packages/archive/tests/sprint-01/**` stays WRITE-PROHIBITED. `door-search.test.ts:335` (`hybrid_search stays absent`) is already RED on this trunk for a stale Sprint 01 list premise that TOOL-003 and TOOL-004 superseded, so it is not a regression signal and cannot serve as one; `:336` never runs. DOOR-018's own test still asserts 7 tools, and TOOL-001 lists that change.

THIS REVISE — why the boundary widened, and from what. The implementer filed `.kb-run-sprint/sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door/TOOL-007/cycle-3.blocked.json` at HEAD `81ac4ce4a`, re-verified twice against the real files, and the ask `ask-revise-TOOL-007` carries its `scope_impact[0].change`. Two things changed in this file and nothing else: WRITE-ALLOWED grew from one path to the four the correction needs, and AC-3 with TC-8 to TC-11 was added. Every existing requirement id, description, scenario and verify command is unchanged, both original proofs and their gate steps are untouched, and no flow id moved. Two cycle-3 claims were corrected in this file rather than repeated: `searchVectorListingOutputSchema` is not a listed-only precedent, and a naive `.required(...)` would publish a self-contradictory listing. The measured evidence for both corrections is in `.kb-run-sprint/sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door/TOOL-007/evidence/implementer-cycle-3b/`.

SEMVER: the door's advertised `search_vector` input gains a required member, so a third-party client that validates arguments against the listed `inputSchema` will now refuse a legacy call before it reaches the door. `mcp-rules/maintenance.md` calls a newly required input a MAJOR change to the advertised surface, and this file does not hide that: the PRD requires it (`04-api-design.md:79`), T-ARCH-012 accepts it as the documented exception, and the door's own accepted set is unchanged because the registered schema stays permissive. The official SDK client does not validate arguments at all, so every gate step and test here is unaffected.

COST: the file now carries three deployed cases, so a full-file run deploys preview three times, and every case records the Current Version ID before it deploys, as AC-1 already did.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "TOOL-007",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "deployed_preview": {
   "description": "The preview stack from DOOR-021 under the operator's own Cloudflare login, with Sprint 01's door deployed and the embedding record's preview index and migrations applied. The door address is read from `DOOR_URL` in `env.preview`, never from a literal.",
   "seed_method": "cli",
   "records": [
    "preview `tools/list` names 7 tools before this deploy",
    "preview D1 holds no document with the run marker",
    "`tests/harness/pre-split/tools.json` records `search_vector.inputSchema.required` as the member `embedding` alone, which is also what the deployed door lists until this task changes the listing"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the preview stack under the operator's own Cloudflare login, with Sprint 01's door deployed and EMB-001's index and migration applied WHEN the test records the Current Version ID, deploys, issues a run-scoped client and runs initialize, `tools/list`, `store_document`, two `hybrid_search` calls, `add_subscription` and a bad key THEN `tools/list` names `50` tools; `hybrid_search` for the marker answers a row holding it; the filtered query answers `totalResults` `0` with `facets`; `add_subscription` answers `TOOL_RETIRED`; the bad key answers HTTP `401` `KEY_UNKNOWN`; the evidence JSON holds `1` Current Version ID",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts",
   "test_function": "TOOL-007-REFERENCE-FLOW",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW",
   "positive_example": "after `wrangler deploy --env preview`, a client issued with `holo clients issue --env preview` runs the whole flow on the address in `env.preview` `DOOR_URL`",
   "red_input": "on the door Sprint 01 deployed, `tools/list` names 7 tools and `hybrid_search` answers `Tool hybrid_search not found`",
   "test_tier": "e2e",
   "verification_service": "real deployed preview Worker with real D1, Workers AI and Vectorize, driven over Streamable HTTP by the official MCP SDK client; client written by the real `holo clients` CLI",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/archive-door-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real deployed preview Worker with real D1, Workers AI and Vectorize, driven over Streamable HTTP by the official MCP SDK client; client written by the real `holo clients` CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the deploy is skipped, so the live door still lists 7 tools",
      "the test talks to a local door or a mock, so `DOOR_URL` is not the address it called",
      "the retired leg is left out, so a live `add_subscription` is never observed"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "stdout",
      "file_artifact"
     ],
     "examples": [
      "the evidence JSON with the Current Version ID",
      "each answer from the flow"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the deployed preview door runs reference flow 2 and that a rollback target was recorded first",
     "examples": [
      "a test that deploys, then drives the address in `DOOR_URL` with the official client"
     ]
    },
    "cases": [
     {
      "start_ref": "deployed_preview",
      "action": {
       "actor": "api_client",
       "steps": [
        "record the Current Version ID, then deploy with `wrangler deploy --env preview`",
        "issue a run-scoped client with `holo clients issue --env preview`",
        "initialize, call `tools/list`, `store_document` with a run marker, `hybrid_search` for the marker, and `hybrid_search` with a category no document carries",
        "call `add_subscription`, then POST with the bearer `holo_not-a-real-key`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`tools/list` names `50` tools",
        "`hybrid_search` for the marker answers a row whose `content` holds the marker",
        "the filtered query answers `totalResults` `0` with `facets`",
        "`add_subscription` answers code `TOOL_RETIRED`",
        "the bad key answers HTTP `401` with `KEY_UNKNOWN`",
        "the evidence JSON holds `1` Current Version ID recorded before the deploy"
       ],
       "must_not_observe": [
        "`Tool hybrid_search not found`",
        "an empty `tools` array"
       ]
      }
     }
    ],
    "primary": true
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the same deployed door, with one document saved by this test and its job row reading `complete` WHEN the test sets that one row back to `pending` and sends no /mcp request THEN the row reads `complete` again inside 300 seconds, later than the reset, with `0` /mcp requests sent after it",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts",
   "test_function": "TOOL-007-CRON-COMPLETES",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-CRON-COMPLETES",
   "positive_example": "a saved document's job, set back to pending with no /mcp request following it, reads `complete` again inside 300 seconds",
   "red_input": "on the door Sprint 01 deployed, the saved document's job never leaves `pending`, so the first wait fails after 300 seconds",
   "test_tier": "e2e",
   "verification_service": "real deployed preview Worker with real D1, Workers AI and Vectorize, driven over Streamable HTTP by the official MCP SDK client; client written by the real `holo clients` CLI",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/archive-door-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real deployed preview Worker with real D1, Workers AI and Vectorize, driven over Streamable HTTP by the official MCP SDK client; client written by the real `holo clients` CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the deployed `scheduled` export does not call `runEmbeddingJobs`, so the row stays `pending`, because no /mcp request follows to start the worker",
      "the cron is absent from `env.preview`, so nothing fires",
      "the test sends an /mcp request during the wait, so `waitUntil` could finish the job instead of the cron"
     ]
    },
    "evidence": {
     "forms": [
      "db_query",
      "stdout",
      "file_artifact"
     ],
     "examples": [
      "the row before and after the wait, with its timestamps"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the cron on the deployed Worker finishes a pending job with no request starting it, because that is the path readers depend on when a request-started run is evicted",
     "examples": [
      "a `scheduled` handler that calls the worker, on the every-minute cron"
     ]
    },
    "cases": [
     {
      "start_ref": "deployed_preview",
      "action": {
       "actor": "api_client",
       "steps": [
        "save a document with a run marker through `store_document` on the deployed door",
        "poll that document's `embedding_jobs` row with `wrangler d1 execute holocron-archive-preview --remote --env preview --json` until it is `complete`, for at most 300 seconds",
        "set that one row back to `pending`, with the attempt fields cleared, through the same command",
        "send no /mcp request, and poll the row for at most 300 seconds"
       ]
      },
      "end_state": {
       "must_observe": [
        "the row reads `complete` again inside 300 seconds",
        "its `completed_at` is later than the reset, with `0` /mcp requests sent after it"
       ],
       "must_not_observe": [
        "status `pending` after 300 seconds",
        "an empty row"
       ]
      }
     }
    ],
    "primary": false
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the preview door this task deployed, and the pre-split capture that records `search_vector`'s `required` as the member `embedding` alone WHEN the test reads the `search_vector` row of `tools/list` on the address in `env.preview` `DOOR_URL` and then sends a raw `tools/call` for `search_vector` carrying only `{embedding, limit}` to that same deployed door THEN the listed `search_vector.inputSchema.required`, sorted, is exactly the two members `embedding` and `embeddingSpaceId`; every other surviving tool's listed `required` still equals the capture's with no allowance; neither the listed `embeddingSpaceId` description nor the listed `search_vector` tool description claims the schema leaves it optional; and the call answers `isError` true with code `EMBEDDING_SPACE_MISMATCH` naming `cf-bge-large-en-v1.5`, with no `-32602` and no `Input validation error` anywhere in the answer",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts",
   "test_function": "TOOL-007-LISTED-REQUIRED",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-LISTED-REQUIRED",
   "positive_example": "after `wrangler deploy --env preview`, `tools/list` for `search_vector` names both `embedding` and `embeddingSpaceId` as required, and a `search_vector` call with `embedding` and `limit` only answers `EMBEDDING_SPACE_MISMATCH` naming `cf-bge-large-en-v1.5`",
   "red_input": "on the tree this revise starts from, the deployed door lists `required` as the member `embedding` alone and its `embeddingSpaceId` description still says the schema leaves it optional, so TC-8 fails; TC-9 passes today and is the guard against the tightening that would break TOOL-004",
   "test_tier": "e2e",
   "verification_service": "real deployed preview Worker with real D1, Workers AI and Vectorize, listed over Streamable HTTP by the official MCP SDK client against `DOOR_URL`; the legacy call is a raw JSON-RPC POST to the same door, read as the door answered it; client written by the real `holo clients` CLI",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/archive-door-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real deployed preview Worker with real D1, Workers AI and Vectorize, listed over Streamable HTTP by the official MCP SDK client against `DOOR_URL`; the legacy call is a raw JSON-RPC POST to the same door",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the listing is left as the registered schema, so the deployed door still advertises `required` as the member `embedding` alone",
      "the registered Zod schema is tightened instead, so the SDK answers `-32602` before the handler and the named refusal never appears, which also turns `door-search-vector.e2e.test.ts` TC-1 and TC-7 into an input-validation error",
      "the allowance is widened to a blanket, so a second tool's listed `required` stops matching the capture and the case passes anyway",
      "the listing is served from a stub or a hand-written fixture instead of the deployed door's own `tools/list`, so the observation is static text and not an answer"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "stdout",
      "file_artifact"
     ],
     "examples": [
      "the listed `search_vector` definition with its `required`, its property description and its tool description",
      "the raw JSON-RPC answer to the legacy call, with its code, message and action"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the deployed door advertises the documented required input while its own validation still admits a vector-only legacy call and the handler names the refusal",
     "examples": [
      "a row-level listed schema converted only for `tools/list`, with the registered Zod schema left optional"
     ]
    },
    "cases": [
     {
      "start_ref": "deployed_preview",
      "action": {
       "actor": "api_client",
       "steps": [
        "record the Current Version ID with `wrangler versions list --env preview`, then deploy with `wrangler deploy --env preview`",
        "issue a run-scoped client with `holo clients issue --env preview`",
        "connect the official client to `DOOR_URL`, call `tools/list`, and read the `search_vector` entry plus every other surviving name's `required`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the listed `search_vector.inputSchema.required`, sorted, is exactly the two members `embedding` and `embeddingSpaceId`",
        "every other surviving name's listed `required` equals the pre-split capture's with no allowance applied",
        "neither the listed `embeddingSpaceId` description nor the listed `search_vector` tool description contains the word `optional`"
       ],
       "must_not_observe": [
        "`search_vector`'s listed `required` naming the member `embedding` alone",
        "the listed `embeddingSpaceId` description still claiming the schema leaves it optional",
        "the listed `search_vector` tool description still saying the schema leaves `embeddingSpaceId` optional",
        "an undocumented required member on any other surviving name",
        "a listing whose `required` array is empty, which is the pre-split shape this case excludes"
       ]
      }
     },
     {
      "start_ref": "deployed_preview",
      "action": {
       "actor": "api_client",
       "steps": [
        "POST a raw `tools/call` for `search_vector` with `{embedding, limit}` and no `embeddingSpaceId` to the same `DOOR_URL`",
        "parse the result's text content"
       ]
      },
      "end_state": {
       "must_observe": [
        "`result.isError` is true",
        "the envelope's code is `EMBEDDING_SPACE_MISMATCH`",
        "its message names `cf-bge-large-en-v1.5`"
       ],
       "must_not_observe": [
        "a `-32602` answer",
        "an `Input validation error` anywhere in the answer",
        "a `results` array of hits",
        "no named refusal at all - a bare error or an empty answer"
       ]
      }
     }
    ],
    "primary": false
   },
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "`tools/list` names `50` tools when the test lists them on the deployed door.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW",
   "positive_example": "`tools/list` after the deploy"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "`hybrid_search` answers a row whose `content` holds the marker when the test searches for it.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW",
   "positive_example": "the run marker"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The filtered query answers `totalResults` `0` with `facets` when no document carries the category.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW",
   "positive_example": "category `category-no-document-carries`"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`add_subscription` answers code `TOOL_RETIRED` when the test calls it.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW",
   "positive_example": "`add_subscription` on the deployed door"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "A bad key answers HTTP `401` with `KEY_UNKNOWN` when it posts to the deployed door.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW",
   "positive_example": "the bearer `holo_not-a-real-key`"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The evidence JSON holds `1` Current Version ID when the deploy has finished.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW",
   "positive_example": "the value recorded before the deploy"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "The reset job row reads `complete` inside 300 seconds when no /mcp request follows the reset.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-CRON-COMPLETES",
   "positive_example": "one `embedding_jobs` row set back to `pending`"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "The listed `search_vector.inputSchema.required`, sorted, is exactly the two members `embedding` and `embeddingSpaceId`, and neither the listed `embeddingSpaceId` description nor the listed tool description claims the schema leaves it optional.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-LISTED-REQUIRED",
   "positive_example": "the deployed `tools/list` entry for `search_vector`"
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "A raw `tools/call` for `search_vector` with `{embedding, limit}` and no `embeddingSpaceId` answers `isError` true with code `EMBEDDING_SPACE_MISMATCH` naming `cf-bge-large-en-v1.5`, and the answer carries no `-32602` and no `Input validation error`.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-LISTED-REQUIRED",
   "positive_example": "1024 numbers and no space id, on the same deployed door"
  },
  {
   "id": "TC-10",
   "type": "test_criterion",
   "description": "Every other surviving name's listed `inputSchema.required` equals the pre-split capture's exactly, with no allowance applied, so a second tightened tool fails the proof.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-LISTED-REQUIRED",
   "positive_example": "`tests/harness/pre-split/tools.json` as the oracle"
  },
  {
   "id": "TC-11",
   "type": "test_criterion",
   "description": "`door-surviving-tools.test.ts` passes with `embeddingSpaceId` allowed as a required member of the one documented input addition, and neither comparison is otherwise loosened.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name",
   "positive_example": "the 13 surviving names compared with the capture on a local boot of this tree"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts (MODIFY)",
   "packages/archive/src/door/catalog.ts (MODIFY)",
   "packages/archive/src/door/endpoint.ts (MODIFY)",
   "packages/archive/tests/sprint-02/door-surviving-tools.test.ts (MODIFY)"
  ],
  "write_prohibited": [
   "packages/archive/src/door/tools/vector.ts - the registered `searchVectorInputSchema` MUST stay `.optional()`, because a required `embeddingSpaceId` makes the SDK answer `-32602` before the handler, which breaks 12-e2e-testing-criteria.md T-ARCH-012 and T-RETR-004, door-search-vector.e2e.test.ts TC-1 and TC-7, and TOOL-004's approved contract",
   "packages/archive/tests/sprint-01/** - door-search.test.ts:335 is already failing for an unrelated stale Sprint 01 list premise this task does not own, so the directory is neither written nor used as a regression signal",
   "packages/archive/src/** other than the two files named above - each handler, tools/*.ts, dispositions.ts and src/embedding/** stay in the write scope of the task that owns them",
   "packages/archive/wrangler.jsonc and packages/archive/migrations/** - EMB-001's",
   "packages/archive/tests/harness/** - shared helpers and the pre-split capture are used as they are, and the capture is the oracle, never edited",
   "packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts - TOOL-004's proof; the registered schema it exercises does not change",
   "packages/platform/** and packages/web/** - untouched"
  ]
 },
 "verification_gates": [
  {
   "gate": "GREEN AC-1",
   "command": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-REFERENCE-FLOW",
   "expected": "exit 0",
   "positive_example": "after `wrangler deploy --env preview`, a client issued with `holo clients issue --env preview` runs the whole flow on the address in `env.preview` `DOOR_URL`"
  },
  {
   "gate": "GREEN AC-2",
   "command": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-CRON-COMPLETES",
   "expected": "exit 0",
   "positive_example": "a saved document's job, set back to pending with no /mcp request following it, reads `complete` again inside 300 seconds"
  },
  {
   "gate": "GREEN AC-3",
   "command": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-reference-flow.e2e.test.ts -t TOOL-007-LISTED-REQUIRED",
   "expected": "exit 0",
   "positive_example": "the deployed door lists both members required for `search_vector`, and a legacy call answers `EMBEDDING_SPACE_MISMATCH` naming `cf-bge-large-en-v1.5` with no `-32602`"
  },
  {
   "gate": "over-tightening guard",
   "command": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-search-vector.e2e.test.ts -t TOOL-004-SPACE",
   "expected": "exit 0",
   "positive_example": "the registered schema is still permissive, so a call with no space id reads `EMBEDDING_SPACE_MISMATCH` rather than an input-validation error"
  },
  {
   "gate": "local trunk replay",
   "command": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name",
   "expected": "exit 0",
   "positive_example": "the capture comparison passes with exactly one allowed required member for `search_vector` and the capture's lists for the other 12 names"
  },
  {
   "gate": "lint (root)",
   "command": "pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/door/catalog.ts packages/archive/src/door/endpoint.ts packages/archive/tests/sprint-02/door-reference-flow.e2e.test.ts packages/archive/tests/sprint-02/door-surviving-tools.test.ts",
   "expected": "exit 0",
   "positive_example": "the task's four files with no error-level diagnostic"
  },
  {
   "gate": "typecheck (root)",
   "command": "pnpm typecheck",
   "expected": "exit 0",
   "positive_example": "a tree where the task's modules compile"
  },
  {
   "gate": "boundaries (root)",
   "command": "pnpm fallow:boundaries",
   "expected": "exit 0",
   "positive_example": "a tree where `packages/archive` imports nothing from `packages/platform` or `packages/web`"
  },
  {
   "gate": "scope",
   "command": "git diff --name-only",
   "expected": "a subset of WRITE-ALLOWED",
   "positive_example": "only the four listed paths changed, and `packages/archive/src/door/tools/vector.ts` matches its pre-task bytes"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "TOOL-007",
  "commit_sha": "bea543f8939c25cdd3f29a2946654fcb48e2ce5e",
  "done": "Cycle 7 fixes the one blocking finding F-TOOL-007-4: the deployed-door readiness gate accepted a 50-name `tools/list`, which the build deployed before a re-review run already answers, so AC-1/AC-3 could read their flow answers off a build the run did not deploy. `waitForCatalog()` is replaced by `waitForDeployedBuild()`, which gates on the build rather than the count: the listing only this tree's catalog produces (`search_vector.inputSchema.required` naming both `embedding` and `embeddingSpaceId`, 50 names, the six flow names, `delete_document` unlisted), answered no earlier than an edge settle window counted from the deploy, and confirmed by a second answer a gap later carrying the same listing signature. Both deploying cases assert the gate accepted (2 confirmations), log the accepted age, and write the gate's own observation into the evidence file beside the flow. All 14 requirements are green at this commit on the real deployed preview door; the over-tightening guard and the local trunk replay are green; lint, typecheck, boundaries pass; the diff from base touches exactly the four WRITE-ALLOWED paths with `src/door/tools/payload`… (correction: `packages/archive/src/door/tools/vector.ts`) byte-identical (blob fc24a9cc). F-TOOL-007-1/-2/-3 remain ADVISORY and unchanged by this cycle.",
  "deviations": [
    "No new RED was captured for the fix, because capturing one would have required mutating product code or rolling the preview alias back; the REDs for AC-1, AC-2, AC-3 and TC-11 remain the cycle-1 behavioural failures (7 tools instead of 50, a job that never leaves pending, a listing claiming optional, the capture-exact required comparison). What this cycle adds under red/ is the defect's reproduction against the live stack: the preview door's own pre-deploy `tools/list` already answers 50 names, `hybrid_search` listed, `delete_document` unlisted and `required = [embedding, embeddingSpaceId]`.",
    "The gate adds a wait rather than an assertion change: each deploying case now spends about 70s in readiness before the flow, so a full-file run is roughly 4 minutes instead of 2.",
    "`pre-deploy-listing-count-gate-accepts.log` is a shell probe (curl with a run-scoped key that is never printed), not a vitest run; it exists only to record why the listing shape alone cannot carry the gate."
  ],
  "concerns": [
    "Residual, stated plainly: the Cloudflare preview alias exposes no version identity. A probe of the live door shows only `cf-ray`, `server: cloudflare`, `date`, `alt-svc` and `report-to` — no per-deployment header — and the door serves no build marker; a `version_metadata` binding would need `packages/archive/wrangler.jsonc`, which is EMB-001's and WRITE-PROHIBITED here. So a build whose listing is identical to the one the edge already serves can only be distinguished by the control plane, which the finding rules out. The gate therefore combines three observable facts (build-shaped listing, measured settle window, signature stable across a gap) and records all three; if the reviewer wants a deterministic tie, it needs a build marker in the door's config or code, which is outside this task's write scope.",
    "F-TOOL-007-1 and F-TOOL-007-2 were already addressed at the reviewed candidate (redaction of every `holo_` token in both CLI failure messages; `currentVersionId` read from `wrangler versions list` before the deploy) and are untouched here; F-TOOL-007-3's 5s cron grace is unchanged, and this cycle's observed completion was 56.4s after its reset, strictly later. All three stay ADVISORY, so no response row is claimed for them.",
    "Cost: the two deploying cases now take about 82-84s each (gate accepted at 70.8s and 72.3s after the deploy in this cycle's runs), and a full-file run is about 4 minutes. AC-2 is unchanged at about 83s."
  ],
  "findings": [
    "The preview alias carries no deployment identity in its response headers: only `cf-ray` (a per-request id), `server`, `date`, `alt-svc` and `report-to` come back — there is nothing a test can compare against the version `wrangler deploy` reports.",
    "The preview door's `tools/list` requires an `Accept` header naming both `application/json` and `text/event-stream`; with a single media type the door answers HTTP 406, and with both it frames the answer as one `event: message` / `data:` line.",
    "At the start of this cycle the preview stack already served the tree's exact listing (50 names, both required members), which is why the finding's own suggested discriminator only bites against a build that does not carry the listing — recorded under red/.",
    "The gate's own timing is now in each case's log and in the evidence file, so a reader can see how long after the deploy the edge was accepted instead of taking the run's word for it."
  ],
  "scope_impact": [],
  "feedback": [
    "The task file's TDD flow still tells a reducer to 'wait until the door lists the full catalog'; that is the wording the count-only gate came from. A future revision should state the readiness rule as 'gate on the build, never on the catalog count'.",
    "A door build marker (a `version_metadata` binding served in `serverInfo` or a response header) would let every deployed-door proof tie its answers to a version deterministically; it belongs in its own task on the files that own `wrangler.jsonc` and the Worker entry."
  ]
}
```
