# Task READ02-011: Pin the .dark / prefers-color-scheme parity the tokens file claims but never checked
> Status: 🟡 In Progress
> Cycle: 1
> Updated: 2026-09-04T22:23:42Z
> Sprint: [Sprint 02](./SPRINT.md)
> Depends on: [FIX-WEB-VITEST-CONFIG](./FIX-WEB-VITEST-CONFIG.md) (orchestrator-written follow-up, cycle 1 blocker: vitest under packages/web dies on vite.config.ts before any test loads)

## What this does

A single test asserts the two dark blocks are byte-equivalent in property set and values, passes against the current file, and prints an actionable three-way diff when a future token edit touches one block and not the other.

## Why

Convert an invariant that `tokens.css` asserts in a comment — and that nothing has ever checked — into an enforceable test, before this sprint and five later ones edit that file.

## How to verify

`pnpm --filter @holocron/web exec vitest run styles/__tests__/token-parity.test.ts`

## Scope

- packages/web/styles/__tests__/token-parity.test.ts (NEW)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 02](./SPRINT.md)
> Status: Backlog
> Assignee: `frontend-designer`
> Priority: P2
> Points: 2
> Wave: A
> Task type: TEST
> Proposed by: `nextjs-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

> **Dark task.** GREEN on write and therefore incapable of being a RED proof. I diffed the two blocks against HEAD 33112a31: 50 properties each, zero keys unique to either side, zero value mismatches — the drift the tokens.css header comment warns about does not exist today. It is a pure-function regression guard over static CSS text with zero I/O (UNIT_TEST_JUSTIFIED) and has no rendered surface a stranger can observe, so no human step can honestly exercise it.

## Critical constraints

- **MUST:** Read `styles/tokens.css` as text and extract the property maps of the `.dark` rule and the `:root` rule nested inside `@media (prefers-color-scheme: dark)`.
- **MUST:** Assert equal key sets AND equal values, with a failure message that prints the three differences separately: keys only in `.dark`, keys only in the media block, and keys present in both whose values differ.
- **MUST:** Normalise whitespace inside multi-line values (the gradient and shadow tokens span lines) before comparing, so a reformat does not read as drift.
- **MUST:** Fail loudly if either block cannot be located, rather than passing vacuously on an empty match — a regex that silently matches nothing is the failure mode that makes this whole test worthless.
- **NEVER:** NEVER launch a browser, mount a component, or import anything from `app/` or `components/`.
- **NEVER:** NEVER compare the LIGHT `:root` block to either dark block. Light and dark values differ by design; only the two DARK blocks are required to be identical.
- **NEVER:** NEVER edit `styles/tokens.css` to make the test pass. If the test fails, the tokens have drifted and the tokens are what is wrong.
- **STRICTLY:** One new test file. No source changes, no new dependency.

## Specification

**Objective:** Convert an invariant that `tokens.css` asserts in a comment — and that nothing has ever checked — into an enforceable test, before this sprint and five later ones edit that file.

**Success state:** A single test asserts the two dark blocks are byte-equivalent in property set and values, passes against the current file, and prints an actionable three-way diff when a future token edit touches one block and not the other.

## Done when

- [ ] AC-1: GIVEN `styles/tokens.css` WHEN the parser runs THEN it returns two non-empty property maps, and the test fails with a named error if either map is empty
- [ ] AC-2: GIVEN the two extracted maps WHEN their key sets are compared THEN the symmetric difference is empty
- [ ] AC-3: GIVEN the two extracted maps WHEN each shared key's whitespace-normalised value is compared THEN no key differs
- [ ] AC-4: GIVEN a copy of the file with one property removed from the media block and one value altered in `.dark` WHEN the same assertions run against it THEN the test fails and the message names the missing key and the differing key with both values, rather than reporting only that two objects are unequal
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Acceptance criteria

### AC-1: Both blocks are located [PRIMARY]

- **GIVEN:** `styles/tokens.css`
- **WHEN:** the parser runs
- **THEN:** it returns two non-empty property maps, and the test fails with a named error if either map is empty
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-2: The property sets are identical

- **GIVEN:** the two extracted maps
- **WHEN:** their key sets are compared
- **THEN:** the symmetric difference is empty
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-3: The values are identical

- **GIVEN:** the two extracted maps
- **WHEN:** each shared key's whitespace-normalised value is compared
- **THEN:** no key differs
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-4: A drift fails with an actionable message

- **GIVEN:** a copy of the file with one property removed from the media block and one value altered in `.dark`
- **WHEN:** the same assertions run against it
- **THEN:** the test fails and the message names the missing key and the differing key with both values, rather than reporting only that two objects are unequal
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 |  | AC-1, AC-2, AC-3 | `pnpm --filter @holocron/web exec vitest run styles/__tests__/token-parity.test.ts` |
| TC-2 |  | AC-4 | `pnpm --filter @holocron/web exec vitest run styles/__tests__/token-parity.test.ts` |

## Reading list

- packages/web/styles/tokens.css lines 9-11 — the prose invariant this test makes real, including its reference to a 'pure-function drift test' that has never existed
- packages/web/styles/tokens.css ~line 146 (`.dark`) and ~line 212 (`@media (prefers-color-scheme: dark)`) — the two blocks under comparison
- DESIGN-005 — the task editing this file in the same sprint; this guard exists mainly to protect that edit and its successors

## Guardrails

**WRITE-ALLOWED**

- packages/web/styles/__tests__/token-parity.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/web/styles/tokens.css
- packages/web/app/**
- packages/web/components/**
- packages/web/e2e/**

## Design

A text parser rather than a rendered comparison, deliberately. Rendering both themes and diffing computed styles would need a browser, would be slow, and would only observe the properties some component happens to consume — the invariant is about the file declaring both blocks identically, including properties nothing reads yet. AC-4 exists because a parity test whose regex silently matches nothing passes forever while checking nothing; the mutated-copy case is the smallest thing that proves the comparison can actually fail.

## Boundary contracts

- The invariant is exactly the one `styles/tokens.css` lines 9-11 already assert in prose: the `.dark` block and the `@media (prefers-color-scheme: dark) :root` block declare an identical property set with identical values. `.dark` serves the class-locked operator shell; the media block serves the public tree. This test makes that prose enforceable.
- The test parses CSS as text and performs no rendering, no DOM and no I/O beyond reading one file.

## Evidence gates

- `pnpm --filter @holocron/web exec vitest run styles/__tests__/token-parity.test.ts` exits 0 against the committed file
- The same run reports the mutated-copy case detecting exactly two differences
- The extracted property count is asserted to be greater than zero, so the test cannot pass vacuously

## Review criteria

- Every AC has real RED evidence and independently reproducible GREEN evidence.
- Tests exercise the named real service and fail if that integration breaks.
- No core behavior is mocked, stubbed, skipped, or replaced with test-only instrumentation.
- The implementation stays within WRITE-ALLOWED and preserves every critical constraint.
- The reviewer records `APPROVED` or actionable `NEEDS_FIXES` findings tied to evidence.

## Dependencies

### Depends on

- none

### Blocks

- none

## Notes

- Recorded honestly: this test passes on the day it is written. Measured at HEAD 33112a31 the two blocks already agree exactly — 50 properties each, zero drift. Its value is entirely forward-facing, protecting DESIGN-005's edit this sprint and five more sprints after it. It is not, and must not be presented as, a RED proof for any acceptance criterion.

- DESIGN-005 changes the LIGHT `--paper-ink-muted` value this sprint. That is not drift and must not make this test fail: light and dark values differ by design, and only the two dark blocks are compared.

### PRD references

- 10-technical-requirements/07-ui-infrastructure.md (stability: CONSTITUTION)
- 06-uc-read.md — UC-READ-02 AC-2

### Coding standards

- No new dependency. Node's `fs` plus a regex is sufficient; do not add a CSS parser for two rule blocks.
- Resolve the file path relative to the test file, not to `process.cwd()`, so the test passes from any working directory.
- The failure message is the deliverable as much as the assertion — a bare `toEqual` diff over 50 properties is unreadable at 3am.

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ02-011",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": false
  },
  "fixtures": {
    "tokens-css-current": {
      "description": "`packages/web/styles/tokens.css` as committed, carrying a `.dark` rule and an `@media (prefers-color-scheme: dark) :root` rule",
      "seed_method": "committed-file",
      "records": [
        "measured at HEAD 33112a31: 50 custom properties in each block, zero keys unique to either, zero value mismatches"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN `styles/tokens.css` WHEN the parser runs THEN it returns two non-empty property maps, and the test fails with a named error if either map is empty",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the two extracted maps WHEN their key sets are compared THEN the symmetric difference is empty",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the two extracted maps WHEN each shared key's whitespace-normalised value is compared THEN no key differs",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN a copy of the file with one property removed from the media block and one value altered in `.dark` WHEN the same assertions run against it THEN the test fails and the message names the missing key and the differing key with both values, rather than reporting only that two objects are unequal",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-1, AC-2, AC-3",
      "verify": "pnpm --filter @holocron/web exec vitest run styles/__tests__/token-parity.test.ts"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec vitest run styles/__tests__/token-parity.test.ts"
    }
  ]
}
-->
