# LIB09-002 — Search-corpus e2e world: seed --search-corpus writes 200 documents with real fleet-embedded passages, and the harness threads E2E_SEED_MODE=search

> Sprint: [`sprint-09-hybrid-search-answers-a-remembered-fragment`](./SPRINT.md) · Sequence: 9 · Wave: B
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 8 · TYPE: INFRA · STATUS: Backlog · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: skipped · RED_GREEN_REQUIRED: no
> Status: ✅ Completed

Commit: b0fa754ccceab258d0ff29b45b916ff188b24357
> Validated: flow-closure exit 0 (2026-09-16) · validate_scenario zero CRITICAL · projection invariant PASS

## BACKGROUND



## CRITICAL CONSTRAINTS (Never tier)

- MUST keep default `seed:e2e --reset` byte-identical — same rows, same seed_fingerprint, E2E_SEED_VERSION untouched for the default path — so the standing sprint-07/08 gates and gate step 10 stay verbatim-green
- NEVER duplicate the eleven-word sentence into any authored corpus document (exactly-once is anchored in document 18's committed fixture and seed-e2e.test.ts:891); NEVER touch packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md
- NEVER report success with any null passage embedding or while the fleet is down — fail closed naming fleet-start / LiteLLM :4545; no zero-vector or synthetic fallback ever
- STRICTLY private-cluster verification for corpus-mode runs: a private postgresql@18 + pgvector cluster whose database name satisfies the connection.ts runtime guards (not the shared holocron_nonprod, not prod-like 'holocron'/'postgres')
- MUST iterate CORPUS CONTENT only when a rank oracle fails — never scores, never thresholds, never client re-ranking; authored kinds store research|transcript|digest verbatim in documents.category with zero migration

## SPECIFICATION

**Objective:** Extend the e2e seed with a --search-corpus mode beside --no-documents: keep every standing fixture byte-frozen, author 181 new deterministic topical documents into packages/platform/src/db/fixtures/search-corpus.ts reaching exactly 200 total, then run the REAL corpus write and REAL fleet embedding pass over all of them, enforcing every scenario constraint with seed-time SQL assertions and a fail-closed fleet preflight.

**Success state:** On a private cluster with the fleet up, `seed:e2e --reset --search-corpus --json` self-reports documents=200 / passages=N / embeddedPassages=N with the sentence still exactly-once, the zero-shared-words neighbor present, three kinds verbatim in Postgres; the default run's fingerprint is unchanged; the landed document-scoped search ranks document 18 top-5 on the fragment and rank 1 on the exact sentence.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — seed --search-corpus writes 200 embedded documents with a fail-closed self-report

**VERIFICATION_CHECKLIST (real CLI): GIVEN a fresh private cluster and the fleet up, WHEN `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` runs, THEN the report carries documents=200, passages=N>=200, embeddedPassages=N (zero nulls) and exit 0; with the fleet down the seed exits non-zero naming the remedy — never a partial corpus reported as success.**

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM http://127.0.0.1:4545, Qwen3-Embedding 1024-dim) + the real seed CLI · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "primary": true,
 "tier": "visible",
 "test_tier": "integration",
 "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM :4545) + real seed CLI",
 "negative_control": {
  "would_fail_if": [
   "documents are written without passages (writeDocumentCorpus skipped — empty passages table)",
   "the embedding pass is mocked or falls back to zero vectors (synthetic embeddings)",
   "the fleet preflight is absent so a fleet-down run reports success (fail-open stub)"
  ]
 },
 "evidence": {
  "artifact_type": "stdout",
  "required_capture": true
 },
 "cases": [
  {
   "start_ref": "search_corpus_200",
   "action": {
    "actor": "cli_user",
    "steps": [
     "run `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` against the private cluster with the fleet up"
    ]
   },
   "end_state": {
    "must_observe": [
     "report documents === 200",
     "report passages >= 200 AND embeddedPassages === passages (nullEmbeddingCount 0)",
     "exit code 0 and ok:true",
     "[fleet-down case] exit code === 1 or 2 (the non-zero integer recorded in evidence)",
     "[fleet-down case] stderr contains the literals 'fleet' and '4545'",
     "[success case] documents === 200 AND embeddedPassages === passages === the reported passages integer (>= 200)"
    ],
    "must_not_observe": [
     "documents === 19 (default world leak)",
     "embeddedPassages < passages (partial corpus reported as success)",
     "ok:false or a stack trace",
     "[fleet-down case] exit code === 0",
     "[success case] 0 passages written (empty-corpus signature)"
    ]
   }
  },
  {
   "start_ref": "search_corpus_200",
   "action": {
    "actor": "cli_user",
    "steps": [
     "run the same command with FLEET_URL pointed at a dead port"
    ]
   },
   "end_state": {
    "must_observe": [
     "error text names the fleet remedy (fleet-start or LiteLLM :4545)",
     "[fleet-down case] exit code === 1 or 2 (the non-zero integer recorded in evidence)",
     "[fleet-down case] stderr contains the literals 'fleet' and '4545'",
     "[success case] documents === 200 AND embeddedPassages === passages === the reported passages integer (>= 200)"
    ],
    "must_not_observe": [
     "exit 0 with a partial corpus",
     "any passage row carrying a zero vector or synthetic embedding",
     "[fleet-down case] exit code === 0",
     "[success case] 0 passages written (empty-corpus signature)"
    ]
   }
  }
 ]
}
```
### AC-2 — corpus constraints enforced by assertions: sentence exactly-once, zero-shared-words neighbor, three paraphrases

**VERIFICATION_CHECKLIST (SQL + unit): the seed fails closed unless the sentence count across all bodies is exactly 1, the neighbor matches none of the five query words, and at least 3 batching-paraphrase documents exist; the same constraints are unit-asserted in seed-e2e.test.ts over the corpus definition.**

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** real Postgres (private cluster) via the seed CLI's own fail-closed assertions · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "primary": false,
 "tier": "visible",
 "test_tier": "integration",
 "verification_service": "real Postgres (private cluster) via the seed CLI assertions + the unit suite over the corpus definition",
 "negative_control": {
  "would_fail_if": [
   "an authored document duplicates the sentence (count 2 — violates the scenario's exactly-once record)",
   "the neighbor shares any of the five query words (the hybrid oracle degenerates to lexical-only)",
   "fewer than 3 paraphrases exist so the verbatim-outranking oracle is unprovable",
   "the constraint check is a mocked/static constant instead of the live SQL count"
  ]
 },
 "evidence": {
  "artifact_type": "db_query",
  "required_capture": true
 },
 "cases": [
  {
   "start_ref": "search_corpus_200",
   "action": {
    "actor": "cli_user",
    "steps": [
     "SELECT count(*) FROM documents WHERE content LIKE '%Batch size above 32 stops improving throughput on the smaller node%'",
     "count 'Serving economics of small models' rows matching any of {cost, per, token, across, providers} in title or body",
     "count batching-paraphrase documents per the corpus definition"
    ]
   },
   "end_state": {
    "must_observe": [
     "sentence count === 1 (and it is document 18's row)",
     "neighbor shared-words count === 0",
     "paraphrase document count >= 3",
     "the single sentence-bearing row's id === document 18's seeded id (recorded literal in evidence)"
    ],
    "must_not_observe": [
     "sentence count === 2 or 0",
     "neighbor matching any of the five words",
     "paraphrase count < 3",
     "0 matching documents for the sentence (empty/start signature)"
    ]
   }
  }
 ]
}
```
### AC-3 — three kinds stored verbatim in documents.category and reachable in a broad top 10

**VERIFICATION_CHECKLIST: authored corpus docs store research | transcript | digest verbatim in documents.category (zero migration, T-LIB-004), and a broad document-scoped query's top 10 contains at least one row of each kind.**

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** real Postgres (private cluster) + the landed document-scoped search (LIB09-001) · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "primary": false,
 "tier": "visible",
 "test_tier": "integration",
 "verification_service": "real Postgres (private cluster) + landed document-scoped search",
 "negative_control": {
  "would_fail_if": [
   "kinds are mangled or namespaced (e.g. 'kind:digest') by a static/mocked mapping instead of stored verbatim",
   "a kind exists only outside a broad query's top ranks so T-LIB-004's top-10 oracle can never see it",
   "categories are inferred at read time from a heuristic instead of the stored documents.category rows"
  ]
 },
 "evidence": {
  "artifact_type": "db_query",
  "required_capture": true
 },
 "cases": [
  {
   "start_ref": "search_corpus_200",
   "action": {
    "actor": "cli_user",
    "steps": [
     "SELECT DISTINCT category FROM documents",
     "run a broad document-scoped search (e.g. the fragment query) with limit 10 and read each row's category"
    ]
   },
   "end_state": {
    "must_observe": [
     "DISTINCT category includes the literals 'research', 'transcript', and 'digest'",
     "the broad query's top 10 contains at least 1 row of each of the three kinds"
    ],
    "must_not_observe": [
     "any namespaced or mangled kind value (e.g. 'kind:digest')",
     "a kind absent from the broad query's top 10",
     "0 rows for the broad query",
     "0 distinct categories (empty/start signature)"
    ]
   }
  }
 ]
}
```
### AC-4 — default-mode fingerprint byte-identity

**VERIFICATION_CHECKLIST: the default `seed:e2e --reset --json` run (no --search-corpus) reports documents=19, document_assets=6, and a seed_fingerprint string identical to the pre-change value, with E2E_SEED_VERSION untouched for the default path — the standing sprint-07/08 gates stay verbatim-green.**

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** real Postgres (private cluster) + the real seed CLI · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "primary": false,
 "tier": "visible",
 "test_tier": "integration",
 "verification_service": "real Postgres (private cluster) + real seed CLI",
 "negative_control": {
  "would_fail_if": [
   "the default path's fingerprint input changed (documents count, categories, or asset hashes drift — the fingerprint string differs)",
   "E2E_SEED_VERSION was bumped for the default path",
   "corpus-mode state leaks into the default report (documents 19 -> 200)",
   "the comparison is against a mocked/static fingerprint instead of the recorded pre-change run"
  ]
 },
 "evidence": {
  "artifact_type": "stdout",
  "required_capture": true
 },
 "cases": [
  {
   "start_ref": "default_seed_19_6",
   "action": {
    "actor": "cli_user",
    "steps": [
     "run `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` (no --search-corpus) on the private cluster and diff the report against the recorded pre-change report"
    ]
   },
   "end_state": {
    "must_observe": [
     "report documents === 19",
     "report document_assets === 6",
     "seed_fingerprint equals the pre-change run's seed_fingerprint byte-for-byte — both are the identical 64-char sha256 string (diff output empty; both reports print documents 19, document_assets 6)",
     "report documents === 19 AND document_assets === 6 (both integers)"
    ],
    "must_not_observe": [
     "documents === 200 on the default path",
     "any fingerprint-string difference",
     "E2E_SEED_VERSION changed for the default path",
     "documents === 0 (empty-world leak)"
    ]
   }
  }
 ]
}
```
### AC-5 — determinism: fresh-database re-run yields identical ids, counts, embeddings

**VERIFICATION_CHECKLIST: re-running --search-corpus on a freshly reset database yields identical document ids (set difference 0),ids, identical passage counts, and byte-identical embeddings for sampled passage ids under the pinned local model.**

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** real Postgres (private cluster) + real local inference fleet (LiteLLM :4545) + the real seed CLI run twice · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "primary": false,
 "tier": "visible",
 "test_tier": "integration",
 "verification_service": "real Postgres (private cluster) + real local inference fleet (LiteLLM :4545)",
 "negative_control": {
  "would_fail_if": [
   "ids derive from wall-clock time or randomUUID instead of deterministic uuidv7 (id set difference > 0)",
   "corpus content embeds non-deterministically via an unpinned or mocked model (digest drift)",
   "the second run accumulates rows instead of replacing (documents doubles)",
   "the determinism check compares a cached/static snapshot instead of two live runs"
  ]
 },
 "evidence": {
  "artifact_type": "db_query",
  "required_capture": true
 },
 "cases": [
  {
   "start_ref": "search_corpus_200",
   "action": {
    "actor": "cli_user",
    "steps": [
     "reset the private database and re-run --search-corpus",
     "compare the sorted document id lists and passages counts between the two runs",
     "compare the embedding bytes of 3 sampled passage ids across runs"
    ]
   },
   "end_state": {
    "must_observe": [
     "document id set difference between runs === 0",
     "passages === the same integer in both runs' --json reports (both print the identical passages N >= 200)",
     "the 3 sampled passage ids' embedding hex digests (sha256 of the vector bytes) are equal across runs (digest diff empty)"
    ],
    "must_not_observe": [
     "documents === 400 (accumulation)",
     "any id present in one run but not the other",
     "embedding drift on sampled passages",
     "0 passages reported in either run (empty/start signature)"
    ]
   }
  }
 ]
}
```
### AC-6 — rank oracles through the landed document-scoped search

**VERIFICATION_CHECKLIST (rank oracles, driven through LIB09-001's pinned rrfHybridSearchDocuments export on the seeded private cluster): 'cost per token across providers' returns document 18 ('Edge Inference Cost Curves') in the top 5 with the zero-shared-words neighbor present at a strictly lower rank; the exact eleven-word sentence returns document 18 at rank 1. If an oracle fails, iterate CORPUS CONTENT (never scores, never client re-ranking) and record the iteration in .tmp/lib09-002/rank-oracle-iterations.json. LIB09-005's browser specs replay these oracles end-to-end at gate time; this checklist is the corpus's own lever.**

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** real Postgres (private cluster) + real local inference fleet (LiteLLM :4545) + the landed document-scoped search · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "primary": false,
 "tier": "visible",
 "test_tier": "integration",
 "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM :4545) + landed document-scoped search",
 "negative_control": {
  "would_fail_if": [
   "the corpus lacks lexical density around the fragment so document 18 misses the top 5 (corpus-content bug, not a scoring knob)",
   "the sentence-bearing body was duplicated or diluted so rank 1 flips to a paraphrase",
   "the neighbor shares query words so the hybrid proof degenerates to lexical-only",
   "the oracle is checked against a mocked/static ranking instead of the live document-scoped search over real fleet embeddings"
  ]
 },
 "evidence": {
  "artifact_type": "file_artifact",
  "required_capture": true
 },
 "cases": [
  {
   "start_ref": "search_corpus_200",
   "action": {
    "actor": "api_client",
    "steps": [
     "document-scoped search for 'cost per token across providers' with limit 10"
    ]
   },
   "end_state": {
    "must_observe": [
     "'Edge Inference Cost Curves' (document 18) rank <= 5",
     "'Serving economics of small models' present at a strictly lower rank than document 18"
    ],
    "must_not_observe": [
     "document 18 outside the top 5",
     "the neighbor ranked above the lexical target",
     "0 results",
     "an empty fragment result list (both oracle queries must return rows)"
    ]
   }
  },
  {
   "start_ref": "search_corpus_200",
   "action": {
    "actor": "api_client",
    "steps": [
     "document-scoped search for the exact eleven-word sentence with limit 10"
    ]
   },
   "end_state": {
    "must_observe": [
     "document 18 at rank 1",
     "rank-1 row content contains 'Batch size above 32'"
    ],
    "must_not_observe": [
     "rank 1 held by any other document",
     "totalResults === 0 for a verbatim-present sentence",
     "an empty fragment result list (both oracle queries must return rows)"
    ]
   }
  }
 ]
}
```

## TEST CRITERIA

| ID | Criterion | Maps to |
|----|-----------|---------|
| TC-1 | The seed CLI self-report shows documents=200 with embeddedPassages === passages, and a fleet-down run exits non-zero naming the remedy. | AC-1 |
| TC-2 | Sentence-exactly-once (=== 1), zero-shared-words neighbor (=== 0), and paraphrase count >= 3 hold on the real corpus and are unit-mirrored. | AC-2 |
| TC-3 | research/transcript/digest stored verbatim in documents.category and each kind present in a broad top 10. | AC-3 |
| TC-4 | Default run reports documents=19 / document_assets=6 with the pre-change seed_fingerprint byte-identical. | AC-4 |
| TC-5 | Fresh-database re-run yields id set difference 0, identical counts, byte-identical sampled embeddings. | AC-5 |

## READING LIST (canonical pattern first)

- `packages/platform/src/db/seed-e2e.ts` :1240-1310, 1735-1780 — PRIMARY PATTERN — the noDocuments-gated document loop, measured report counts, and the fingerprint assembly the --search-corpus mode must sit beside without touching the default path
- `packages/platform/src/cli/holo.ts` :1301-1307 — the --no-documents lever parsing (PLAT08-001 precedent) — add --search-corpus in the same style; --json already exists (:936)
- `packages/platform/src/etl/corpus-write.ts` :64-241 — writeDocumentCorpus contract: deterministic uuidv7 ids, content-hash upsert, passages inserted with NULL embeddings for the embed-run pass to fill
- `packages/platform/src/inference/embed-run.ts` :1-80 (via holo.ts:6233-6290) — the real fleet embed-run/embedVerify pass the seed must invoke; refuse success while any passage embedding is NULL
- `packages/platform/src/cli/__tests__/seed-e2e.test.ts` :886-905 — the sentence-anchor test (:891) and the category-count-17 pin (:903) the corpus must not break; extend with the corpus-constraint assertions

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/platform/src/db/seed-e2e.ts (MODIFY)`
- `packages/platform/src/db/fixtures/search-corpus.ts (NEW)`
- `packages/platform/src/cli/holo.ts (MODIFY)`
- `packages/platform/src/cli/__tests__/seed-e2e.test.ts (MODIFY)`
- `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts (MODIFY)`

**WRITE-PROHIBITED:**

- `packages/web/**`
- `packages/mcp/**`
- `packages/platform/src/search/**`
- `packages/platform/src/tools/**`
- `packages/platform/src/mcp/**`
- `packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md`

**SUPERSEDES:** packages/platform/src/cli/__tests__/seed-e2e.test.ts

## CODE PATTERN (from boundary contracts)

**Boundary contracts:**

- Default `seed:e2e --reset` output is BYTE-IDENTICAL (same rows, same fingerprint) — the standing sprint-07/08 gates assert 19 rows and must stay verbatim-green
- Determinism: re-running --search-corpus on a fresh database yields identical ids, counts, and (pinned local model) embeddings
- Kind vocabulary: authored corpus docs store research | transcript | digest in documents.category — zero migration, Postgres-verbatim for T-LIB-004
- Private-cluster discipline (shared-nonprod seed-collision memory): corpus-mode verification runs on a private postgresql@18 + pgvector cluster whose database satisfies the runtime name guard, never the shared 5432 cluster
- Fleet down => seed fails closed naming the fleet; no zero-vector or synthetic fallback ever

**Pattern:** A mode lever beside PLAT08-001's --no-documents: parse --search-corpus in holo.ts, gate the corpus write in seed-e2e.ts, measure report counts from the database, keep the default path's fingerprint input untouched; corpus docs flow through the SAME writeDocumentCorpus + embed-run pipeline production uses.

**Pattern source:** `packages/platform/src/cli/holo.ts:1301-1307 (mode-lever parsing); packages/platform/src/db/seed-e2e.ts:1240-1246 (mode-gated document loop); packages/platform/src/etl/corpus-write.ts:64-77 (deterministic id derivation)`

**Anti-pattern:** View-injection seeding (INSERTing passages directly, bypassing writeDocumentCorpus); fabricating or zero-vector embeddings to dodge the fleet; bumping E2E_SEED_VERSION for the default path; duplicating the sentence into an authored doc; tuning scores or thresholds instead of corpus content when a rank oracle fails.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify — every behavioral AC fails today (the page ignores `q`; the search world does not exist).
2. GREEN: implement within WRITE-ALLOWED only; iterate until each AC's scenario must_observe holds against REAL services.
3. REFACTOR: keep boundaries; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- `pnpm --filter @holocron/platform exec vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts`
- `DATABASE_URL="$LIB09_PRIVATE_DB" FLEET_URL=http://127.0.0.1:4545 bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json`
- `DATABASE_URL="$LIB09_PRIVATE_DB" FLEET_URL=http://127.0.0.1:4545 bun packages/platform/src/cli/holo.ts seed:e2e --reset --json`
- `DATABASE_URL="$LIB09_PRIVATE_DB" FLEET_URL=http://127.0.0.1:4545 bun -e "const {createSql}=await import('./packages/platform/src/db/client.ts');const {rrfHybridSearchDocuments}=await import('./packages/platform/src/search/rrf.ts');const sql=createSql(process.env.DATABASE_URL);const a=await rrfHybrid`
- `pnpm tsc --noEmit`
- **Fragment query puts document 18 top-5 with the neighbor below; exact sentence puts it at rank 1.**: `DATABASE_URL="$LIB09_PRIVATE_DB" FLEET_URL=http://127.0.0.1:4545 bun -e "const {createSql}=await import('./packages/platform/src/db/client.ts');const {rrfHybridSearchDocuments}=await import('./packages/platform/src/search/rrf.ts');const sql=createSql(process.env.DATABASE_URL);const a=await rrfHybrid` — 

## AGENT ASSIGNMENT

- planner: mastra-planner · implementer: mastra-implementer · reviewer: mastra-reviewer
- rationale: Seed fixture authoring, the writeDocumentCorpus/embed-run pipeline, the holo.ts CLI lever, and the harness seed-gate are all device-platform territory; PLAT08-001's --no-documents is the direct precedent for a mode lever.

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe literals observed; must_not_observe absent.
- Boundary contracts upheld (order preserved verbatim; classified failures; no Worker-side filtering).
- Scope: `git diff --name-only` ⊆ write_allowed.

## DEPENDENCIES

- depends_on: LIB09-001 · blocks: LIB09-003, LIB09-005

## NOTES

- human_test_hook: the archive grows to 200 searchable documents and a fragment query ranks the cost-curves document
- 

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB09-002",
 "tdd_mode": "skipped",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": false,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "search_corpus_200": {
   "description": "The corpus definition with its constraints — 200 documents total on the private cluster, produced by the real seed CLI in --search-corpus mode",
   "seed_method": "cli",
   "records": [
    "200 documents: the standing 19 e2e fixtures byte-intact + 181 authored deterministic docs defined in packages/platform/src/db/fixtures/search-corpus.ts",
    "the eleven-word sentence 'Batch size above 32 stops improving throughput on the smaller node' appears in exactly 1 body across all 200 (document 18's committed fixture — no authored copy)",
    "'Serving economics of small models' shares none of {cost, per, token, across, providers} in title or body",
    "at least 3 batching-paraphrase documents without that wording",
    "categories research, transcript, digest each present, stored verbatim in documents.category, each reachable in a broad query's top 10",
    "every document chunked into passages via writeDocumentCorpus and embedded through the real fleet embed-run (1024-dim, nullEmbeddingCount 0)"
   ]
  },
  "default_seed_19_6": {
   "description": "The byte-pinned default world the standing sprint-07/08 gates assert",
   "seed_method": "cli",
   "records": [
    "default `seed:e2e --reset --json` reports documents=19, document_assets=6",
    "seed_fingerprint identical to the pre-change value; E2E_SEED_VERSION untouched for the default path"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "maps_to_ac": null,
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_tier": "integration",
   "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM http://127.0.0.1:4545, Qwen3-Embedding 1024-dim) + the real seed CLI",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "description": "GIVEN a fresh private cluster and the fleet up WHEN the real seed CLI runs with --reset --search-corpus --json THEN the report shows documents=200, passages>=200, embeddedPassages===passages, exit 0; fleet-down exits non-zero naming the remedy",
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM :4545) + real seed CLI",
    "negative_control": {
     "would_fail_if": [
      "documents are written without passages (writeDocumentCorpus skipped — empty passages table)",
      "the embedding pass is mocked or falls back to zero vectors (synthetic embeddings)",
      "the fleet preflight is absent so a fleet-down run reports success (fail-open stub)"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "search_corpus_200",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json` against the private cluster with the fleet up"
       ]
      },
      "end_state": {
       "must_observe": [
        "report documents === 200",
        "report passages >= 200 AND embeddedPassages === passages (nullEmbeddingCount 0)",
        "exit code 0 and ok:true",
        "[fleet-down case] exit code === 1 or 2 (the non-zero integer recorded in evidence)",
        "[fleet-down case] stderr contains the literals 'fleet' and '4545'",
        "[success case] documents === 200 AND embeddedPassages === passages === the reported passages integer (>= 200)"
       ],
       "must_not_observe": [
        "documents === 19 (default world leak)",
        "embeddedPassages < passages (partial corpus reported as success)",
        "ok:false or a stack trace",
        "[fleet-down case] exit code === 0",
        "[success case] 0 passages written (empty-corpus signature)"
       ]
      }
     },
     {
      "start_ref": "search_corpus_200",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the same command with FLEET_URL pointed at a dead port"
       ]
      },
      "end_state": {
       "must_observe": [
        "error text names the fleet remedy (fleet-start or LiteLLM :4545)",
        "[fleet-down case] exit code === 1 or 2 (the non-zero integer recorded in evidence)",
        "[fleet-down case] stderr contains the literals 'fleet' and '4545'",
        "[success case] documents === 200 AND embeddedPassages === passages === the reported passages integer (>= 200)"
       ],
       "must_not_observe": [
        "exit 0 with a partial corpus",
        "any passage row carrying a zero vector or synthetic embedding",
        "[fleet-down case] exit code === 0",
        "[success case] 0 passages written (empty-corpus signature)"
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
   "maps_to_ac": null,
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_tier": "integration",
   "verification_service": "real Postgres (private cluster) via the seed CLI's own fail-closed assertions",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "description": "GIVEN the seeded 200-doc corpus WHEN seed-time SQL assertions and mirrored unit assertions run THEN the sentence occurs in exactly 1 body, the neighbor matches 0 of the five words, and paraphrases >= 3",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (private cluster) via the seed CLI assertions + the unit suite over the corpus definition",
    "negative_control": {
     "would_fail_if": [
      "an authored document duplicates the sentence (count 2 — violates the scenario's exactly-once record)",
      "the neighbor shares any of the five query words (the hybrid oracle degenerates to lexical-only)",
      "fewer than 3 paraphrases exist so the verbatim-outranking oracle is unprovable",
      "the constraint check is a mocked/static constant instead of the live SQL count"
     ]
    },
    "evidence": {
     "artifact_type": "db_query",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "search_corpus_200",
      "action": {
       "actor": "cli_user",
       "steps": [
        "SELECT count(*) FROM documents WHERE content LIKE '%Batch size above 32 stops improving throughput on the smaller node%'",
        "count 'Serving economics of small models' rows matching any of {cost, per, token, across, providers} in title or body",
        "count batching-paraphrase documents per the corpus definition"
       ]
      },
      "end_state": {
       "must_observe": [
        "sentence count === 1 (and it is document 18's row)",
        "neighbor shared-words count === 0",
        "paraphrase document count >= 3",
        "the single sentence-bearing row's id === document 18's seeded id (recorded literal in evidence)"
       ],
       "must_not_observe": [
        "sentence count === 2 or 0",
        "neighbor matching any of the five words",
        "paraphrase count < 3",
        "0 matching documents for the sentence (empty/start signature)"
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
   "maps_to_ac": null,
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_tier": "integration",
   "verification_service": "real Postgres (private cluster) + the landed document-scoped search (LIB09-001)",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "description": "GIVEN the seeded corpus WHEN categories are read from Postgres and a broad document-scoped query runs THEN DISTINCT category includes research/transcript/digest verbatim and the top 10 contains at least one of each",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (private cluster) + landed document-scoped search",
    "negative_control": {
     "would_fail_if": [
      "kinds are mangled or namespaced (e.g. 'kind:digest') by a static/mocked mapping instead of stored verbatim",
      "a kind exists only outside a broad query's top ranks so T-LIB-004's top-10 oracle can never see it",
      "categories are inferred at read time from a heuristic instead of the stored documents.category rows"
     ]
    },
    "evidence": {
     "artifact_type": "db_query",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "search_corpus_200",
      "action": {
       "actor": "cli_user",
       "steps": [
        "SELECT DISTINCT category FROM documents",
        "run a broad document-scoped search (e.g. the fragment query) with limit 10 and read each row's category"
       ]
      },
      "end_state": {
       "must_observe": [
        "DISTINCT category includes the literals 'research', 'transcript', and 'digest'",
        "the broad query's top 10 contains at least 1 row of each of the three kinds"
       ],
       "must_not_observe": [
        "any namespaced or mangled kind value (e.g. 'kind:digest')",
        "a kind absent from the broad query's top 10",
        "0 rows for the broad query",
        "0 distinct categories (empty/start signature)"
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
   "maps_to_ac": null,
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_tier": "integration",
   "verification_service": "real Postgres (private cluster) + the real seed CLI",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "description": "GIVEN the landed change WHEN the default seed runs without --search-corpus THEN documents=19, document_assets=6, and seed_fingerprint is byte-identical to pre-change",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (private cluster) + real seed CLI",
    "negative_control": {
     "would_fail_if": [
      "the default path's fingerprint input changed (documents count, categories, or asset hashes drift — the fingerprint string differs)",
      "E2E_SEED_VERSION was bumped for the default path",
      "corpus-mode state leaks into the default report (documents 19 -> 200)",
      "the comparison is against a mocked/static fingerprint instead of the recorded pre-change run"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "default_seed_19_6",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` (no --search-corpus) on the private cluster and diff the report against the recorded pre-change report"
       ]
      },
      "end_state": {
       "must_observe": [
        "report documents === 19",
        "report document_assets === 6",
        "seed_fingerprint equals the pre-change run's seed_fingerprint byte-for-byte — both are the identical 64-char sha256 string (diff output empty; both reports print documents 19, document_assets 6)",
        "report documents === 19 AND document_assets === 6 (both integers)"
       ],
       "must_not_observe": [
        "documents === 200 on the default path",
        "any fingerprint-string difference",
        "E2E_SEED_VERSION changed for the default path",
        "documents === 0 (empty-world leak)"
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
   "maps_to_ac": null,
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_tier": "integration",
   "verification_service": "real Postgres (private cluster) + real local inference fleet (LiteLLM :4545) + the real seed CLI run twice",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "description": "GIVEN a freshly reset database WHEN --search-corpus re-runs THEN document id set difference === 0, counts identical, sampled embeddings byte-identical",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (private cluster) + real local inference fleet (LiteLLM :4545)",
    "negative_control": {
     "would_fail_if": [
      "ids derive from wall-clock time or randomUUID instead of deterministic uuidv7 (id set difference > 0)",
      "corpus content embeds non-deterministically via an unpinned or mocked model (digest drift)",
      "the second run accumulates rows instead of replacing (documents doubles)",
      "the determinism check compares a cached/static snapshot instead of two live runs"
     ]
    },
    "evidence": {
     "artifact_type": "db_query",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "search_corpus_200",
      "action": {
       "actor": "cli_user",
       "steps": [
        "reset the private database and re-run --search-corpus",
        "compare the sorted document id lists and passages counts between the two runs",
        "compare the embedding bytes of 3 sampled passage ids across runs"
       ]
      },
      "end_state": {
       "must_observe": [
        "document id set difference between runs === 0",
        "passages === the same integer in both runs' --json reports (both print the identical passages N >= 200)",
        "the 3 sampled passage ids' embedding hex digests (sha256 of the vector bytes) are equal across runs (digest diff empty)"
       ],
       "must_not_observe": [
        "documents === 400 (accumulation)",
        "any id present in one run but not the other",
        "embedding drift on sampled passages",
        "0 passages reported in either run (empty/start signature)"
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
   "maps_to_ac": null,
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_tier": "integration",
   "verification_service": "real Postgres (private cluster) + real local inference fleet (LiteLLM :4545) + the landed document-scoped search",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "description": "GIVEN the seeded corpus WHEN the landed document-scoped search (two-arg rrfHybridSearchDocuments(sql, options), per LIB09-001 provides[3]) runs the two gate queries THEN document 18 ranks <= 5 on the fragment (neighbor strictly below) and rank 1 on the exact sentence; corpus-content iteration only",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM :4545) + landed document-scoped search",
    "negative_control": {
     "would_fail_if": [
      "the corpus lacks lexical density around the fragment so document 18 misses the top 5 (corpus-content bug, not a scoring knob)",
      "the sentence-bearing body was duplicated or diluted so rank 1 flips to a paraphrase",
      "the neighbor shares query words so the hybrid proof degenerates to lexical-only",
      "the oracle is checked against a mocked/static ranking instead of the live document-scoped search over real fleet embeddings"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "search_corpus_200",
      "action": {
       "actor": "api_client",
       "steps": [
        "document-scoped search for 'cost per token across providers' with limit 10"
       ]
      },
      "end_state": {
       "must_observe": [
        "'Edge Inference Cost Curves' (document 18) rank <= 5",
        "'Serving economics of small models' present at a strictly lower rank than document 18"
       ],
       "must_not_observe": [
        "document 18 outside the top 5",
        "the neighbor ranked above the lexical target",
        "0 results",
        "an empty fragment result list (both oracle queries must return rows)"
       ]
      }
     },
     {
      "start_ref": "search_corpus_200",
      "action": {
       "actor": "api_client",
       "steps": [
        "document-scoped search for the exact eleven-word sentence with limit 10"
       ]
      },
      "end_state": {
       "must_observe": [
        "document 18 at rank 1",
        "rank-1 row content contains 'Batch size above 32'"
       ],
       "must_not_observe": [
        "rank 1 held by any other document",
        "totalResults === 0 for a verbatim-present sentence",
        "an empty fragment result list (both oracle queries must return rows)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The seed CLI self-report shows documents=200 with embeddedPassages === passages, and a fleet-down run exits non-zero naming the remedy.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-1"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "Sentence-exactly-once (=== 1), zero-shared-words neighbor (=== 0), and paraphrase count >= 3 hold on the real corpus and are unit-mirrored.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-2"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "research/transcript/digest stored verbatim in documents.category and each kind present in a broad top 10.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-3"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "Default run reports documents=19 / document_assets=6 with the pre-change seed_fingerprint byte-identical.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-4"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "Fresh-database re-run yields id set difference 0, identical counts, byte-identical sampled embeddings.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-5"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LIB09-002",
  "commit_sha": "b0fa754ccceab258d0ff29b45b916ff188b24357",
  "done": "Landed in worktree LIB09-002, merged to main as a9073ac98: new authored corpus packages/platform/src/db/fixtures/search-corpus.ts (181 docs n=20..200 with neighbor n=20, six paraphrases n=21-26, ten filler families, module-load count/contiguity assertions); packages/platform/src/db/seed-e2e.ts grew a searchCorpus mode (fleet preflight via resolveModel('embed') naming fleet-start/LiteLLM 127.0.0.1:4545 on failure, passages/sources truncate, 200-doc writeDocumentCorpus at deterministic epochs off SEARCH_CORPUS_EPOCH_MS, embedRun+embedVerify, live SQL constraints, SeedE2eResult gains passages/embeddedPassages/nullEmbeddingCount) plus CLI --search-corpus threading and JSON report fields in packages/platform/src/cli/holo.ts; six definition-constraint unit tests added in packages/platform/src/cli/__tests__/seed-e2e.test.ts; a pre-existing implicit-any at holo.ts:4273 fixed per Boy Scout rule; evidence under .tmp/LIB09-002/cycle-1/{red,green}/ and .tmp/lib09-002/rank-oracle-iterations.json.",
  "deviations": [
    "Private verification database named holocron_test_s09_lib09_002, not the suggested s09_lib09_002, because assertSeedTargetAllowed only accepts holocron_nonprod or holocron_test* names.",
    "Two corpus-content iterations were required to pass AC-6 rank oracles (an economics paragraph, then a vendor-ladder comparison paragraph in the neighbor doc 20); content only was changed, never scores or thresholds, per the task's iteration protocol.",
    "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts and the harness E2E_SEED_MODE threading were left untouched because they are LIB09-005's WRITE-ALLOWED scope; this task only delivers the seed mode the harness consumes."
  ],
  "concerns": [
    "One missing-field typecheck error at seed-e2e.ts:1043 escaped my final typecheck pass and was repaired post-commit by a driver before landing; I have not independently re-verified that repair.",
    "AC-6 neighbor ranking sits at fragment rank 8 with a narrow margin over rank 10-11 competitors; any future corpus or model change can plausibly push it out, so oracle fragility is real (recorded in .tmp/lib09-002/rank-oracle-iterations.json).",
    "The fleet preflight runs a real embed-model health probe on every corpus seed, so seed startup latency depends on fleet responsiveness; a transient fleet hiccup fail-closes the seed by design."
  ],
  "findings": [
    "RRF vector-leg margins inside the top 20 are very tight (neighbor sim 0.4838 vs 0.4886 at rank 14 pre-iteration-2), so neighbor retrieval needs deliberately similar phrasing, not just topical overlap.",
    "The zero-shared-words constraint must be enforced at substring level, not word level \u2014 innocuous words like 'performance' or 'paper' contain banned substrings (per/token) and silently break the oracle's discriminative power.",
    "resolveModel('embed') doubles as a usable fleet preflight since it live-probes health; no separate fleet ping mechanism was needed.",
    "pnpm lint OOMs at repo scale ('Linter process terminated abnormally'); ./node_modules/.bin/biome check on explicit file lists is the working fallback."
  ],
  "scope_impact": [
    {
      "target": "LIB09-005",
      "found": "seedE2eDatabase now returns passages/embeddedPassages/nullEmbeddingCount in SeedE2eResult and accepts a searchCorpus option; CLI --search-corpus exists",
      "change": "The harness E2E_SEED_MODE=search should invoke holo.ts seed:e2e --search-corpus and can assert on the new JSON report fields (documents=200, passages=220, embeddedPassages=220, nullEmbeddingCount=0); hybrid-fragment.spec.ts remains yours to write against the world this task seeded"
    }
  ],
  "feedback": [
    "The task file's AC list is strong but should state explicitly that the private test DB must be named holocron_test* (the allowlist constraint), which cost a create/drop cycle to discover.",
    "AC-6's rank-oracle iteration loop is a good guardrail; consider pre-declaring a margin (e.g. neighbor must be rank &lt;=8, not just &lt;=10) so corpus edits don't land on knife-edge passes."
  ]
}
```
