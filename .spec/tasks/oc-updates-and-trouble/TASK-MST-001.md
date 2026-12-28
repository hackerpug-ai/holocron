================================================================================
TASK: MST-001 - Report the monitor as silent when its daily sign of life has never come
================================================================================

TASK_TYPE:  FIX
PRIORITY:   P2
POINTS:     2
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

> Proposed By: cloudflare-workers-planner
> Sprint: oc-updates-and-trouble
> Effort: 0 (It is one verdict rule and one path comparison, in one script and its test, checked in seconds on a local database.)
> Covers: UC-ARCH-05/AC-3

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

The status command never calls a monitor alive when its daily sign of life has failed since the day it was deployed.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Never deploy the monitor or write to its production database for this task.
- Never insert a probe, incident or heartbeat row in the deployed monitor to stage a case.
- Never print a secret value, a webhook address or a key.
- Do not turn an unreadable database into an alive verdict.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Two days of probes and no heartbeat reads SILENT, exit 1.
- [ ] Under two days with no heartbeat reads alive, exit 0.
- [ ] All other verdicts and printed lines are unchanged.
- [ ] The status checks pass on macOS.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: The production monitor has heartbeats and reads alive (gate note, 2026-12-09). verdictOf only treats a heartbeat as overdue when a row exists, so a deploy whose daily cron never fired reads `monitor alive`, exit 0, for ever. That defect is recorded in docs/code-quality/known-problems.md. On this Mac the status and text checks gave 33 passed, 1 failed on 2026-12-27: the relative-folder check expected /var/… and got /private/var/….

Gap: The daily sign of life is the only thing that shows the watch itself has died. The one command that reads it cannot see that it never started, and its checks are red on the operator's kind of machine.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: A sign of life that never came reads as silence [PRIMARY]
  GIVEN: a monitor that is set up, has probed every minute for more than two days, and has never recorded a heartbeat
  WHEN:  the operator runs the status command
  THEN:  it still prints `heartbeat none yet`, but the verdict is `monitor SILENT`, says no heartbeat has ever come, and exits 1

AC-2: A new monitor is not called silent
  GIVEN: a monitor that is set up, has a fresh probe, and started probing less than two days ago with no heartbeat yet
  WHEN:  the operator runs the status command
  THEN:  it prints `heartbeat none yet` and `monitor alive`, and exits 0

AC-3: Every other verdict stays as it is
  GIVEN: monitors that are unconfigured, have stale probes, have an overdue heartbeat, or are healthy
  WHEN:  the status command runs, with and without a window
  THEN:  each prints the same lines and gives the same exit code as before, and the command still lists no secret value and changes nothing

AC-4: The status checks pass on the operator's Mac
  GIVEN: a Mac, where the temporary folder is reached through a link
  WHEN:  the monitor's status checks run
  THEN:  all of them pass, and they still prove that a relative state folder is resolved from the caller's folder


--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/monitor/scripts/status.mjs (MODIFY)
- packages/monitor/tests/integration/status-verdict.test.ts (MODIFY)
- AGENTS.md (MODIFY)
- docs/code-quality/known-problems.md (MODIFY)

writeProhibited:
- packages/monitor/src/ — The probes, incidents and heartbeat work; only the reading of them is wrong.
- packages/monitor/migrations/ — The facts needed are already stored.
- packages/monitor/verify/ — Its review rules allow edits only for a stated reason, and how the command is driven does not change.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Keep the verdict rule a pure exported function, tested without wrangler, as today.
- Read the start of probing through the existing index on the time column, not a scan of the history.
- Add the new case to the AGENTS.md sentence about how silence is computed, and remove the closed known-problems entry.
- Pass the commit hooks and commit the work.

Ask First:
- Changing any line the status command prints today.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/monitor/scripts/status.mjs (MODIFY): The never-came case in the verdict
- packages/monitor/tests/integration/status-verdict.test.ts (MODIFY): The new cases, and the relative-folder check on real paths
- AGENTS.md (MODIFY): One clause in § Monitor Worker
- docs/code-quality/known-problems.md (MODIFY): The closed entry removed

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/monitor/scripts/status.mjs [PRIMARY PATTERN]
   - Lines: 165-205
   - Focus: verdictOf: with no heartbeat row, nothing can be overdue
2. packages/monitor/tests/integration/status-verdict.test.ts
   - Lines: 40-110
   - Focus: The verdict cases, including the one that pins ALIVE with no heartbeat
3. packages/monitor/tests/integration/status-verdict.test.ts
   - Lines: 284-385
   - Focus: The local-database lane, its exact list of reads, and the check that fails on macOS
4. packages/monitor/migrations/0001_probe_state.sql
   - Focus: The time index on probe_results
5. docs/code-quality/known-problems.md
   - Lines: 83-90
   - Focus: The recorded defect

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Pruning probe_results: see x-notes.
- The 64 KiB page cap, duplicated harness helpers and the interval default applied twice.
- A second watcher for the monitor.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- A monitor with no heartbeat ever is not alive after two days, and is alive before that.
- Existing verdict cases still hold, apart from the no-heartbeat case being given a start time.
- The macOS fix compares real paths and does not drop the assertion.

Should check:
- A missing or unreadable start time does not produce a crash or a false alive.
- The gate's status lines still match.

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
  "exclusive_resources": [
    "file:AGENTS.md",
    "file:docs/code-quality/known-problems.md"
  ],
  "guardrails": {
    "write_allowed": [
      "packages/monitor/scripts/status.mjs (MODIFY)",
      "packages/monitor/tests/integration/status-verdict.test.ts (MODIFY)",
      "AGENTS.md (MODIFY)",
      "docs/code-quality/known-problems.md (MODIFY)"
    ],
    "write_prohibited": [
      "packages/monitor/src/ (The probes, incidents and heartbeat work; only the reading of them is wrong.)",
      "packages/monitor/migrations/ (The facts needed are already stored.)",
      "packages/monitor/verify/ (Its review rules allow edits only for a stated reason, and how the command is driven does not change.)"
    ]
  },
  "requirements": [
    {
      "description": "With no heartbeat row at all, silence is judged from how long the monitor has been probing, against the same two-interval allowance an overdue heartbeat gets (production interval: one day).",
      "id": "AC-1",
      "type": "acceptance_criterion"
    },
    {
      "description": "The first day after a deploy keeps today's lines, verdict and exit code.",
      "id": "AC-2",
      "type": "acceptance_criterion"
    },
    {
      "description": "UNCONFIGURED still beats SILENT, and the printed lines that the gate and AGENTS.md quote are unchanged.",
      "id": "AC-3",
      "type": "acceptance_criterion"
    },
    {
      "description": "The relative-folder check compares real paths, so it passes on macOS and Linux without being weakened.",
      "id": "AC-4",
      "type": "acceptance_criterion"
    }
  ],
  "supersedes": [
    "packages/monitor/scripts/status.mjs",
    "packages/monitor/tests/integration/status-verdict.test.ts",
    "AGENTS.md",
    "docs/code-quality/known-problems.md"
  ],
  "task_id": "MST-001",
  "task_type": "FIX",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "5918d60e47b9a43a38b40efbd00dc9997a660b09",
  "task": "MST-001",
  "test_summary": {
    "changed_files": [
      "AGENTS.md",
      "docs/code-quality/known-problems.md",
      "packages/monitor/scripts/status.mjs",
      "packages/monitor/tests/integration/status-verdict.test.ts"
    ],
    "risks": [
      "Root tsc remains red on two unchanged archive URL type errors outside MST-001. The configured project typecheck and monitor tsc pass.",
      "The existing latest-per-target grouping still scans history. The added lookup costs one row for populated histories and relies on retaining the first probe.",
      "No Ship Commander check tool was mounted. The project checks ran directly. Independent review of this SHA remains with the sprint driver. No deployment or production access.",
      "Automatic review blocked deletion of the temporary test exports because .npmrc is protected. They remain in $TMPDIR/mst-001.JIrdCnKp outside the worktree."
    ],
    "summary": "MST-001 reports monitor SILENT with exit 1 once 48 hours of probing pass without a heartbeat. A fresh monitor stays alive before that cutoff. An unknown start cannot produce a false alive. Existing setup, stale probe and recorded heartbeat verdicts retain their lines and precedence. The CLI reads the first probe through the time index in the existing query. Updated the macOS path checks and operator guidance and removed the resolved issue.",
    "tests": [
      {
        "command": "pnpm -C packages/monitor exec vitest run tests/integration/status-verdict.test.ts tests/integration/text.helpers.test.ts",
        "output": "macOS candidate: 40 passed in 2 files. Baseline: 33 passed, 1 failed on /var versus /private/var. Before the fix, the new verdict and local D1 tests failed 6 cases, including CLI exit 0 instead of 1.",
        "result": "pass"
      },
      {
        "command": "wrangler dev --local --persist-to <temporary state> and node scripts/status.mjs --local with and without --since 30m",
        "output": "OPS-17 local scheduled Worker: unreadable DB 1, new monitor 0, stale probes 1, no heartbeat after two days 1, unconfigured 1, recovered heartbeat 0, overdue heartbeat 1. Read back 4 probes and 1 heartbeat.",
        "result": "pass"
      },
      {
        "command": "Node with Wrangler getPlatformProxy, local D1 EXPLAIN QUERY PLAN and statement metadata",
        "output": "OPS-11/12: SEARCH probe_results USING COVERING INDEX idx_probe_results_at. At 0, 4 and 86,404 probes the baseline read 3, 12 and 172,812 rows and the candidate read 3, 13 and 172,813. Zero writes. A first ESM harness stalled and was stopped. The CommonJS run exited 0.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/monitor exec tsc --noEmit && node --check packages/monitor/scripts/status.mjs",
        "output": "Both exited 0.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run typecheck",
        "output": "tsgo --noEmit exited 0.",
        "result": "pass"
      },
      {
        "command": "cmp base-tsc.log root-tsc.log",
        "output": "Identical diagnostics, comparison exit 0. Supplemental root pnpm tsc --noEmit failed with exit 2 on both 1cd2330a8 and the candidate, TS2345 in packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts at 785 and 786.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run lint",
        "output": "The .cache location was ignored, exit 1 with 0 files. The exact candidate exported outside .cache passed, 1,874 files, 739 warnings and 224 infos. Focused Biome passed both changed code files in the worktree.",
        "result": "pass"
      },
      {
        "command": "corepack pnpm@9.15.4 run fallow:boundaries",
        "output": "No issues. The first commit failed because fallow was missing. CI-pinned fallow 3.20.0 installed temporarily and all commit hooks passed.",
        "result": "pass"
      },
      {
        "command": "TMPDIR=\"$(cd \"$TMPDIR\" && pwd -P)\" pnpm test:unit",
        "output": "820 passed, 31 skipped. The first run had 6 platform assimilation failures on the macOS temporary path alias.",
        "result": "pass"
      },
      {
        "command": "git diff --check 1cd2330a8..HEAD && git status --short --branch",
        "output": "Exit 0, clean assigned worktree.",
        "result": "pass"
      }
    ]
  }
}
```
