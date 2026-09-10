# TASK: PLAT-011 — Retitle the two unfurl fixtures to the locked scenarios' literals, bodies byte-identical

> **Sprint:** [sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened](./SPRINT.md)
> **Agent:** — · **Type:** INFRA · **Points:** 1 · **Wave:** A
> **Status:** ✅ Completed
> **Commit:** 209cfff5fbbf0cdf91420afd7cf345ec2109c9a5 · **Priority:** P1 · **Assignee:** mastra-implementer · **Proposed by:** mastra-planner
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

Make the locked scenarios' og:title literals literally observable: retitle seeded document 12 (share-e2e-figures) to 'Edge Inference Cost Curves' and document 11 (share-e2e-plain) to 'Usage-based billing rollout' — titles only, bodies byte-identical — and bump E2E_SEED_VERSION 16→17 so the seed's version history tells the truth.

## Why

psql 'SELECT title FROM documents WHERE share_token IN (share-e2e-figures, share-e2e-plain) ORDER BY share_token' prints exactly 'Edge Inference Cost Curves' then 'Usage-based billing rollout' (today: 'E2E Document 12 (ai-roi)' / 'E2E Document 11 (competitive-analysis)'); `pnpm seed:e2e --json` reports documents 18 and seed_version 17; every existing seed pin passes unedited; the golden corpus and digest contract pass unchanged on untouched bodies.

## How to verify

- **tests:** `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts` — 0 failed — every pre-existing block plus the new PLAT-011 block green
- **no-stale-pins:** `grep -rn "E2E Document 12\|E2E Document 11" packages/; echo "exit=$?"` — zero matches (the promotion claim, now enforced)
- **seed-report:** `pnpm seed:e2e --reset --json` — exit 0 with "documents": 18, "seed_version": 17, and the three share-e2e tokens
- **db-query:** `psql "$DATABASE_URL" -tAc "SELECT title FROM documents WHERE share_token IN ('share-e2e-figures','share-e2e-plain') ORDER BY share_token"` — exactly two lines: 'Edge Inference Cost Curves' then 'Usage-based billing rollout'
- **typecheck:** `pnpm --filter platform typecheck` — exit 0
- **lint:** `pnpm lint` — exit 0

## Scope

**WRITE-ALLOWED:**

- `packages/platform/src/db/seed-e2e.ts (MODIFY)`
- `packages/platform/src/cli/__tests__/seed-e2e.test.ts (MODIFY)`

**WRITE-PROHIBITED:**

- `packages/web/**`
- `packages/platform/src/http/article.ts (PLAT-010's this wave)`
- `packages/platform/src/db/fixtures/** (byte-frozen inputs)`
- `.spec/scenarios/**`
- `Any file not listed in write_allowed`

**SUPERSEDES:** `packages/platform/src/db/seed-e2e.ts`, `packages/platform/src/cli/__tests__/seed-e2e.test.ts`

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST implement the retitle through an exported override seam mirroring PLAT-001's E2E_RETOKENED_SHARE_TOKENS (seed-e2e.ts:134-139) — e.g. E2E_RETITLED_DOCUMENTS = { 12: 'Edge Inference Cost Curves', 11: 'Usage-based billing rollout' } — consulted at the loop's title site (seed-e2e.ts:1019) so every other document keeps its generated title and the seed and unit suite derive titles through ONE code path.
- MUST: MUST bump E2E_SEED_VERSION 16 → 17 (seed-e2e.ts:65) and extend the version-history doc comment with a v17 entry naming the title-only change — one bump covers the wave's seed-content change, exactly as v16 did.
- NEVER: NEVER change documents.content for documents 11 or 12 — title-only. The web e2e digest contract (canonical-reader-fixture.ts:124-139, md5(content)) and document-body-golden.spec.ts's pinned literals keep passing unchanged, and the hostile + slug-divergence corpora stay byte-exact. The promotion's rejected 800-word expansion of document 11 stays rejected.
- NEVER: NEVER touch document 18 (share-e2e-long) or document 1 — document 18's title/body/citation rows and the frozen comparator are byte-untouched. Documents 12 and 18 now SHARE the title 'Edge Inference Cost Curves' by design (promotion ruling); verified no test pins either document's old generated title.
- NEVER: NEVER edit any file under packages/web/** (grep-verified: no web test pins the old titles — all existing 'Edge Inference Cost Curves' pins in packages/web/e2e target share-e2e-long), article.ts (PLAT-010 owns it this wave), or .spec/scenarios/**.
- STRICTLY: FIRST-step grep, re-run by the implementer: `grep -rn 'E2E Document 12\|E2E Document 11' packages/` finds ZERO pins — the only 'E2E Document' literals are the loop template itself (seed-e2e.ts:1019) and document 1's title in article-provenance-projection.test.ts:45 (document 1 is not retitled).
- STRICTLY: Re-run the promotion-claim grep before and after (zero pins of the two old generated titles).

## SPECIFICATION

**Objective:** Make the locked scenarios' og:title literals literally observable: retitle seeded document 12 (share-e2e-figures) to 'Edge Inference Cost Curves' and document 11 (share-e2e-plain) to 'Usage-based billing rollout' — titles only, bodies byte-identical — and bump E2E_SEED_VERSION 16→17 so the seed's version history tells the truth.

**Success state:** psql 'SELECT title FROM documents WHERE share_token IN (share-e2e-figures, share-e2e-plain) ORDER BY share_token' prints exactly 'Edge Inference Cost Curves' then 'Usage-based billing rollout' (today: 'E2E Document 12 (ai-roi)' / 'E2E Document 11 (competitive-analysis)'); `pnpm seed:e2e --json` reports documents 18 and seed_version 17; every existing seed pin passes unedited; the golden corpus and digest contract pass unchanged on untouched bodies.

## CAPABILITY CHAIN

- **Touches:** CAP-EDGE-01
- **Provides:** ["seed:share-e2e-figures (document 12) titled 'Edge Inference Cost Curves' — the locked core flow's og:title literal", "seed:share-e2e-plain (document 11) titled 'Usage-based billing rollout' — the locked edge flow's og:title literal", "seed:E2E_SEED_VERSION 17 surfaced by `pnpm seed:e2e --json`, with the v17 history entry documenting the title-only change"]
- **Consumes:** ["PLAT-001's committed reader-fixture override seam pattern (E2E_RETOKENED_SHARE_TOKENS, seed-e2e.ts:125-152)", "the committed fixture bodies — consumed unchanged, byte-identical"]
- **Boundary contracts:

- Documents 12 and 11 carry exactly the locked scenario titles; document 18 (share-e2e-long) and the frozen document-1 comparator are untouched
- documents.content is byte-identical for both retitled documents — the canonical-reader-fixture md5(content) digest contract and document-body-golden's pinned first-line literals keep passing unchanged; document 12 keeps exactly 5 image nodes and 3 document_assets rows
- E2E_SEED_VERSION reports 17 through `seed:e2e --json`, sourced from the module export, never hardcoded

## FIXTURES (shared seed map)

```json
{
  "seeded_figures_doc": {
    "description": "Seeded document 12, token share-e2e-figures, deterministic id 00000000-0000-4000-8000-b0000000000c: today titled 'E2E Document 12 (ai-roi)'; after this task titled 'Edge Inference Cost Curves' with content byte-identical — opener 'Seeded e2e document #12 in category ai-roi for Maestro Zero reads.', exactly 5 markdown image nodes, 3 document_assets rows.",
    "seed_method": "cli",
    "records": [
      "grep-verified: no test in packages/platform or packages/web pins 'E2E Document 12'",
      "documents 12 and 18 will share the title 'Edge Inference Cost Curves' — by promotion design, no uniqueness pin exists"
    ]
  },
  "seeded_plain_doc": {
    "description": "Seeded document 11, token share-e2e-plain, deterministic id 00000000-0000-4000-8000-b0000000000b: today titled 'E2E Document 11 (competitive-analysis)'; after this task titled 'Usage-based billing rollout' with content byte-identical — canonical opener 'Seeded e2e document #11 in category competitive-analysis for Maestro Zero reads.' followed by the hostile section and the slug-divergence corpus, zero figures.",
    "seed_method": "cli",
    "records": [
      "grep-verified: no test pins 'E2E Document 11'; document-body-golden.spec.ts:183-184 pins the CONTENT first line only"
    ]
  },
  "frozen_comparator": {
    "description": "Seeded document 1: title 'E2E Document 1 (research)' and the pinned 4026-byte/sha256 articleHtml render — byte-untouched by this task.",
    "seed_method": "cli",
    "records": [
      "article-provenance-projection.test.ts:45 pins its title literal — still passing because document 1 keeps its generated title"
    ]
  },
  "seeded_long_doc": {
    "description": "Seeded document 18, token share-e2e-long: title 'Edge Inference Cost Curves', body read from the committed fixture md, published_at/date 2026-03-12, one citation row — untouched by this task.",
    "seed_method": "cli",
    "records": [
      "every 'Edge Inference Cost Curves' pin in packages/web/e2e (7 spec files) targets this token — unaffected by document 12's retitle"
    ]
  }
}
```

## ACCEPTANCE CRITERIA (TDD beads)

### AC-1: Documents 12 and 11 carry the locked scenario titles; 18 and 1 untouched [PRIMARY]

**GIVEN:** the seed has been reset through the real `holo seed:e2e --reset` CLI against real Postgres
**WHEN:** the documents rows are read by deterministic id / share token
**THEN:** document 12's title is exactly 'Edge Inference Cost Curves', document 11's is exactly 'Usage-based billing rollout', the count stays 18, and document 18 keeps its own row untouched

- **FLOW_REF:** None
- **TEST_TIER:** integration
- **VERIFICATION_SERVICE:** the real seeded Postgres database (holocron_nonprod) and the platform vitest live lane over the real `holo seed:e2e --reset --json` CLI subprocess
- **SURFACE_POLICY:** None
- **TDD_STATE:** none
- **TEST_FILE:** packages/platform/src/cli/__tests__/seed-e2e.test.ts
- **TEST_FUNCTION:** `PLAT-011 AC-1: documents 12 and 11 carry the locked scenario titles, documents 18 and 1 untouched`
- **VERIFY:** `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-011 AC-1: documents 12 and 11 carry the locked scenario titles, documents 18 and 1 untouched"`

**SCENARIO:**
```json
{
  "primary": true,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "the real seeded Postgres database and the platform vitest live lane",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the retitle seam is not consulted and the loop still generates 'E2E Document 12 (ai-roi)' / 'E2E Document 11 (competitive-analysis)'",
      "titles are asserted from the seed module's constants instead of the live Postgres rows — a tautology that never proves the CLI wrote them",
      "the seed is not re-run, leaving the old titles in the database",
      "document 18's title or content drifts while retitling 12",
      "a static or hardcoded shell would pass every assertion unchanged"
    ]
  },
  "evidence": {
    "artifact_type": "db_query",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_figures_doc",
      "action": {
        "actor": "cli_user",
        "steps": [
          "run `pnpm seed:e2e --reset` then the -t 'PLAT-011 AC-1' test: SELECT title FROM documents WHERE id = '00000000-0000-4000-8000-b0000000000c'::uuid (and the …0b twin, the count, and share-e2e-long)"
        ]
      },
      "end_state": {
        "must_observe": [
          "document 12 title is exactly 'Edge Inference Cost Curves'",
          "document 11 title is exactly 'Usage-based billing rollout'",
          "SELECT count(*) FROM documents prints exactly 18 rows"
        ],
        "must_not_observe": [
          "'E2E Document 12 (ai-roi)'",
          "'E2E Document 11 (competitive-analysis)'",
          "a 17- or 19-document corpus",
          "the empty/start signature (0 matches / absent element)"
        ]
      }
    },
    {
      "start_ref": "seeded_long_doc",
      "action": {
        "actor": "cli_user",
        "steps": [
          "SELECT title FROM documents WHERE share_token = 'share-e2e-long'"
        ]
      },
      "end_state": {
        "must_observe": [
          "'Edge Inference Cost Curves' — document 18 keeps its own title (documents 12 and 18 share it by design)",
          "document 1's title remains 'E2E Document 1 (research)'"
        ],
        "must_not_observe": [
          "any change to share-e2e-long's body or citation row",
          "a second long-form document or a changed share token",
          "the empty/start signature (0 matches / absent element)"
        ]
      }
    }
  ]
}
```

### AC-2: Bodies stay byte-identical and seed:e2e --json reports seed_version 17

**GIVEN:** the retitled seed and the extended live-lane test
**WHEN:** content shape is probed and the seed report is parsed
**THEN:** both canonical openers are byte-exact, document 12 still carries exactly 5 image nodes, and the report's seed_version is 17 — equal to the module export

- **FLOW_REF:** None
- **TEST_TIER:** integration
- **VERIFICATION_SERVICE:** the real seeded Postgres database and the platform vitest live lane
- **SURFACE_POLICY:** None
- **TDD_STATE:** none
- **TEST_FILE:** packages/platform/src/cli/__tests__/seed-e2e.test.ts
- **TEST_FUNCTION:** `PLAT-011 AC-2: bodies stay byte-identical and seed:e2e --json reports seed_version 17`
- **VERIFY:** `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-011 AC-2: bodies stay byte-identical and seed:e2e --json reports seed_version 17"`

**SCENARIO:**
```json
{
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "the real seeded Postgres database and the platform vitest live lane",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the retitle also rewrites content — the canonical openers and image-node count move, and downstream the md5(content) digest contract / document-body-golden pins fail",
      "E2E_SEED_VERSION stays 16 while titles change, so the seed's version history lies about the corpus",
      "seed_version is asserted against a hardcoded 17 instead of the module export — the exact anti-hardcode rule FIX-PLAT-008-1 installed",
      "document_assets rows change (count must stay 3 — the PLAT-002 contract)"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_plain_doc",
      "action": {
        "actor": "cli_user",
        "steps": [
          "SELECT left(content, 80) for documents 11 and 12, the '![' occurrence count for document 12, and parse `seed:e2e --reset --json`"
        ]
      },
      "end_state": {
        "must_observe": [
          "document 11 content begins 'Seeded e2e document #11 in category competitive-analysis for Maestro Zero reads.'",
          "document 12 content begins 'Seeded e2e document #12 in category ai-roi for Maestro Zero reads.' and contains exactly 5 '![' image-node openings",
          "the report prints \"seed_version\": 17 and \"documents\": 18, seed_version === E2E_SEED_VERSION"
        ],
        "must_not_observe": [
          "a rewritten, expanded or re-wrapped body",
          "an image-node count other than 5",
          "\"seed_version\": 16",
          "the empty/start signature (0 matches / absent element)"
        ]
      }
    }
  ]
}
```


## TEST CRITERIA

| ID | Statement | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | The AC-1 title-pin test passes against live Postgres after a real seed reset. | AC-1 | `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-011 AC-1: documents 12 and 11 carry the locked scenario ti` |
| TC-2 | The AC-2 body/seed_version test passes: byte-exact openers, 5 image nodes, seed_version 17. | AC-2 | `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-011 AC-2: bodies stay byte-identical and seed:e2e --json r` |
| TC-3 | FIX-PLAT-008-1's seed_version-vs-module-export pin auto-follows to 17 and still passes unedited. | AC-2 | `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "FIX-PLAT-008-1 AC-1"` |
| TC-4 | PLAT-001's corpus pin (18 documents, exactly the three share-e2e tokens) still passes unedited. | AC-1 | `PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t "PLAT-001 AC-3"` |

## READING LIST

- `packages/platform/src/db/seed-e2e.ts`:125-152 — PLAT-001's E2E_RETOKENED_SHARE_TOKENS override seam — the exact one-code-path override shape the title seam mirrors
- `packages/platform/src/db/seed-e2e.ts`:40-65 — the E2E_SEED_VERSION history comment (v15/v16 precedent for one-bump-per-wave) and the export to bump 16 → 17
- `packages/platform/src/db/seed-e2e.ts`:1009-1056 — the category loop: the title template at :1019 gains the seam consult; the INSERT column list and seededDocumentContent stay untouched
- `packages/platform/src/cli/__tests__/seed-e2e.test.ts`:179-236, 992-1018 — the PLAT-001 evidence pattern to extend: psqlScalar/shareTokenFor/seedE2eResetJson helpers, itLive gating, deterministic doc ids; FIX-PLAT-008-1's seed_version-vs-export rule
- `packages/web/e2e/document-body-golden.spec.ts`:165-184 — proof title-only is safe: the golden corpus pins content literals and image-node counts, never titles; the digest contract pins md5(content) only

## DESIGN

**References:**

- .spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/SPRINT.md (gate steps 1-2, 5, 14; promotion notes' retitle ruling and recorded dissent)
- human-flows.json (both locked flows' og:title must_observe literals)

**Pattern:** Override seam at the single derivation site, exported and consulted by one code path — the PLAT-001 retoken precedent applied to titles.

**Pattern source:** PLAT-001 (sprint-01): E2E_RETOKENED_SHARE_TOKENS + e2eDerivedShareToken, seed-e2e.ts:125-152.

**Anti-pattern:** Editing the two INSERT call sites inline without a seam — it forks the derivation and the unit suite can no longer prove every other document keeps its generated title; equally, asserting the new titles from the seam's own constants instead of live Postgres rows.



## AGENT ASSIGNMENT

**Implementer:** mastra-implementer — 

**Reviewer:** per sprint dispatch (a different specialist than the implementer)

## DEPENDENCIES

- **Depends on:** —
- **Blocks:** READ03-001, READ03-003, READ03-005

## CODING STANDARDS

- biome.json formatting; no new dependency
- vitest.workspace.ts lane discipline: seed-e2e.test.ts belongs to the live project; never a new test file
- /Users/justinrich/Projects/brain/docs/TESTING-HIERARCHY.md

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "PLAT-011",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": false,
    "requires_seeded_evidence": false
  },
  "fixtures": {
    "seeded_figures_doc": {
      "description": "Seeded document 12, token share-e2e-figures, deterministic id 00000000-0000-4000-8000-b0000000000c: today titled 'E2E Document 12 (ai-roi)'; after this task titled 'Edge Inference Cost Curves' with content byte-identical — opener 'Seeded e2e document #12 in category ai-roi for Maestro Zero reads.', exactly 5 markdown image nodes, 3 document_assets rows.",
      "seed_method": "cli",
      "records": [
        "grep-verified: no test in packages/platform or packages/web pins 'E2E Document 12'",
        "documents 12 and 18 will share the title 'Edge Inference Cost Curves' — by promotion design, no uniqueness pin exists"
      ]
    },
    "seeded_plain_doc": {
      "description": "Seeded document 11, token share-e2e-plain, deterministic id 00000000-0000-4000-8000-b0000000000b: today titled 'E2E Document 11 (competitive-analysis)'; after this task titled 'Usage-based billing rollout' with content byte-identical — canonical opener 'Seeded e2e document #11 in category competitive-analysis for Maestro Zero reads.' followed by the hostile section and the slug-divergence corpus, zero figures.",
      "seed_method": "cli",
      "records": [
        "grep-verified: no test pins 'E2E Document 11'; document-body-golden.spec.ts:183-184 pins the CONTENT first line only"
      ]
    },
    "frozen_comparator": {
      "description": "Seeded document 1: title 'E2E Document 1 (research)' and the pinned 4026-byte/sha256 articleHtml render — byte-untouched by this task.",
      "seed_method": "cli",
      "records": [
        "article-provenance-projection.test.ts:45 pins its title literal — still passing because document 1 keeps its generated title"
      ]
    },
    "seeded_long_doc": {
      "description": "Seeded document 18, token share-e2e-long: title 'Edge Inference Cost Curves', body read from the committed fixture md, published_at/date 2026-03-12, one citation row — untouched by this task.",
      "seed_method": "cli",
      "records": [
        "every 'Edge Inference Cost Curves' pin in packages/web/e2e (7 spec files) targets this token — unaffected by document 12's retitle"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "name": "Documents 12 and 11 carry the locked scenario titles; 18 and 1 untouched",
      "maps_to_ac": null,
      "description": "GIVEN the seed has been reset through the real `holo seed:e2e --reset` CLI against real Postgres WHEN the documents rows are read by deterministic id / share token THEN document 12's title is exactly 'Edge Inference Cost Curves', document 11's is exactly 'Usage-based billing rollout', the count stays 18, and document 18 keeps its own row untouched",
      "given": "the seed has been reset through the real `holo seed:e2e --reset` CLI against real Postgres",
      "when": "the documents rows are read by deterministic id / share token",
      "then": "document 12's title is exactly 'Edge Inference Cost Curves', document 11's is exactly 'Usage-based billing rollout', the count stays 18, and document 18 keeps its own row untouched",
      "flow_ref": null,
      "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
      "test_function": "PLAT-011 AC-1: documents 12 and 11 carry the locked scenario titles, documents 18 and 1 untouched",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-011 AC-1: documents 12 and 11 carry the locked scenario titles, documents 18 and 1 untouched\"",
      "test_tier": "integration",
      "verification_service": "the real seeded Postgres database (holocron_nonprod) and the platform vitest live lane over the real `holo seed:e2e --reset --json` CLI subprocess",
      "surface_policy": null,
      "scenario": {
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "the real seeded Postgres database and the platform vitest live lane",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the retitle seam is not consulted and the loop still generates 'E2E Document 12 (ai-roi)' / 'E2E Document 11 (competitive-analysis)'",
            "titles are asserted from the seed module's constants instead of the live Postgres rows — a tautology that never proves the CLI wrote them",
            "the seed is not re-run, leaving the old titles in the database",
            "document 18's title or content drifts while retitling 12",
            "a static or hardcoded shell would pass every assertion unchanged"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_figures_doc",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run `pnpm seed:e2e --reset` then the -t 'PLAT-011 AC-1' test: SELECT title FROM documents WHERE id = '00000000-0000-4000-8000-b0000000000c'::uuid (and the …0b twin, the count, and share-e2e-long)"
              ]
            },
            "end_state": {
              "must_observe": [
                "document 12 title is exactly 'Edge Inference Cost Curves'",
                "document 11 title is exactly 'Usage-based billing rollout'",
                "SELECT count(*) FROM documents prints exactly 18 rows"
              ],
              "must_not_observe": [
                "'E2E Document 12 (ai-roi)'",
                "'E2E Document 11 (competitive-analysis)'",
                "a 17- or 19-document corpus",
                "the empty/start signature (0 matches / absent element)"
              ]
            }
          },
          {
            "start_ref": "seeded_long_doc",
            "action": {
              "actor": "cli_user",
              "steps": [
                "SELECT title FROM documents WHERE share_token = 'share-e2e-long'"
              ]
            },
            "end_state": {
              "must_observe": [
                "'Edge Inference Cost Curves' — document 18 keeps its own title (documents 12 and 18 share it by design)",
                "document 1's title remains 'E2E Document 1 (research)'"
              ],
              "must_not_observe": [
                "any change to share-e2e-long's body or citation row",
                "a second long-form document or a changed share token",
                "the empty/start signature (0 matches / absent element)"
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
      "name": "Bodies stay byte-identical and seed:e2e --json reports seed_version 17",
      "maps_to_ac": null,
      "description": "GIVEN the retitled seed and the extended live-lane test WHEN content shape is probed and the seed report is parsed THEN both canonical openers are byte-exact, document 12 still carries exactly 5 image nodes, and the report's seed_version is 17 — equal to the module export",
      "given": "the retitled seed and the extended live-lane test",
      "when": "content shape is probed and the seed report is parsed",
      "then": "both canonical openers are byte-exact, document 12 still carries exactly 5 image nodes, and the report's seed_version is 17 — equal to the module export",
      "flow_ref": null,
      "test_file": "packages/platform/src/cli/__tests__/seed-e2e.test.ts",
      "test_function": "PLAT-011 AC-2: bodies stay byte-identical and seed:e2e --json reports seed_version 17",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-011 AC-2: bodies stay byte-identical and seed:e2e --json reports seed_version 17\"",
      "test_tier": "integration",
      "verification_service": "the real seeded Postgres database and the platform vitest live lane",
      "surface_policy": null,
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "the real seeded Postgres database and the platform vitest live lane",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the retitle also rewrites content — the canonical openers and image-node count move, and downstream the md5(content) digest contract / document-body-golden pins fail",
            "E2E_SEED_VERSION stays 16 while titles change, so the seed's version history lies about the corpus",
            "seed_version is asserted against a hardcoded 17 instead of the module export — the exact anti-hardcode rule FIX-PLAT-008-1 installed",
            "document_assets rows change (count must stay 3 — the PLAT-002 contract)"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_plain_doc",
            "action": {
              "actor": "cli_user",
              "steps": [
                "SELECT left(content, 80) for documents 11 and 12, the '![' occurrence count for document 12, and parse `seed:e2e --reset --json`"
              ]
            },
            "end_state": {
              "must_observe": [
                "document 11 content begins 'Seeded e2e document #11 in category competitive-analysis for Maestro Zero reads.'",
                "document 12 content begins 'Seeded e2e document #12 in category ai-roi for Maestro Zero reads.' and contains exactly 5 '![' image-node openings",
                "the report prints \"seed_version\": 17 and \"documents\": 18, seed_version === E2E_SEED_VERSION"
              ],
              "must_not_observe": [
                "a rewritten, expanded or re-wrapped body",
                "an image-node count other than 5",
                "\"seed_version\": 16",
                "the empty/start signature (0 matches / absent element)"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The AC-1 title-pin test passes against live Postgres after a real seed reset.",
      "maps_to_ac": "AC-1",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-011 AC-1: documents 12 and 11 carry the locked scenario titles, documents 18 and 1 untouched\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The AC-2 body/seed_version test passes: byte-exact openers, 5 image nodes, seed_version 17.",
      "maps_to_ac": "AC-2",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-011 AC-2: bodies stay byte-identical and seed:e2e --json reports seed_version 17\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "FIX-PLAT-008-1's seed_version-vs-module-export pin auto-follows to 17 and still passes unedited.",
      "maps_to_ac": "AC-2",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"FIX-PLAT-008-1 AC-1\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "PLAT-001's corpus pin (18 documents, exactly the three share-e2e tokens) still passes unedited.",
      "maps_to_ac": "AC-1",
      "verify": "PLATFORM_IT=1 pnpm exec vitest run --project live packages/platform/src/cli/__tests__/seed-e2e.test.ts -t \"PLAT-001 AC-3\""
    }
  ]
}
-->

---

## Declared Deviation (REDHAT CHG-008, appended 2026-09-10)

The AC-2 scenario text claims document 12's content begins "Seeded e2e document #12…". That
was never true after PLAT-002: document 12 (share-e2e-figures) carries the markdown-reading
fixture (`# E2E Markdown Reading Fixture…`, seed-e2e.ts:688-703). The committed test asserts
the REAL opener (seed-e2e.test.ts, "document 12 content opener"), which is the correct
oracle; this note records that the scenario's opener literal is fiction against the shipped
corpus and stays uncorrected in `.spec/scenarios/` per the sprint's not-edited ruling.
