# EMB-001 — Provision the preview Vectorize index with metadata indexes, the AI and VECTORIZE bindings, the minute cron, and migration 0003 for embedding and research tables

> Sprint: [`sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door`](./SPRINT.md) · Wave: A
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 5 · TYPE: INFRA · PRIORITY: P0

> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

## BACKGROUND

**Problem.** Meaning search has nowhere to live: after Sprint 01 the archive has `embedding_jobs` rows that nothing embeds, no vector index, no Workers AI binding, and no table for a research request. **Why it matters.** Vectorize fixes its dimension, metric and metadata indexes at creation, and vectors written before the metadata indexes exist are never indexed, so these choices must come first and once. EMB-002 and TOOL-002 to TOOL-007 all compile or run against what this task leaves. **Current.** At HEAD d82345dd4 `packages/archive` is not on disk; per the Sprint 01 task files env.preview will hold the preview D1, the R2 bucket, DOOR-014's every-minute cron and its `scheduled` export, and `wrangler vectorize list` on the account shows one unrelated index. **Desired.** One preview index, three metadata indexes, two bindings and one forward-only migration, proven by two cases that read them back.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Create the index with `--dimensions 1024 --metric cosine` only after `wrangler vectorize get` reports it absent; the account is on Workers Paid (owner answer 2026-11-02).
- MUST: Create the metadata indexes `category`, `research_type` and `status` (type string) BEFORE any vector is inserted; existing vectors are never re-indexed.
- MUST: Edit only `env.preview` in packages/archive/wrangler.jsonc: add `vectorize: [{binding:'VECTORIZE', index_name:'holocron-archive-passages-preview', remote:true}]` and `ai: {binding:'AI'}`. Vectorize has no local simulator, so remote true is required.
- MUST: Leave env.preview `triggers.crons` as DOOR-014 left it: one entry, `* * * * *`. `scheduled` already exists through DOOR-014; add no second cron and no second handler.
- MUST: Write migration 0003_embedding_and_research.sql forward-only. Read the landed 0001 and 0002 first and add only what is absent. It holds: embedding_jobs `embedding_space_id TEXT`, `attempts INTEGER NOT NULL DEFAULT 0`, `next_attempt_at TEXT`, `last_error TEXT`, `completed_at TEXT` and an index on (status, next_attempt_at); documents `revision INTEGER NOT NULL DEFAULT 1`; `embedding_state(key TEXT PRIMARY KEY, value TEXT NOT NULL)`; `vector_tombstones(passage_id TEXT PRIMARY KEY, created_at TEXT NOT NULL)` and the AFTER DELETE trigger on passages that inserts `old.id`; and research_requests with the columns listed in the implementation steps and a UNIQUE index on idempotency_key WHERE status IN ('queued','claimed','cancel_requested').
- MUST: Apply 0003 to the preview database with `wrangler d1 migrations apply DB --remote --env preview`, and keep the output under .tmp/EMB-001/.
- MUST: Name the two test cases with the tokens `EMB-001-INDEX` and `EMB-001-MIGRATION` at the start of their it() titles, and satisfy .spec/e2e-policy/archive-infra-surface.json.
- NEVER: Apply 0003 to production, create a production index, or change a production binding or var.
- NEVER: Index or write `is_public` as vector metadata.
- NEVER: Add a second cron entry or a second scheduled handler.
- NEVER: Write a rollback migration.
- NEVER: Read, print or commit a Cloudflare credential.
- NEVER: Edit packages/web or packages/platform.
- STRICTLY: Three write_allowed paths only: packages/archive/wrangler.jsonc (MODIFY), the migration (NEW) and the test file (NEW).
- STRICTLY: The test uses a temp --persist-to directory per run for D1 and never the shared .wrangler state.

## SPECIFICATION

**Objective:** Provision the embedding stack's account-level and schema-level foundations once: the preview Vectorize index with its metadata indexes, the bindings that reach it, and migration 0003 for the embedding worker and the research request table.

**Success state:** `wrangler vectorize get holocron-archive-passages-preview` prints dimensions 1024 and metric cosine; `wrangler vectorize list-metadata-index` names category, research_type and status and not is_public; env.preview binds VECTORIZE (remote) and AI beside its one cron; migration 0003 applies after 0002 on a fresh local D1 and on the preview D1, a passage delete leaves a tombstone, and a second apply reports 0 migrations to apply.

## WHY REQUIRED

EMB-002 and TOOL-002 to TOOL-007 cannot run without the index, the bindings, the metadata indexes (they must exist before the first vector is inserted), the embedding_jobs and documents.revision columns, the embedding_state and vector_tombstones tables, and the research_requests table that TOOL-005 and TOOL-006 read and write; the save-to-findable and search_vector gate steps wait on the index and cron it adds.

## IMPLEMENTATION STEPS

1. Run `npx wrangler vectorize get holocron-archive-passages-preview --json`; if it reports no such index, run `npx wrangler vectorize create holocron-archive-passages-preview --dimensions 1024 --metric cosine`, then BEFORE any vector is inserted run `npx wrangler vectorize create-metadata-index holocron-archive-passages-preview --property-name category --type string`, and the same for `research_type` and `status` (all string). Not `is_public`: it changes on every share and a stale value would hide documents; that filter runs in D1. Dimension, metric and metadata indexes cannot be added to existing vectors later.
2. In packages/archive/wrangler.jsonc add to env.preview ONLY: `vectorize: [{ binding: 'VECTORIZE', index_name: 'holocron-archive-passages-preview', remote: true }]` and `ai: { binding: 'AI' }`. Wrangler does not inherit bindings into an env, and Vectorize has no local simulator, so `remote: true` is required. Do NOT add a cron: DOOR-014 already put one every-minute entry in env.preview and a `scheduled` export in src/index.ts, and EMB-002 calls its worker beside DOOR-014's sweep. Leave the top-level production config untouched: the production index is a Sprint 08 task.
3. Write packages/archive/migrations/0003_embedding_and_research.sql, forward-only. Read the landed 0001 and 0002 first and add only what is absent. (a) embedding_jobs: `embedding_space_id TEXT`, `attempts INTEGER NOT NULL DEFAULT 0`, `next_attempt_at TEXT`, `last_error TEXT`, `completed_at TEXT`, an index on (status, next_attempt_at). (b) documents: `revision INTEGER NOT NULL DEFAULT 1` (update_document bumps it only when passage text changes). (c) `embedding_state(key TEXT PRIMARY KEY, value TEXT NOT NULL)`. (d) `vector_tombstones(passage_id TEXT PRIMARY KEY, created_at TEXT NOT NULL)` and `CREATE TRIGGER passages_vector_tombstone AFTER DELETE ON passages BEGIN INSERT OR IGNORE INTO vector_tombstones VALUES (old.id, datetime('now')); END`. (e) research_requests(id TEXT PRIMARY KEY, topic TEXT NOT NULL, mode TEXT NOT NULL, max_rounds INTEGER, focus TEXT, on_budget_exhausted TEXT, conversation_id TEXT, idempotency_key TEXT NOT NULL, status TEXT NOT NULL, claim_generation INTEGER NOT NULL DEFAULT 0, lease_expires_at TEXT, progress TEXT, pending_controls TEXT, document_id TEXT, failure_reason TEXT, requested_by_client_id TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL) and `CREATE UNIQUE INDEX research_requests_open_key ON research_requests(idempotency_key) WHERE status IN ('queued','claimed','cancel_requested')`.
4. Apply 0003 to the preview database with `npx wrangler d1 migrations apply DB --remote --env preview`. Do not apply it to production.
5. Write packages/archive/tests/sprint-02/emb001-embedding-stack.e2e.test.ts with two cases whose titles start EMB-001-INDEX and EMB-001-MIGRATION, satisfying .spec/e2e-policy/archive-infra-surface.json (real spawn of npx wrangler, product target holocron-archive).

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **embedding_stack_absent** (cli): Preview account state after Sprint 01: D1 holocron-archive-preview and Worker holocron-archive-preview exist; no Vectorize index named holocron-archive-passages-preview exists; env.preview in packages/archive/wrangler.jsonc holds no vectorize or ai block and already holds DOOR-014's single every-minute cron; migrations/0003_embedding_and_research.sql does not exist.
  - wrangler vectorize get holocron-archive-passages-preview exits non-zero
- **fresh_local_d1_after_0002** (cli): A fresh local D1 persisted to a temp --persist-to directory with migrations 0001 and 0002 applied, the state Sprint 01 leaves. It holds no embedding_state, vector_tombstones or research_requests table, and embedding_jobs has none of attempts, next_attempt_at, last_error or completed_at unless 0001 already named them.
  - migrations 0001 and 0002 applied
  - sqlite_master has no table named research_requests

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The preview index exists at 1024 dimensions, cosine, with three metadata indexes, and only env.preview was edited

**GIVEN** embedding_stack_absent and the account on Workers Paid
**WHEN** the index is created, its category, research_type and status metadata indexes are created before any vector exists, and env.preview gains the VECTORIZE (remote true) and AI bindings
**THEN** `wrangler vectorize get` reports dimensions 1024 and metric cosine, the metadata index list names exactly category, research_type and status, env.preview holds the two bindings and still exactly one cron, and the top-level production block has no vectorize or ai key

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-02/emb001-embedding-stack.e2e.test.ts` |
| Test function | `EMB-001-INDEX` |
| Tier | `e2e` |
| Verification service | `the real Cloudflare account (Workers Paid) driven by the pinned wrangler CLI, with the real packages/archive/wrangler.jsonc` |
| Surface policy | `.spec/e2e-policy/archive-infra-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb001-embedding-stack.e2e.test.ts -t EMB-001-INDEX` |
| Positive example | The index holocron-archive-passages-preview with dimensions 1024, metric cosine and 3 metadata indexes, and env.preview.triggers.crons holding the 1 entry DOOR-014 left. |

SCENARIO_SUMMARY: Real wrangler reads back a 1024-d cosine index with the 3 metadata indexes and no is_public; env.preview binds VECTORIZE (remote) and AI beside the single existing cron; production keys untouched.

### AC-2 — Migration 0003 adds the embedding columns, the namespace and tombstone tables, and the research request table

**GIVEN** fresh_local_d1_after_0002
**WHEN** migration 0003_embedding_and_research.sql is applied twice with wrangler d1 migrations apply and the statements below are run
**THEN** the columns and tables exist, a deleted passage leaves one vector_tombstones row, an open research request key is unique until its row is terminal, and the second apply reports 0 migrations to apply

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-02/emb001-embedding-stack.e2e.test.ts` |
| Test function | `EMB-001-MIGRATION` |
| Tier | `e2e` |
| Verification service | `the real wrangler CLI applying migrations to a fresh local D1 (miniflare SQLite)` |
| Surface policy | `.spec/e2e-policy/archive-infra-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb001-embedding-stack.e2e.test.ts -t EMB-001-MIGRATION` |
| Positive example | `attempts` present with default 0, 1 tombstone after the delete, and a third research_requests row with key k-1 accepted once the first is delivered. |

SCENARIO_SUMMARY: Real wrangler applies 0003 over 0001 and 0002; the tombstone trigger fires on a passage delete; the partial unique index refuses a second open key and allows a new one after delivery; the second apply does nothing.

## VERIFICATION CHECKLIST

- `pnpm -C packages/archive exec vitest run tests/sprint-02/emb001-embedding-stack.e2e.test.ts -t EMB-001-INDEX` exits 0: `wrangler vectorize get holocron-archive-passages-preview --json` reports dimensions 1024 and metric cosine, `wrangler vectorize list-metadata-index holocron-archive-passages-preview` names category, research_type and status (and not is_public), and env.preview names the index with remote true. On base the first command exits non-zero with no such index (the input that makes it fail). Positive example: the index with dimensions 1024 and 3 metadata indexes.
- `pnpm -C packages/archive exec vitest run tests/sprint-02/emb001-embedding-stack.e2e.test.ts -t EMB-001-MIGRATION` exits 0: migrations 0001 to 0003 apply to a fresh local D1 persisted to a temp directory; PRAGMA table_info shows embedding_jobs.attempts, documents.revision and the research_requests columns; deleting a passage row leaves 1 vector_tombstones row; two research_requests rows with the same idempotency_key and status `queued` fail with UNIQUE, while a second row is accepted once the first is `delivered`; a second apply reports 0 migrations to apply. On base 0003 does not exist, so table_info lacks `attempts` and `research_requests` is absent (the inputs that make it fail). Positive example: `attempts` present with default 0 and 1 tombstone after the delete.
- In the diff of packages/archive/wrangler.jsonc every added line sits inside env.preview; the top-level production bindings and vars are unchanged (reviewer reads the diff).

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The index reads back as 1024-d cosine with exactly the 3 metadata indexes, and env.preview carries the bindings with one cron. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb001-embedding-stack.e2e.test.ts -t EMB-001-INDEX` |
| TC-2 | Migration 0003 produces the columns, tables, trigger and partial unique index, and re-applying changes nothing. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb001-embedding-stack.e2e.test.ts -t EMB-001-MIGRATION` |

## READING LIST (canonical pattern first)

- `packages/web/wrangler.jsonc` :20-50 - account_id and binding shape
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md` :35-40, 66-77 - readiness bound, embedding identity
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md` :21-27, 50-57 - embedding_jobs, research_requests, the Vectorize section: one live index, dimension is not identity
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/06-external-dependencies.md` :1-30 - Vectorize needs Workers Paid; dims fixed at creation; Workers AI bge-large-en-v1.5 1024-d
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md` :123-141 - CAP-EMBD-01 hops
- `.spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-003.md` :18-30, 120-130 - migration 0001: embedding_jobs columns are not pinned; DOOR-003 forbade research_requests in 0001
- `.spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-021.md` :15-35 - env.preview restates every binding; wrangler does not inherit
- `.spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-014.md` :1-40 - adds the `scheduled` export and the every-minute cron at the top level and in env.preview

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/wrangler.jsonc (MODIFY)
- packages/archive/migrations/0003_embedding_and_research.sql (NEW)
- packages/archive/tests/sprint-02/emb001-embedding-stack.e2e.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/web/**
- packages/platform/**
- packages/archive/src/**

## CAPABILITY CHAIN

- **touches**: CAP-EMBD-01
- **provide**: Vectorize index `holocron-archive-passages-preview` (1024 dimensions, cosine) with metadata indexes on category, research_type and status
- **provide**: VECTORIZE (remote) and AI bindings in env.preview
- **provide**: migration 0003: embedding_jobs retry columns, documents.revision, embedding_state, vector_tombstones with its AFTER DELETE trigger on passages, research_requests with its open-key unique index
- **consume**: DOOR-002 (packages/archive/wrangler.jsonc production block and the preview D1 binding shape)
- **consume**: DOOR-003 (migration 0001: embedding_jobs, documents, passages)
- **consume**: DOOR-014 (the `scheduled` export and the every-minute cron already in env.preview)
- **consume**: DOOR-021 (env.preview and the preview D1 database)
- **boundary_contract**: Dimension, metric and metadata indexes are fixed once vectors exist; they are decided here before the first vector
- **boundary_contract**: The top-level production config is not edited; the production index is a Sprint 08 task
- **boundary_contract**: is_public is never a vector metadata field because it changes on every share
- **boundary_contract**: Migrations are forward-only

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md (Vectorize, embedding_jobs, research_requests)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Embedding readiness, Embedding identity)
- https://developers.cloudflare.com/vectorize/platform/limits/ (64-byte ids, 10 KiB metadata, topK 100 without metadata)

**Interaction notes**

- ORDER: read the landed 0001, 0002 and wrangler.jsonc; create the index; create the 3 metadata indexes; edit env.preview; write 0003; apply it to preview; run the two cases.
- RED: before the task, `wrangler vectorize get holocron-archive-passages-preview` exits non-zero with no such index, and a fresh local D1 after 0002 has no research_requests table. Save both outputs under .tmp/EMB-001/cycle-1/red/.
- The metadata index names and types are decided here for good: category, research_type, status as strings. is_public is filtered in D1 after the join, never in Vectorize.
- The top-level cron fires on production too once production is next deployed; EMB-002's worker leaves jobs pending when no AI or VECTORIZE binding exists. This task adds no production binding.
- `wrangler vectorize list-metadata-index` was not run against an index with metadata indexes when this task was planned; read its real output and fix the parser in the test, not the expectation.

**Pattern:**

```ts
// packages/archive/wrangler.jsonc, inside env.preview only
"vectorize": [{ "binding": "VECTORIZE", "index_name": "holocron-archive-passages-preview", "remote": true }],
"ai": { "binding": "AI" }
// triggers.crons stays as DOOR-014 left it: ["* * * * *"]
```

**Pattern source:** packages/web/wrangler.jsonc:20-50 (binding shape) and the Vectorize and Workers AI wrangler documentation

**Anti-pattern:** Creating the index first and the metadata indexes after vectors exist; editing the top-level block; remote false on a Vectorize binding; a second cron entry; a mocked wrangler.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing vitest case FIRST and capture RED under `.tmp/EMB-001/cycle-1/red/` (no index and no 0003 exist yet), then create the index and metadata indexes, edit env.preview, write and apply the migration, until GREEN. The test file spawns the real wrangler and fails closed when no Cloudflare login is present; it never skips. Index creation is an account action that cannot be undone: run `wrangler vectorize get` first and create nothing if the index already exists with other settings; stop and report instead.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb001-embedding-stack.e2e.test.ts -t EMB-001-INDEX` | exit 0: the index reads back at 1024 dimensions, cosine, with exactly 3 metadata indexes; env.preview holds the bindings and one cron | the index with dimensions 1024 and 3 metadata indexes |
| AC-2 | `pnpm -C packages/archive exec vitest run tests/sprint-02/emb001-embedding-stack.e2e.test.ts -t EMB-001-MIGRATION` | exit 0: 0003 applies, the tombstone row appears, the open key is unique, the second apply reports 0 to apply | attempts present with default 0 and 1 tombstone after the delete |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/tests/sprint-02/emb001-embedding-stack.e2e.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a clean run on the files this task wrote exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a clean run on the files this task wrote exits 0 |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: Vectorize indexes, wrangler environment bindings, D1 migrations and preview provisioning are Cloudflare Workers platform work.

## EVIDENCE GATES

- RED and GREEN logs under .tmp/EMB-001/cycle-N/
- the remote migration apply output under .tmp/EMB-001/
- every verification gate run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- the index reads back at 1024 dimensions, cosine, with exactly the 3 metadata indexes, created before any vector
- git diff of packages/archive/wrangler.jsonc adds lines only inside env.preview and the top-level block is byte-unchanged
- env.preview.triggers.crons still holds exactly DOOR-014's one entry
- 0003 adds only what 0001 and 0002 lack, is forward-only and carries the trigger and the partial unique index
- the two cases assert real wrangler output and fail closed without a Cloudflare login
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** none
- **Blocks:** EMB-002, TOOL-002, TOOL-005, TOOL-007

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- The title keeps the staged wording, which still says 'the minute cron'. The every-minute cron is DOOR-014's and already sits in env.preview; this task adds no cron.
- Owner decisions 2026-11-02, binding: the account is on Workers Paid, so the preview index may be created at 1024 dimensions, cosine; passages stay at 2048 characters and a tail past the model's 512-token input is accepted for now, which Sprint 04 can revisit at the re-embed.
- Consumes from Sprint 01: DOOR-002, DOOR-003, DOOR-014 and DOOR-021 as named above. Their files are not on disk yet; read the landed 0001, 0002 and wrangler.jsonc at task start. The `scheduled` export and the env.preview cron already exist through DOOR-014 (mcp-planner fusion note), so this task adds neither.
- wrangler.jsonc writers are ordered DOOR-002, DOOR-021, CFW-007, DOOR-014, DOOR-018, then this task; no path is shared with another Sprint 02 task.
- Sprint 01 tests this task changes: none. DOOR-003-MIGRATION counts the 8 tables of 0001 and is unaffected because 0003 adds tables and columns after them; DOOR-003 forbade research_requests in 0001, which this keeps. This task's write boundary gains any Sprint 01 test it must change when Sprint 01 has landed and the task file is refreshed.
- The RED and GREEN logs under .tmp/EMB-001/** are not in write_allowed; they are flagged for the orchestrator.
- Later sprints: the production index and the corpus re-embed are Sprint 08 and Sprint 04. A provider switch builds a second index; it does not edit this one.

## Amendments

- Amendment ask-amend-EMB-001 (owner-authorized, in-session answer "Fix both, keep task IDs (Recommended)", item 0): added the missing `guardrails` key (`write_allowed` and `write_prohibited`, copied from the GUARDRAILS section) to the REQUIREMENT-CONTRACT block. Task id and all other content unchanged.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version":"1","task_id":"EMB-001","tdd_mode":"red_first","verification_policy":{"requires_tests":true,"requires_red_evidence":true,"requires_seeded_evidence":true},"fixtures":{"embedding_stack_absent":{"description":"Preview account state after Sprint 01: D1 holocron-archive-preview and Worker holocron-archive-preview exist; no Vectorize index named holocron-archive-passages-preview exists; env.preview in packages/archive/wrangler.jsonc holds no vectorize or ai block and already holds DOOR-014's single every-minute cron; migrations/0003_embedding_and_research.sql does not exist.","seed_method":"cli","records":["wrangler vectorize get holocron-archive-passages-preview exits non-zero"]},"fresh_local_d1_after_0002":{"description":"A fresh local D1 persisted to a temp --persist-to directory with migrations 0001 and 0002 applied, the state Sprint 01 leaves. It holds no embedding_state, vector_tombstones or research_requests table, and embedding_jobs has none of attempts, next_attempt_at, last_error or completed_at unless 0001 already named them.","seed_method":"cli","records":["migrations 0001 and 0002 applied","sqlite_master has no table named research_requests"]}},"guardrails":{"write_allowed":["packages/archive/wrangler.jsonc (MODIFY)","packages/archive/migrations/0003_embedding_and_research.sql (NEW)","packages/archive/tests/sprint-02/emb001-embedding-stack.e2e.test.ts (NEW)"],"write_prohibited":["packages/web/**","packages/platform/**","packages/archive/src/**"]},"exclusive_resources":[],"verification_gates":[{"gate":"AC-1","phase":"task","owner_task_id":"EMB-001","command":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb001-embedding-stack.e2e.test.ts -t EMB-001-INDEX","expected":"exit 0: the index reads back at 1024 dimensions, cosine, with exactly 3 metadata indexes; env.preview holds the bindings and one cron","positive_example":"the index with dimensions 1024 and 3 metadata indexes"},{"gate":"AC-2","phase":"task","owner_task_id":"EMB-001","command":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb001-embedding-stack.e2e.test.ts -t EMB-001-MIGRATION","expected":"exit 0: 0003 applies, the tombstone row appears, the open key is unique, the second apply reports 0 to apply","positive_example":"attempts present with default 0 and 1 tombstone after the delete"},{"gate":"lint (root)","phase":"task","owner_task_id":"EMB-001","command":"pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/tests/sprint-02/emb001-embedding-stack.e2e.test.ts","expected":"exit 0","positive_example":"a clean run on the files this task wrote exits 0"},{"gate":"typecheck (root)","phase":"task","owner_task_id":"EMB-001","command":"pnpm typecheck","expected":"exit 0","positive_example":"a clean run on the files this task wrote exits 0"},{"gate":"boundaries (root)","phase":"task","owner_task_id":"EMB-001","command":"pnpm fallow:boundaries","expected":"exit 0","positive_example":"a clean run on the files this task wrote exits 0"}],"integration_obligations":[],"requirements":[{"id":"AC-1","type":"acceptance_criterion","primary":true,"description":"GIVEN embedding_stack_absent and the account on Workers Paid WHEN the index is created, its category, research_type and status metadata indexes are created before any vector exists, and env.preview gains the VECTORIZE (remote true) and AI bindings THEN `wrangler vectorize get` reports dimensions 1024 and metric cosine, the metadata index list names exactly category, research_type and status, env.preview holds the two bindings and still exactly one cron, and the top-level production block has no vectorize or ai key","flow_ref":null,"test_file":"packages/archive/tests/sprint-02/emb001-embedding-stack.e2e.test.ts","test_function":"EMB-001-INDEX","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb001-embedding-stack.e2e.test.ts -t EMB-001-INDEX","positive_example":"The index holocron-archive-passages-preview with dimensions 1024, metric cosine and 3 metadata indexes, and env.preview.triggers.crons holding the 1 entry DOOR-014 left.","test_tier":"e2e","verification_service":"the real Cloudflare account (Workers Paid) driven by the pinned wrangler CLI, with the real packages/archive/wrangler.jsonc","surface_policy":".spec/e2e-policy/archive-infra-surface.json","scenario":{"primary":true,"tier":"visible","test_tier":"e2e","verification_service":"the real Cloudflare account (Workers Paid) driven by the pinned wrangler CLI, with the real packages/archive/wrangler.jsonc","topology":"single-node","negative_control":{"would_fail_if":["the index was never created, so `wrangler vectorize get` exits non-zero with no such index (RED input: embedding_stack_absent, nothing run)","the index exists at 768 dimensions or with a metric other than cosine","a metadata index is missing, or is_public is indexed","env.preview omits the VECTORIZE or AI binding, or sets remote false so the local door reads a simulator that does not exist","env.preview gains a second cron entry beside DOOR-014's","a production binding or var changed","the implementation is a stub or mock that returns a static success with an empty result and never calls the real service"]},"evidence":{"forms":["stdout","api_response"],"examples":["captured command output","D1 and Vectorize read-back"],"required_capture":true},"build_proof":{"range":"anything that proves the real preview index exists at the pinned size and metric with its three metadata indexes, and that only env.preview was edited","examples":["wrangler vectorize get output read back as JSON","the parsed wrangler.jsonc env.preview block"]},"cases":[{"start_ref":"embedding_stack_absent","action":{"actor":"cli_user","steps":["run the vitest case EMB-001-INDEX, which spawns the real `wrangler vectorize get holocron-archive-passages-preview --json` and `wrangler vectorize list-metadata-index holocron-archive-passages-preview --json`","parse packages/archive/wrangler.jsonc with a JSONC parser and read env.preview and the top level"]},"end_state":{"must_observe":["JSON `name` equal to `holocron-archive-passages-preview`, `dimensions` 1024 and `metric` cosine","the metadata index list holds exactly 3 property names: `category`, `research_type`, `status`","env.preview.vectorize[0] has binding `VECTORIZE`, index_name `holocron-archive-passages-preview` and remote true","env.preview.ai.binding equals `AI`","env.preview.triggers.crons has length 1 and equals `* * * * *`","the top-level object has no `vectorize` key and no `ai` key"],"must_not_observe":["`no such index` or any non-zero exit from wrangler vectorize get","the string `is_public` in the metadata index list","dimensions 768","an empty result (0 rows, 0 vectors)"]}}]},"maps_to_ac":null},{"id":"AC-2","type":"acceptance_criterion","primary":false,"description":"GIVEN fresh_local_d1_after_0002 WHEN migration 0003_embedding_and_research.sql is applied twice with wrangler d1 migrations apply and the statements below are run THEN the columns and tables exist, a deleted passage leaves one vector_tombstones row, an open research request key is unique until its row is terminal, and the second apply reports 0 migrations to apply","flow_ref":null,"test_file":"packages/archive/tests/sprint-02/emb001-embedding-stack.e2e.test.ts","test_function":"EMB-001-MIGRATION","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb001-embedding-stack.e2e.test.ts -t EMB-001-MIGRATION","positive_example":"`attempts` present with default 0, 1 tombstone after the delete, and a third research_requests row with key k-1 accepted once the first is delivered.","test_tier":"e2e","verification_service":"the real wrangler CLI applying migrations to a fresh local D1 (miniflare SQLite)","surface_policy":".spec/e2e-policy/archive-infra-surface.json","scenario":{"primary":false,"tier":"visible","test_tier":"e2e","verification_service":"the real wrangler CLI applying migrations to a fresh local D1 (miniflare SQLite)","topology":"single-node","negative_control":{"would_fail_if":["0003 does not exist, so embedding_jobs has no attempts column and research_requests is absent (RED input: fresh_local_d1_after_0002)","the open-key unique index is a plain unique index, so a second request with the same key is refused even after the first is delivered","deleting a passage writes no tombstone","the migration is not forward-only and re-applies on the second run","the implementation is a stub or mock that returns a static success with an empty result and never calls the real service"]},"evidence":{"forms":["stdout","db_query"],"examples":["captured command output","D1 and Vectorize read-back"],"required_capture":true},"build_proof":{"range":"anything that proves migration 0003 applies on top of 0001 and 0002, carries the trigger and the partial unique index, and is not applied twice","examples":["PRAGMA table_info rows","wrangler d1 execute JSON output"]},"cases":[{"start_ref":"fresh_local_d1_after_0002","action":{"actor":"cli_user","steps":["run the vitest case EMB-001-MIGRATION, which spawns `wrangler d1 migrations apply DB --local --persist-to <tmp> --config packages/archive/wrangler.jsonc` and then `wrangler d1 execute` for each statement","PRAGMA table_info on embedding_jobs, documents and research_requests","INSERT a document and a passage with id `p-1`, then DELETE FROM passages WHERE id = 'p-1', then SELECT FROM vector_tombstones","INSERT two research_requests rows with idempotency_key `k-1` and status `queued`; UPDATE the first to `delivered`; INSERT a third row with key `k-1`","apply migrations a second time"]},"end_state":{"must_observe":["embedding_jobs has the columns `attempts` (default 0), `next_attempt_at`, `last_error`, `completed_at` and `embedding_space_id`","documents has the column `revision` with default 1","tables `embedding_state`, `vector_tombstones` and `research_requests` exist","vector_tombstones holds 1 row whose passage_id is `p-1`","the second queued insert fails with `UNIQUE constraint failed: research_requests.idempotency_key`","after the first row is `delivered` the third insert succeeds and research_requests holds 2 rows with key `k-1`","the second apply reports 0 migrations to apply"],"must_not_observe":["`no such table: research_requests`","0 rows in vector_tombstones after the delete","a UNIQUE failure on the third insert","an empty result (0 rows, 0 vectors)"]}}]},"maps_to_ac":null},{"id":"TC-1","type":"test_criterion","description":"The index reads back as 1024-d cosine with exactly the 3 metadata indexes, and env.preview carries the bindings with one cron.","maps_to_ac":"AC-1","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb001-embedding-stack.e2e.test.ts -t EMB-001-INDEX","positive_example":"The index holocron-archive-passages-preview with dimensions 1024, metric cosine and 3 metadata indexes, and env.preview.triggers.crons holding the 1 entry DOOR-014 left."},{"id":"TC-2","type":"test_criterion","description":"Migration 0003 produces the columns, tables, trigger and partial unique index, and re-applying changes nothing.","maps_to_ac":"AC-2","verify":"pnpm -C packages/archive exec vitest run tests/sprint-02/emb001-embedding-stack.e2e.test.ts -t EMB-001-MIGRATION","positive_example":"`attempts` present with default 0, 1 tombstone after the delete, and a third research_requests row with key k-1 accepted once the first is delivered."}]}
-->

## Handoff

```json
{"task":"EMB-001","commit_sha":"046a2dc2670e008aa6fc705c8131310a7f79e562","done":"F-EMB-001-1 repaired: the EMB-001-INDEX case now asserts the account's own `vectorize get` answer against the product's index name spelled out in full ('holocron-archive-passages-preview') instead of against the INDEX_NAME alias, so a product-owned target sits inside an observation window. The governed surface check goes from surface_ok=FALSE / PRODUCT_TARGET_MISSING to surface_ok=true (exit 0) with --governed, without --governed, and over the whole tests/sprint-02 directory. Nothing was weakened: it is the only line changed, the literal is now strictly stronger than the alias it replaced, and a mutation of just that literal in the observer is killed with the account's own answer ('expected holocron-archive-passages-preview to be holocron-archive-passages-MUTANT'), proving the read-back is live rather than fabricated. Both verify commands re-run green at 046a2dc. F-EMB-001-2 is advisory and not mine: migration 0003 is untouched.","deviations":["Evidence for RED and GREEN is written to the sprint evidence bundle (EMB-001/evidence/implementer-cycle-2/**) rather than .tmp/EMB-001/cycle-2/** as the task's AGENT INSTRUCTIONS wording says, because .tmp/** is outside write_allowed; cycle 1 hit the same point and the task NOTES already flag it for the orchestrator."],"concerns":["The surface policy is window-shaped: source_regions() scans only assertion lines and the five lines after them. The proof now passes on a genuine observation, but a later refactor that moves the name assertion could regress it silently — the checker is the only thing that catches that, so it belongs in the task's verification gates, not just the reviewer's habit.","The product index name now appears twice by design: once in the INDEX_NAME constant (CLI arguments) and once as the asserted literal. The duplication is deliberate and is a tripwire — a drift in the constant fails at the name read-back instead of passing — but a future reader should not 'tidy' the literal back into the constant, which would silently reopen F-EMB-001-1.","F-EMB-001-2 remains open against EMB-002's contract: if the embedding worker writes 0001's camelCase embeddingSpaceId/lastError/completedAt, the new (status, next_attempt_at) due index never sees the row. 0003 is landed and forward-only, so the resolution is a planner decision plus, if needed, a later migration — outside this task's write_allowed."],"findings":[],"scope_impact":[],"feedback":[]}
```
