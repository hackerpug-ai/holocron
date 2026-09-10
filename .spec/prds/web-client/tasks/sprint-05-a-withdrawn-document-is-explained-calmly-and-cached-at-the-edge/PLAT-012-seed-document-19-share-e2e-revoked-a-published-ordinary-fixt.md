# TASK: PLAT-012 — Seed document 19 share-e2e-revoked: a published, ordinary fixture whose revocation is drivable through the real platform API

> **Sprint:** [sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge](./SPRINT.md)
> **Agent:** — · **Type:** INFRA · **Points:** 2 · **Wave:** A
> **Status:** ✅ Completed
> **Commit:** c753b2dd41908d3b21c53401d061d7309aa2cfcc (APPROVED cycle 1; merged 64657f30). RED-first proven per commit (pins fcfe31e4 → RED capture 5a10ff59 → seed c753b2dd); reviewer re-ran all ACs/TCs against real Postgres. Follow-up chartered: FIX-PLAT-012-1 owns the outside-write-set documents-18 pins in packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts. The AC-5 verify was vacuous pre-task (matched zero tests); the implementer's title rename makes the pinned verify select the real test — judged a strengthening.
> **Priority:** P1 · **Assignee:** mastra-implementer · **Proposed by:** mcp-planner
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

Seed doc 19 (share-e2e-revoked, published, public, prose-only fixture body, category 'general') outside the loop like doc 18; export E2E_REVOKED_SHARE_TOKEN/E2E_REVOKED_DOCUMENT_ID; bump E2E_SEED_VERSION to 18; retire every documents-18/three-token pin RED-first.

## Why

Success state: pnpm seed:e2e --json exits 0 with documents 19 / seed_version 18; psql prints t|share-e2e-revoked and share-e2e% count 4; every pre-existing pin passes updated; frozen surfaces untouched.

## How to verify

- **live seed suite (all blocks incl. PLAT-012):** `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts` — exit 0, 0 failed (live lane only; --project integration collects 0 tests from this file)
- **seed CLI report:** `pnpm seed:e2e --json` — exit 0, "documents": 19, "seed_version": 18
- **fixture row public:** `psql "$DATABASE_URL" -tAc "SELECT is_public, share_token FROM documents WHERE share_token = 'share-e2e-revoked'"` — t|share-e2e-revoked
- **four-token count:** `psql "$DATABASE_URL" -tAc "SELECT count(*) FROM documents WHERE share_token LIKE 'share-e2e%'` — 4
- **RED evidence captured:** `ls .tmp/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/platform-evidence/` — a RED log of updated pins failing against seed_version 17
- **typecheck:** `pnpm --filter platform typecheck` — exit 0

## Scope

**WRITE-ALLOWED:**

- `packages/platform/src/db/seed-e2e.ts` (MODIFY)
- `packages/platform/src/db/fixtures/e2e-revocable-ordinary-notes.md` (NEW)
- `packages/platform/src/cli/__tests__/seed-e2e.test.ts` (MODIFY)

**WRITE-PROHIBITED:**

- packages/platform/src/mcp/** and packages/platform/src/http/** — no executor/gateway/route changes
- packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md and the PNG fixtures — frozen inputs
- packages/platform/tests/fixtures/sprint29/** — mk6 cutover fixtures
- packages/web/** and scripts/** — other tasks' write sets
- .spec/scenarios/** and any file not in write_allowed

**SUPERSEDES:** `packages/platform/src/cli/__tests__/seed-e2e.test.ts`

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST seed doc 19 OUTSIDE the 17-category loop exactly like doc 18: id e2eUuid('b',19)='00000000-0000-4000-8000-b00000000013', token 'share-e2e-revoked', is_public true, status 'published', category 'general', now() timestamps (loop INSERT column shape, not doc-18's pinned pair)
- MUST: MUST read the body from NEW committed fixture packages/platform/src/db/fixtures/e2e-revocable-ordinary-notes.md at seed time — ~3 short calm paragraphs, zero heading lines, zero '![' nodes, zero citations rows; missing/empty throws, never synthesized
- MUST: MUST export E2E_REVOKED_SHARE_TOKEN + E2E_REVOKED_DOCUMENT_ID beside the long-form constants AND add 19 to E2E_RETOKENED_SHARE_TOKENS (doc-18 precedent: in the map AND seeded explicitly)
- MUST: MUST bump E2E_SEED_VERSION 17->18 with a v18 changelog line; E2E_DOCUMENT_COUNT = E2E_DOCUMENT_CATEGORIES.length + 2
- MUST: MUST update every retired pin in seed-e2e.test.ts: documents-18 sites (~106, 124, 151, 243, 300, 333-334, 731, 886, 1085), PLAT-001 AC-3 ordered list -> four, PLAT-005 AC-5 derived tokens -> four
- NEVER: NEVER insert pre-revoked: is_public true + token 'share-e2e-revoked' at seed time; revocation is PLAT-013's, through the real platform API
- NEVER: NEVER touch the frozen doc-1 comparator, docs 11/12/18 content, document_assets (3), the 17-category array, or sprint29 mk6 fixtures
- NEVER: NEVER change share/unshare executor semantics, /article routes, or the MCP gateway — seed + pins only
- NEVER: NEVER assert the row from module constants alone — pin the live Postgres row (PLAT-011 AC-1 psql-first pattern)
- STRICTLY: STRICTLY RED-first: commit updated pins BEFORE the seed change, watch them fail against seed_version 17 (documents=18), capture the RED under .tmp/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/platform-evidence/, then GREEN
- STRICTLY: STRICTLY run the file's lane: --project live (verified live: --project integration collects 0 tests from seed-e2e.test.ts; vitest.workspace.ts routes it to live only)

## SPECIFICATION

**Objective:** Seed doc 19 (share-e2e-revoked, published, public, prose-only fixture body, category 'general') outside the loop like doc 18; export E2E_REVOKED_SHARE_TOKEN/E2E_REVOKED_DOCUMENT_ID; bump E2E_SEED_VERSION to 18; retire every documents-18/three-token pin RED-first.

**Success state:** pnpm seed:e2e --json exits 0 with documents 19 / seed_version 18; psql prints t|share-e2e-revoked and share-e2e% count 4; every pre-existing pin passes updated; frozen surfaces untouched.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1: Seed report carries documents 19, seed_version 18, four tokens [PRIMARY]
  GIVEN: the live-lane test reseeded holocron_nonprod via the real `holo seed:e2e --reset --json` CLI subprocess
  WHEN:  the report is parsed and the corpus enumerated
  THEN:  documents=19, seed_version=18 (=== E2E_SEED_VERSION), share-e2e% list exactly four with 'share-e2e-revoked' after 'share-e2e-plain'

  FLOW_REF:              None
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  real seeded Postgres (holocron_nonprod) via the real seed CLI subprocess on the platform vitest live lane
  SURFACE_POLICY:        None
  TDD_STATE:             none
  TEST_FILE:             packages/platform/src/cli/__tests__/seed-e2e.test.ts
  TEST_FUNCTION:         PLAT-012 AC-1: seed:e2e --json reports 19 documents, seed_version 18 and the four share-e2e tokens
  VERIFY:                `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-012 AC-1"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        seeded_corpus_v18
    TIER / TOPOLOGY:  visible · single-node · integration
    NEGATIVE_CONTROL: would fail if the nineteenth insert is missing — count pin fails, E2E_SEED_VERSION stays 17 while the corpus grows, counts hardcoded instead of module-equal, the seed never runs and counts come from module constants
    EVIDENCE:         stdout (required_capture=True)
    CASE:
      ACTION:       cli_user: run the -t "PLAT-012 AC-1" live test (runs the CLI, parses the report, psql-enumerates)
      MUST_OBSERVE: "documents": 19 and "seed_version": 18 | seed_version === E2E_SEED_VERSION, documents === E2E_DOCUMENT_COUNT | SELECT share_token FROM documents WHERE share_token LIKE 'share-e2e%' ORDER BY share_token returns exactly 4 rows in order: share-e2e-figures, share-e2e-long, share-e2e-plain, share-e2e-revoked
      MUST_NOT_OBSERVE: "documents": 18 | "seed_version": 17 | a three-row share-e2e% list

### AC-2: Document 19 is a published prose-only public fixture row
  GIVEN: the seed reset through the real CLI against real Postgres
  WHEN:  the doc-19 row is read by deterministic id and compared to the run-time fixture read
  THEN:  t|share-e2e-revoked, published, general, recent created_at, zero images/headings, content byte-equal to the fixture

  FLOW_REF:              None
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  real seeded Postgres (holocron_nonprod) plus the committed fixture read at run time
  SURFACE_POLICY:        None
  TDD_STATE:             none
  TEST_FILE:             packages/platform/src/cli/__tests__/seed-e2e.test.ts
  TEST_FUNCTION:         PLAT-012 AC-2: document 19 is a published prose-only public row under share-e2e-revoked
  VERIFY:                `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-012 AC-2"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        seeded_revoked_fixture
    TIER / TOPOLOGY:  visible · single-node · integration
    NEGATIVE_CONTROL: would fail if the row is pre-revoked (f| or NULL token), the body is synthesized — byte-equality vs the run-time file read fails, the fixture carries figures/headings/citations, asserted from the seed definition instead of the live row
    EVIDENCE:         db_query (required_capture=True)
    CASE:
      ACTION:       cli_user: SELECT is_public, share_token, status, category, created_at, content for id 00000000-0000-4000-8000-b00000000013 + readFileSync(fixture)
      MUST_OBSERVE: t|share-e2e-revoked | status 'published', category 'general', created_at non-NULL and >= the test's captured pre-seed instant | content byte-equals fixture; 3 paragraph blocks; zero /^#{1,6} / lines; zero '!['; zero citations rows
      MUST_NOT_OBSERVE: f| or NULL token | an mcp- or loop-default token | 'Seeded e2e document #19' | whitespace-level content drift

### AC-3: Growth retires no frozen invariant; double reset converges
  GIVEN: two real-CLI seed resets
  WHEN:  untouched surfaces and the two reports are compared
  THEN:  frozen comparator stands, docs 11/12/18 openers/counts intact, assets 3, categories 17, identical nonempty fingerprints, 19 documents both runs

  FLOW_REF:              None
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  real seeded Postgres across two real seed CLI runs
  SURFACE_POLICY:        None
  TDD_STATE:             none
  TEST_FILE:             packages/platform/src/cli/__tests__/seed-e2e.test.ts
  TEST_FUNCTION:         PLAT-012 AC-3: growth retires no frozen invariant and double reset converges
  VERIFY:                `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-012 AC-3"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        frozen_invariants
    TIER / TOPOLOGY:  visible · single-node · integration
    NEGATIVE_CONTROL: would fail if doc 1 token/title/created_at drifts, docs 11/12/18 bodies are rewritten, a category or document_asset is added, the nineteenth insert is non-idempotent (fingerprint differs or duplicate token rows)
    EVIDENCE:         db_query (required_capture=True)
    CASE:
      ACTION:       cli_user: two seedE2eResetJson() runs + psql for doc 1, docs 11/12/18, image-node count, assets, categories, per-token row counts
      MUST_OBSERVE: doc 1 token 'e2e-share-token-00000000-0000-4000-8000-000000000001', title 'E2E Document 1 (research)' | doc 11 content begins 'Seeded e2e document #11 in category competitive-analysis for Maestro Zero reads.'; doc 12 content begins '# E2E Markdown Reading Fixture' with exactly 5 '![' image nodes; doc 18 title 'Edge Inference Cost Curves' | document_assets=3, count(DISTINCT category)=17, identical nonempty seed_fingerprint strings across both --reset reports, documents=19 in both reports, each of the four share-e2e tokens occurring exactly once
      MUST_NOT_OBSERVE: an 18-document report | changed doc-1 render/created_at | duplicate 'share-e2e-revoked' rows | a 4th asset or 18th category

### AC-4: Retired pins updated RED-first, pass against v18
  GIVEN: updated pins committed BEFORE the seed change, watched failing against seed_version 17, RED captured under .tmp/sprint-05-…/platform-evidence/
  WHEN:  the retired-pin blocks (PLAT-001 AC-3, PLAT-005 AC-5, AC-1 count sites) run post-change
  THEN:  PLAT-001 AC-3 passes with 19/four ordered tokens; PLAT-005 AC-5 derives four share-e2e tokens

  FLOW_REF:              None
  TEST_TIER:             integration
  VERIFICATION_SERVICE:  real seeded Postgres via the real seed CLI subprocess
  SURFACE_POLICY:        None
  TDD_STATE:             none
  TEST_FILE:             packages/platform/src/cli/__tests__/seed-e2e.test.ts
  TEST_FUNCTION:         PLAT-001 AC-3: corpus keeps 18 documents and exactly the three readable share-e2e tokens
  VERIFY:                `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-001 AC-3"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        seeded_corpus_v18
    TIER / TOPOLOGY:  visible · single-node · integration
    NEGATIVE_CONTROL: would fail if a documents-18 pin survives unedited (RED-direction teeth), the list omits/misorders 'share-e2e-revoked', E2E_RETOKENED_SHARE_TOKENS lacks 19 — e2eDerivedShareToken(19) returns the loop default, no RED capture — the ordering claim is unproven
    EVIDENCE:         stdout (required_capture=True)
    CASE:
      ACTION:       cli_user: run updated -t "PLAT-001 AC-3" and -t "PLAT-005 AC-5"; evidence tree holds the RED capture vs v17
      MUST_OBSERVE: PLAT-001 AC-3: count '19' and the ordered list share-e2e-figures, share-e2e-long, share-e2e-plain, share-e2e-revoked | PLAT-005 AC-5: sorted ['share-e2e-figures', 'share-e2e-long', 'share-e2e-plain', 'share-e2e-revoked'] across 1..E2E_DOCUMENT_COUNT | RED log showing pre-change pins failing with documents=18
      MUST_NOT_OBSERVE: post-change AssertionError | stale '18'/three-token literals in the test file | pins updated only after the seed change

## TEST CRITERIA

| ID | Criterion (boolean) | Maps to | Verify |
|----|--------------------|---------|--------|
| TC-1 | AC-1 test passes: 19 documents, seed_version 18 module-equal, four tokens. | AC-1 | `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-012 AC-1"` |
| TC-2 | AC-2 test passes: t|share-e2e-revoked, published, general, fixture-byte-exact, prose-only. | AC-2 | `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-012 AC-2"` |
| TC-3 | AC-3 test passes: comparator, 11/12/18 bodies, 3 assets, 17 categories, matching fingerprints. | AC-3 | `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-012 AC-3"` |
| TC-4 | PLAT-001 AC-3 corpus pin passes updated to 19/four tokens. | AC-4 | `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-001 AC-3"` |
| TC-5 | PLAT-005 AC-5 derived-tokens pin passes updated to four tokens. | AC-4 | `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-005 AC-5"` |

## READING LIST (max 5 — canonical pattern first)

1. `packages/platform/src/db/seed-e2e.ts:226-251 [PRIMARY PATTERN] — E2E_LONG_FORM_DOCUMENT + E2E_DOCUMENT_COUNT: the explicit-outside-the-loop fixture doc to mirror`
2. `packages/platform/src/db/seed-e2e.ts:1107-1158 — doc-18 insert + readFileSync-with-throw (and :139-157 the retoken seam to extend with 19)`
3. `packages/platform/src/cli/__tests__/seed-e2e.test.ts:292-363, 884-918 — the pins this growth retires (PLAT-001 AC-3 list, PLAT-005 AC-4/AC-5)`
4. `packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md:1-40 — committed-fixture prose shape`
5. `.spec/prds/web-client/tasks/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/SPRINT.md — gate steps 1-2`

## DESIGN

**References:** `SPRINT.md`

**Enrichment references:** `.spec/prds/web-client/tasks/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/SPRINT.md`, `packages/platform/src/db/seed-e2e.ts`

**Interaction notes:**

- The fixture's ordinariness is a design oracle in the negative direction: seed share-e2e-revoked with the seed's existing generated-title code path (one exported path, seed-e2e.ts:161-163) and ordinary body — SPRINT gate step 6 greps that none of the document's prose appears on the withdrawn page, and a bespoke crafted fixture would hollow out that no-leak proof.
- PLAT-013's driver output ordering (pre-revocation 200 with body fragment → tools/call unshare_document → post-revocation 404 → origin-log baseline) is consumed by humans and gates verbatim — keep the printed literals stable; gate step 3 greps them exactly, and the idempotent 'already unshared' replay path is part of the calm-story contract (never an error-shaped failure).
- Re-seed restores is_public=true and the token (ON CONFLICT upsert): the withdrawn page a reader sees must be indistinguishable across re-seed cycles — no seed residue (stale tokens, extra rows) may leak into the designed state, or the byte-identity oracles in gate steps 7 and 9 stop meaning anything.
- HOLO_KEY_MCP plumbing stays run-scoped (inline in gate commands, plumbed into the e2e harness by PLAT-013) — never committed to root .env or secrets.yaml; a committed key changes what the public surface can be driven to do, a security-posture change this sprint does not charter.
- PLAT-013 (wave B) consumes the row + exported constants; READ05-022/EDGE-004 precondition on documents 19 / seed_version 18
- sprint-04's gate-plan committed literals (18/17) retire per the PLAT-005 precedent — that gate plan regenerates, not this task's files
- harness.mjs EXPECTED_SEED 18->19 is PLAT-013's change; without it pnpm e2e:web fails closed at Gate 3

**Pattern:** Explicit fixture document outside the loop, body from a committed file read at seed time, retoken-map entry keeping one derivation path, one version bump with changelog line, pins retired RED-first
**Pattern source:** PLAT-005 (sprint-02): E2E_LONG_FORM_DOCUMENT + committed fixture, seed-e2e.ts:226-251, 1107-1158
**Anti-pattern:** Inserting inside the loop or synthesizing the body in code; updating pins AFTER the seed change — that destroys the RED proving the pins had teeth

## AGENT INSTRUCTIONS (TDD flow per AC)

For each acceptance criterion: RED (write one failing test exercising GIVEN-WHEN-THEN; run the AC's VERIFY; capture the failure output) → GREEN (minimal code to pass) → REFACTOR (keep green). The PRIMARY AC's RED must be a failing functional/e2e run at the human surface against real services — never a unit test, never a mock. Record TDD_STATE per AC.

## VERIFICATION GATES

- **live seed suite (all blocks incl. PLAT-012):** `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts` — exit 0, 0 failed (live lane only; --project integration collects 0 tests from this file)
- **seed CLI report:** `pnpm seed:e2e --json` — exit 0, "documents": 19, "seed_version": 18
- **fixture row public:** `psql "$DATABASE_URL" -tAc "SELECT is_public, share_token FROM documents WHERE share_token = 'share-e2e-revoked'"` — t|share-e2e-revoked
- **four-token count:** `psql "$DATABASE_URL" -tAc "SELECT count(*) FROM documents WHERE share_token LIKE 'share-e2e%'` — 4
- **RED evidence captured:** `ls .tmp/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/platform-evidence/` — a RED log of updated pins failing against seed_version 17
- **typecheck:** `pnpm --filter platform typecheck` — exit 0
- **lint:** `pnpm lint` — exit 0
- **scope:** `git diff --name-only` — only write_allowed files

## REVIEW (for the mastra-implementer review pass)

- One test per AC; tests verify behavior not implementation
- RED evidence present in TDD_STATE history (where requires_red_evidence)
- Minimal implementation; no gold-plating; SCOPE respected (git diff --name-only ⊆ write_allowed)
- Scenarios' MUST_OBSERVE literals actually asserted (no weakened oracles)

## DEPENDENCIES

- Depends on: —
- Blocks: PLAT-013, READ05-001, EDGE-004

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "PLAT-012",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": false,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seeded_revoked_fixture": {
      "description": "Doc 19 post-task: id 00000000-0000-4000-8000-b00000000013, token 'share-e2e-revoked', is_public true, published, general, created_at now(), body byte-equal to the committed fixture (~3 calm paragraphs, no figures/citations).",
      "seed_method": "cli",
      "records": [
        "pre-revocation state: PUBLIC until PLAT-013 revokes via POST /mcp",
        "ON CONFLICT upsert restores the public row on re-seed (repeatably revocable)"
      ]
    },
    "seeded_corpus_v18": {
      "description": "Post-task corpus: 19 documents, 17 categories, seed_version 18, four ordered share-e2e tokens, 3 document_assets, stable fingerprint across double reset.",
      "seed_method": "cli",
      "records": [
        "E2E_DOCUMENT_COUNT = 17 + 2",
        "harness.mjs EXPECTED_SEED bump is PLAT-013's (owns harness.mjs)"
      ]
    },
    "frozen_invariants": {
      "description": "Doc 1 frozen comparator (token, created_at 2026-08-02, byte render), docs 11/12/18 content bytes, 3 document_assets, sprint29 fixtures.",
      "seed_method": "cli",
      "records": [
        "PLAT-001 AC-2 and FIX-PLAT-009-1 pins pass unedited",
        "packages/web golden/digest pins pass (byte-identical bodies)"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "maps_to_ac": null,
      "description": "GIVEN a real-CLI reseed WHEN the report and corpus are read THEN documents=19, seed_version=18 module-equal, four ordered share-e2e tokens (full proof fields + scenario on acceptance_criteria[0]).",
      "flow_ref": null,
      "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
      "test_function": "PLAT-012 AC-1: seed:e2e --json reports 19 documents, seed_version 18 and the four share-e2e tokens",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-012 AC-1\"",
      "test_tier": "integration",
      "verification_service": "real seeded Postgres via the real seed CLI",
      "surface_policy": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "maps_to_ac": null,
      "description": "GIVEN a real-CLI reset WHEN doc 19 is read by id THEN t|share-e2e-revoked, published, general, prose-only, fixture-byte-exact (proof + scenario on acceptance_criteria[1]).",
      "flow_ref": null,
      "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
      "test_function": "PLAT-012 AC-2: document 19 is a published prose-only public row under share-e2e-revoked",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-012 AC-2\"",
      "test_tier": "integration",
      "verification_service": "real Postgres + run-time fixture read",
      "surface_policy": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "maps_to_ac": null,
      "description": "GIVEN two resets WHEN untouched surfaces are compared THEN frozen invariants hold and fingerprints match at 19 documents (proof + scenario on acceptance_criteria[2]).",
      "flow_ref": null,
      "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
      "test_function": "PLAT-012 AC-3: growth retires no frozen invariant and double reset converges",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-012 AC-3\"",
      "test_tier": "integration",
      "verification_service": "real Postgres across two resets",
      "surface_policy": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "maps_to_ac": null,
      "description": "GIVEN pins committed pre-change and RED-captured vs v17 WHEN retired pins run post-change THEN PLAT-001 AC-3 and PLAT-005 AC-5 pass updated (proof + scenario on acceptance_criteria[3]).",
      "flow_ref": null,
      "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
      "test_function": "PLAT-001 AC-3: corpus keeps 18 documents and exactly the three readable share-e2e tokens",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-001 AC-3\"",
      "test_tier": "integration",
      "verification_service": "real Postgres via the real seed CLI",
      "surface_policy": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "AC-1 seed-report test passes.",
      "maps_to_ac": "AC-1",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-012 AC-1\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "AC-2 row test passes.",
      "maps_to_ac": "AC-2",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-012 AC-2\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "AC-3 invariants test passes.",
      "maps_to_ac": "AC-3",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-012 AC-3\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "PLAT-001 AC-3 pin passes updated.",
      "maps_to_ac": "AC-4",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-001 AC-3\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "PLAT-005 AC-5 pin passes updated.",
      "maps_to_ac": "AC-4",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-005 AC-5\""
    }
  ]
}
-->

</details>
