# TASK: MCP-004 — Derive the share_document promise from PUBLIC_DOCS_ORIGIN so the description cannot drift from the returned shareUrl

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** mcp-implementer · **Type:** FEATURE · **Points:** 3 · **Wave:** A
> **Status:** ✅ Completed
> **Commit:** 108bbf3907fef72571faf02d64d144df09e825cc
> **Priority:** P0 · **Assignee:** mcp-implementer · **Proposed by:** mcp-planner
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

Move the `share_document` description sentence into `public-docs.ts` as a const DERIVED from `PUBLIC_DOCS_ORIGIN`, so one file owns both the promise and the construction and they cannot separate; have `registry.ts` import it; export the same sentence as a named const from the side-effect-free `packages/mcp/src/tools/storage.ts` and have `stdio.ts` use that instead of its literal. Tighten `ShareDocumentOutput` so `shareUrl` is REQUIRED and `isPublic` is the literal `true`.

## Why

The URL the share tool PROMISES and the URL it RETURNS are unrelated strings. `registry.ts:196` hard-codes the sentence an agent session reads over `tools/list`; `executor.ts:1766,1783` builds the answer from `buildPublicShareUrl()` over the const at `public-docs.ts:2`; `stdio.ts:212-213` carries a byte-identical third copy on the Mastra stdio rehost. NOT ONE test anywhere asserts any tool description — every file under `tests/`, `packages/platform/tests/` and `packages/mcp/` was checked. Changing `PUBLIC_DOCS_ORIGIN` today moves behaviour, leaves all three promises stale, and the suite stays green. That is exactly the drift `T-READ-024` says to FAIL on.

## How to verify

- **AC-1:** `pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts` — Tests  4 passed (4)
- **AC-2:** `pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts` — Tests  4 passed (4)
- **AC-3:** `pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts` — Tests  4 passed (4)
- **AC-4:** `pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts` — Tests  4 passed (4)

## Scope

**WRITE-ALLOWED:**

- `packages/platform/src/public-docs.ts`
- `packages/platform/src/tools/registry.ts`
- `packages/mcp/src/tools/storage.ts`
- `packages/mcp/src/mastra/stdio.ts`
- `tests/unit/public-share-mcp-tools.test.ts`

**WRITE-PROHIBITED:**

- packages/web/lib/public-reader/unfurl.ts and packages/web/lib/env.server.ts — EDGE-005's
- packages/mobile/app/zero/platform.ts — the RN lockstep twin, asserted verbatim
- packages/platform/tests/fixtures/mcp-manifest/** — inert this sprint
- Any file not explicitly listed in WRITE-ALLOWED

**SUPERSEDES** (existing files this task deliberately changes):

- `tests/unit/public-share-mcp-tools.test.ts`

## CRITICAL CONSTRAINTS (Never tier)

- UNIT_TEST_JUSTIFIED: this task involves pure logic with zero I/O — the property is that one exported constant is DERIVED from another at module evaluation. Its integration-tier proof is MCP-005 AC-1 and AC-4 in wave B, over the real MCP wire against real Postgres. This task is NOT complete on its unit proof alone.

- MUST keep `PUBLIC_DOCS_ORIGIN` as the literal `https://docs.holocrnlib.com`. The cutover changes WHICH WORKER serves that hostname, not the hostname. `tests/unit/public-share-mcp-tools.test.ts:81-82`, `tests/unit/public-share-mcp-tools-rn-parity.test.ts:81-82` and `tests/integration/s-rewrite-02-documents-cluster.test.ts:97-111` all pin it and must stay green with assertions UNCHANGED. If any part of this work would change that string, STOP and escalate — do not amend the tests.

- STRICTLY EXACTLY ONE new `it()` block may be added to `tests/unit/public-share-mcp-tools.test.ts`. Committed gate step 9 pins the tail at `Tests  4 passed (4)`. AC-3's type assertions ride INSIDE that one case via `expectTypeOf`, which adds no test count. A fifth `it()` breaks a committed gate step.

- NEVER add a workspace dependency on `@holocron/platform` to `packages/mcp/package.json` to make an import work — that changes the rehost's bundling. `@holocron/mcp-unified` does not depend on the platform, so the rehost keeps a lockstep TWIN exported from the side-effect-free `storage.ts`, guarded by a parity assertion, exactly as `packages/mobile/app/zero/platform.ts:12` already does.

- NEVER export the rehost const from `stdio.ts` — importing it in a unit test would boot an MCPServer and the test would stop being a pure module read. It goes in `storage.ts`.

- NEVER touch `packages/web/lib/public-reader/unfurl.ts` or `packages/web/lib/env.server.ts`. The web-side origin accessor is EDGE-005's; the platform const is not a `process.env` read, so the two have no shared surface.

## SPECIFICATION

**Objective.** One source owns the promised URL and the returned URL, so they cannot drift.

**Success state.** `pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts` reports `Tests 4 passed (4)` — three pre-existing origin assertions untouched plus one new case asserting the registry description and the stdio rehost description are byte-identical and both contain `PUBLIC_DOCS_ORIGIN`.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — PRIMARY

GIVEN the real registry WHEN `listTools()` is called THEN the `share_document` row's description is strictly equal to the const exported from `public-docs.ts` and contains the `PUBLIC_DOCS_ORIGIN` value, so the promise and the construction are one value.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `tests/unit/public-share-mcp-tools.test.ts`
- **TEST_FUNCTION:** `share_document's promised URL derives from PUBLIC_DOCS_ORIGIN and the rehost twin is in lockstep`
- **TEST_TIER:** `unit`
- **VERIFICATION_SERVICE:** the real vitest unit runner over the real packages/platform and packages/mcp source modules — no mocks, no fixtures, no test doubles
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts`
- **GATE STEPS:** 9

**SCENARIO**

```json
{
  "id": "MCP-004/registry-description-derives-from-the-origin-constant",
  "primary": true,
  "tier": "visible",
  "test_tier": "unit",
  "verification_service": "the real vitest unit runner over the real source modules",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the description stays hardcoded in registry.ts:196 while buildPublicShareUrl reads the const \u2014 the two strings are unchanged relative to each other TODAY, which is precisely why no existing test catches the drift",
      "the derived const is exported but registry.ts still passes its own literal, leaving the registry row disconnected from PUBLIC_DOCS_ORIGIN",
      "listTools() returns a row whose description is an empty string because the const was removed rather than wired"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "registry-and-rehost-modules",
      "action": {
        "actor": "cli",
        "steps": [
          "Import PUBLIC_DOCS_ORIGIN and the exported description const from public-docs.ts",
          "Call listTools() and select the row whose id is share_document",
          "Compare that row's description against the exported const and against PUBLIC_DOCS_ORIGIN"
        ]
      },
      "end_state": {
        "must_observe": [
          "the share_document row's description is `===` the const exported from public-docs.ts, compared as 1 strict equality",
          "the description contains the substring `https://docs.holocrnlib.com`",
          "`buildPublicShareUrl('tok-abc')` returns the literal `https://docs.holocrnlib.com/d/tok-abc`, so the promised prefix and the constructed prefix are 1 shared value"
        ],
        "must_not_observe": [
          "a description string literal in registry.ts containing `docs.holocrnlib.com` with 0 references to PUBLIC_DOCS_ORIGIN",
          "an empty or undefined description on the share_document row",
          "0 occurrences of the origin value in the description"
        ]
      }
    }
  ],
  "unit_test_justified": "This task involves pure logic with zero I/O \u2014 it derives one description constant from PUBLIC_DOCS_ORIGIN and holds a second in lockstep, so there is no service to integrate against. The behavioral proof over the real MCP wire is MCP-005 AC-1 (integration, wave B), which depends on this task; MCP-004 is NOT complete until that AC is green."
}
```

### AC-2

GIVEN the Mastra stdio rehost WHEN its description const is read from `storage.ts` THEN it is byte-identical to the registry's, held in lockstep by an assertion because the MCP package cannot import from the platform.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `tests/unit/public-share-mcp-tools.test.ts`
- **TEST_FUNCTION:** `share_document's promised URL derives from PUBLIC_DOCS_ORIGIN and the rehost twin is in lockstep`
- **TEST_TIER:** `unit`
- **VERIFICATION_SERVICE:** the real vitest unit runner over the real packages/mcp/src/tools/storage.ts module — side-effect free, so nothing boots
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts`
- **GATE STEPS:** 9

**SCENARIO**

```json
{
  "id": "MCP-004/the-stdio-rehost-description-stays-in-lockstep",
  "primary": false,
  "tier": "visible",
  "test_tier": "unit",
  "verification_service": "the real vitest unit runner over the real storage.ts module",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "stdio.ts keeps its own hardcoded sentence \u2014 the two copies are byte-identical today and would remain unchanged, so a drift in one is invisible",
      "the rehost const is exported from stdio.ts instead of storage.ts, so importing it boots an MCPServer and the test stops being a pure module read",
      "the parity assertion is omitted entirely, leaving the twin unguarded exactly as it is now"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "registry-and-rehost-modules",
      "action": {
        "actor": "cli",
        "steps": [
          "Import the exported description const from packages/mcp/src/tools/storage.ts",
          "Compare it against the share_document description returned by the platform's listTools()"
        ]
      },
      "end_state": {
        "must_observe": [
          "the rehost const and the registry description are `===`, 1 strict equality with 0 whitespace or punctuation difference",
          "the rehost const contains the substring `https://docs.holocrnlib.com`",
          "stdio.ts passes that imported const to createTool, so 1 source feeds both"
        ],
        "must_not_observe": [
          "2 divergent description strings, which is the state on current main at registry.ts:196 and stdio.ts:212-213",
          "an empty rehost const",
          "a workspace dependency on @holocron/platform added to packages/mcp/package.json"
        ]
      }
    }
  ]
}
```

### AC-3

GIVEN the typed MCP client WHEN `ShareDocumentOutput` is inspected THEN `shareUrl` is required `string` and `isPublic` is the literal `true`, matching the wire schema, so a consumer cannot be typed into synthesising a fallback URL.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `tests/unit/public-share-mcp-tools.test.ts`
- **TEST_FUNCTION:** `share_document's promised URL derives from PUBLIC_DOCS_ORIGIN and the rehost twin is in lockstep`
- **TEST_TIER:** `unit`
- **VERIFICATION_SERVICE:** the real vitest unit runner with expectTypeOf against the real exported interface, plus the real Zod schema from packages/platform/src/tools/schemas/documents.ts
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts`
- **GATE STEPS:** 9

**SCENARIO**

```json
{
  "id": "MCP-004/the-typed-client-cannot-be-typed-into-constructing-a-share-url",
  "primary": false,
  "tier": "visible",
  "test_tier": "unit",
  "verification_service": "the real vitest unit runner with expectTypeOf plus the real Zod schema",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the interface keeps shareUrl optional \u2014 nothing breaks at runtime, so only a type-level assertion catches it and without one the field stays unchanged",
      "the type is widened to string | undefined to silence a consumer, re-opening the fallback-construction hole CAP-BFF-04 forbids",
      "the Zod schema is loosened to match the weaker client instead of the client being tightened to match the schema"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "registry-and-rehost-modules",
      "action": {
        "actor": "cli",
        "steps": [
          "Assert expectTypeOf<ShareDocumentOutput['shareUrl']>().toEqualTypeOf<string>()",
          "Assert expectTypeOf<ShareDocumentOutput['isPublic']>().toEqualTypeOf<true>()",
          "Parse a payload omitting shareUrl through the real shareDocumentOutputSchema"
        ]
      },
      "end_state": {
        "must_observe": [
          "ShareDocumentOutput['shareUrl'] resolves to exactly `string`, with undefined excluded",
          "ShareDocumentOutput['isPublic'] resolves to the literal type `true`, matching z.literal(true) at documents.ts:53",
          "safeParse of the payload missing shareUrl returns `success: false`"
        ],
        "must_not_observe": [
          "`shareUrl?: string` surviving at packages/mcp/src/tools/storage.ts:46",
          "`isPublic: boolean` surviving at line 44 where the wire pins the literal true",
          "a type assertion that passes because the property was deleted rather than required",
          "an optional or nullable shareUrl, or an empty isPublic type carrying none of the literal true constraint"
        ]
      }
    }
  ]
}
```

### AC-4

GIVEN the three pre-existing pinned assertions WHEN the file runs THEN all three pass unchanged and the file totals exactly four cases, proving the origin string and its React Native twin are untouched.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `tests/unit/public-share-mcp-tools.test.ts`
- **TEST_FUNCTION:** `platform and RN public origins are the same docs.holocrnlib.com host`
- **TEST_TIER:** `unit`
- **VERIFICATION_SERVICE:** the real vitest unit runner over the real platform and React Native origin constants
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts`
- **GATE STEPS:** 9

**SCENARIO**

```json
{
  "id": "MCP-004/the-pinned-origin-string-and-its-rn-twin-are-untouched",
  "primary": false,
  "tier": "visible",
  "test_tier": "unit",
  "verification_service": "the real vitest unit runner over the real origin constants",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the origin const is changed to point at the successor Worker's workers.dev address, breaking all three pinned tests plus s-rewrite-02-documents-cluster.test.ts:97-111",
      "a pre-existing assertion is deleted to make room, leaving the count at 4 while the guardrail is gone",
      "the React Native twin at packages/mobile/app/zero/platform.ts:12 is edited so the lockstep assertion passes against an unchanged-but-wrong pair"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "registry-and-rehost-modules",
      "action": {
        "actor": "cli",
        "steps": [
          "Run the whole file and read the reported case count",
          "Confirm the three pre-existing cases execute with assertions unmodified"
        ]
      },
      "end_state": {
        "must_observe": [
          "the tail reads `Tests  4 passed (4)` \u2014 3 pre-existing plus exactly 1 new",
          "PUBLIC_DOCS_ORIGIN is still `https://docs.holocrnlib.com` and RnPublicDocsOrigin === PUBLIC_DOCS_ORIGIN still holds",
          "buildPublicShareUrl('tok-abc') still returns `https://docs.holocrnlib.com/d/tok-abc`"
        ],
        "must_not_observe": [
          "a tail reading `Tests  5 passed (5)`, which breaks committed gate step 9",
          "any of the 3 pre-existing assertions edited, relaxed or deleted",
          "a changed origin literal such as an empty string or a different hostname"
        ]
      }
    }
  ]
}
```

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify |
|----|---------|-------------------|--------|
| TC-1 | AC-1 | The new case asserts the registry description is === the const exported from public-docs.ts and contains the origin value. | `pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts` |
| TC-2 | AC-2 | The same case asserts the rehost const from storage.ts is byte-identical to the registry description. | `pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts` |
| TC-3 | AC-3 | expectTypeOf pins shareUrl to string and isPublic to true; the schema rejects a payload missing shareUrl. | `pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts` |
| TC-4 | AC-4 | The three pre-existing cases run unmodified and the total is exactly four, matching committed gate step 9. | `pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts` |

## READING LIST

- `packages/platform/src/tools/registry.ts:196` — The hard-coded promise an agent session reads over tools/list — the string this task must stop retyping.
- `packages/platform/src/mcp/executor.ts:1766,1783` — Where the returned shareUrl is actually built, via buildPublicShareUrl over the const.
- `packages/mcp/src/mastra/stdio.ts:212-213` — The byte-identical second copy nobody would think to update.
- `packages/mcp/src/tools/storage.ts:42-47` — The optional shareUrl that invites a BFF fallback — the CAP-BFF-04 gap this task closes.
- `packages/platform/src/tools/schemas/documents.ts:51-56` — The wire schema the typed client must be tightened to match.

## DESIGN

**Pattern.** One file owns the promise and the construction. A package that cannot import the const keeps a lockstep twin guarded by a parity assertion — the pattern packages/mobile/app/zero/platform.ts:12 already establishes.

**Anti-pattern.** Adding a workspace dependency so the rehost can import the const. That changes the rehost's bundling to avoid writing one assertion.

**Interaction notes.**

- The promised URL exists in FIVE hard-coded places, not two: registry.ts:196, stdio.ts:212-213, and packages/platform/tests/fixtures/mcp-manifest/share_document_success.json plus _replay.json. The manifest fixtures are INERT this sprint because the string does not change, and are deliberately out of scope — recorded here so a future origin change knows there are five places.

## AGENT INSTRUCTIONS (TDD flow per AC)

For each AC in order: write the failing assertion FIRST, capture the RED log under `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/`, then implement the minimum that turns it green, then refactor. A file-absence failure (`no tests found`, `MODULE_NOT_FOUND`) is NOT an accepted RED proof — the assertion must fail on a VALUE.

**RED PROOF.** Add the new case asserting the registry description is `===` the const exported from public-docs.ts BEFORE any edit. It fails because no such const exists. Capture to `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/MCP-004-lockstep.red.log`. The log MUST show the assertion failing on a VALUE comparison; a module-not-found crash proves only that an export is missing, not that the two strings are disconnected, and is NOT accepted. To make the value failure observable first, export the derived const from public-docs.ts as step one and leave registry.ts on its literal — the case then fails on two strings that happen to be equal today but are not the same value, which IS the drift.

## VERIFICATION GATES

- **lockstep unit:** `pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts` — exit 0; tail reads `Tests  4 passed (4)`
- **RN parity untouched:** `pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools-rn-parity.test.ts` — exit 0, all passed with assertions unchanged
- **typecheck:** `pnpm --filter platform typecheck && pnpm --filter @holocron/mcp-unified typecheck` — exit 0
- **completion bond (integration):** `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts` — exit 0; tail reads `Tests  3 passed (3)`. This gate belongs to MCP-005 AC-1 in wave B and is reproduced here on purpose: MCP-004's own proof is unit-tier, and CLAUDE.md's testing hierarchy forbids closing a task on unit tests alone. MCP-004 stays OPEN until this command is green. A tail of `3 skipped` means `PLATFORM_IT=1` was unset or Postgres was unreachable — the bond did not run and the task is not closed.

## REVIEW CRITERIA

- Confirm the tail reads exactly `Tests  4 passed (4)` — a fifth case breaks committed gate step 9.
- Do NOT close this task on its unit gates. The completion bond above (MCP-005 AC-1, real MCP wire, real Postgres) is the integration proof of the same claim, and it is the gate that closes MCP-004.
- Confirm PUBLIC_DOCS_ORIGIN is still the literal `https://docs.holocrnlib.com` and all three pinned assertions are byte-unchanged.
- Confirm the rehost const is exported from storage.ts, NOT stdio.ts — importing from stdio.ts boots an MCPServer.
- Confirm no workspace dependency was added to packages/mcp/package.json.
- Confirm shareUrl is REQUIRED and isPublic is the literal true in the typed client, matching the wire schema rather than the schema being loosened.

## DEPENDENCIES

- **Depends on:** —
- **Blocks:** MCP-005

## NOTES

- This task's PRIMARY AC is unit-tier with UNIT_TEST_JUSTIFIED. The rubric reserves that carve-out for supplementary ACs, so it is declared openly rather than hidden: the property under test is pure string derivation with zero I/O, and the behavioural integration proof is MCP-005 AC-1 and AC-4 over the real wire in wave B. The task is explicitly NOT complete on its unit proof alone.

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "MCP-004",
  "tdd_mode": "red_first",
  "supersedes": ["tests/unit/public-share-mcp-tools.test.ts"],
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "registry-and-rehost-modules": {
      "description": "The three real source modules loaded by the vitest unit runner: packages/platform/src/public-docs.ts, packages/platform/src/tools/registry.ts (via listTools()) and packages/mcp/src/tools/storage.ts. No database, no network, no server \u2014 the entrypoint is the real CLI test runner over the real modules.",
      "seed_method": "cli",
      "records": [
        "the unit run resolves listTools() from the real registry, returning a row whose id is share_document",
        "packages/mobile/app/zero/platform.ts exports PUBLIC_DOCS_ORIGIN as the RN lockstep twin, imported by the same test file at line 6",
        "3 pre-existing it() blocks exist in the file before this task starts"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the real registry WHEN `listTools()` is called THEN the `share_document` row's description is strictly equal to the const exported from `public-docs.ts` and contains the `PUBLIC_DOCS_ORIGIN` value, so the promise and the construction are one value.",
      "flow_ref": null,
      "test_file": "tests/unit/public-share-mcp-tools.test.ts",
      "test_function": "share_document's promised URL derives from PUBLIC_DOCS_ORIGIN and the rehost twin is in lockstep",
      "verify": "pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts",
      "test_tier": "unit",
      "verification_service": "the real vitest unit runner over the real packages/platform and packages/mcp source modules \u2014 no mocks, no fixtures, no test doubles",
      "surface_policy": null,
      "unit_test_justified": true,
      "scenario": {
        "id": "MCP-004/registry-description-derives-from-the-origin-constant",
        "primary": true,
        "tier": "visible",
        "test_tier": "unit",
        "verification_service": "the real vitest unit runner over the real source modules",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the description stays hardcoded in registry.ts:196 while buildPublicShareUrl reads the const \u2014 the two strings are unchanged relative to each other TODAY, which is precisely why no existing test catches the drift",
            "the derived const is exported but registry.ts still passes its own literal, leaving the registry row disconnected from PUBLIC_DOCS_ORIGIN",
            "listTools() returns a row whose description is an empty string because the const was removed rather than wired"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "registry-and-rehost-modules",
            "action": {
              "actor": "cli",
              "steps": [
                "Import PUBLIC_DOCS_ORIGIN and the exported description const from public-docs.ts",
                "Call listTools() and select the row whose id is share_document",
                "Compare that row's description against the exported const and against PUBLIC_DOCS_ORIGIN"
              ]
            },
            "end_state": {
              "must_observe": [
                "the share_document row's description is `===` the const exported from public-docs.ts, compared as 1 strict equality",
                "the description contains the substring `https://docs.holocrnlib.com`",
                "`buildPublicShareUrl('tok-abc')` returns the literal `https://docs.holocrnlib.com/d/tok-abc`, so the promised prefix and the constructed prefix are 1 shared value"
              ],
              "must_not_observe": [
                "a description string literal in registry.ts containing `docs.holocrnlib.com` with 0 references to PUBLIC_DOCS_ORIGIN",
                "an empty or undefined description on the share_document row",
                "0 occurrences of the origin value in the description"
              ]
            }
          }
        ],
        "unit_test_justified": "This task involves pure logic with zero I/O \u2014 it derives one description constant from PUBLIC_DOCS_ORIGIN and holds a second in lockstep, so there is no service to integrate against. The behavioral proof over the real MCP wire is MCP-005 AC-1 (integration, wave B), which depends on this task; MCP-004 is NOT complete until that AC is green."
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the Mastra stdio rehost WHEN its description const is read from `storage.ts` THEN it is byte-identical to the registry's, held in lockstep by an assertion because the MCP package cannot import from the platform.",
      "flow_ref": null,
      "test_file": "tests/unit/public-share-mcp-tools.test.ts",
      "test_function": "share_document's promised URL derives from PUBLIC_DOCS_ORIGIN and the rehost twin is in lockstep",
      "verify": "pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts",
      "test_tier": "unit",
      "verification_service": "the real vitest unit runner over the real packages/mcp/src/tools/storage.ts module \u2014 side-effect free, so nothing boots",
      "surface_policy": null,
      "unit_test_justified": true,
      "scenario": {
        "id": "MCP-004/the-stdio-rehost-description-stays-in-lockstep",
        "primary": false,
        "tier": "visible",
        "test_tier": "unit",
        "verification_service": "the real vitest unit runner over the real storage.ts module",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "stdio.ts keeps its own hardcoded sentence \u2014 the two copies are byte-identical today and would remain unchanged, so a drift in one is invisible",
            "the rehost const is exported from stdio.ts instead of storage.ts, so importing it boots an MCPServer and the test stops being a pure module read",
            "the parity assertion is omitted entirely, leaving the twin unguarded exactly as it is now"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "registry-and-rehost-modules",
            "action": {
              "actor": "cli",
              "steps": [
                "Import the exported description const from packages/mcp/src/tools/storage.ts",
                "Compare it against the share_document description returned by the platform's listTools()"
              ]
            },
            "end_state": {
              "must_observe": [
                "the rehost const and the registry description are `===`, 1 strict equality with 0 whitespace or punctuation difference",
                "the rehost const contains the substring `https://docs.holocrnlib.com`",
                "stdio.ts passes that imported const to createTool, so 1 source feeds both"
              ],
              "must_not_observe": [
                "2 divergent description strings, which is the state on current main at registry.ts:196 and stdio.ts:212-213",
                "an empty rehost const",
                "a workspace dependency on @holocron/platform added to packages/mcp/package.json"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the typed MCP client WHEN `ShareDocumentOutput` is inspected THEN `shareUrl` is required `string` and `isPublic` is the literal `true`, matching the wire schema, so a consumer cannot be typed into synthesising a fallback URL.",
      "flow_ref": null,
      "test_file": "tests/unit/public-share-mcp-tools.test.ts",
      "test_function": "share_document's promised URL derives from PUBLIC_DOCS_ORIGIN and the rehost twin is in lockstep",
      "verify": "pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts",
      "test_tier": "unit",
      "verification_service": "the real vitest unit runner with expectTypeOf against the real exported interface, plus the real Zod schema from packages/platform/src/tools/schemas/documents.ts",
      "surface_policy": null,
      "unit_test_justified": true,
      "scenario": {
        "id": "MCP-004/the-typed-client-cannot-be-typed-into-constructing-a-share-url",
        "primary": false,
        "tier": "visible",
        "test_tier": "unit",
        "verification_service": "the real vitest unit runner with expectTypeOf plus the real Zod schema",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the interface keeps shareUrl optional \u2014 nothing breaks at runtime, so only a type-level assertion catches it and without one the field stays unchanged",
            "the type is widened to string | undefined to silence a consumer, re-opening the fallback-construction hole CAP-BFF-04 forbids",
            "the Zod schema is loosened to match the weaker client instead of the client being tightened to match the schema"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "registry-and-rehost-modules",
            "action": {
              "actor": "cli",
              "steps": [
                "Assert expectTypeOf<ShareDocumentOutput['shareUrl']>().toEqualTypeOf<string>()",
                "Assert expectTypeOf<ShareDocumentOutput['isPublic']>().toEqualTypeOf<true>()",
                "Parse a payload omitting shareUrl through the real shareDocumentOutputSchema"
              ]
            },
            "end_state": {
              "must_observe": [
                "ShareDocumentOutput['shareUrl'] resolves to exactly `string`, with undefined excluded",
                "ShareDocumentOutput['isPublic'] resolves to the literal type `true`, matching z.literal(true) at documents.ts:53",
                "safeParse of the payload missing shareUrl returns `success: false`"
              ],
              "must_not_observe": [
                "`shareUrl?: string` surviving at packages/mcp/src/tools/storage.ts:46",
                "`isPublic: boolean` surviving at line 44 where the wire pins the literal true",
                "a type assertion that passes because the property was deleted rather than required",
                "an optional or nullable shareUrl, or an empty isPublic type carrying none of the literal true constraint"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the three pre-existing pinned assertions WHEN the file runs THEN all three pass unchanged and the file totals exactly four cases, proving the origin string and its React Native twin are untouched.",
      "flow_ref": null,
      "test_file": "tests/unit/public-share-mcp-tools.test.ts",
      "test_function": "platform and RN public origins are the same docs.holocrnlib.com host",
      "verify": "pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts",
      "test_tier": "unit",
      "verification_service": "the real vitest unit runner over the real platform and React Native origin constants",
      "surface_policy": null,
      "unit_test_justified": true,
      "scenario": {
        "id": "MCP-004/the-pinned-origin-string-and-its-rn-twin-are-untouched",
        "primary": false,
        "tier": "visible",
        "test_tier": "unit",
        "verification_service": "the real vitest unit runner over the real origin constants",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the origin const is changed to point at the successor Worker's workers.dev address, breaking all three pinned tests plus s-rewrite-02-documents-cluster.test.ts:97-111",
            "a pre-existing assertion is deleted to make room, leaving the count at 4 while the guardrail is gone",
            "the React Native twin at packages/mobile/app/zero/platform.ts:12 is edited so the lockstep assertion passes against an unchanged-but-wrong pair"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "registry-and-rehost-modules",
            "action": {
              "actor": "cli",
              "steps": [
                "Run the whole file and read the reported case count",
                "Confirm the three pre-existing cases execute with assertions unmodified"
              ]
            },
            "end_state": {
              "must_observe": [
                "the tail reads `Tests  4 passed (4)` \u2014 3 pre-existing plus exactly 1 new",
                "PUBLIC_DOCS_ORIGIN is still `https://docs.holocrnlib.com` and RnPublicDocsOrigin === PUBLIC_DOCS_ORIGIN still holds",
                "buildPublicShareUrl('tok-abc') still returns `https://docs.holocrnlib.com/d/tok-abc`"
              ],
              "must_not_observe": [
                "a tail reading `Tests  5 passed (5)`, which breaks committed gate step 9",
                "any of the 3 pre-existing assertions edited, relaxed or deleted",
                "a changed origin literal such as an empty string or a different hostname"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The new case asserts the registry description is === the const exported from public-docs.ts and contains the origin value.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The same case asserts the rehost const from storage.ts is byte-identical to the registry description.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "expectTypeOf pins shareUrl to string and isPublic to true; the schema rejects a payload missing shareUrl.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The three pre-existing cases run unmodified and the total is exactly four, matching committed gate step 9.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts"
    }
  ]
}
-->

## Correction (GATE06-AMEND cycle 4, 2026-09-12)

This task's WRITE-ALLOWED modified a file that already existed at sprint planning time (tests/unit/public-share-mcp-tools.test.ts), which its own REQUIREMENT-CONTRACT never declared in `supersedes`. `flow_coverage_check.py --task-plan` correctly flagged this as `SUPERSEDE_UNDECLARED` when GATE06-AMEND's cycle-4 reconstruction script checked existence against SPRINT.md's own `planned_from_source_sha` rather than inferring from current disk state. The `supersedes` field above has been added retroactively to close the finding; no behavior, code, or acceptance criterion in this task changes.
