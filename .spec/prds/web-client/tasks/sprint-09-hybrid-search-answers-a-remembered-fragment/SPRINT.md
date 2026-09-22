---
sequence: 9
timeline: Phase 2
status: accepted
planned_from_roadmap_sha: 35e34ac7c2d0d4634f9b9950d7400256dedd31d5157227f74c579f888611d5aa
planned_from_source_sha: f8a37ffc05b3fcef22d6573356fccc421a96c17f
planned_at: 2026-09-16T07:22:55Z
---

# Sprint 09: Hybrid search answers a remembered fragment

**Status:** ✅ Accepted (2026-09-17 — gate verified 10/10)

**Proposed by:** `trpc-planner` (CAP-BFF-04 owner; canonical artifact/spec shapes) · `nextjs-planner` (vertical structure + /library wiring) · `mastra-planner` (device contracts, category ruling, private-cluster discipline) · `mcp-planner` (consolidation base; MCP seam corrections) — promoted from provisional by `/kb-sprint-tasks-plan` (all four lenses DELIVERED; 4 raw proposals / 5 tasks each merged to 5 / 34 pts after 3 fusion rounds; proposals + rulings at `.tmp/kb-sprint-tasks-plan/sprint-09-…/proposals/`), authored against the codebase as it is now.

## Human Testing Gate

**Gate:** An operator typing an eleven-word sentence copied verbatim out of seeded document 7 sees that document as the first result row in the Library.
**Entrypoint:** The operator web app at `/library`, typing into the search input, signed in with the device awake.
**Before (re-validated at promotion, observed 2026-09-16, all four lenses concur):** Verified 2026-09-16. BFF: packages/web/server/device/mcp.ts exports only fetchDocumentList (one per-request StreamableHTTPClientTransport, real initialize + list_documents tools/call, close-in-finally, classifyDeviceFailure at :72-104, timeout living in the custom fetch wrapper because the SDK overwrites requestInit.signal) and packages/web/server/trpc/routers/documents.ts:19-33 registers only `list` — no documents.search, no fetchDocumentSearch. Device MCP surface: hybrid_search registered at packages/platform/src/tools/registry.ts:176-181 with human-gate aliases `search` AND `search_knowledge_base` both resolving to it (registry.ts:57,61); its input schema is {query: z.string().min(1) — NO max cap — limit optional} (packages/platform/src/tools/schemas/search.ts:18-21) and SearchResultItemSchema carries only {_id, title?, score?, content?} (packages/platform/src/tools/schemas/common.ts:42-47); the executor handler strips rrf's richer row to exactly those four fields and hardcodes searchMethod:'hybrid' (packages/platform/src/mcp/executor.ts:1451-1465) — a value the production tool audit pins under strictOutputParse (packages/platform/tests/integration/mcp-production-tool-audit.test.ts:643,651), which fails any executor field not declared in the schema. The real RRF fusion (packages/platform/src/search/rrf.ts:75-201) searches ONLY passages, aggregates source-first (PARTITION BY COALESCE(source_id, document_id, passage_id), rrf.ts:159-166) with _id preferring the SOURCE id (rrf.ts:170), already produces document_id/passage_id/rrf_score (rrf.ts:183-194) that the executor drops, and embeds the query through the fleet at query time (rrf.ts:90; RoleUnavailableError fail-closed, packages/platform/src/inference/embed.ts:85,117). Other live consumers verified: the packages/mcp stdio server sends {query, limit, category} with category silently STRIPPED by the device schema today (packages/mcp/src/tools/hybrid-search.ts:6-21); the fulcrum dev-revenue mission and cutover soak-fence probe call {query, limit} (packages/platform/src/fulcrum/missions/dev-revenue.ts:67, packages/platform/src/cutover/soak-fence.ts:2261-2271); the mobile app does NOT call hybrid_search at all (client-side Zero search, packages/mobile/app/articles.tsx:104). Seed: 19 documents, zero passages, zero embeddings (packages/platform/src/db/seed-e2e.ts runs no writeDocumentCorpus; --no-documents at packages/platform/src/cli/holo.ts:1305-1307 is the mode precedent) and E2E_DOCUMENT_CATEGORIES (seed-e2e.ts:107-125) contains no 'transcript' or 'digest'. The gate sentence's eleven-word sentence is committed exactly once in document 18's body fixture (packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md, anchored by packages/platform/src/cli/__tests__/seed-e2e.test.ts:891) — document 18 is 'Edge Inference Cost Curves', category research; document 7 is the share-e2e-legacy three-figures fixture (seed-e2e.ts:838-845), so the gate sentence's 'document 7' is a nomenclature drift recorded in promotion_notes. Harness threads E2E_SEED_MODE full|empty only (scripts/lib/e2e-web/harness.mjs:273) and gates the seed report against expectedSeed (harness.mjs:815). UI: /library ignores q (packages/web/app/(app)/library/page.tsx declares no searchParams) and LibraryData hardcodes kind 'research' behind a ponytail note (packages/web/components/library/LibraryData.tsx). The direct-call helper both parity proofs lean on lives at packages/web/scripts/lib/platform-mcp-call.mjs — NOT scripts/lib/platform-mcp-call.mjs, which does not exist. The origin request log records only article|asset kinds (packages/platform/src/http/origin-request-log.ts:72), so it can never corroborate /mcp call counts. Typing the gate sentence today changes the URL and nothing else.
**Demonstrates:** UC-LIB-01

## Human Test Deliverable

**Test Steps:** *(10 — each runnable by a stranger verbatim)*

<!-- TESTING-GATE-START -->
- [ ] 1. Run `fleet-start`, then run `curl -fsS http://127.0.0.1:4545/v1/models` and read the output. Expected: exit code 0 and a JSON body listing at least one model whose id contains `embed`.   `exercises: LIB09-001, LIB09-002`
- [ ] 2. In terminal 1, at /Users/justinrich/Projects/holocron, run `E2E_SEED_MODE=search pnpm e2e:web --no-playwright --hold` and wait for the boot gates. Expected: the log prints a line containing `seed gate passed` followed by `documents=200 document_assets=6`, then the held-stack ready line naming http://127.0.0.1:8788.   `exercises: LIB09-002, LIB09-005`
- [ ] 3. In terminal 2, run `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"` and read Playwright's summary line. Expected: exit code 0 and the summary line reads `1 passed`.   `exercises: LIB09-001, LIB09-002, LIB09-003, LIB09-004, LIB09-005`
- [ ] 4. Run `grep -c '"queries": 5, "mismatches": 0' /Users/justinrich/Projects/holocron/.tmp/sprint-09-hybrid-search-answers-a-remembered-fragment/e2e-evidence/UC-LIB-01-a-half-remembered-fragment-finds-the-document.json` and read the count. Expected: `1`.   `exercises: LIB09-003, LIB09-005`
- [ ] 5. Run `grep -c '"target_in_top_5": true' /Users/justinrich/Projects/holocron/.tmp/sprint-09-hybrid-search-answers-a-remembered-fragment/e2e-evidence/UC-LIB-01-a-half-remembered-fragment-finds-the-document.json` and read the count. Expected: `1`.   `exercises: LIB09-004, LIB09-005`
- [ ] 6. Run `grep -c '"kind_mismatch_count": 0' /Users/justinrich/Projects/holocron/.tmp/sprint-09-hybrid-search-answers-a-remembered-fragment/e2e-evidence/UC-LIB-01-a-half-remembered-fragment-finds-the-document.json` and read the count. Expected: `1`.   `exercises: LIB09-002, LIB09-004`
- [ ] 7. In terminal 2, run `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/exact-phrase-rank-one.spec.ts --project=chromium --grep "UC-LIB-01/an-exact-phrase-typed-verbatim-ranks-first"` and read Playwright's summary line. Expected: exit code 0 and the summary line reads `1 passed`.   `exercises: LIB09-001, LIB09-002, LIB09-003, LIB09-004, LIB09-005`
- [ ] 8. Run `grep -c '"rank_of_source": 1' /Users/justinrich/Projects/holocron/.tmp/sprint-09-hybrid-search-answers-a-remembered-fragment/e2e-evidence/UC-LIB-01-an-exact-phrase-typed-verbatim-ranks-first.json` and read the count. Expected: `1`.   `exercises: LIB09-003, LIB09-005`
- [ ] 9. Run `PLATFORM_IT=1 DATABASE_URL="$DATABASE_URL" FLEET_URL=http://127.0.0.1:4545 pnpm --filter @holocron/platform exec vitest run packages/platform/tests/integration/rrf-search-documents.test.ts` and read the vitest summary. Expected: a summary line containing `0 failed`.   `exercises: LIB09-001`
- [ ] 10. Stop the held stack by pressing Ctrl-C in terminal 1, then run `pnpm e2e:web` at /Users/justinrich/Projects/holocron and read the exit code. Expected: exit code 0 — the default full-mode suite over the unchanged 19-document seed still passes.   `exercises: LIB09-002, LIB09-005`
<!-- TESTING-GATE-END -->

## Tasks

| ID | Title | Agent | Points | Wave | Status |
|----|-------|-------|--------|------|--------|
| LIB09-001 | FR-BFF-11 device extension: hybrid_search gains scope:'documents' with Library-row output fields, a 512-char query cap, and zero default-scope behavior change | mastra-implementer | 8 | A | ✅ Completed |
| LIB09-002 | Search-corpus e2e world: seed --search-corpus writes 200 documents with real fleet-embedded passages, and the harness threads E2E_SEED_MODE=search | mastra-implementer | 8 | B | ✅ Completed |
| LIB09-003 | BFF documents.search over the device hybrid_search: per-request MCP client, verbatim order, classified failures, and the T-LIB-018 five-query parity lane | trpc-implementer | 5 | C | ✅ Completed |
| LIB09-004 | Wire /library search: URL-driven q, submit-on-Enter, documents.search rows with real snippet, kind chip, and share pip | nextjs-implementer | 5 | D | ✅ Completed |
| LIB09-005 | Sprint-09 gate lane: the two locked flow specs with the T-LIB-018 parity block, gated collection, surface-policy amendment, and sealed RED proofs | nextjs-implementer | 8 | E | ✅ Completed |

**Waves:** A(1: LIB09-001) → B(1: LIB09-002) → C(1: LIB09-003) → D(1: LIB09-004) → E(1: LIB09-005) — 5 tasks · 34 points · 0 dark

## Source Coverage

`05-uc-lib` (UC-LIB-01) · `10-technical-requirements/03-data-schema` · `10-technical-requirements/04-api-design` · `10-technical-requirements/08-technical-risks` (risk #9 / FR-BFF-11) · `10-technical-requirements/09-capability-chains` (CAP-BFF-04) · `11-e2e-testing-criteria`

## Blocks

- Blocks: Sprint 10 · Dependent on: Sprint 07

## Deferred (declared deviations — never silent)

1. The scenario's bare `seed:e2e --reset` start state becomes `seed:e2e --reset --search-corpus` threaded as `E2E_SEED_MODE=search` — the default 19-doc world is byte-pinned by the standing sprint-07/08 gates; within the search lane the archive is exactly 200 documents as the scenario states.
2. The local inference fleet (LiteLLM 127.0.0.1:4545) is e2e infrastructure co-equal with DATABASE_URL — required at seed AND query time; fail-closed everywhere; never synthetic vectors.
3. The gate sentence's 'seeded document 7' is nomenclature drift — the eleven-word sentence lives exactly once in document 18 ('Edge Inference Cost Curves'); the flow artifact records source_document_id/source_title so the observable is checked, not the number.
4. All search-mode runs use a PRIVATE Postgres cluster, never the shared holocron_nonprod (documented project incident).
5. The packages/mcp stdio consumer's already-sent top-level `category` stays Zod-stripped exactly as today; activation is loud (named error on filters without scope) and belongs to a deliberate future change.
