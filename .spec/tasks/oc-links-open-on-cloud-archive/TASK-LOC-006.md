# LOC-006 - Fix the fixture path in the archive auth test

================================================================================
TASK: LOC-006 - Fix the fixture path in the archive auth test
================================================================================

TASK_TYPE:  FIX
PRIORITY:   P0
POINTS:     1
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

> Proposed By: cloudflare-workers-implementer
> Sprint: oc-links-open-on-cloud-archive
> Effort: 1 (One test file.)
> Covers: Fixes finding LOC-004-R2.

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

The archive auth test reads the same tools.json without adding a root TypeScript error.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never change the fixture, expected names, assertions or comments.
- Never deploy or access a remote Cloudflare account.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Root compiler diagnostics match origin/main.
- [ ] Both archive test files pass together on local Wrangler.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

LOC-004 is already on main. Its readFileSync call passes a global URL that Node's types reject with TS2769.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: Root diagnostics match origin/main [PRIMARY]
  GIVEN: the two existing TS2345 errors in promotion-gate.e2e.test.ts on origin/main
  WHEN:  pnpm tsc --noEmit runs at the repository root
  THEN:  door-auth.test.ts has no error and only those two errors remain at lines 785 and 786

AC-2: The auth test keeps its behavior
  GIVEN: the committed pre-split tools.json
  WHEN:  door-auth.test.ts runs with door-search.test.ts
  THEN:  the file read, expected names and every assertion are unchanged and both door-auth cases pass

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/archive/tests/sprint-01/door-auth.test.ts (MODIFY)

writeProhibited:
- packages/archive/src/ — Product behavior stays unchanged.
- packages/archive/tests/harness/ — Keep the harness and capture intact.
- packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts — Its two type errors predate this sprint and belong to another task.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Limit the diff to the path imports and resolving tools.json relative to import.meta.url.

Ask First:
- Any change beyond that path fix.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/archive/tests/sprint-01/door-auth.test.ts (MODIFY) — Pass a filesystem path to readFileSync.

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/archive/tests/sprint-01/door-search.test.ts [PRIMARY PATTERN] — HERE and PRE_SPLIT_TOOLS
2. packages/archive/tests/sprint-01/door-auth.test.ts — PRE_SPLIT_TOOLS and DOOR-005

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

Changes to the catalog, other tests or compiler settings.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- Neither door test appears in the compiler output. Both files pass together.

Should check:
- The diff preserves the UTF-8 read, names, assertions and comments.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Save root compiler output before and after the fix. Use node:path and fileURLToPath from node:url as in door-search.test.ts. Compare the remaining errors with origin/main.

- corepack pnpm@9.15.4 tsc --noEmit
- corepack pnpm@9.15.4 run typecheck
- corepack pnpm@9.15.4 run lint
- corepack pnpm@9.15.4 exec biome check packages/archive/tests/sprint-01/door-auth.test.ts
- corepack pnpm@9.15.4 -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts tests/sprint-01/door-search.test.ts

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** None

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "guardrails": {
    "write_allowed": [
      "packages/archive/tests/sprint-01/door-auth.test.ts (MODIFY)"
    ],
    "write_prohibited": [
      "packages/archive/src/ (Product behavior stays unchanged.)",
      "packages/archive/tests/harness/ (Keep the harness and capture intact.)",
      "packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts (Its two type errors predate this sprint and belong to another task.)"
    ]
  },
  "requirements": [
    {
      "description": "Root pnpm tsc --noEmit reports no error in door-auth.test.ts and only the two TS2345 errors in promotion-gate.e2e.test.ts at lines 785 and 786 already on origin/main.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "The file read, expected names and every assertion are unchanged. Both door-auth cases pass in the same run as door-search.test.ts.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [],
  "task_id": "LOC-006",
  "task_type": "FIX",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->
