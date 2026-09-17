# PLAT10-001 — Search-corpus e2e world gains a deterministic facet overlay: research types, three statuses, and 7 authored public documents inside the chip chain

> Sprint: [`sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants`](./SPRINT.md) · Sequence: 10 · Wave: A
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: 658fbe3a6e62a39c6a989d66ed19789e735a08d3
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-17) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

## BACKGROUND

Give the 200-document search world real facet variety without touching anything sprint 09 depends on. Add a pure exported rule to packages/platform/src/db/fixtures/search-corpus.ts: searchCorpusFacets(n) returns {researchType, status, isPublic} for authored documents n = 20..200. researchType is 'quick' when n % 6 === 0, 'web' when n % 6 === 3, and 'deep' otherwise. status is 'draft' when n % 4 === 1, 'archived' when n % 4 === 3, and 'published' otherwise. isPublic is true only for n in SEARCH_CORPUS_PUBLIC_NS = [20, 22, 28, 40, 46, 52, 58], the seven lowest-n research + deep + published documents; unit-assert that derivation. The authored INSERT at seed-e2e.ts:1533-1543 writes research_type, status, and is_public from the rule, and its ON CONFLICT clause updates all three. Standing documents 1-19 keep research_type NULL, status 'published', and is_public true. Extend the live SQL constraint block so it fails closed with a named message on any miss, and pin exactly: category research 104; research + deep 68; research + deep + published 35; that set's passages number at most 100 (measured 37), which is the candidate budget the query oracle relies on; that set's passages matching websearch_to_tsquery('english','latency') belong to exactly 6 documents; is_public count 26 and private count 174; public within the 35-document set is 7; category deep-research is 1; distinct research types are {deep, quick, web}; distinct statuses are {archived, draft, published}. mastra-planner and mcp-planner measured these numbers independently on 2026-09-16. UNIT_TEST_JUSTIFIED: searchCorpusFacets and the SEARCH_CORPUS_PUBLIC_NS derivation are pure logic with zero I/O, so unit tests are justified in seed-e2e.test.ts; the live assertions above prove the same numbers against real Postgres. PROOF: with the fleet up, re-seed a private holocron_test_s10_plat01 database with `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json`, then capture gate step 4's psql output `104|68|35|26|174|1` and step 5's `deep,quick,web|archived,draft,published`. Also run a default `seed:e2e --reset --json` on the same database; it must report documents 19 and document_assets 6 with an unchanged fingerprint. Save the evidence under .tmp/PLAT10-001/.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Keep the default seed path byte-identical (19 documents, 6 document_assets, 17 categories, E2E_SEED_VERSION 19, unchanged fingerprint) and leave standing documents 1-19 untouched in search mode.
- MUST: UNIT_TEST_JUSTIFIED: searchCorpusFacets(n) and the SEARCH_CORPUS_PUBLIC_NS derivation are pure logic with zero I/O, so AC-5 is a unit test; AC-1 through AC-4 prove the same numbers against real Postgres and the real fleet through the real seed CLI.
- NEVER: Never run --search-corpus or the PLAT10-001 live tests against holocron_nonprod, holocron, or the held gate database; use only the private holocron_test_s10_plat01 database.
- NEVER: Never write a synthetic or zero vector, and never report a partial corpus or a missed constraint as success: the constraint block fails closed with a named message.
- STRICTLY: Change only research_type, status, and is_public on authored documents n = 20..200; titles, bodies, categories, passages, and the harness stay as they are.

## SPECIFICATION

**Objective:** Give the 200-document search world a deterministic facet spread (three research types, three statuses, and 7 authored public documents inside the research + deep + published cell) without changing anything sprint 09 or the default world depends on.

**Success state:** A real `seed:e2e --reset --search-corpus --json` on the private holocron_test_s10_plat01 database reports ok with 200 documents; SQL reads `104|68|35|26|174|1` and `deep,quick,web|archived,draft,published`; a mutated world makes assertSearchCorpusFacetWorld throw by name; and a default `seed:e2e --reset --json` still reports 19/6/17 with the sprint-start fingerprint.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **private_db_plat01** (cli): Private database holocron_test_s10_plat01 on the local postgresql@18 + pgvector instance, created with `createdb -h 127.0.0.1 -p 5432 holocron_test_s10_plat01` (the seed applies migrations itself, seed-e2e.ts:1053), with the local inference fleet up
  - the database name starts with holocron_test, the only non-shared name assertSeedTargetAllowed accepts
  - `curl -fsS http://127.0.0.1:4545/v1/models` lists a model whose id contains `embed`
  - before this task lands, the same seed command leaves SQL reading `104|0|0|200|0|1` (no research types, one status, 200 public)
- **search_world_overlay** (cli): holocron_test_s10_plat01 after `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` with this task landed: 19 standing documents plus 181 authored documents (n = 20..200) whose research_type, status, and is_public come from searchCorpusFacets(n)
  - documents 200, document_assets 6, passages 220, nullEmbeddingCount 0
  - category research 104 -> + research_type deep 68 -> + status published 35 (37 passages; 6 documents with a websearch_to_tsquery('english','latency') passage)
  - is_public true 26 (19 standing + authored n 20, 22, 28, 40, 46, 52, 58) and false 174
  - category deep-research: 1 row, document 2 'E2E Document 2 (deep-research)'
  - standing documents 1-19: status 'published', is_public true, research_type NULL, titles, bodies, categories, and share tokens as at the sprint-start SHA
- **committed_corpus_definition** (migration_fixture): The committed corpus module packages/platform/src/db/fixtures/search-corpus.ts imported unchanged: 181 authored documents n = 20..200 (research 102, digest 43, transcript 36)
  - SEARCH_CORPUS_DOCUMENTS.length === 181
  - authored research documents: 102
  - SEARCH_CORPUS_CATEGORY_VALUES = ['digest', 'research', 'transcript']

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The search-corpus re-seed pins the chip chain

**GIVEN** the private holocron_test_s10_plat01 database and the fleet up  
**WHEN** the real seed CLI runs `seed:e2e --reset --search-corpus --json` and the gate step-4 and step-5 SQL run over the same database  
**THEN** the report is ok with 200 documents and SQL reads `104|68|35|26|174|1` and `deep,quick,web|archived,draft,published`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/src/cli/__tests__/seed-e2e.test.ts` |
| Test function | `PLAT10-001 AC-1` |
| Tier | `integration` |
| Verification service | real Postgres (postgresql@18 + pgvector, private database holocron_test_s10_plat01) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim embed role) + the real seed CLI (bun packages/platform/src/cli/holo.ts seed:e2e) |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 ./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT10-001 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Postgres (postgresql@18 + pgvector, private database holocron_test_s10_plat01) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim embed role) + the real seed CLI (bun packages/platform/src/cli/holo.ts seed:e2e)
- **negative control** — would fail if:
  - the authored INSERT still hardcodes 'published', true and omits research_type (the overlay is absent and SQL reads `104|0|0|200|0|1`)
  - searchCorpusFacets is a stub returning one static value for every n (the chain collapses to 104|104|104 or 104|0|0)
  - the embedding pass is mocked or skipped (nullEmbeddingCount above 0)
- **evidence**: db_query (capture required: True)
- **case 1** — start `private_db_plat01` · actor: cli_user
  - step: run `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` with DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 and FLEET_URL=http://127.0.0.1:4545
  - step: run the gate step-4 SQL: the six count(*) FILTER columns (research; + deep; + published; is_public; not is_public; deep-research) over documents
  - step: run the gate step-5 SQL: string_agg of distinct research_type and of distinct status, each ordered
  - must_observe: the JSON report carries `ok: true`, `documents: 200`, `document_assets: 6`, and `nullEmbeddingCount: 0`
  - must_observe: the step-4 SQL returns exactly `104|68|35|26|174|1`
  - must_observe: the step-5 SQL returns exactly `deep,quick,web|archived,draft,published`
  - must_not_observe: `104|0|0|200|0|1` (the sprint-start signature: no research types, one status, 200 public)
  - must_not_observe: a nullEmbeddingCount above 0
  - must_not_observe: `ok: false` or a stack trace

</details>

### AC-2 — Standing documents and the sprint-09 corpus stay intact in search mode

**GIVEN** the search world with the overlay  
**WHEN** the standing-row and sprint-09 constraint SQL runs over documents 1-19 and the whole table  
**THEN** 19 standing rows keep status published, is_public true, no research type, and the sprint-start md5; the sentence still appears once

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/src/cli/__tests__/seed-e2e.test.ts` |
| Test function | `PLAT10-001 AC-2` |
| Tier | `integration` |
| Verification service | real Postgres (postgresql@18 + pgvector, private database holocron_test_s10_plat01) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim embed role) + the real seed CLI (bun packages/platform/src/cli/holo.ts seed:e2e) |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 ./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT10-001 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Postgres (postgresql@18 + pgvector, private database holocron_test_s10_plat01) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim embed role) + the real seed CLI (bun packages/platform/src/cli/holo.ts seed:e2e)
- **negative control** — would fail if:
  - the standing-row exclusion is removed, so the rule also rewrites n = 1..19 (standing rows gain research types or go private)
  - authored titles or bodies are edited or regenerated (the sentence count or the standing md5 changes)
- **evidence**: db_query (capture required: True)
- **case 1** — start `search_world_overlay` · actor: api_client
  - step: run `select count(*) from documents where id::text = any($1) and status = 'published' and is_public and research_type is null` with the 19 standing ids docId(1..19)
  - step: compute md5(string_agg(id::text || coalesce(title,'') || coalesce(content,'') || coalesce(category,'') || coalesce(share_token,''), '' order by id)) over the 19 standing ids and compare it with the constant the test pins from the same query at the sprint-start SHA
  - step: run `select count(*) from documents where content like '%Batch size above 32 stops improving throughput on the smaller node%'`
  - must_observe: the standing count is `19`
  - must_observe: the standing md5 equals the pinned sprint-start constant (evidence `.tmp/PLAT10-001/red/standing-md5.txt`)
  - must_observe: the sentence count is `1`, and that row is document 18
  - must_not_observe: a standing row carrying a research type (standing rows keep none)
  - must_not_observe: a standing md5 that differs from the pinned constant
  - must_not_observe: 0 public reader fixtures

</details>

### AC-3 — The live facet constraint block fails closed with a named message

**GIVEN** the search world with the overlay  
**WHEN** one authored row is mutated with a SQL UPDATE on the private database and assertSearchCorpusFacetWorld(sql) runs  
**THEN** the verifier throws naming the broken column and pinned number, and passes again once the mutation is reverted

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/src/cli/__tests__/seed-e2e.test.ts` |
| Test function | `PLAT10-001 AC-3` |
| Tier | `integration` |
| Verification service | real Postgres (postgresql@18 + pgvector, private database holocron_test_s10_plat01) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim embed role) + the real seed CLI (bun packages/platform/src/cli/holo.ts seed:e2e) |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 ./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT10-001 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Postgres (postgresql@18 + pgvector, private database holocron_test_s10_plat01) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim embed role) + the real seed CLI (bun packages/platform/src/cli/holo.ts seed:e2e)
- **negative control** — would fail if:
  - the constraint block is removed or only logs, so a mutated world still passes
  - the verifier compares hardcoded constants without querying Postgres (a static pass after the UPDATE)
- **evidence**: stdout (capture required: True)
- **case 1** — start `search_world_overlay` · actor: api_client
  - step: run `UPDATE documents SET is_public = false WHERE id = docId(20)` on holocron_test_s10_plat01 (a negative-control mutation; document 20 is public in the overlay)
  - step: call assertSearchCorpusFacetWorld(sql) against the same database
  - step: revert with `UPDATE documents SET is_public = true WHERE id = docId(20)` and call it again
  - must_observe: the first call throws, and its message contains `is_public` and `26`
  - must_observe: after the revert the call returns without throwing and the step-4 SQL reads `104|68|35|26|174|1`
  - must_not_observe: the verifier returning normally with 25 public rows
  - must_not_observe: an empty error message
  - must_not_observe: a thrown message that names neither the column nor the number
- **case 2** — start `search_world_overlay` · actor: api_client
  - step: run `UPDATE documents SET research_type = 'quick' WHERE id = docId(22)` (document 22 is research, deep, published, public)
  - step: call assertSearchCorpusFacetWorld(sql)
  - step: revert with `UPDATE documents SET research_type = 'deep' WHERE id = docId(22)`
  - must_observe: the call throws, and its message contains `research_type` and `68`
  - must_observe: after the revert the step-4 SQL reads `104|68|35|26|174|1` again
  - must_not_observe: the verifier returning normally with 67 research + deep rows
  - must_not_observe: no named column in the thrown message

</details>

### AC-4 — The default world is unchanged by the overlay

**GIVEN** the same private database holding the search world  
**WHEN** the real seed CLI runs in default mode with `seed:e2e --reset --json`  
**THEN** the report reads 19 documents, 6 document_assets, 17 categories, and the sprint-start fingerprint; SQL reads `19|0`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/src/cli/__tests__/seed-e2e.test.ts` |
| Test function | `PLAT10-001 AC-4` |
| Tier | `integration` |
| Verification service | real Postgres (postgresql@18 + pgvector, private database holocron_test_s10_plat01) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim embed role) + the real seed CLI (bun packages/platform/src/cli/holo.ts seed:e2e) |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 ./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT10-001 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Postgres (postgresql@18 + pgvector, private database holocron_test_s10_plat01) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim embed role) + the real seed CLI (bun packages/platform/src/cli/holo.ts seed:e2e)
- **negative control** — would fail if:
  - the overlay leaks into the default path (default rows gain research types or private rows, so SQL stops reading `19|0`)
  - E2E_SEED_VERSION or the default fingerprint inputs change (the fingerprint differs from the pinned sprint-start value)
  - the default truncate closure is removed, so 200 rows survive the default reset
- **evidence**: stdout (capture required: True)
- **case 1** — start `search_world_overlay` · actor: cli_user
  - step: run `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` against holocron_test_s10_plat01
  - step: run `select count(*) filter (where is_public), count(research_type) from documents`
  - must_observe: the JSON report carries `documents: 19`, `document_assets: 6`, and `categories: 17`
  - must_observe: the report's `seed_fingerprint` equals the constant the test pins from the same command at the sprint-start SHA (evidence `.tmp/PLAT10-001/red/default-report.json`)
  - must_observe: the SQL returns exactly `19|0`
  - must_not_observe: `documents: 200` (the search world leaking into the default path)
  - must_not_observe: a seed_fingerprint different from the pinned constant
  - must_not_observe: any non-null research_type (default rows carry none)

</details>

### AC-5 — The pure facet rule yields the pinned chain and public set

**GIVEN** the committed corpus module  
**WHEN** searchCorpusFacets(n) is evaluated for every authored n  
**THEN** authored research narrows 102 -> 68 -> 35, the first 7 ns of that set equal SEARCH_CORPUS_PUBLIC_NS, and only those 7 are public

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/src/cli/__tests__/seed-e2e.test.ts` |
| Test function | `PLAT10-001 AC-5` |
| Tier | `unit` |
| Verification service | none: pure logic over the committed corpus module packages/platform/src/db/fixtures/search-corpus.ts |
| Surface policy | `None` |
| Verify | `./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT10-001 AC-5"` |

UNIT_TEST_JUSTIFIED: searchCorpusFacets(n) and the SEARCH_CORPUS_PUBLIC_NS derivation are pure functions of the committed corpus module with zero I/O; AC-1 through AC-4 prove the same numbers against real Postgres and the real fleet through the real seed CLI.

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: unit · **service**: none: pure logic over the committed corpus module packages/platform/src/db/fixtures/search-corpus.ts
- **negative control** — would fail if:
  - searchCorpusFacets returns one hardcoded value for every n
  - SEARCH_CORPUS_PUBLIC_NS is hand-edited so a public n falls outside research + deep + published
  - the rule is removed and the INSERT keeps 'published', true
- **evidence**: stdout (capture required: True)
- **case 1** — start `committed_corpus_definition` · actor: api_client
  - step: filter SEARCH_CORPUS_DOCUMENTS to category research, then to searchCorpusFacets(n).researchType === 'deep', then to status === 'published'
  - step: take the first 7 ns of the resulting set in ascending order
  - step: count the authored ns whose searchCorpusFacets(n).isPublic is true
  - must_observe: authored counts `102` -> `68` -> `35`
  - must_observe: the first 7 ns equal SEARCH_CORPUS_PUBLIC_NS `[20, 22, 28, 40, 46, 52, 58]`
  - must_observe: exactly `7` authored ns are public, all inside the 35-document set
  - must_observe: the distinct researchType values are `['deep', 'quick', 'web']` and the distinct status values are `['archived', 'draft', 'published']`
  - must_not_observe: 0 authored documents with research type deep
  - must_not_observe: an empty SEARCH_CORPUS_PUBLIC_NS
  - must_not_observe: a status outside archived, draft, and published (for example `complete`)
- **case 2** — start `committed_corpus_definition` · actor: api_client
  - step: evaluate searchCorpusFacets at n = 20, 21, 23, and 24
  - must_observe: n = 20 gives `{researchType: 'deep', status: 'published', isPublic: true}`
  - must_observe: n = 21 gives `{researchType: 'web', status: 'draft', isPublic: false}`
  - must_observe: n = 23 gives `{researchType: 'deep', status: 'archived', isPublic: false}`
  - must_observe: n = 24 gives `{researchType: 'quick', status: 'published', isPublic: false}`
  - must_not_observe: an empty rule result `{}`
  - must_not_observe: an undefined researchType for any n in 20..200

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | After the real search-corpus re-seed, the step-4 SQL on holocron_test_s10_plat01 returns exactly `104\|68\|35\|26\|174\|1` and the report shows 200 documents with nullEmbeddingCount 0. | AC-1 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 ./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT10-001 AC-1"` |
| TC-2 | The 19 standing documents stay published, public, and untyped, and their md5 equals the pinned sprint-start constant. | AC-2 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 ./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT10-001 AC-2"` |
| TC-3 | assertSearchCorpusFacetWorld throws naming `is_public` / `26` and `research_type` / `68` on the two mutated worlds, and passes after each revert. | AC-3 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 ./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT10-001 AC-3"` |
| TC-4 | A default `seed:e2e --reset --json` reports 19 / 6 / 17 with the pinned sprint-start fingerprint, and SQL reads `19\|0`. | AC-4 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 ./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT10-001 AC-4"` |
| TC-5 | searchCorpusFacets narrows authored research 102 -> 68 -> 35, and SEARCH_CORPUS_PUBLIC_NS equals the first 7 ns of that set. | AC-5 | `./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT10-001 AC-5"` |

## READING LIST (canonical pattern first)

- `packages/platform/src/db/seed-e2e.ts` :1526-1649 — [PRIMARY PATTERN] the LIB09-002 searchCorpus block: the authored INSERT at 1531-1544 to parameterize, and the fail-closed live SQL constraint block at 1601-1648 to extend and export as assertSearchCorpusFacetWorld
- `packages/platform/src/db/fixtures/search-corpus.ts` :1-60 — the exported corpus constants beside which searchCorpusFacets and SEARCH_CORPUS_PUBLIC_NS belong; do not touch any title, body, or category
- `packages/platform/src/cli/__tests__/seed-e2e.test.ts` :40-176 — itLive gating, runHolo with an explicit DATABASE_URL and a long timeout, JSON report parsing, psql helpers; the new PLAT10-001 describe uses its own private URL, not NONPROD_URL
- `packages/platform/src/cli/__tests__/seed-e2e.test.ts` :956-1010 — the LIB09-002 definition-constraint unit tests that the AC-5 unit tests sit beside
- `.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md` :gate steps 2-5 and 35 — the literal commands and expected values this world must satisfy

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/platform/src/db/seed-e2e.ts (MODIFY)`
- `packages/platform/src/db/fixtures/search-corpus.ts (MODIFY)`
- `packages/platform/src/cli/__tests__/seed-e2e.test.ts (MODIFY)`
- `.tmp/PLAT10-001/** (NEW)`

**WRITE-PROHIBITED:**

- scripts/lib/e2e-web/** - the harness is unchanged; SEARCH_SEED stays 200/6
- packages/platform/src/db/schema/** and migrations - no DDL
- packages/platform/src/mcp/** and packages/platform/src/tools/** - the device tool tasks own them
- packages/web/** - the web tasks own them

**SUPERSEDES:** `packages/platform/src/cli/__tests__/seed-e2e.test.ts`

## CAPABILITY CHAIN

- touches: CAP-BFF-04
- provides:
  - e2e-world: the search-corpus facet overlay. Chain: category research 104 → + researchType deep 68 → + status published 35 (37 passages, 6 documents with a websearch_to_tsquery('english','latency') passage). is_public: 26 public (the 19 standing documents plus 7 authored, all 7 inside the 35-document set) and 174 private. Category deep-research: 1 row (document 2). World vocabularies: researchType {deep, quick, web} plus NULL on standing documents; status {archived, draft, published}; 19 categories.
  - a pure exported rule searchCorpusFacets(n) and SEARCH_CORPUS_PUBLIC_NS = [20, 22, 28, 40, 46, 52, 58] in packages/platform/src/db/fixtures/search-corpus.ts
  - an exported fail-closed verifier assertSearchCorpusFacetWorld(sql) in packages/platform/src/db/seed-e2e.ts, called by the --search-corpus block and by the PLAT10-001 live tests
- consumes:
  - LIB09-002 --search-corpus mode (packages/platform/src/db/seed-e2e.ts:1526-1543)
  - the local inference fleet, LiteLLM 127.0.0.1:4545 (seed embedding pass)

**Boundary contracts:**

- The default seed mode stays byte-identical: documents 19, document_assets 6, categories 17, E2E_SEED_VERSION 19, and an unchanged fingerprint.
- Standing documents 1-19 stay byte-intact in search mode, and reader fixtures stay public, so harness Gate 7.5's verify cases on documents 11 and 12 still pass.
- Authored titles, bodies, and categories are unchanged, so passages, embeddings, and sprint-09 rank oracles are untouched. The overlay changes only research_type, status, and is_public.
- --search-corpus still refuses holocron_nonprod and holocron, and its fleet preflight still fails closed with no synthetic vectors.
- The harness SEARCH_SEED expectation stays documents=200 / document_assets=6. There is no new harness mode and no harness edit.
- The overlay is written by the authored INSERT itself (and its ON CONFLICT update), never by an UPDATE pass after the insert, so a partially seeded world cannot carry half an overlay.

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md
- .tmp/kb-sprint-tasks-plan/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/promotion.consolidated.json
- .spec/scenarios/UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query.scenario.md
- .spec/scenarios/UC-LIB-02/everything-clears-in-one-action.scenario.md
- .spec/prds/web-client/05-uc-lib.md

**Interaction notes:**

- Gate steps 3-5 read this world through the harness (E2E_SEED_MODE=search), and gate step 35 re-proves the default world. Every later sprint-10 lane (LIB10-003/004/006/007) pins these numbers, so any change to the rule changes their literals and is out of scope. The live tests run in one describe in this order: AC-1 (its beforeAll performs the search-corpus seed), AC-2, AC-3 (mutates and reverts), AC-4 (default reset, last). AC-5 is a plain `it` that needs no database. Pin the sprint-start fingerprint and standing md5 as string constants captured at the base SHA during RED.

**Pattern:** A pure rule in the fixture module feeds the one authored INSERT (values plus ON CONFLICT update); an exported fail-closed SQL verifier runs inside the seed and is reused by the tests.

**Pattern source:** `packages/platform/src/db/seed-e2e.ts:1531-1544,1601-1648`

**Anti-pattern:** An UPDATE pass after the insert, a new harness seed mode, constants asserted without querying Postgres, or any edit to authored titles, bodies, or categories.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `red_first`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **PLAT10-001 live and unit tests (own lane)**: `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 ./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT10-001"` — exit 0; 5 tests passed, 0 skipped
- **LIB09-002 definition constraints unchanged (same file)**: `./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "LIB09-002"` — exit 0; every LIB09-002 test passes unmodified
- **Seeded world SQL evidence (gate steps 4-5)**: `psql postgres://127.0.0.1:5432/holocron_test_s10_plat01 -Atc "select count(*) filter (where category='research'), count(*) filter (where category='research' and research_type='deep'), count(*) filter (where category='research' and research_type='deep' and status='published'), count(*) filter (where is_public), count(*) filter (where not is_public), count(*) filter (where category='deep-research') from documents"` — `104|68|35|26|174|1`, captured to .tmp/PLAT10-001/green/step4.txt after AC-1 and before AC-4 resets the database
- **Typecheck**: `pnpm typecheck` — exit 0
- **Lint**: `pnpm biome check packages/platform/src/db/seed-e2e.ts packages/platform/src/db/fixtures/search-corpus.ts packages/platform/src/cli/__tests__/seed-e2e.test.ts` — exit 0
- **Package boundaries**: `pnpm fallow:boundaries` — exit 0
- **Scope**: `git diff --name-only main...HEAD` — only the three write_allowed source files plus .tmp/PLAT10-001/**
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: mastra-planner · implementer: mastra-implementer · reviewer: mastra-reviewer
- rationale: Seed and Postgres data-layer work on the platform, and sprint 09's seed task (LIB09-002) was mastra-owned. The world (104|68|35|26|174|1, 37 cell passages, 6 lexical documents, 26 public / 174 private, a 7-document cell with Shared added, 1 deep-research row) was measured independently by mastra-planner and mcp-planner on 2026-09-16 and ratified by all five lenses; it is the only world that fits both the both-legs pre-filter ruling and flow 2's precondition.

## EVIDENCE GATES

- requires_tests: True · requires_red_evidence: True · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: — · blocks: LIB10-003, LIB10-004, LIB10-006

## CODING STANDARDS

- AGENTS.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/.rosetta/docs/mastra/README.md

## NOTES

- human_test_hook: Gate steps 3-5: the held search world passes its seed gate (documents=200 document_assets=6), and psql prints `104|68|35|26|174|1` and `deep,quick,web|archived,draft,published`.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "PLAT10-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "private_db_plat01": {
   "description": "Private database holocron_test_s10_plat01 on the local postgresql@18 + pgvector instance, created with `createdb -h 127.0.0.1 -p 5432 holocron_test_s10_plat01` (the seed applies migrations itself, seed-e2e.ts:1053), with the local inference fleet up",
   "seed_method": "cli",
   "records": [
    "the database name starts with holocron_test, the only non-shared name assertSeedTargetAllowed accepts",
    "`curl -fsS http://127.0.0.1:4545/v1/models` lists a model whose id contains `embed`",
    "before this task lands, the same seed command leaves SQL reading `104|0|0|200|0|1` (no research types, one status, 200 public)"
   ]
  },
  "search_world_overlay": {
   "description": "holocron_test_s10_plat01 after `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` with this task landed: 19 standing documents plus 181 authored documents (n = 20..200) whose research_type, status, and is_public come from searchCorpusFacets(n)",
   "seed_method": "cli",
   "records": [
    "documents 200, document_assets 6, passages 220, nullEmbeddingCount 0",
    "category research 104 -> + research_type deep 68 -> + status published 35 (37 passages; 6 documents with a websearch_to_tsquery('english','latency') passage)",
    "is_public true 26 (19 standing + authored n 20, 22, 28, 40, 46, 52, 58) and false 174",
    "category deep-research: 1 row, document 2 'E2E Document 2 (deep-research)'",
    "standing documents 1-19: status 'published', is_public true, research_type NULL, titles, bodies, categories, and share tokens as at the sprint-start SHA"
   ]
  },
  "committed_corpus_definition": {
   "description": "The committed corpus module packages/platform/src/db/fixtures/search-corpus.ts imported unchanged: 181 authored documents n = 20..200 (research 102, digest 43, transcript 36)",
   "seed_method": "migration_fixture",
   "records": [
    "SEARCH_CORPUS_DOCUMENTS.length === 181",
    "authored research documents: 102",
    "SEARCH_CORPUS_CATEGORY_VALUES = ['digest', 'research', 'transcript']"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the private holocron_test_s10_plat01 database and the fleet up WHEN the real seed CLI runs `seed:e2e --reset --search-corpus --json` and the gate step-4 and step-5 SQL run over the same database THEN the report is ok with 200 documents and SQL reads `104|68|35|26|174|1` and `deep,quick,web|archived,draft,published`",
   "flow_ref": null,
   "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
   "test_function": "PLAT10-001 AC-1",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 ./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT10-001 AC-1\"",
   "test_tier": "integration",
   "verification_service": "real Postgres (postgresql@18 + pgvector, private database holocron_test_s10_plat01) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim embed role) + the real seed CLI (bun packages/platform/src/cli/holo.ts seed:e2e)",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18 + pgvector, private database holocron_test_s10_plat01) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim embed role) + the real seed CLI (bun packages/platform/src/cli/holo.ts seed:e2e)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the authored INSERT still hardcodes 'published', true and omits research_type (the overlay is absent and SQL reads `104|0|0|200|0|1`)",
      "searchCorpusFacets is a stub returning one static value for every n (the chain collapses to 104|104|104 or 104|0|0)",
      "the embedding pass is mocked or skipped (nullEmbeddingCount above 0)"
     ]
    },
    "evidence": {
     "artifact_type": "db_query",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "private_db_plat01",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` with DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 and FLEET_URL=http://127.0.0.1:4545",
        "run the gate step-4 SQL: the six count(*) FILTER columns (research; + deep; + published; is_public; not is_public; deep-research) over documents",
        "run the gate step-5 SQL: string_agg of distinct research_type and of distinct status, each ordered"
       ]
      },
      "end_state": {
       "must_observe": [
        "the JSON report carries `ok: true`, `documents: 200`, `document_assets: 6`, and `nullEmbeddingCount: 0`",
        "the step-4 SQL returns exactly `104|68|35|26|174|1`",
        "the step-5 SQL returns exactly `deep,quick,web|archived,draft,published`"
       ],
       "must_not_observe": [
        "`104|0|0|200|0|1` (the sprint-start signature: no research types, one status, 200 public)",
        "a nullEmbeddingCount above 0",
        "`ok: false` or a stack trace"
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
   "description": "GIVEN the search world with the overlay WHEN the standing-row and sprint-09 constraint SQL runs over documents 1-19 and the whole table THEN 19 standing rows keep status published, is_public true, no research type, and the sprint-start md5; the sentence still appears once",
   "flow_ref": null,
   "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
   "test_function": "PLAT10-001 AC-2",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 ./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT10-001 AC-2\"",
   "test_tier": "integration",
   "verification_service": "real Postgres (postgresql@18 + pgvector, private database holocron_test_s10_plat01) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim embed role) + the real seed CLI (bun packages/platform/src/cli/holo.ts seed:e2e)",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18 + pgvector, private database holocron_test_s10_plat01) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim embed role) + the real seed CLI (bun packages/platform/src/cli/holo.ts seed:e2e)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the standing-row exclusion is removed, so the rule also rewrites n = 1..19 (standing rows gain research types or go private)",
      "authored titles or bodies are edited or regenerated (the sentence count or the standing md5 changes)"
     ]
    },
    "evidence": {
     "artifact_type": "db_query",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "search_world_overlay",
      "action": {
       "actor": "api_client",
       "steps": [
        "run `select count(*) from documents where id::text = any($1) and status = 'published' and is_public and research_type is null` with the 19 standing ids docId(1..19)",
        "compute md5(string_agg(id::text || coalesce(title,'') || coalesce(content,'') || coalesce(category,'') || coalesce(share_token,''), '' order by id)) over the 19 standing ids and compare it with the constant the test pins from the same query at the sprint-start SHA",
        "run `select count(*) from documents where content like '%Batch size above 32 stops improving throughput on the smaller node%'`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the standing count is `19`",
        "the standing md5 equals the pinned sprint-start constant (evidence `.tmp/PLAT10-001/red/standing-md5.txt`)",
        "the sentence count is `1`, and that row is document 18"
       ],
       "must_not_observe": [
        "a standing row carrying a research type (standing rows keep none)",
        "a standing md5 that differs from the pinned constant",
        "0 public reader fixtures"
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
   "description": "GIVEN the search world with the overlay WHEN one authored row is mutated with a SQL UPDATE on the private database and assertSearchCorpusFacetWorld(sql) runs THEN the verifier throws naming the broken column and pinned number, and passes again once the mutation is reverted",
   "flow_ref": null,
   "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
   "test_function": "PLAT10-001 AC-3",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 ./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT10-001 AC-3\"",
   "test_tier": "integration",
   "verification_service": "real Postgres (postgresql@18 + pgvector, private database holocron_test_s10_plat01) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim embed role) + the real seed CLI (bun packages/platform/src/cli/holo.ts seed:e2e)",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18 + pgvector, private database holocron_test_s10_plat01) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim embed role) + the real seed CLI (bun packages/platform/src/cli/holo.ts seed:e2e)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the constraint block is removed or only logs, so a mutated world still passes",
      "the verifier compares hardcoded constants without querying Postgres (a static pass after the UPDATE)"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "search_world_overlay",
      "action": {
       "actor": "api_client",
       "steps": [
        "run `UPDATE documents SET is_public = false WHERE id = docId(20)` on holocron_test_s10_plat01 (a negative-control mutation; document 20 is public in the overlay)",
        "call assertSearchCorpusFacetWorld(sql) against the same database",
        "revert with `UPDATE documents SET is_public = true WHERE id = docId(20)` and call it again"
       ]
      },
      "end_state": {
       "must_observe": [
        "the first call throws, and its message contains `is_public` and `26`",
        "after the revert the call returns without throwing and the step-4 SQL reads `104|68|35|26|174|1`"
       ],
       "must_not_observe": [
        "the verifier returning normally with 25 public rows",
        "an empty error message",
        "a thrown message that names neither the column nor the number"
       ]
      }
     },
     {
      "start_ref": "search_world_overlay",
      "action": {
       "actor": "api_client",
       "steps": [
        "run `UPDATE documents SET research_type = 'quick' WHERE id = docId(22)` (document 22 is research, deep, published, public)",
        "call assertSearchCorpusFacetWorld(sql)",
        "revert with `UPDATE documents SET research_type = 'deep' WHERE id = docId(22)`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the call throws, and its message contains `research_type` and `68`",
        "after the revert the step-4 SQL reads `104|68|35|26|174|1` again"
       ],
       "must_not_observe": [
        "the verifier returning normally with 67 research + deep rows",
        "no named column in the thrown message"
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
   "description": "GIVEN the same private database holding the search world WHEN the real seed CLI runs in default mode with `seed:e2e --reset --json` THEN the report reads 19 documents, 6 document_assets, 17 categories, and the sprint-start fingerprint; SQL reads `19|0`",
   "flow_ref": null,
   "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
   "test_function": "PLAT10-001 AC-4",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 ./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT10-001 AC-4\"",
   "test_tier": "integration",
   "verification_service": "real Postgres (postgresql@18 + pgvector, private database holocron_test_s10_plat01) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim embed role) + the real seed CLI (bun packages/platform/src/cli/holo.ts seed:e2e)",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18 + pgvector, private database holocron_test_s10_plat01) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim embed role) + the real seed CLI (bun packages/platform/src/cli/holo.ts seed:e2e)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the overlay leaks into the default path (default rows gain research types or private rows, so SQL stops reading `19|0`)",
      "E2E_SEED_VERSION or the default fingerprint inputs change (the fingerprint differs from the pinned sprint-start value)",
      "the default truncate closure is removed, so 200 rows survive the default reset"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "search_world_overlay",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` against holocron_test_s10_plat01",
        "run `select count(*) filter (where is_public), count(research_type) from documents`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the JSON report carries `documents: 19`, `document_assets: 6`, and `categories: 17`",
        "the report's `seed_fingerprint` equals the constant the test pins from the same command at the sprint-start SHA (evidence `.tmp/PLAT10-001/red/default-report.json`)",
        "the SQL returns exactly `19|0`"
       ],
       "must_not_observe": [
        "`documents: 200` (the search world leaking into the default path)",
        "a seed_fingerprint different from the pinned constant",
        "any non-null research_type (default rows carry none)"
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
   "description": "GIVEN the committed corpus module WHEN searchCorpusFacets(n) is evaluated for every authored n THEN authored research narrows 102 -> 68 -> 35, the first 7 ns of that set equal SEARCH_CORPUS_PUBLIC_NS, and only those 7 are public",
   "flow_ref": null,
   "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
   "test_function": "PLAT10-001 AC-5",
   "verify": "./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT10-001 AC-5\"",
   "test_tier": "unit",
   "verification_service": "none: pure logic over the committed corpus module packages/platform/src/db/fixtures/search-corpus.ts",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "unit",
    "verification_service": "none: pure logic over the committed corpus module packages/platform/src/db/fixtures/search-corpus.ts",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "searchCorpusFacets returns one hardcoded value for every n",
      "SEARCH_CORPUS_PUBLIC_NS is hand-edited so a public n falls outside research + deep + published",
      "the rule is removed and the INSERT keeps 'published', true"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "committed_corpus_definition",
      "action": {
       "actor": "api_client",
       "steps": [
        "filter SEARCH_CORPUS_DOCUMENTS to category research, then to searchCorpusFacets(n).researchType === 'deep', then to status === 'published'",
        "take the first 7 ns of the resulting set in ascending order",
        "count the authored ns whose searchCorpusFacets(n).isPublic is true"
       ]
      },
      "end_state": {
       "must_observe": [
        "authored counts `102` -> `68` -> `35`",
        "the first 7 ns equal SEARCH_CORPUS_PUBLIC_NS `[20, 22, 28, 40, 46, 52, 58]`",
        "exactly `7` authored ns are public, all inside the 35-document set",
        "the distinct researchType values are `['deep', 'quick', 'web']` and the distinct status values are `['archived', 'draft', 'published']`"
       ],
       "must_not_observe": [
        "0 authored documents with research type deep",
        "an empty SEARCH_CORPUS_PUBLIC_NS",
        "a status outside archived, draft, and published (for example `complete`)"
       ]
      }
     },
     {
      "start_ref": "committed_corpus_definition",
      "action": {
       "actor": "api_client",
       "steps": [
        "evaluate searchCorpusFacets at n = 20, 21, 23, and 24"
       ]
      },
      "end_state": {
       "must_observe": [
        "n = 20 gives `{researchType: 'deep', status: 'published', isPublic: true}`",
        "n = 21 gives `{researchType: 'web', status: 'draft', isPublic: false}`",
        "n = 23 gives `{researchType: 'deep', status: 'archived', isPublic: false}`",
        "n = 24 gives `{researchType: 'quick', status: 'published', isPublic: false}`"
       ],
       "must_not_observe": [
        "an empty rule result `{}`",
        "an undefined researchType for any n in 20..200"
       ]
      }
     }
    ],
    "unit_test_justified": "searchCorpusFacets(n) and the SEARCH_CORPUS_PUBLIC_NS derivation are pure functions of the committed corpus module with zero I/O; AC-1 through AC-4 prove the same numbers against real Postgres and the real fleet through the real seed CLI."
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "After the real search-corpus re-seed, the step-4 SQL on holocron_test_s10_plat01 returns exactly `104|68|35|26|174|1` and the report shows 200 documents with nullEmbeddingCount 0.",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 ./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT10-001 AC-1\"",
   "maps_to_ac": "AC-1"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The 19 standing documents stay published, public, and untyped, and their md5 equals the pinned sprint-start constant.",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 ./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT10-001 AC-2\"",
   "maps_to_ac": "AC-2"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "assertSearchCorpusFacetWorld throws naming `is_public` / `26` and `research_type` / `68` on the two mutated worlds, and passes after each revert.",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 ./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT10-001 AC-3\"",
   "maps_to_ac": "AC-3"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "A default `seed:e2e --reset --json` reports 19 / 6 / 17 with the pinned sprint-start fingerprint, and SQL reads `19|0`.",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_plat01 ./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT10-001 AC-4\"",
   "maps_to_ac": "AC-4"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "searchCorpusFacets narrows authored research 102 -> 68 -> 35, and SEARCH_CORPUS_PUBLIC_NS equals the first 7 ns of that set.",
   "verify": "./node_modules/.bin/vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT10-001 AC-5\"",
   "maps_to_ac": "AC-5"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "PLAT10-001",
  "commit_sha": "658fbe3a6e62a39c6a989d66ed19789e735a08d3",
  "done": "Landed (merged to main as 9ff1b85d) the search-corpus facet overlay: a pure searchCorpusFacets(n) rule plus SEARCH_CORPUS_PUBLIC_NS at packages/platform/src/db/fixtures/search-corpus.ts:85-96 (researchType by n%6, status by n%4, isPublic only for [20,22,28,40,46,52,58]); the authored INSERT in packages/platform/src/db/seed-e2e.ts now writes research_type/status/is_public from that rule with a matching ON CONFLICT update (never an UPDATE pass); an exported fail-closed verifier assertSearchCorpusFacetWorld(sql) at packages/platform/src/db/seed-e2e.ts:928 runs inside the --search-corpus block at seed-e2e.ts:1784 and pins 104|68|35|26|174|1, cell passages <= 100 (measured 37), exactly 6 cell documents matching websearch_to_tsquery('english','latency'), the 26/174 public split with 7 public inside the cell, 1 deep-research row, and the deep,quick,web / archived,draft,published vocabularies, each miss throwing a message naming the broken column and the pinned number; and PLAT10-001 AC-1..AC-5 tests against the private holocron_test_s10_plat01 database through the real seed CLI, real Postgres, and the real fleet, with RED (AC-1 failing on the sprint-start signature 104|0|0|200|0|1) and GREEN evidence committed under .tmp/PLAT10-001/ — full lane 5/5 at HEAD, LIB09-002 lane unmodified 6/6, typecheck/biome/fallow exit 0, standing documents 1-19 and the default world byte-identical (fingerprint 563ed4b90042629f13f367944e288d01, SQL 19|0).",
  "deviations": [
    "AC-2 and AC-4 have no failing RED run because they are regression guards that verify green at the sprint-start SHA; their RED artifact is instead the pinned sprint-start baseline captured pre-change (standing md5 at seed-e2e.test.ts:2226, default fingerprint at seed-e2e.test.ts:2228), which is the task's own 'pin ... captured at the base SHA during RED' instruction read literally.",
    "The search-corpus seed runs in the describe-level beforeAll (seed-e2e.test.ts:2303) rather than inside AC-1's body, reading the interaction note 'AC-1 (its beforeAll performs the search-corpus seed)' as the describe's beforeAll so every isolated -t verify re-establishes its own start fixture — the cost is that each isolated AC-N run pays a ~50s re-seed with fleet embedding."
  ],
  "concerns": [
    "The two sprint-start pins are byte-fragile: any task that legitimately retitles or rebodies a standing document, or bumps E2E_SEED_VERSION, breaks the md5 pin at seed-e2e.test.ts:2226 or the fingerprint pin at seed-e2e.test.ts:2228 and must re-pin both at its own base SHA.",
    "assertSearchCorpusFacetWorld pins measured-world literals (104/68/35/26/174/100/6) that every later sprint-10 lane (LIB10-003/004/006/007, per the task's own interaction note) also pins, so any change to the corpus or the rule fans out into all of them plus seed-e2e.ts:928-1035.",
    "The verifier's check order is load-bearing for AC-3's asserted message tokens — the is_public/26 check must fire before the in-cell 7 check and the research_type/68 check before the status/35 check (seed-e2e.ts:951-985) — so reordering the block stays fail-closed but can change which named message the AC-3 assertions match."
  ],
  "findings": [
    "Root `pnpm typecheck` does not gate what the pre-commit hook gates: my helper's unknown[] params passed the root command and failed only the hook's `tsgo --noEmit -p tsconfig.src.json` (the error was at seed-e2e.test.ts:2291 before the fix), so the task's typecheck verify command under-gates the actual commit path.",
    "A fresh sprint worktree ships without node_modules, so every verify command's `./node_modules/.bin/vitest` fails until `pnpm install --frozen-lockfile` runs first — an infrastructure gap every implementer in this sprint will hit.",
    "Under vitest's esbuild CJS transform a missing named import becomes undefined at runtime rather than a module-load error, so import-level RED manifests as '(x) is not a function' failures instead of load failures.",
    "Every planner-measured number reproduced exactly against the committed corpus and the live database (authored research 102 = 104 minus 2 standing research-category documents, cell 35, 37 cell passages, 6 latency documents), so no drift exists between the plan's world and the landed world.",
    "A full --search-corpus seed including 220 fleet embeddings completes in ~50s on the local LiteLLM, cheap enough that isolated per-AC verifies remain practical for later lanes."
  ],
  "scope_impact": [],
  "feedback": [
    "Label regression-guard ACs (green at sprint-start by design) explicitly and name their RED artifact as the pinned baseline, because 'run each AC's verify before you implement and save the failing output' is unsatisfiable for AC-2 and AC-4 as written.",
    "Verify commands that use ./node_modules/.bin/vitest should either include a one-line worktree bootstrap (pnpm install --frozen-lockfile) or state that the orchestrator pre-installs the worktree.",
    "The Verify block's `pnpm typecheck` should be `pnpm --filter @holocron/platform typecheck` (or both), since the pre-commit hook gates on the platform tsconfig that the root command does not cover.",
    "The pinned SQL literals (104|68|35|26|174|1 and deep,quick,web|archived,draft,published) and the two AC-3 mutation cases with expected message tokens were exact and directly testable — keep that pattern."
  ]
}
```
