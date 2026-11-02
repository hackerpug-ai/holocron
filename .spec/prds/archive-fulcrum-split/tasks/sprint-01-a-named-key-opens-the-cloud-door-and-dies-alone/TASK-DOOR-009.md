# DOOR-009 — Put `holo` on the operator's PATH

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: A
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 2 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: 788eceaf29a808b844c1703517349f33038a2190
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** The PRD's first-contact commands are bare `holo …`, but only `./bin/holo` inside the repository runs. `command -v holo` exits 1 on the operator's machine.

**Why it matters.** Gate step 1 and first-contact step 36 start in a new terminal with `holo clients list`. Without this task they answer `command not found: holo`.

**Current.** Observed at HEAD 4f6ff66ec: `bin/holo` line 6 derives ROOT from `BASH_SOURCE[0]` without resolving a link, so the wrapper run through a link prints `holo: platform CLI not found at <link dir>/../packages/platform/src/cli/holo.ts` and exits 127. `scripts/install-holo-cli.sh` does not exist. README.md documents only `./bin/holo …`.

**Desired.** `bin/holo` resolves its own link first. One installer links it into the first of `~/.local/bin` or `~/bin` that is on PATH, refuses a different file, is safe to run twice and prints the linked path. README.md carries the install command.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: resolve the link in `bin/holo` with `readlink -f` before deriving ROOT at line 6
- MUST: link `bin/holo` into the first of `$HOME/.local/bin` or `$HOME/bin` that is on PATH, print the linked path on stdout, and exit 0 when that same link already exists
- MUST: add the install command `bash scripts/install-holo-cli.sh` to README.md
- NEVER: replace a file or a link at the destination that does not already resolve to this repository's `bin/holo`; refuse with a non-zero exit and name the path
- NEVER: run a test case against the operator's real HOME: every case sets HOME to a new temp directory and builds PATH from it, the system directories and the bun directory
- NEVER: edit a file under `packages/**`, use `sudo`, or edit a shell startup file
- STRICTLY: every test title starts with the token `DOOR-009-holo-on-path`
- STRICTLY: the new-shell check runs `holo --help` from `/`, never from the repository

## SPECIFICATION

**Objective:** Make the bare command `holo` resolve and run from any directory in a new shell after one install command.

**Success state:** After `bash scripts/install-holo-cli.sh`, a new shell started in `/` runs `holo --help`, which exits 0 and prints `holo — holocron operator CLI` as its first line. A second install run changes nothing, and a different file at the destination stays byte-identical.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **sandbox_home_no_holo** (cli): a sandboxed HOME, a new empty directory made by the test, with empty `.local/bin` and `bin` directories and no `holo` in either
  - `command -v holo` exits 1 under a PATH of the sandbox directory plus the system and bun directories
  - the operator's real `~/.local/bin` and `~/bin` are not on the test's PATH
- **sandbox_home_foreign_holo** (cli): a sandboxed HOME whose `.local/bin/holo` is a regular file the test wrote with 1 line of other text
  - `<HOME>/.local/bin/holo` holds the single line `#!/bin/sh` and is not a link
  - its SHA-256 is recorded before the installer runs

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — one install command puts `holo` on PATH, safely and repeatably

**GIVEN** a sandboxed HOME with empty `.local/bin` and `bin` directories and no `holo` in either  
**WHEN** `bash scripts/install-holo-cli.sh` runs from the repository root and a new `bash -c` started in `/` runs `holo --help`  
**THEN** the installer exits 0 and prints `<HOME>/.local/bin/holo`; `readlink -f` of that link equals `<repository>/bin/holo`; `holo --help` exits 0 and its first line reads `holo — holocron operator CLI`; a second run exits 0 with the same link target; a different file already at the destination is refused with an exit code of 1 or higher and keeps its SHA-256; with only `$HOME/bin` on PATH the link is made at `<HOME>/bin/holo`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `tests/integration/sprint01-holo-install-path.test.ts` |
| Test function | `DOOR-009-holo-on-path` |
| Tier | `integration` |
| Verification service | real bash, the real `scripts/install-holo-cli.sh` and `bin/holo`, the real filesystem under a sandboxed HOME, and the real bun runtime |
| Surface policy | `None` |
| Verify | `pnpm vitest run --project integration tests/integration/sprint01-holo-install-path.test.ts -t DOOR-009-holo-on-path` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real bash, the real `scripts/install-holo-cli.sh` and `bin/holo`, the real filesystem under a sandboxed HOME, and the real bun runtime
- **negative control** — would fail if:
  - bin/holo derives the repository root from the link's own directory, so the CLI path is wrong and the exit code is 127, unchanged from today
  - the installer is a no-op that prints a path but creates nothing
  - the refuse-to-overwrite check is removed
- **evidence**: stdout, file_artifact (capture required: True)
- **build proof**: anything that proves `holo` resolves and runs from any directory in a new shell after one install command, without replacing a different file already at the destination
- **case 1** — start `sandbox_home_no_holo` · actor: cli_user
  - step: run `bash scripts/install-holo-cli.sh` from the repository root with HOME set to the sandbox and `$HOME/.local/bin` on PATH
  - step: start a new `bash -c` in `/` with that PATH and run `holo --help`
  - step: run the installer a second time
  - must_observe: the installer exits 0 and prints the path `<HOME>/.local/bin/holo`
  - must_observe: `readlink -f <HOME>/.local/bin/holo` == `<repository>/bin/holo`
  - must_observe: `holo --help` run from `/` exits 0 and its first line reads `holo — holocron operator CLI`
  - must_observe: the second installer run exits 0 and the link target is the same path as after the first run
  - must_not_observe: `command not found: holo`
  - must_not_observe: `holo: platform CLI not found` with exit 127, today's result through a link
  - must_not_observe: no link at `<HOME>/.local/bin/holo`
- **case 2** — start `sandbox_home_foreign_holo` · actor: cli_user
  - step: run `bash scripts/install-holo-cli.sh` with HOME set to the sandbox and `$HOME/.local/bin` on PATH
  - must_observe: the installer exits with a code of 1 or higher and names `<HOME>/.local/bin/holo` as a different file it will not replace
  - must_observe: the file's SHA-256 after the run == its SHA-256 before the run
  - must_not_observe: a link in place of the file
  - must_not_observe: no message: a silent exit 0
- **case 3** — start `sandbox_home_no_holo` · actor: cli_user
  - step: run `bash scripts/install-holo-cli.sh` with HOME set to the sandbox, `$HOME/bin` on PATH and `$HOME/.local/bin` absent from PATH
  - step: start a new `bash -c` in `/` with that PATH and run `holo --help`
  - must_observe: the installer prints the path `<HOME>/bin/holo`
  - must_observe: `holo --help` run from `/` exits 0
  - must_not_observe: a link under `<HOME>/.local/bin`, a directory that is not on PATH
  - must_not_observe: no link under `<HOME>/bin`

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `holo --help` exits 0 when it is run from `/` through the installed link. | AC-1 | happy_path | `pnpm vitest run --project integration tests/integration/sprint01-holo-install-path.test.ts -t DOOR-009-holo-on-path` |
| TC-2 | The link target is unchanged when the installer runs a second time. | AC-1 | edge_case | `pnpm vitest run --project integration tests/integration/sprint01-holo-install-path.test.ts -t DOOR-009-holo-on-path` |
| TC-3 | The destination file's SHA-256 is unchanged when the installer refuses to replace it. | AC-1 | error | `pnpm vitest run --project integration tests/integration/sprint01-holo-install-path.test.ts -t DOOR-009-holo-on-path` |
| TC-4 | The link is created at `<HOME>/bin/holo` when `$HOME/.local/bin` is absent from PATH. | AC-1 | edge_case | `pnpm vitest run --project integration tests/integration/sprint01-holo-install-path.test.ts -t DOOR-009-holo-on-path` |

## READING LIST (canonical pattern first)

- bin/holo :1-49 — line 6 derives ROOT from BASH_SOURCE[0] without resolving a link; lines 27-30 are the exit 127 a link hits today
- README.md :146-153 — the only documented form is `./bin/holo …`; the install command goes here
- scripts/install-launchd.sh :1-20 — the repo's installer conventions: strict mode and a root found from the script's own path
- vitest.workspace.ts :111-127 — the existing `integration` project collects `tests/integration/**`, so the new test needs no runner change
- .spec/prds/archive-fulcrum-split/ROADMAP.md :100-100 — gate step 1: the install command and the new-terminal check
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md :30-33 — first-contact commands are bare `holo …`

## GUARDRAILS

**WRITE-ALLOWED**

- scripts/install-holo-cli.sh (NEW)
- bin/holo (MODIFY)
- README.md (MODIFY)
- tests/integration/sprint01-holo-install-path.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/** — no CLI code changes here; DOOR-007 owns `holo.ts`
- vitest.workspace.ts and scripts/check-test-lanes.ts — the existing `integration` project already collects the test

## CAPABILITY CHAIN

- **touches**: none
- **prd**: 00-planning-defaults.md (Local first-contact commands), 02-roles.md (Operator CLI)
- **provide**: `holo` resolves in a new terminal on the operator's machine, from any directory
- **provide**: `bin/holo` finds the repository when it is run through a link
- **provide**: `scripts/install-holo-cli.sh`: one idempotent install command that prints the path it linked
- **consume**: the `bin/holo` wrapper
- **consume**: bun on PATH
- **consume**: `readlink -f` at /usr/bin/readlink
- **boundary_contract**: the installer writes one link under the operator's HOME and never replaces a different file
- **boundary_contract**: the test runs under a sandboxed HOME and never touches the operator's real `~/.local/bin` or `~/bin`

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Local first-contact commands)
- .spec/prds/archive-fulcrum-split/ROADMAP.md (gate steps 1 and 36)

**Interaction notes**

- TEST SHAPE: three `it` blocks, each titled `DOOR-009-holo-on-path …`: install and run, refuse a different file, fall back to `$HOME/bin`.
- SANDBOX: `mkdtempSync` under the OS temp directory is HOME. PATH is `<HOME>/.local/bin:<directory of the bun binary>:/usr/bin:/bin`; the third case uses `<HOME>/bin` instead. The operator's own PATH is not inherited.
- NEW SHELL: `spawnSync('bash', ['-c', 'cd / && holo --help'], { env: { HOME, PATH } })`, then read the first stdout line.
- INSTALLER OUTPUT: the last stdout line is the absolute path of the link. A refusal goes to stderr and names the path.

**Pattern:**

```bash
# bin/holo, replacing line 6
SELF="$(readlink -f "${BASH_SOURCE[0]}")"
ROOT="$(cd "$(dirname "$SELF")/.." && pwd)"

# scripts/install-holo-cli.sh, the destination choice
for dir in "$HOME/.local/bin" "$HOME/bin"; do
  case ":$PATH:" in *":$dir:"*) DEST="$dir/holo"; break ;; esac
done
```

**Pattern source:** `bin/holo:6; scripts/install-launchd.sh:11-19`

**Anti-pattern:** copying `bin/holo` instead of linking it; a hardcoded `~/Projects/holocron`; `ln -sf` over an unknown file; `sudo`; appending to `.zshrc`; a test that installs into the operator's real HOME or runs `holo` from the repository root.

## AGENT INSTRUCTIONS (TDD Flow)

Write `tests/integration/sprint01-holo-install-path.test.ts` first and run it: all three tests fail, because the installer does not exist and the wrapper exits 127 through a link. Save that RED run under `.tmp/DOOR-009/cycle-1/red/`. Then change `bin/holo` line 6, write the installer, add the README line and turn the three tests GREEN.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (before the change) | `pnpm vitest run --project integration tests/integration/sprint01-holo-install-path.test.ts -t DOOR-009-holo-on-path` | all three tests fail: the installer file is missing, and the wrapper through a link exits 127 with `holo: platform CLI not found` |
| GREEN | `pnpm vitest run --project integration tests/integration/sprint01-holo-install-path.test.ts -t DOOR-009-holo-on-path` | exit 0 with 3 tests passed |
| shell syntax | `bash -n scripts/install-holo-cli.sh` | exit 0 |
| wrapper still runs in place | `./bin/holo --help` | exit 0 and the first line reads `holo — holocron operator CLI` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error tests/integration/sprint01-holo-install-path.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: `bin/holo` and its installer serve the `holo` CLI in packages/platform, the mastra suite's package. Sprint C01 extends the same installer.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DOOR-009/cycle-N/`
- the installer's stdout and the `readlink -f` value from the GREEN run
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- AC-1 is proven with real bash, the real installer, a real link and the real bun runtime
- No test case can reach the operator's real HOME: HOME and PATH are set explicitly in every spawn
- `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: none
- Blocks: none

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

The test sits in `tests/integration/` with the `sprint01-` filename prefix, which the lane rule allows; the existing root `integration` project collects it, so this task needs no runner change and has no dependency. Gate step 1 also needs DOOR-007 and CLI-101 before `holo clients list` prints its table. The installer runs for real, against the operator's own HOME, once at gate time.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-009",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "sandbox_home_no_holo": {
   "description": "a sandboxed HOME, a new empty directory made by the test, with empty `.local/bin` and `bin` directories and no `holo` in either",
   "seed_method": "cli",
   "records": [
    "`command -v holo` exits 1 under a PATH of the sandbox directory plus the system and bun directories",
    "the operator's real `~/.local/bin` and `~/bin` are not on the test's PATH"
   ]
  },
  "sandbox_home_foreign_holo": {
   "description": "a sandboxed HOME whose `.local/bin/holo` is a regular file the test wrote with 1 line of other text",
   "seed_method": "cli",
   "records": [
    "`<HOME>/.local/bin/holo` holds the single line `#!/bin/sh` and is not a link",
    "its SHA-256 is recorded before the installer runs"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a sandboxed HOME with empty `.local/bin` and `bin` directories and no `holo` in either WHEN `bash scripts/install-holo-cli.sh` runs from the repository root and a new `bash -c` started in `/` runs `holo --help` THEN the installer exits 0 and prints `<HOME>/.local/bin/holo`; `readlink -f` of that link equals `<repository>/bin/holo`; `holo --help` exits 0 and its first line reads `holo \u2014 holocron operator CLI`; a second run exits 0 with the same link target; a different file already at the destination is refused with an exit code of 1 or higher and keeps its SHA-256; with only `$HOME/bin` on PATH the link is made at `<HOME>/bin/holo`",
   "maps_to_ac": null,
   "flow_ref": null,
   "test_file": "tests/integration/sprint01-holo-install-path.test.ts",
   "test_function": "DOOR-009-holo-on-path",
   "verify": "pnpm vitest run --project integration tests/integration/sprint01-holo-install-path.test.ts -t DOOR-009-holo-on-path",
   "test_tier": "integration",
   "verification_service": "real bash, the real `scripts/install-holo-cli.sh` and `bin/holo`, the real filesystem under a sandboxed HOME, and the real bun runtime",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real bash, the real `scripts/install-holo-cli.sh` and `bin/holo`, the real filesystem under a sandboxed HOME, and the real bun runtime",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "bin/holo derives the repository root from the link's own directory, so the CLI path is wrong and the exit code is 127, unchanged from today",
      "the installer is a no-op that prints a path but creates nothing",
      "the refuse-to-overwrite check is removed"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "file_artifact"
     ],
     "examples": [
      "the installer's stdout",
      "`readlink -f` of the created link",
      "the first line of `holo --help` run from `/`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves `holo` resolves and runs from any directory in a new shell after one install command, without replacing a different file already at the destination",
     "examples": [
      "bin/holo resolving its own link with `readlink -f` before deriving the root",
      "a link in the first of `~/.local/bin` or `~/bin` that is on PATH"
     ]
    },
    "cases": [
     {
      "start_ref": "sandbox_home_no_holo",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `bash scripts/install-holo-cli.sh` from the repository root with HOME set to the sandbox and `$HOME/.local/bin` on PATH",
        "start a new `bash -c` in `/` with that PATH and run `holo --help`",
        "run the installer a second time"
       ]
      },
      "end_state": {
       "must_observe": [
        "the installer exits 0 and prints the path `<HOME>/.local/bin/holo`",
        "`readlink -f <HOME>/.local/bin/holo` == `<repository>/bin/holo`",
        "`holo --help` run from `/` exits 0 and its first line reads `holo \u2014 holocron operator CLI`",
        "the second installer run exits 0 and the link target is the same path as after the first run"
       ],
       "must_not_observe": [
        "`command not found: holo`",
        "`holo: platform CLI not found` with exit 127, today's result through a link",
        "no link at `<HOME>/.local/bin/holo`"
       ]
      }
     },
     {
      "start_ref": "sandbox_home_foreign_holo",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `bash scripts/install-holo-cli.sh` with HOME set to the sandbox and `$HOME/.local/bin` on PATH"
       ]
      },
      "end_state": {
       "must_observe": [
        "the installer exits with a code of 1 or higher and names `<HOME>/.local/bin/holo` as a different file it will not replace",
        "the file's SHA-256 after the run == its SHA-256 before the run"
       ],
       "must_not_observe": [
        "a link in place of the file",
        "no message: a silent exit 0"
       ]
      }
     },
     {
      "start_ref": "sandbox_home_no_holo",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `bash scripts/install-holo-cli.sh` with HOME set to the sandbox, `$HOME/bin` on PATH and `$HOME/.local/bin` absent from PATH",
        "start a new `bash -c` in `/` with that PATH and run `holo --help`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the installer prints the path `<HOME>/bin/holo`",
        "`holo --help` run from `/` exits 0"
       ],
       "must_not_observe": [
        "a link under `<HOME>/.local/bin`, a directory that is not on PATH",
        "no link under `<HOME>/bin`"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "`holo --help` exits 0 when it is run from `/` through the installed link.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm vitest run --project integration tests/integration/sprint01-holo-install-path.test.ts -t DOOR-009-holo-on-path"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The link target is unchanged when the installer runs a second time.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm vitest run --project integration tests/integration/sprint01-holo-install-path.test.ts -t DOOR-009-holo-on-path"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The destination file's SHA-256 is unchanged when the installer refuses to replace it.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm vitest run --project integration tests/integration/sprint01-holo-install-path.test.ts -t DOOR-009-holo-on-path"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The link is created at `<HOME>/bin/holo` when `$HOME/.local/bin` is absent from PATH.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm vitest run --project integration tests/integration/sprint01-holo-install-path.test.ts -t DOOR-009-holo-on-path"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "scripts/install-holo-cli.sh",
   "bin/holo",
   "README.md",
   "tests/integration/sprint01-holo-install-path.test.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-009",
  "commit_sha": "788eceaf29a808b844c1703517349f33038a2190",
  "done": "Added `scripts/install-holo-cli.sh`, which links this repository's `bin/holo` into the first of `$HOME/.local/bin` or `$HOME/bin` that is on PATH, prints the linked path, refuses to replace a file or link that does not already resolve to this repository's `bin/holo`, and is a no-op on a second run. Changed `bin/holo` to resolve its own link with `readlink -f` before deriving ROOT, so the installed symlink runs from any directory. Documented the install command in `README.md`, and added `tests/integration/sprint01-holo-install-path.test.ts` covering the install-and-run case from `/`, the foreign-file refusal with SHA-256 preservation, and the `$HOME/bin` fallback. RED evidence shows 3 failed tests with the installer missing; GREEN shows 3 passed with exit 0. The commit contains exactly the four WRITE-ALLOWED paths.",
  "deviations": [
    "README places the install command in an unnumbered '### Put holo on your PATH' subsection between steps 2 and 3 so the existing step numbers stay stable."
  ],
  "concerns": [
    "bin/holo now depends on `readlink -f`; on a BSD/macOS release without `-f` the wrapper aborts under `set -euo pipefail`, and the task's CRITICAL CONSTRAINT requires readlink -f so no fallback was added.",
    "The installed link points at this worktree's bin/holo; removing the worktree leaves a dangling link, and the installer refuses to replace it until the operator removes it by hand.",
    "The integration test locates bun from known install locations; if bun moves out of all of them the suite throws a clear error instead of skipping."
  ],
  "findings": [
    "macOS `/usr/bin/readlink` on this host accepts `-f` (verified `readlink -f /tmp` resolves to `/private/tmp`), so the task's readlink assumption held despite its BSD-style usage string.",
    "The integration lane's tests/setup/react-native.ts setup loads for this pure-bash test and costs about a second; the suite still finishes in under 3 seconds, so no lane change was needed.",
    "`git status --porcelain` in this worktree reports the pre-existing node_modules symlink as untracked; explicit `git add` kept the commit to the four WRITE-ALLOWED paths."
  ],
  "scope_impact": [],
  "feedback": [
    "The task's EVIDENCE GATES section names `.tmp/DOOR-009/cycle-N/`, but the orchestrator instructions name the sprint evidence root; evidence was saved under the orchestrator's root (`.../evidence/implementer-cycle-1/...`) and no `.tmp` artifacts were created."
  ]
}
```
