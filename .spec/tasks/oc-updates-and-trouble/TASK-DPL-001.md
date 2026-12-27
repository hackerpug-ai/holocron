================================================================================
TASK: DPL-001 - Take the promotion keys from Doppler and leave no ungated deploy command in the archive package
================================================================================

TASK_TYPE:  FIX
PRIORITY:   P1
POINTS:     3
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

> Proposed By: cloudflare-workers-planner
> Sprint: oc-updates-and-trouble
> Effort: 1 (Each change is small and named, and the refusals can be checked without a login, but it spans two promotion scripts, two proofs, a package command and two documents that operators and the release workflow rely on.)
> Covers: UC-ARCH-05/AC-2

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

Both promotion gates take their secrets from the environment that Doppler fills, and the archive has no shorter command that skips its gate.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never deploy, promote or roll back a production or preview Worker to prove this task.
- Never print, log, write to a file or pass as an argument the value of a key or the canary token.
- Never let a missing key or canary fall through to an upload.
- Do not change the order, percentages, checks or rollback of either promotion.
- Do not run the canary or website-promotion proofs live: they change production pages and move production readers.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Each supported variable gets the archive promotion past its key check, and PROMOTE_KEY wins.
- [ ] With neither set, a .env holding the key is ignored and the refusal names Doppler.
- [ ] The website promotion without CANARY_TOKEN refuses before building and names Doppler.
- [ ] Neither live proof reads a .env, and each names a missing variable before touching production.
- [ ] The archive's deploy and promote commands run the same gate.
- [ ] AGENTS.md and the archive README describe that path, and the tests that read them pass.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: Both promotion gates are built and strict on main. promote-archive.mjs takes PROMOTE_KEY from the environment, else HOLO_KEY_PROMOTION from a .env file only, so `doppler run` with that name set is refused with 'set PROMOTE_KEY, or HOLO_KEY_PROMOTION in …/.env' (observed 2026-12-27, exit 2). The website promotion's missing-canary message says the value is kept in the operator's .env. The website proof loads .env from two checkouts, and the canary proof tells the reader to append to .env. In packages/archive, `deploy` is still a bare `wrangler deploy` and the README gives that command for production, while the website's `deploy` is the gated one.

Gap: The .env was retired on 2026-11-23, so these messages send the operator to a file that must not exist. The archive's plain deploy command still puts an unjudged version in front of every caller, which is the failure AC-2 exists to prevent.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: The archive promotion takes its key from the environment [PRIMARY]
  GIVEN: PROMOTE_KEY set, or only HOLO_KEY_PROMOTION set as `doppler run` supplies it, or both
  WHEN:  a promotion is started
  THEN:  it goes past its key check with that key, PROMOTE_KEY winning when both are set, and the key appears in no output, argument or file

AC-2: A leftover .env changes nothing
  GIVEN: neither variable set, and a .env in the checkout that holds HOLO_KEY_PROMOTION
  WHEN:  a promotion is started
  THEN:  it exits 2 before any Cloudflare call, names both variables and Doppler project holocron, config dev, and does not send the operator to a .env

AC-3: The website promotion points at Doppler too
  GIVEN: CANARY_TOKEN not set
  WHEN:  the website promotion is started
  THEN:  it exits 1 before it builds or uploads, and names Doppler project holocron, config dev as the place to get the value

AC-4: The live website and canary proofs read only the environment
  GIVEN: a checkout with a .env that holds canary values, and none of them in the environment
  WHEN:  the canary-page proof or the website-promotion proof is started
  THEN:  it fails before it touches production and names the missing variable and Doppler; with the variables supplied it behaves as before

AC-5: The archive's deploy command is the gated one
  GIVEN: the archive package's published commands
  WHEN:  an operator runs its deploy command, the name that is already gated in the website package
  THEN:  it runs the same promotion as `promote`: judged on its own address first, then moved in steps, with the same refusals and exit codes

AC-6: The written procedure matches
  GIVEN: AGENTS.md and the archive README
  WHEN:  an operator follows them to update the archive
  THEN:  they give the promotion as the way to update either stack, say the key comes from Doppler, and keep a direct wrangler deploy only for creating a stack that has no version yet


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/archive/scripts/promote-archive.mjs (MODIFY)
- packages/web/scripts/promote-web-version.mjs (MODIFY)
- packages/archive/tests/sprint-06/promote-target.test.ts (MODIFY)
- packages/archive/tests/sprint-06/rdr-001-canary-page.e2e.test.ts (MODIFY)
- packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts (MODIFY)
- packages/archive/package.json (MODIFY)
- packages/archive/README.md (MODIFY)
- AGENTS.md (MODIFY)
- docs/code-quality/known-problems.md (MODIFY)

writeProhibited:
- packages/archive/tests/sprint-06/j-operate.e2e.test.ts — DRL-001 owns the drill.
- .github/workflows/ — The releases already pass PROMOTE_KEY and CANARY_TOKEN from their GitHub environments and call the gated commands.
- packages/archive/tests/sprint-01/ — Its one .env reader falls back to the ambient login, so it does not depend on the file. Another outcome's check also pins one README line.
- packages/web/scripts/canary-page.mjs — It already reads only the environment.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Keep the names PROMOTE_KEY and HOLO_KEY_PROMOTION: the gate, the release workflow and AGENTS.md use them.
- Keep every printed line that a gate step reads, unchanged.
- Keep `wrangler deploy --env preview` named in the README, as the command that first creates that stack.
- Remove the closed 'ungated deploy' entry from docs/code-quality/known-problems.md.
- Pass the commit hooks and commit the work.

Ask First:
- Adding a Doppler call inside a script: the operator or `doppler run` supplies the environment.
- Changing packages/web's deploy:preview, whose gating the known-problems list records as undecided.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/archive/scripts/promote-archive.mjs (MODIFY): The key read from the environment only, and a refusal that names Doppler
- packages/web/scripts/promote-web-version.mjs (MODIFY): The missing-canary refusal names Doppler
- packages/archive/tests/sprint-06/promote-target.test.ts (MODIFY): Checks for the key sources, precedence and the ignored .env
- packages/archive/tests/sprint-06/rdr-001-canary-page.e2e.test.ts (MODIFY): The missing-variable message names Doppler
- packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts (MODIFY): No .env loader; the environment only
- packages/archive/package.json (MODIFY): deploy runs the promotion
- packages/archive/README.md (MODIFY): The promotion as the update path for both stacks
- AGENTS.md (MODIFY): The key source in § Archive Worker changes and § Secret index
- docs/code-quality/known-problems.md (MODIFY): The ungated archive deploy entry removed

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/archive/scripts/promote-archive.mjs
   - Lines: 140-265
   - Focus: checkKey reads .env, and never looks at HOLO_KEY_PROMOTION in the environment
2. packages/archive/tests/sprint-06/promote-target.test.ts [PRIMARY PATTERN]
   - Focus: The cheap pattern: the real script with credentials Cloudflare refuses, so nothing can deploy
3. packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts
   - Lines: 130-185
   - Focus: repoEnv loads .env from this checkout and the primary one
4. tests/monorepo-packages-layout.test.ts
   - Lines: 100-140
   - Focus: What AGENTS.md § Deploy Policy must still say, and in which order
5. packages/archive/tests/sprint-01/door021-preview.e2e.test.ts
   - Lines: 265-280
   - Focus: The README line that check looks for

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Issuing the promotion client or writing its key to Doppler: gate step 13 does both.
- Other scripts outside the promotion gates that can still source a .env when one exists.
- Import guards, a shared wrangler resolver, and other refactors listed in docs/code-quality/known-problems.md.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- No key can reach stdout, stderr, argv or a file on any path, refusals included.
- Nothing under write_allowed still reads a .env.
- Both archive commands refuse the same bad candidate; neither can skip the check.
- No production or preview Worker was changed as evidence.

Should check:
- The ignored-.env check uses a real file and cleans it up on every path.
- The release-archive command still works unchanged.
- AGENTS.md and the README agree with each other.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** RDR-004 (Builds on the Doppler-only website promotion script and sprint-06 web proofs landed by RDR-004 without write conflicts), MST-001 (Builds on the AGENTS.md and known-problems.md monitor status updates landed by MST-001 without write conflicts)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "exclusive_resources": [
    "file:AGENTS.md",
    "file:docs/code-quality/known-problems.md"
  ],
  "guardrails": {
    "write_allowed": [
      "packages/archive/scripts/promote-archive.mjs (MODIFY)",
      "packages/web/scripts/promote-web-version.mjs (MODIFY)",
      "packages/archive/tests/sprint-06/promote-target.test.ts (MODIFY)",
      "packages/archive/tests/sprint-06/rdr-001-canary-page.e2e.test.ts (MODIFY)",
      "packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts (MODIFY)",
      "packages/archive/package.json (MODIFY)",
      "packages/archive/README.md (MODIFY)",
      "AGENTS.md (MODIFY)",
      "docs/code-quality/known-problems.md (MODIFY)"
    ],
    "write_prohibited": [
      "packages/archive/tests/sprint-06/j-operate.e2e.test.ts (DRL-001 owns the drill.)",
      ".github/workflows/ (The releases already pass PROMOTE_KEY and CANARY_TOKEN from their GitHub environments and call the gated commands.)",
      "packages/archive/tests/sprint-01/ (Its one .env reader falls back to the ambient login, so it does not depend on the file. Another outcome's check also pins one README line.)",
      "packages/web/scripts/canary-page.mjs (It already reads only the environment.)"
    ]
  },
  "requirements": [
    {
      "description": "The candidate check's key comes from PROMOTE_KEY, else HOLO_KEY_PROMOTION, both read from the process environment only.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "The archive promotion never reads a .env, and its refusal says where the key lives now.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "The website promotion still fails closed without a canary, and its message no longer names a .env.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "No sprint-06 proof loads a .env from this checkout or the primary one.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    },
    {
      "description": "No package command of packages/archive puts an unjudged version at 100% of traffic.",
      "id": "AC-5",
      "type": "acceptance_criterion"
    },
    {
      "description": "The deploy documentation names one gated path and one source for its key, and existing checks on those two documents still pass.",
      "id": "AC-6",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/archive/scripts/promote-archive.mjs",
    "packages/web/scripts/promote-web-version.mjs",
    "packages/archive/tests/sprint-06/promote-target.test.ts",
    "packages/archive/tests/sprint-06/rdr-001-canary-page.e2e.test.ts",
    "packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts",
    "packages/archive/package.json",
    "packages/archive/README.md",
    "AGENTS.md",
    "docs/code-quality/known-problems.md"
  ],
  "task_id": "DPL-001",
  "task_type": "FIX",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->
