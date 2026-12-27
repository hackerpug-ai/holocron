================================================================================
TASK: RDR-004 - Point the website promotion and canary commands at Doppler, and stop their proofs reading .env
================================================================================

TASK_TYPE:  FIX
PRIORITY:   P1
POINTS:     2
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

> Proposed By: nextjs-planner
> Sprint: oc-updates-and-trouble
> Effort: 1 (The edits are named messages and one named .env loader, provable offline, but they span two scripts and two test files in two packages, so the reach is not narrow.)
> Covers: UC-ARCH-05/AC-4

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

With a value missing, the website promotion, the canary commands and their live proofs stop before touching production and send the operator to Doppler, and none of them reads a .env file.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never run the RDR-003 cases with a CANARY_TOKEN set, not even a fake one, on a machine logged in to Cloudflare: RDR-003-AC2 uploads a real version to the production website Worker.
- Never run canary-page.mjs create, break or restore with real credentials, and never run RDR-001-AC1 with them: they write to production, and a break raises a real alert on the owner's phone.
- Never print, log or commit a secret value. Messages carry variable names and the Doppler project and config only.
- Do not create a .env file in the primary checkout. A proof that needs one uses a throwaway checkout or copy and removes it.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] The promotion command without CANARY_TOKEN exits 1 before any child process, with an error that names the variable and Doppler holocron/dev
- [ ] status, break and restore with a missing value exit 1 before any HTTP request, name the variable and Doppler holocron/dev, and do not suggest create
- [ ] Neither live proof reads a .env file, and both fail by name when a value is missing
- [ ] The changed tests, typecheck and the applicable lint pass

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: The canary commands, the content-aware poller and the website promotion are on main. Run on 2026-12-27 without values: promote-web-version.mjs exits 1 and says CANARY_TOKEN is in RDR-001's Handoff and the operator's .env; canary-page.mjs status and break exit 1 and say to run create once. rdr-003-web-promotion.e2e.test.ts fills its environment from .env in this checkout or the primary one, and rdr-001-canary-page.e2e.test.ts tells the reader to append values to .env. The values moved to Doppler project holocron, config dev, on 2026-11-23 and .env was deleted; the RDR-001 task record was dropped when this outcome restarted.

Gap: Both sources the promotion error names are gone. The canary error is worse: an operator who has not exported the values also lacks CANARY_DOCUMENT_ID, the only thing that stops create, so following the advice makes a second canary that the monitor does not watch. The RDR-003 proof can still take values from a stray .env.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: The website promotion refuses without its canary token and says where the token lives [PRIMARY]
  GIVEN: CANARY_TOKEN is unset or blank
  WHEN:  the operator runs the website promotion command
  THEN:  it exits 1 before any build, Wrangler call or upload, prints nothing on stdout, and its error names CANARY_TOKEN and Doppler project holocron, config dev; it mentions neither a .env file nor RDR-001's Handoff

AC-2: A canary command with a missing value points to Doppler, not to making a second canary
  GIVEN: HOLO_KEY_MCP, CANARY_TOKEN or CANARY_DOCUMENT_ID is unset or blank and the command needs it
  WHEN:  the operator runs status, break or restore
  THEN:  it exits 1 before any HTTP request, prints nothing on stdout, and its error names the missing variable and Doppler project holocron, config dev; it does not tell the operator to run create, because the production canary already exists

AC-3: The live website proofs take their values from the process environment only
  GIVEN: a .env file that defines CANARY_TOKEN, CANARY_DOCUMENT_ID and HOLO_KEY_MCP exists in the checkout or the primary checkout, and none of the three is set in the process environment
  WHEN:  the RDR-001 and RDR-003 proofs run
  THEN:  the file changes nothing: each case fails by naming a variable that is missing and Doppler project holocron, config dev, and no case reads the canary, starts Wrangler or edits production


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/web/scripts/promote-web-version.mjs (MODIFY)
- packages/web/scripts/canary-page.mjs (MODIFY)
- packages/archive/tests/sprint-06/rdr-001-canary-page.e2e.test.ts (MODIFY)
- packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts (MODIFY)
- packages/archive/tests/sprint-06/rdr-004-missing-secrets.test.ts (NEW)

writeProhibited:
- packages/web/scripts/poll-circulating-token.sh — It already samples at the chosen interval and checks content; its live proof passed on 2026-12-27.
- packages/web/scripts/lib/canary.mjs — The marker and the page reader are the shared contract with the promotion check and the monitor.
- packages/web/proxy.ts — Version stamping and per-version caching already work in production and serve every reader.
- packages/archive/tests/sprint-06/j-operate.e2e.test.ts — Removing its hive leg is another specialist's task in this outcome.
- packages/archive/scripts/promote-archive.mjs — The archive promotion's own .env fallback belongs to the archive specialists.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Keep every stdout line the gate reads byte for byte: refused, promoted, rollback, canary and canary edited.
- Keep both commands' behaviour unchanged when their values are supplied, including create's refusal when CANARY_DOCUMENT_ID is set.
- Update the header comments that state the old source of the values together with the messages.
- Run the hooks and commit; never bypass them.

Ask First:
- Changing what create does, beyond its wording
- Making either command call Doppler itself instead of reading its environment

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/web/scripts/promote-web-version.mjs (MODIFY): The missing-token refusal and its header comment name Doppler holocron/dev.
- packages/web/scripts/canary-page.mjs (MODIFY): The three missing-value refusals name Doppler holocron/dev and no longer suggest create.
- packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts (MODIFY): The .env loader is gone; values come from the process environment, with a Doppler remedy.
- packages/archive/tests/sprint-06/rdr-001-canary-page.e2e.test.ts (MODIFY): The missing-value remedy names Doppler instead of appending lines to .env.
- packages/archive/tests/sprint-06/rdr-004-missing-secrets.test.ts (NEW): Offline proof of the refusals, needing no credential and no network.

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/web/scripts/promote-web-version.mjs
   - Lines: 42-62, 255-270
   - Focus: The honesty contract in the header and the missing CANARY_TOKEN refusal
2. packages/web/scripts/canary-page.mjs
   - Lines: 36-60, 111-148, 322-331
   - Focus: The three missing-value checks, and create, whose only guard against a second canary is CANARY_DOCUMENT_ID in the environment
3. packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts
   - Lines: 130-180
   - Focus: repoEnv, which reads .env from this checkout and the primary one, and requireEnv
4. packages/archive/tests/sprint-06/rdr-001-canary-page.e2e.test.ts [PRIMARY PATTERN]
   - Lines: 38-100
   - Focus: CREATE_ONCE and requireEnv; RDR-001-AC3 shows how this lane spawns the script for an offline refusal
5. AGENTS.md
   - Lines: 29-60
   - Focus: Secret index: .env is retired and the names live in Doppler holocron/dev

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- The canary, poller and website promotion behaviour, which is already built
- Removing the hive leg from the J-OPERATE rehearsal and its scenario
- The archive promotion script and its key
- packages/web/scripts/capture-circulating-baseline.sh, an earlier cutover tool that sources .env only if one exists and works from exported values
- Splitting the promotion script into importable parts

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- No path in the two commands or the two proofs reads a .env file
- Every missing-value error names the variable and Doppler project holocron, config dev, and none suggests create to an operator who lacks the exported values
- The refusals happen before any child process or HTTP request, proved by running the real commands
- No gate-read stdout line changed and no secret value appears in code, tests or logs

Should check:
- The new test needs no credential or network and fails against the old messages
- The diff to the two commands is limited to messages and comments

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** None

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "guardrails": {
    "write_allowed": [
      "packages/web/scripts/promote-web-version.mjs (MODIFY)",
      "packages/web/scripts/canary-page.mjs (MODIFY)",
      "packages/archive/tests/sprint-06/rdr-001-canary-page.e2e.test.ts (MODIFY)",
      "packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts (MODIFY)",
      "packages/archive/tests/sprint-06/rdr-004-missing-secrets.test.ts (NEW)"
    ],
    "write_prohibited": [
      "packages/web/scripts/poll-circulating-token.sh (It already samples at the chosen interval and checks content; its live proof passed on 2026-12-27.)",
      "packages/web/scripts/lib/canary.mjs (The marker and the page reader are the shared contract with the promotion check and the monitor.)",
      "packages/web/proxy.ts (Version stamping and per-version caching already work in production and serve every reader.)",
      "packages/archive/tests/sprint-06/j-operate.e2e.test.ts (Removing its hive leg is another specialist's task in this outcome.)",
      "packages/archive/scripts/promote-archive.mjs (The archive promotion's own .env fallback belongs to the archive specialists.)"
    ]
  },
  "requirements": [
    {
      "description": "Given CANARY_TOKEN is unset or blank, when the operator runs the website promotion command, then it exits 1 before any build, Wrangler call or upload, prints nothing on stdout, and its error names CANARY_TOKEN and Doppler project holocron, config dev; it mentions neither a .env file nor RDR-001's Handoff.",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "Given HOLO_KEY_MCP, CANARY_TOKEN or CANARY_DOCUMENT_ID is unset or blank and the command needs it, when the operator runs status, break or restore, then it exits 1 before any HTTP request, prints nothing on stdout, and its error names the missing variable and Doppler project holocron, config dev; it does not tell the operator to run create, because the production canary already exists.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "Given a .env file that defines CANARY_TOKEN, CANARY_DOCUMENT_ID and HOLO_KEY_MCP exists in the checkout or the primary checkout, and none of the three is set in the process environment, when the RDR-001 and RDR-003 proofs run, then the file changes nothing: each case fails by naming a variable that is missing and Doppler project holocron, config dev, and no case reads the canary, starts Wrangler or edits production.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/web/scripts/promote-web-version.mjs",
    "packages/web/scripts/canary-page.mjs",
    "packages/archive/tests/sprint-06/rdr-001-canary-page.e2e.test.ts",
    "packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts"
  ],
  "task_id": "RDR-004",
  "task_type": "FIX",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "3bb84955de3feaa2d40b1905f02966419ee24067",
  "task": "RDR-004",
  "test_summary": {
    "changed_files": [
      "packages/archive/tests/sprint-06/rdr-001-canary-page.e2e.test.ts",
      "packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts",
      "packages/archive/tests/sprint-06/rdr-004-missing-secrets.test.ts",
      "packages/web/scripts/canary-page.mjs",
      "packages/web/scripts/promote-web-version.mjs"
    ],
    "risks": [
      "The sprint driver assigns independent review of this exact commit after handoff. Production verification follows landing. No deployment or live drill was attempted.",
      "Automatic approval safeguards rejected temporary cleanup because of protected filenames and force-delete restrictions. The export, test fixtures and temporary tooling remain under $TMPDIR/rdr004.Ggp9GW73. The isolated .env fixtures were removed."
    ],
    "summary": "Before the fixes, AC1 failed on retired handoff and .env advice, all eight AC2 cases failed on missing or unsafe guidance, and AC3 exposed stale remedies in both live proofs. The commands now name the missing variable and Doppler project holocron, config dev. RDR-003 no longer loads .env. All 11 cases passed on the unchanged candidate, including both isolated .env locations. The initial hook errors were resolved with NODE_ENV and temporary Fallow 3.20.0. Root lint initially skipped the .cache worktree and passed on a matching export. Six unit tests initially failed on /var versus /private/var paths. The suite passed with a resolved TMPDIR.",
    "tests": [
      {
        "command": "pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-004-missing-secrets.test.ts -t RDR-004-AC1",
        "output": "1 passed, 10 filtered out.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-004-missing-secrets.test.ts -t RDR-004-AC2",
        "output": "8 passed, 3 filtered out.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-004-missing-secrets.test.ts -t RDR-004-AC3",
        "output": "2 passed, 9 filtered out. Each run checked all five proof cases.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-004-missing-secrets.test.ts",
        "output": "11 passed, exit 0.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-004-missing-secrets.test.ts tests/sprint-06/forward-only-migrations.test.ts",
        "output": "12 passed across 2 files.",
        "result": "pass"
      },
      {
        "command": "node --check packages/web/scripts/canary-page.mjs && node --check packages/web/scripts/promote-web-version.mjs",
        "output": "Both exited 0.",
        "result": "pass"
      },
      {
        "command": "pnpm exec biome check packages/archive/tests/sprint-06/rdr-00{1,3,4}*.ts && pnpm -C packages/web exec biome check scripts/canary-page.mjs scripts/promote-web-version.mjs",
        "output": "All 5 changed files passed. No fixes applied.",
        "result": "pass"
      },
      {
        "command": "cd \"$TMPDIR/rdr004.Ggp9GW73/candidate\" && corepack pnpm@9.15.4 run lint",
        "output": "15,655 exported files matched HEAD. Biome checked 1,875 files, 739 warnings, 224 infos, exit 0.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 --filter @holocron/web run lint",
        "output": "388 files checked, 21 warnings, 2 infos, exit 0.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run typecheck && corepack pnpm@9.15.4 --filter @holocron/web run typecheck",
        "output": "Both exited 0.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run fallow:boundaries && corepack pnpm@9.15.4 --filter @holocron/web run fallow:boundaries",
        "output": "Both exited 0 with no violations. Fallow warned about skipped entry points and two unmatched web zones.",
        "result": "pass"
      },
      {
        "command": "TMPDIR=\"$(cd \"$TMPDIR/rdr004.Ggp9GW73/unit-tmp\" && pwd -P)\" corepack pnpm@9.15.4 run test:unit",
        "output": "820 passed, 31 skipped, exit 0.",
        "result": "pass"
      },
      {
        "command": "git diff --check 767d632b3 HEAD && git status --short",
        "output": "Exit 0. Clean worktree.",
        "result": "pass"
      }
    ]
  }
}
```
