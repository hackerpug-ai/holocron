# LIB09-004 — Wire /library search: URL-driven q, submit-on-Enter, documents.search rows with real snippet, kind chip, and share pip

> Sprint: [`sprint-09-hybrid-search-answers-a-remembered-fragment`](./SPRINT.md) · Sequence: 9 · Wave: D
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 5 · TYPE: FEATURE · STATUS: Backlog · PRIORITY: P0
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-16) · validate_scenario zero CRITICAL · projection invariant PASS

## BACKGROUND



## CRITICAL CONSTRAINTS (Never tier)

- STRICTLY: q lives only in URL searchParams — never useState for the query; typing updates only the visible input and exactly one submit (Enter or clear) writes the URL, so each accepted search costs exactly one device hybrid_search round trip (submit-on-Enter is fusion-settled — do NOT re-open per-keystroke submission)
- NEVER re-rank, sort, filter, or merge on the client — render order is the wire order; kind is a pure function of row.category; the no-q list path stays byte-unchanged (same LIBRARY_LIST_INPUT prefetch, same facets, same rows)
- MUST read the bundled Next docs (node_modules/next/dist/docs/, resolved from packages/web/ per its AGENTS.md) before writing code — searchParams is an awaited Promise in this Next version
- NEVER render a search failure as a zero-results list — a failed documents.search renders the classified error surface (SHELL08-001 taxonomy), a genuinely empty result set renders the no-matches copy echoing the query; the two must never collapse
- STRICTLY: LibraryRow.tsx and EmptyState.tsx are NOT writable — snippet/kind/share-pip render through the existing organism, and the query echo composes from LibraryScreen (EmptyState accepts children); any gap in those files is a FIX-channel task, never an edit

## SPECIFICATION

**Objective:** Close the browser hop: /library awaits searchParams, reads q, probes device.status first, prefetches documents.search server-side, and renders real rows — body-derived snippet with SearchMatch highlighting, kind chip from row.category, share pip — with submit-on-Enter, a query-echoing empty state, and a classified failure surface.

**Success state:** Against the 200-document search-corpus stack, GET /library?q=<fragment> renders ranked rows server-side in the initial HTML with snippets, kind badges, and share pips; Enter submits and clear empties; a no-match query renders the echoed no-matches copy with zero rows; a search-time failure renders the classified surface; the no-q list path is byte-unchanged; LIB09-005's two locked flow specs pass over this surface.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — q-driven server-side search render: ranked rows with real snippet, kind chip, and share pip in the initial HTML

****

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** the held search stack: real wrangler-local Worker, real Hono origin, real device Postgres with the 200-document search corpus, real local inference fleet embedding the query at request time · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "tier": "visible",
 "test_tier": "integration",
 "verification_service": "real Worker + real origin + real seeded Postgres + real fleet over real HTTP",
 "topology": "single-node",
 "negative_control": {
  "would_fail_if": [
   "the page still ignores q (today's state: the URL changes and nothing else — no rows, no mark, no result count)",
   "the server prefetch uses a bare createCaller so no query key exists and LibraryData renders the list instead of the search",
   "kind stays the hardcoded ponytail constant so no transcript/digest row can ever render its real category",
   "snippets are omitted or fall back to the title so no <mark> highlight exists",
   "the client re-ranks a static list instead of rendering the device's wire order"
  ]
 },
 "evidence": {
  "artifact_type": "stdout",
  "required_capture": true
 },
 "cases": [
  {
   "start_ref": "search_corpus_held_stack",
   "action": {
    "actor": "api_client",
    "steps": [
     "mint the session jar via the real sign-in endpoint",
     "GET /library?q=cost%20per%20token%20across%20providers",
     "grep rows/target/mark/kind/result-count"
    ]
   },
   "end_state": {
    "must_observe": [
     "rows >= 10 [data-testid=\"library-row\"] (grep -c on /tmp/s09-lib-q.html, count recorded in evidence)",
     "'Edge Inference Cost Curves' present (grep -c >= 1)",
     "mark-element count >= 1 (grep -c 'bg-paper-mark' /tmp/s09-lib-q.html, recorded in evidence)",
     "kind-badge count >= 1 (grep -c '>research<' >= 1)",
     "result-count line count >= 1 (grep -Ec '[0-9]+ of [0-9]+ documents' >= 1)"
    ],
    "must_not_observe": [
     "0 library-row elements for a query whose terms appear verbatim in the archive",
     "any row with an empty snippet or a snippet equal to its title",
     "a kindless row or a kind inferred from the title",
     "'No matches' copy for a matching query"
    ]
   }
  }
 ]
}
```
### AC-2 — no-q list path byte-unchanged

****

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** the held search stack (real Worker, real origin, real seeded Postgres); plus the landed page source for the q-guard structure · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "tier": "visible",
 "test_tier": "integration",
 "verification_service": "real Worker render of the untouched list path over the real seeded archive",
 "topology": "single-node",
 "negative_control": {
  "would_fail_if": [
   "the q branch leaks into the default path (a documents.search round trip or result-count markup with no q)",
   "the list prefetch input changes so the hydrated cache key no longer matches LIBRARY_LIST_INPUT",
   "facets or row mapping change on the no-q path (today's deriveFacets/toLibraryDocument behavior)",
   "the search wiring is a static stub — a hardcoded row list renders regardless of q, so the no-q guard and the q-driven render are indistinguishable"
  ]
 },
 "evidence": {
  "artifact_type": "stdout",
  "required_capture": true
 },
 "cases": [
  {
   "start_ref": "search_corpus_held_stack",
   "action": {
    "actor": "api_client",
    "steps": [
     "mint the session jar (operator_session_jar)",
     "GET /library with no q",
     "grep row count, no-matches copy, result-count line; read the landed page's q guard"
    ]
   },
   "end_state": {
    "must_observe": [
     "rows >= 1 [data-testid=\"library-row\"] element (grep -c on /tmp/s09-lib-noq.html >= 1)",
     "grep counts on the q guard: 'searchParams' >= 1 AND 'documents.search' >= 1 in the served page source (the awaited read and the q-guarded prefetch branch)"
    ],
    "must_not_observe": [
     "'No matches' copy on the unfiltered archive (grep count 0)",
     "a result-count line '{shown} of {total} documents' (rendered only while a query is active)"
    ]
   }
  }
 ]
}
```
### AC-3 — zero-results state echoes the typed query

****

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** the held search stack: a real hybrid_search round trip over the real corpus returning genuinely zero results · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "tier": "holdout",
 "test_tier": "integration",
 "verification_service": "real device hybrid_search returning an empty result set for a real no-match query",
 "topology": "single-node",
 "negative_control": {
  "would_fail_if": [
   "an empty result set renders phantom rows or falls back to the most recent documents as though they matched",
   "the previous result set stays on screen under the new query",
   "the no-matches copy is generic with no echo of the query (the operator cannot tell what was searched)",
   "the empty state is faked by a disconnected client — a stubbed query resolves instantly with a cached/static list instead of the real device hybrid_search round trip"
  ]
 },
 "evidence": {
  "artifact_type": "stdout",
  "required_capture": true
 },
 "cases": [
  {
   "start_ref": "search_corpus_held_stack",
   "action": {
    "actor": "api_client",
    "steps": [
     "GET /library?q=quarterly%20amphibian%20logistics",
     "grep the no-matches copy, the echoed query, the row count"
    ]
   },
   "end_state": {
    "must_observe": [
     "the literal 'No matches' present (grep -c /tmp/s09-lib-nomatch.html >= 1)",
     "the echoed query 'quarterly amphibian logistics' present in the rendered copy (grep -c >= 1)",
     "the clear control navigates to /library with no q param and the unfiltered rows return (rows >= 1 after clear, count recorded in evidence; totalCount reflects the 200-document archive)"
    ],
    "must_not_observe": [
     "any [data-testid=\"library-row\"] element (grep count 0)",
     "the most-recent-documents list rendered as though it matched",
     "the asleep/unreachable copy (the device is up — this is a genuine empty)"
    ]
   }
  }
 ]
}
```
### AC-4 — search-time device failure renders the classified surface, never zero results

****

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** the held stack with the real fleet stopped: the real device fails closed fleet-side and the real Worker renders the classified surface · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "tier": "holdout",
 "test_tier": "integration",
 "verification_service": "real fleet-down failure through the real BFF seam — the classified error, never an empty-results 200",
 "topology": "single-node",
 "negative_control": {
  "would_fail_if": [
   "a failed documents.search renders as an empty result list (the zero-results masquerade — the single most consequential confusion in the Library)",
   "the device's ROLE_UNAVAILABLE text crosses the seam unclassified",
   "the failure renders rows from a stale cache side"
  ]
 },
 "evidence": {
  "artifact_type": "stdout",
  "required_capture": true
 },
 "cases": [
  {
   "start_ref": "search_stack_fleet_down",
   "action": {
    "actor": "api_client",
    "steps": [
     "stop the fleet; GET /library?q=cost%20per%20token%20across%20providers",
     "grep the classified copy, the no-matches copy, the row count"
    ]
   },
   "end_state": {
    "must_observe": [
     "the classified calm copy 'your holocron is asleep' present (grep -c >= 1) with its retry control",
     "zero [data-testid=\"library-row\"] elements"
    ],
    "must_not_observe": [
     "'No matches' copy (grep count 0)",
     "an empty-results 200 masquerading as a genuine zero-match",
     "raw ROLE_UNAVAILABLE or any device error string in the HTML"
    ]
   }
  }
 ]
}
```
### AC-5 — submit-on-Enter drives the URL to ranked results (closes with LIB09-005)

****

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** e2e
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** real chromium over the real held Worker, real-form sign-in, real device hybrid_search with real fleet query-time embedding · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "tier": "visible",
 "test_tier": "e2e",
 "verification_service": "real chromium typing into the real input and pressing Enter over the real 200-document search world",
 "topology": "single-node",
 "negative_control": {
  "would_fail_if": [
   "typing fires a search per keystroke (a 10s-budget device round trip per character — the fusion-settled rejection)",
   "Enter does not submit (the URL changes but no query runs — today's state)",
   "the clear button does not submit the empty query back to the list path",
   "the governed testid is missing so the flow spec cannot drive the input at all"
  ]
 },
 "evidence": {
  "artifact_type": "file_artifact",
  "required_capture": true
 },
 "cases": [
  {
   "start_ref": "search_corpus_held_stack",
   "action": {
    "actor": "user",
    "steps": [
     "sign in through the real /sign-in form (data-testid sign-in-form)",
     "focus [data-testid=\"library-search-input\"], type 'cost per token across providers', press Enter",
     "read the rendered ranked rows"
    ]
   },
   "end_state": {
    "must_observe": [
     "the URL carries q=cost%20per%20token%20across%20providers after Enter",
     "'Edge Inference Cost Curves' at rendered rank <= 5 (the flow artifact's target_in_top_5: true)",
     "'Serving economics of small models' present at a strictly lower rank"
    ],
    "must_not_observe": [
     "a device round trip per keystroke",
     "the query stored only in component state with no URL change",
     "an input that hangs or drops the query on submit"
    ]
   }
  }
 ]
}
```

## TEST CRITERIA

| ID | Criterion | Maps to |
|----|-----------|---------|
| TC-1 | The q state lives only in URL searchParams: neither LibraryScreen nor LibrarySearchBar introduces useState for the query. | AC-1 |
| TC-2 | The governed testid is landed exactly once on the search input. | AC-5 |
| TC-3 | The ponytail kind constant is deleted: LibraryData maps kind from the row's category, never a hardcoded literal. | AC-1 |
| TC-4 | Scope compliance: only the four write_allowed files changed. | AC-1 |

## READING LIST (canonical pattern first)

- packages/web/app/(app)/library/page.tsx:27-93 [PRIMARY PATTERN — probe-first server caller: probe, prefetch, HydrationBoundary, honest failure renders; the q branch extends this exact structure]
- packages/web/components/library/LibraryData.tsx:81-99 [the client island's useSuspenseQuery selection — the q-derived queryOptions and row mapping branch from here]
- packages/web/components/screens/LibraryScreen.tsx:53-80 [URL-searchParams discipline; handleQueryChange becomes the submit handler; empty branches at 127-132]
- packages/web/components/molecules/LibrarySearchBar.tsx:37-60 [the controlled input + clear button to wrap in a submit-on-Enter form with the governed testid]
- packages/web/components/SearchMatch.tsx:1-19 [the <mark> highlight primitive — first live usage]

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/app/(app)/library/page.tsx (MODIFY)`
- `packages/web/components/library/LibraryData.tsx (MODIFY)`
- `packages/web/components/molecules/LibrarySearchBar.tsx (MODIFY)`
- `packages/web/components/screens/LibraryScreen.tsx (MODIFY)`
- `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts (MODIFY)`

**WRITE-PROHIBITED:**

- `packages/web/server/** — LIB09-003's BFF surface; a gap there is a FIX task, never an edit`
- `packages/web/e2e/** and packages/web/playwright.config.ts — LIB09-005's gate lane owns every spec and the gated testIgnore`
- `packages/platform/** — the device platform`
- `packages/web/components/organisms/LibraryRow.tsx — renders snippet/kind/share-pip already; any gap is a FIX-channel task`
- `Any file not explicitly listed in write_allowed (including EmptyState.tsx — the query echo composes from LibraryScreen via its children prop)`

**SUPERSEDES:** —

## CODE PATTERN (from boundary contracts)

**Boundary contracts:**

- q lives ONLY in URL searchParams (10-routing discipline) — no useState for the query; sprint 10's filter chips append their own keys with no rewrite
- Server prefetch and client useQuery share ONE queryKey derived from the same q+limit input (the LIBRARY_LIST_INPUT discipline)
- The client performs NO re-ranking, sorting, or filtering — render order is the wire order (T-LIB-018)
- Kind rendering is a pure function of the row's category — never inferred from title or heuristics; the list path (no q) keeps today's behavior untouched
- The four holdout scenarios stay provable: empty-state copy echoes the query, a sleeping device rides the untouched probe-first taxonomy, the input accepts anything the 512-char bound accepts (trim only), and the first search of a fresh session fires the real query with no warm-up gating

**Pattern:** Probe-first server-caller page extended with a q branch: await searchParams, guard on non-empty trimmed q, run the device.status probe first (unchanged), prefetch documents.search with a q+limit input, dehydrate into the same HydrationBoundary/LibraryData island; the island selects the query by q and maps rows (kind=row.category, snippet=SearchMatch-highlighted passage text, shared=row.isPublic); the screen's search bar submits on Enter and the empty/error states stay distinct.

**Pattern source:** `packages/web/app/(app)/library/page.tsx:27-93 (SHELL08-002's probe-first structure) + packages/web/lib/trpc/client.ts:14-22 (the one-input/one-key discipline)`

**Anti-pattern:** useState for the query; per-keystroke router.replace (one device round trip per character — fusion-rejected); client re-ranking or filtering of results; kind guessed from the title; a failed search rendered as 'No matches'; editing LibraryRow/EmptyState/server files to make an assertion pass (FIX channel instead); a bare createCaller prefetch that produces no hydration key.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify — every behavioral AC fails today (the page ignores `q`; the search world does not exist).
2. GREEN: implement within WRITE-ALLOWED only; iterate until each AC's scenario must_observe holds against REAL services.
3. REFACTOR: keep boundaries; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **RED evidence (AC-1..AC-4)**: `the AC-1..AC-4 verify commands against the wave-D pre-implementation tree on the held search stack (LIB09-002's E2E_SEED_MODE=search world, fleet up, jar minted)` — AC-1: 0 rows for q / no mark / no result-count line (the page ignores q — the URL changes and nothing else); AC-2 baseli
- **GREEN (AC-1..AC-4 targeted checks)**: `the same four verify commands after implementation` — each check's expected literals (rows>=10/target/mark/kind/countline; no-q unchanged; nomatch+echo+0 rows; asleep+0 rows 
- **GREEN (AC-5, wave E — closes with LIB09-005)**: `AC-5's locked fragment run_cmd` — exit 0, 1 passed (delivered by LIB09-005's spec over this task's surface; this AC closes with it)
- **typecheck + lint**: `pnpm --filter @holocron/web run typecheck && pnpm --filter @holocron/web run lint` — both exit 0
- **Scope compliance**: `git diff --name-only` — exactly the four write_allowed files
- **Web typecheck is clean (the root-level pnpm run typecheck EXCLUDES packages/web — SHELL07-010 finding).**: `pnpm --filter @holocron/web run typecheck — expect exit 0` — 
- **Web lint is clean.**: `pnpm --filter @holocron/web run lint — expect exit 0` — 

## AGENT ASSIGNMENT

- planner: nextjs-planner · implementer: nextjs-implementer · reviewer: nextjs-reviewer
- rationale: Pure web-app wiring in packages/web components and the /library page — the nextjs triad's surface; the visual components already exist, so this is data wiring plus the governed testid, and packages/web/AGENTS.md mandates reading the bundled Next docs first (searchParams is a Promise).

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe literals observed; must_not_observe absent.
- Boundary contracts upheld (order preserved verbatim; classified failures; no Worker-side filtering).
- Scope: `git diff --name-only` ⊆ write_allowed.

## DEPENDENCIES

- depends_on: LIB09-003 · blocks: LIB09-005

## NOTES

- human_test_hook: typing a half-remembered phrase ranks the matching document with a real snippet and kind chip
- Consumes LIB09-003's documents.search and DocumentRow contract verbatim; AC-5 cites the locked fragment flow's spec and closes with LIB09-005's GREEN (each locked flow has exactly one PRIMARY owner — LIB09-005). RED capture runs on the held search stack from LIB09-002 with the fleet up.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB09-004",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "search_corpus_held_stack": {
   "description": "The 200-document search world held for browser/curl proof: standing 19 fixtures intact plus 181 authored documents, every passage embedded through the real fleet; external origin on 14112, held worker on 8788, Gate 6b operator bootstrapped",
   "seed_method": "cli",
   "records": [
    "fleet: fleet-start; curl -fsS http://127.0.0.1:4545/v1/models answers 200 with an embed model (gate step 1)",
    "stack: E2E_SEED_MODE=search E2E_ORIGIN_MODE=external E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold — 'seed gate passed', documents=200 document_assets=6, ready line naming http://127.0.0.1:8788 (gate step 2)",
    "corpus invariants (LIB09-002 seed-asserted): the eleven-word sentence in exactly ONE body (document 18, category research); 'Serving economics of small models' shares none of the five query words; >= 3 batching paraphrases without the wording; research + transcript + digest present",
    "no page-side INSERT ever; DATABASE_URL is a PRIVATE cluster, never shared holocron_nonprod"
   ]
  },
  "operator_session_jar": {
   "description": "A real session cookie jar minted by the real auth stack for curl-based HTML checks against the held worker",
   "seed_method": "ui_flow",
   "records": [
    "curl -sS -c /tmp/s09-jar -H 'content-type: application/json' -d '{\"email\":\"operator@holocron.local\",\"password\":\"holocron-e2e-operator\"}' -o /dev/null http://127.0.0.1:8788/api/auth/sign-in/email — the real auth endpoint, Gate 6b operator",
    "zero cookie forgery — never addCookies, never INSERT INTO user/session/account"
   ]
  },
  "search_stack_fleet_down": {
   "description": "The held search stack with the local inference fleet stopped while the device origin and worker stay up — the probe passes but query-time embedding fails fleet-side",
   "seed_method": "cli",
   "records": [
    "fleet-stop (or kill LiteLLM :4545); origin 14112 still answers /health 200; device.status stays ok",
    "hybrid_search fails closed fleet-side so documents.search surfaces the CLASSIFIED calm error — ROLE_UNAVAILABLE never crosses the seam"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the held 200-document search stack and a real session jar, WHEN GET /library?q=cost%20per%20token%20across%20providers, THEN the initial HTML carries >= 10 library-row elements including 'Edge Inference Cost Curves', a SearchMatch <mark> in a row snippet, a rendered kind badge, and the result-count line",
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "test_tier": "integration",
   "verification_service": "the held search stack: real wrangler-local Worker, real Hono origin, real device Postgres with the 200-document search corpus, real local inference fleet embedding the query at request time",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "maps_to_ac": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Worker + real origin + real seeded Postgres + real fleet over real HTTP",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the page still ignores q (today's state: the URL changes and nothing else — no rows, no mark, no result count)",
      "the server prefetch uses a bare createCaller so no query key exists and LibraryData renders the list instead of the search",
      "kind stays the hardcoded ponytail constant so no transcript/digest row can ever render its real category",
      "snippets are omitted or fall back to the title so no <mark> highlight exists",
      "the client re-ranks a static list instead of rendering the device's wire order"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "search_corpus_held_stack",
      "action": {
       "actor": "api_client",
       "steps": [
        "mint the session jar via the real sign-in endpoint",
        "GET /library?q=cost%20per%20token%20across%20providers",
        "grep rows/target/mark/kind/result-count"
       ]
      },
      "end_state": {
       "must_observe": [
        "rows >= 10 [data-testid=\"library-row\"] (grep -c on /tmp/s09-lib-q.html, count recorded in evidence)",
        "'Edge Inference Cost Curves' present (grep -c >= 1)",
        "mark-element count >= 1 (grep -c 'bg-paper-mark' /tmp/s09-lib-q.html, recorded in evidence)",
        "kind-badge count >= 1 (grep -c '>research<' >= 1)",
        "result-count line count >= 1 (grep -Ec '[0-9]+ of [0-9]+ documents' >= 1)"
       ],
       "must_not_observe": [
        "0 library-row elements for a query whose terms appear verbatim in the archive",
        "any row with an empty snippet or a snippet equal to its title",
        "a kindless row or a kind inferred from the title",
        "'No matches' copy for a matching query"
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
   "description": "GIVEN the same stack, WHEN GET /library with no q, THEN the list path renders as before (rows present, no no-matches copy, no result-count line) and the documents.search prefetch sits strictly behind a non-empty-q guard",
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "test_tier": "integration",
   "verification_service": "the held search stack (real Worker, real origin, real seeded Postgres); plus the landed page source for the q-guard structure",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "maps_to_ac": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Worker render of the untouched list path over the real seeded archive",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the q branch leaks into the default path (a documents.search round trip or result-count markup with no q)",
      "the list prefetch input changes so the hydrated cache key no longer matches LIBRARY_LIST_INPUT",
      "facets or row mapping change on the no-q path (today's deriveFacets/toLibraryDocument behavior)",
      "the search wiring is a static stub — a hardcoded row list renders regardless of q, so the no-q guard and the q-driven render are indistinguishable"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "search_corpus_held_stack",
      "action": {
       "actor": "api_client",
       "steps": [
        "mint the session jar (operator_session_jar)",
        "GET /library with no q",
        "grep row count, no-matches copy, result-count line; read the landed page's q guard"
       ]
      },
      "end_state": {
       "must_observe": [
        "rows >= 1 [data-testid=\"library-row\"] element (grep -c on /tmp/s09-lib-noq.html >= 1)",
        "grep counts on the q guard: 'searchParams' >= 1 AND 'documents.search' >= 1 in the served page source (the awaited read and the q-guarded prefetch branch)"
       ],
       "must_not_observe": [
        "'No matches' copy on the unfiltered archive (grep count 0)",
        "a result-count line '{shown} of {total} documents' (rendered only while a query is active)"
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
   "description": "GIVEN the same stack, WHEN GET /library?q=quarterly%20amphibian%20logistics, THEN 'No matches' renders with the echoed query 'quarterly amphibian logistics' and zero rows",
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "test_tier": "integration",
   "verification_service": "the held search stack: a real hybrid_search round trip over the real corpus returning genuinely zero results",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "maps_to_ac": null,
   "scenario": {
    "tier": "holdout",
    "test_tier": "integration",
    "verification_service": "real device hybrid_search returning an empty result set for a real no-match query",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "an empty result set renders phantom rows or falls back to the most recent documents as though they matched",
      "the previous result set stays on screen under the new query",
      "the no-matches copy is generic with no echo of the query (the operator cannot tell what was searched)",
      "the empty state is faked by a disconnected client — a stubbed query resolves instantly with a cached/static list instead of the real device hybrid_search round trip"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "search_corpus_held_stack",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /library?q=quarterly%20amphibian%20logistics",
        "grep the no-matches copy, the echoed query, the row count"
       ]
      },
      "end_state": {
       "must_observe": [
        "the literal 'No matches' present (grep -c /tmp/s09-lib-nomatch.html >= 1)",
        "the echoed query 'quarterly amphibian logistics' present in the rendered copy (grep -c >= 1)",
        "the clear control navigates to /library with no q param and the unfiltered rows return (rows >= 1 after clear, count recorded in evidence; totalCount reflects the 200-document archive)"
       ],
       "must_not_observe": [
        "any [data-testid=\"library-row\"] element (grep count 0)",
        "the most-recent-documents list rendered as though it matched",
        "the asleep/unreachable copy (the device is up — this is a genuine empty)"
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
   "description": "GIVEN the fleet-down stack (device up, fleet stopped), WHEN GET /library?q=<fragment>, THEN the classified calm failure copy renders with retry and neither 'No matches' nor any row appears",
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "test_tier": "integration",
   "verification_service": "the held stack with the real fleet stopped: the real device fails closed fleet-side and the real Worker renders the classified surface",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "maps_to_ac": null,
   "scenario": {
    "tier": "holdout",
    "test_tier": "integration",
    "verification_service": "real fleet-down failure through the real BFF seam — the classified error, never an empty-results 200",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "a failed documents.search renders as an empty result list (the zero-results masquerade — the single most consequential confusion in the Library)",
      "the device's ROLE_UNAVAILABLE text crosses the seam unclassified",
      "the failure renders rows from a stale cache side"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "search_stack_fleet_down",
      "action": {
       "actor": "api_client",
       "steps": [
        "stop the fleet; GET /library?q=cost%20per%20token%20across%20providers",
        "grep the classified copy, the no-matches copy, the row count"
       ]
      },
      "end_state": {
       "must_observe": [
        "the classified calm copy 'your holocron is asleep' present (grep -c >= 1) with its retry control",
        "zero [data-testid=\"library-row\"] elements"
       ],
       "must_not_observe": [
        "'No matches' copy (grep count 0)",
        "an empty-results 200 masquerading as a genuine zero-match",
        "raw ROLE_UNAVAILABLE or any device error string in the HTML"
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
   "description": "GIVEN a signed-in clean browser over the search corpus, WHEN typing the fragment into [data-testid=\"library-search-input\"] and pressing Enter, THEN the URL carries q, one search fires, and the locked fragment flow's ranking assertions hold (closes with LIB09-005)",
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "test_tier": "e2e",
   "verification_service": "real chromium over the real held Worker, real-form sign-in, real device hybrid_search with real fleet query-time embedding",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "maps_to_ac": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium typing into the real input and pressing Enter over the real 200-document search world",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "typing fires a search per keystroke (a 10s-budget device round trip per character — the fusion-settled rejection)",
      "Enter does not submit (the URL changes but no query runs — today's state)",
      "the clear button does not submit the empty query back to the list path",
      "the governed testid is missing so the flow spec cannot drive the input at all"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "search_corpus_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "sign in through the real /sign-in form (data-testid sign-in-form)",
        "focus [data-testid=\"library-search-input\"], type 'cost per token across providers', press Enter",
        "read the rendered ranked rows"
       ]
      },
      "end_state": {
       "must_observe": [
        "the URL carries q=cost%20per%20token%20across%20providers after Enter",
        "'Edge Inference Cost Curves' at rendered rank <= 5 (the flow artifact's target_in_top_5: true)",
        "'Serving economics of small models' present at a strictly lower rank"
       ],
       "must_not_observe": [
        "a device round trip per keystroke",
        "the query stored only in component state with no URL change",
        "an input that hangs or drops the query on submit"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The q state lives only in URL searchParams: neither LibraryScreen nor LibrarySearchBar introduces useState for the query.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-1"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The governed testid is landed exactly once on the search input.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-5"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The ponytail kind constant is deleted: LibraryData maps kind from the row's category, never a hardcoded literal.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-1"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "Scope compliance: only the four write_allowed files changed.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-1"
  }
 ]
}
-->
