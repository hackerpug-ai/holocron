# RDR-002 — The share-link poller fails a sample that answers 200 without the expected text, at a chosen interval

> Sprint: [`sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble`](./SPRINT.md) · Sequence: 6 · Wave: A
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 2 · TYPE: INFRA · PRIORITY: P1
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

Proposed By: nextjs-planner

## BACKGROUND

**Problem.** The poller discards the page body and samples every second, so a link that answers 200 with the wrong content counts as a good open and the gate's 10-second cadence cannot be set.

**Why it matters.** Gate step 15 starts the drill's poll with this script, and steps 21, 32 and 41 count failed opens with `grep -cv ' 200$'` (T-ARCH-019 needs `content unchanged`).

**Current.** packages/web/scripts/poll-circulating-token.sh line 27 runs `curl -s -o /dev/null -w '%{http_code}'` and line 33 runs `sleep 1`.

**Desired.** Two optional variables, `POLL_INTERVAL_SECONDS` and `POLL_EXPECT`, and one new line form, ` 200 content-mismatch`.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: fetch the body and the status in one curl call per sample, keeping `--max-time 5`, and print `000` for a failed fetch exactly as today.
- MUST: match `POLL_EXPECT` as a fixed string, not a pattern: the heading text carries characters a regular expression would treat as syntax.
- MUST: sleep `POLL_INTERVAL_SECONDS` (default 1) between samples, and keep the `POLL_MAX_SECONDS` orphan guard (default 900).
- NEVER: change the output when `POLL_EXPECT` is unset: EDGE-007's landed test parses `^(\S+) (\d{3})$`.
- NEVER: write the page body to disk or the terminal: only the one sample line is printed.
- STRICTLY: the test drives the real script with `bash` against the live pre-split link and reads its stdout; it never re-implements the poll.

## SPECIFICATION

**Objective:** Make the share-link poller fail a sample that answers 200 without an expected text, and sample at a chosen interval, while its default output stays as it is.

**Success state:** The gate-step-15 form prints `<UTC time> 200` every 10 seconds; with an expectation the page lacks, every line ends ` 200 content-mismatch` and `grep -cv ' 200$'` counts it; with no expectation the lines are unchanged.

## WHY REQUIRED

Gate step 15 starts the drill's share-link poll with this script: `POLL_INTERVAL_SECONDS=10 POLL_EXPECT='The Factory as One Harness Runtime' POLL_MAX_SECONDS=7200 bash packages/web/scripts/poll-circulating-token.sh "$READER_TOKEN" docs.holocrnlib.com`. Step 15 is a gate step of FLOW-ARCH05-broken-deploy-previous-serves (SHIP-001), FLOW-ARCH05-fulcrum-update-link-live (HUPD-001) and J-OPERATE (MON-005). Steps 21, 32 and 41 count failed opens with `grep -cv ' 200$'`, which catches a 200 with the wrong content only because this record logs it as ` 200 content-mismatch` (T-ARCH-019: `content unchanged`). RDR-003's two proofs spawn the same poller. Today's poller cannot serve any of these: it discards the body (`curl -s -o /dev/null`, poll-circulating-token.sh line 27) and sleeps a fixed 1 second (line 33), so a 200 with wrong content is logged as a good open and the 10-second cadence cannot be set.

## IMPLEMENTATION STEPS

1. Replace `sleep 1` (line 33) with `sleep "${POLL_INTERVAL_SECONDS:-1}"`.
2. When `POLL_EXPECT` is set, fetch the body and the status in one curl call (`-w` with `%{http_code}` after the body, keeping `--max-time 5`), and when the status is 200 and the body does not contain `POLL_EXPECT` as a fixed string, print `<utc-iso> <status> content-mismatch`; otherwise print `<utc-iso> <status>`.
3. When `POLL_EXPECT` is unset, keep each line byte-identical to today (`<utc-iso> <status>`), the grammar EDGE-007's parser reads (`^(\S+) (\d{3})$`, packages/web/e2e/sprint-06/edge-007-cutover.test.mjs line 148).
4. Name both variables and the meaning of `grep -cv ' 200$'` (failed opens, including wrong content) in the header comment (lines 1-17).
5. Write packages/archive/tests/sprint-06/rdr-002-poll-content.e2e.test.ts with one case titled `RDR-002` that spawns the real script three times against the live pre-split link and asserts the three outcomes of AC-1.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **live_presplit_link** (recorded_external): The operator's circulating pre-split share link `https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328`, observed on 2026-11-04 at HEAD 8d5ae5f56 answering HTTP 200 with `<h1 class="reading-title">The Factory as One Harness Runtime — Wrapping the DeepSeek Harness into a Governed Software Factory`. Its body does not contain `holocron-canary-serving`. It is read only; nothing writes to it.
  - `GET https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` answers 200 with the heading text `The Factory as One Harness Runtime`
  - the same body has 0 occurrences of `holocron-canary-serving`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Each sample reads the page body at the chosen interval and marks a 200 without the expected text [PRIMARY]

**GIVEN** the live circulating link `https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328`, which answers 200 with the heading text `The Factory as One Harness Runtime` and without `holocron-canary-serving`  
**WHEN** the poller runs three ways: in the gate-step-15 form with `POLL_EXPECT='The Factory as One Harness Runtime' POLL_INTERVAL_SECONDS=10`, with `POLL_EXPECT='holocron-canary-serving'`, and with `POLL_EXPECT` unset  
**THEN** the first prints 3 lines `<UTC time> 200` at least 10 seconds apart; the second prints only lines ending ` 200 content-mismatch`, so `grep -cv ' 200$'` prints `3`; the third prints lines matching `^\S+ \d{3}$`, the grammar EDGE-007's parser reads

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-06/rdr-002-poll-content.e2e.test.ts` |
| Test function | `RDR-002` |
| Tier | `integration` |
| Verification service | the production public reader at https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328, sampled by the real `packages/web/scripts/poll-circulating-token.sh` with real curl |
| Surface policy | `null` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-002-poll-content.e2e.test.ts -t RDR-002` |
| Positive example | The same command after RDR-002 lands: the gate-step-15 form (`POLL_EXPECT='The Factory as One Harness Runtime'`, `POLL_INTERVAL_SECONDS=10`, host `docs.holocrnlib.com`) prints 3 lines `<time> 200` at least 10 s apart; with `POLL_EXPECT='holocron-canary-serving'` every line ends ` 200 content-mismatch` and `grep -cv ' 200$'` prints `3`; with `POLL_EXPECT` unset every line matches `^\S+ \d{3}$`. |
| RED input | On base, `POLL_EXPECT='holocron-canary-serving' POLL_INTERVAL_SECONDS=10 POLL_MAX_SECONDS=25 bash packages/web/scripts/poll-circulating-token.sh mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` prints about 25 lines ending ` 200`, 1 second apart, so the mismatch case and the interval case both fail. |

SCENARIO_SUMMARY: Each sample reads the page body at the chosen interval and marks a 200 without the expected text — 3 case(s) on the real service; the first starts from `live_presplit_link`.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## VERIFICATION CHECKLIST

- `pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-002-poll-content.e2e.test.ts -t RDR-002` exits 0: the gate-step-15 form prints 3 lines `<UTC time> 200` at least 10 s apart; `POLL_EXPECT='holocron-canary-serving'` prints only ` 200 content-mismatch` lines; with `POLL_EXPECT` unset every line matches `^\S+ \d{3}$`. On base the second form prints about 25 lines ending ` 200`, one second apart (the input that makes it fail). Positive example: the heading text `The Factory as One Harness Runtime` on the pre-split link.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | Consecutive poll lines are at least 10 seconds apart when `POLL_INTERVAL_SECONDS=10`. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-002-poll-content.e2e.test.ts -t RDR-002` |
| TC-2 | A sample line ends ` 200 content-mismatch` when the page answers 200 without the `POLL_EXPECT` text. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-002-poll-content.e2e.test.ts -t RDR-002` |
| TC-3 | Every sample line matches `^\S+ \d{3}$` when `POLL_EXPECT` is unset. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-002-poll-content.e2e.test.ts -t RDR-002` |

## READING LIST (canonical pattern first)

- packages/web/scripts/poll-circulating-token.sh :1-34 — the whole script: the body is discarded at line 27 and the interval is fixed at line 33
- packages/web/e2e/sprint-06/edge-007-cutover.test.mjs :140-172 — the landed parser `^(\S+) (\d{3})$` and how it spawns the script, which the default output must keep satisfying
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md :55-56 — T-ARCH-019 and T-ARCH-020: zero failed opens and content unchanged
- packages/archive/vitest.config.ts :1-37 — the lane this test runs in: node, retry 0, one file at a time

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/scripts/poll-circulating-token.sh (MODIFY)
- packages/archive/tests/sprint-06/rdr-002-poll-content.e2e.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/web/e2e/sprint-06/** - the web-client PRD's landed lane, read only
- packages/web/scripts/canary-page.mjs and packages/web/scripts/lib/** - RDR-001's
- packages/web/proxy.ts, packages/web/wrangler.jsonc and packages/web/package.json - RDR-003's

**EXCLUSIVE RESOURCES:** none

**SUPERSEDES:** none

## CAPABILITY CHAIN

- **touches**: CAP-DEPL-01
- **prd**: UC-ARCH-05 AC-1, UC-ARCH-05 AC-2, T-ARCH-019, T-ARCH-020
- **provide**: `POLL_INTERVAL_SECONDS=<n> POLL_EXPECT='<text>' bash packages/web/scripts/poll-circulating-token.sh <token> [host]`: one line per sample, `<UTC time> <status>`, or `<UTC time> 200 content-mismatch` when the page answers 200 without the text; failed opens are `grep -cv ' 200$' <log>`
- **consume**: the public reader `/d/<token>` on holocron-web (existing)
- **boundary_contract**: With `POLL_EXPECT` unset each line stays byte-identical to today, `<UTC time> <status>`, the grammar packages/web/e2e/sprint-06/edge-007-cutover.test.mjs line 148 parses

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md (T-ARCH-019, T-ARCH-020)
- .spec/scenarios/uc-arch-05/FLOW-ARCH05-fulcrum-update-link-live.scenario.md
- .spec/scenarios/uc-arch-05/FLOW-ARCH05-broken-deploy-previous-serves.scenario.md

**Interaction notes**

- GATE FORM: step 15 runs `POLL_INTERVAL_SECONDS=10 POLL_EXPECT='The Factory as One Harness Runtime' POLL_MAX_SECONDS=7200 bash packages/web/scripts/poll-circulating-token.sh "$READER_TOKEN" docs.holocrnlib.com` with stdout and stderr in the drill log, so nothing else may be printed per sample.
- COUNT: `grep -cv ' 200$'` counts every line that does not end exactly in ` 200`: `502`, `000` and ` 200 content-mismatch` all count as failed opens.

**Pattern:**

```bash
body_and_code="$(curl -s --max-time 5 -w '\n%{http_code}' "https://${host}/d/${token}")"
code="${body_and_code##*$'\n'}"
case "$code" in ''|*[!0-9]*) code=000 ;; esac
line="$(date -u +%Y-%m-%dT%H:%M:%SZ) $code"
if [ -n "${POLL_EXPECT:-}" ] && [ "$code" = 200 ] && ! grep -qF -- "$POLL_EXPECT" <<<"$body_and_code"; then line="$line content-mismatch"; fi
printf '%s\n' "$line"
sleep "${POLL_INTERVAL_SECONDS:-1}"
```

**Pattern source:** packages/web/scripts/poll-circulating-token.sh:24-34

**Anti-pattern:** A second curl for the body; a regular-expression match on the expected text; any change to the line when `POLL_EXPECT` is unset.

## AGENT INSTRUCTIONS (TDD Flow)

Write packages/archive/tests/sprint-06/rdr-002-poll-content.e2e.test.ts first and run its verify command: the mismatch form prints ` 200` lines one second apart, so the case fails. Save that output under `.tmp/RDR-002/cycle-1/red/`, change the script, and save the passing run under `.tmp/RDR-002/cycle-1/green/`.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-002-poll-content.e2e.test.ts -t RDR-002` | exit 0 | The same command after RDR-002 lands: the gate-step-15 form (`POLL_EXPECT='The Factory as One Harness Runtime'`, `POLL_INTERVAL_SECONDS=10`, host `docs.holocrnlib.com`) prints 3 lines `<time> 200` at least 10 s apart; with `POLL_EXPECT='holocron-canary-serving'` every line ends ` 200 content-mismatch` and `grep -cv ' 200$'` prints `3`; with `POLL_EXPECT` unset every line matches `^\S+ \d{3}$`. |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/web/scripts/poll-circulating-token.sh packages/archive/tests/sprint-06/rdr-002-poll-content.e2e.test.ts` | exit 0 | the task's files with no error-level diagnostic (the root config skips packages/web, so this lints the test file) |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's test file compiles |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where the task's files add no boundary violation |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `nextjs-planner` / implementer `nextjs-implementer` / reviewer `nextjs-reviewer`
- Rationale: The poller is the public reader's own observer (it shipped with holocron-web's cutover, EDGE-007), so the reader's specialists extend it.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/RDR-002/cycle-N/`
- the GREEN log holds the three outputs with their timestamps
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- the poll read the live pre-split link, not a local server
- the default output is byte-identical to today's
- a 200 without the expected text is counted by `grep -cv ' 200$'`
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** none
- **Blocks:** none

## CODING STANDARDS

- AGENTS.md
- packages/web/AGENTS.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

- SERVES: gate step 15 (a gate step of FLOW-ARCH05-broken-deploy-previous-serves, FLOW-ARCH05-fulcrum-update-link-live and J-OPERATE) and the counts in steps 21, 32 and 41; RDR-003's proofs spawn the same script. Those are runtime uses, so no task depends on this one in code.
- FUSION: step 41 counts with `grep -cv ' 200$'`, like steps 21 and 32, because `awk '$2!=200'` cannot see ` 200 content-mismatch` (objection accepted).
- This task reads only a circulating link and claims no exclusive resource.
- OPEN OWNER QUESTIONS: none of the seven gates this task; the drill window decides when step 15 runs.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "RDR-002",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "live_presplit_link": {
   "description": "The operator's circulating pre-split share link `https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328`, observed on 2026-11-04 at HEAD 8d5ae5f56 answering HTTP 200 with `<h1 class=\"reading-title\">The Factory as One Harness Runtime — Wrapping the DeepSeek Harness into a Governed Software Factory`. Its body does not contain `holocron-canary-serving`. It is read only; nothing writes to it.",
   "seed_method": "recorded_external",
   "records": [
    "`GET https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` answers 200 with the heading text `The Factory as One Harness Runtime`",
    "the same body has 0 occurrences of `holocron-canary-serving`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the live circulating link `https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328`, which answers 200 with the heading text `The Factory as One Harness Runtime` and without `holocron-canary-serving` WHEN the poller runs three ways: in the gate-step-15 form with `POLL_EXPECT='The Factory as One Harness Runtime' POLL_INTERVAL_SECONDS=10`, with `POLL_EXPECT='holocron-canary-serving'`, and with `POLL_EXPECT` unset THEN the first prints 3 lines `<UTC time> 200` at least 10 seconds apart; the second prints only lines ending ` 200 content-mismatch`, so `grep -cv ' 200$'` prints `3`; the third prints lines matching `^\\S+ \\d{3}$`, the grammar EDGE-007's parser reads",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-06/rdr-002-poll-content.e2e.test.ts",
   "test_function": "RDR-002",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-002-poll-content.e2e.test.ts -t RDR-002",
   "positive_example": "The same command after RDR-002 lands: the gate-step-15 form (`POLL_EXPECT='The Factory as One Harness Runtime'`, `POLL_INTERVAL_SECONDS=10`, host `docs.holocrnlib.com`) prints 3 lines `<time> 200` at least 10 s apart; with `POLL_EXPECT='holocron-canary-serving'` every line ends ` 200 content-mismatch` and `grep -cv ' 200$'` prints `3`; with `POLL_EXPECT` unset every line matches `^\\S+ \\d{3}$`.",
   "red_input": "On base, `POLL_EXPECT='holocron-canary-serving' POLL_INTERVAL_SECONDS=10 POLL_MAX_SECONDS=25 bash packages/web/scripts/poll-circulating-token.sh mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` prints about 25 lines ending ` 200`, 1 second apart, so the mismatch case and the interval case both fail.",
   "test_tier": "integration",
   "verification_service": "the production public reader at https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328, sampled by the real `packages/web/scripts/poll-circulating-token.sh` with real curl",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the production public reader at https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328, sampled by the real `packages/web/scripts/poll-circulating-token.sh` with real curl",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the poller discards the body (base `curl -s -o /dev/null`, line 27), so a 200 without `holocron-canary-serving` is logged as ` 200`",
      "the interval is a fixed `sleep 1` (base line 33), so samples are 1 s apart when `POLL_INTERVAL_SECONDS=10`",
      "a stub prints canned ` 200` lines without fetching the page",
      "RED on base: `POLL_EXPECT='holocron-canary-serving' POLL_INTERVAL_SECONDS=10 POLL_MAX_SECONDS=25 bash packages/web/scripts/poll-circulating-token.sh mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` prints about 25 lines ending ` 200` one second apart"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "file_artifact"
     ],
     "examples": [
      "poll log lines `2026-11-20T10:00:00Z 200`, `2026-11-20T10:00:10Z 200`",
      "poll log lines `… 200 content-mismatch`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves each sample reads the real page body, records a 200 without the expected text as a failed open, and waits the chosen interval, while the default output stays byte-compatible with the EDGE-007 parser",
     "examples": [
      "curl writing the body and `%{http_code}` together, then a fixed-string match"
     ]
    },
    "cases": [
     {
      "start_ref": "live_presplit_link",
      "action": {
       "actor": "cli_user",
       "steps": [
        "POLL_EXPECT='The Factory as One Harness Runtime' POLL_INTERVAL_SECONDS=10 POLL_MAX_SECONDS=25 bash packages/web/scripts/poll-circulating-token.sh mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328 docs.holocrnlib.com (the gate step 15 form)"
       ]
      },
      "end_state": {
       "must_observe": [
        "3 lines, each of the form `<UTC ISO time> 200`",
        "each timestamp at least 10 seconds after the one before"
       ],
       "must_not_observe": [
        "`content-mismatch`",
        "a line ending ` 000`",
        "2 lines 1 second apart",
        "an empty poll log (0 lines)"
       ]
      }
     },
     {
      "start_ref": "live_presplit_link",
      "action": {
       "actor": "cli_user",
       "steps": [
        "POLL_EXPECT='holocron-canary-serving' POLL_INTERVAL_SECONDS=10 POLL_MAX_SECONDS=25 bash packages/web/scripts/poll-circulating-token.sh mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328",
        "grep -cv ' 200$' on that output"
       ]
      },
      "end_state": {
       "must_observe": [
        "every line ends ` 200 content-mismatch`",
        "`grep -cv ' 200$'` prints `3`"
       ],
       "must_not_observe": [
        "a line ending exactly ` 200`",
        "`grep -cv ' 200$'` printing `0`"
       ]
      }
     },
     {
      "start_ref": "live_presplit_link",
      "action": {
       "actor": "cli_user",
       "steps": [
        "POLL_MAX_SECONDS=3 bash packages/web/scripts/poll-circulating-token.sh mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328"
       ]
      },
      "end_state": {
       "must_observe": [
        "at least 2 lines, every line matching `^\\S+ \\d{3}$` with status `200`, the EDGE-007 parser's exact grammar"
       ],
       "must_not_observe": [
        "`content-mismatch` when `POLL_EXPECT` is unset",
        "an empty output"
       ]
      }
     }
    ],
    "primary": true
   },
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "Consecutive poll lines are at least 10 seconds apart when `POLL_INTERVAL_SECONDS=10`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-002-poll-content.e2e.test.ts -t RDR-002",
   "positive_example": "`POLL_INTERVAL_SECONDS=10 POLL_MAX_SECONDS=25`: 3 lines with timestamps 10 s apart"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "A sample line ends ` 200 content-mismatch` when the page answers 200 without the `POLL_EXPECT` text.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-002-poll-content.e2e.test.ts -t RDR-002",
   "positive_example": "`POLL_EXPECT='holocron-canary-serving'` on the pre-split link: every line ends ` 200 content-mismatch`"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "Every sample line matches `^\\S+ \\d{3}$` when `POLL_EXPECT` is unset.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/rdr-002-poll-content.e2e.test.ts -t RDR-002",
   "positive_example": "`POLL_EXPECT` unset: every line is `<UTC time> 200`"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/web/scripts/poll-circulating-token.sh (MODIFY)",
   "packages/archive/tests/sprint-06/rdr-002-poll-content.e2e.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/web/e2e/sprint-06/** - the web-client PRD's landed lane, read only",
   "packages/web/scripts/canary-page.mjs and packages/web/scripts/lib/** - RDR-001's",
   "packages/web/proxy.ts, packages/web/wrangler.jsonc and packages/web/package.json - RDR-003's"
  ]
 },
 "exclusive_resources": [],
 "integration_obligations": []
}
-->

## Handoff

```json
{
  "task": "RDR-002",
  "commit_sha": "1cf9fe5e8fcecf823bf622fb71ac260bc7af979a",
  "done": "The share-link poller now reads the page body on every sample and marks a 200 without the expected text as a failed open. packages/web/scripts/poll-circulating-token.sh fetches the body and the status in one curl call (keeping --max-time 5), then prints `<utc-iso> <status>` as before, or `<utc-iso> 200 content-mismatch` when POLL_EXPECT is set and the body lacks that text as a fixed string; the sleep is now POLL_INTERVAL_SECONDS (default 1) and the POLL_MAX_SECONDS orphan guard is untouched. A failed fetch still prints 000, only the one sample line reaches stdout, and with POLL_EXPECT unset every line stays byte-identical to today's output, so EDGE-007's `^(\\S+) (\\d{3})$` parser keeps reading it. packages/archive/tests/sprint-06/rdr-002-poll-content.e2e.test.ts spawns the real script with bash three ways against the live pre-split link https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328 and asserts the three outcomes: 3 samples ` 200` at least 10 s apart, every sample ` 200 content-mismatch` with the gate's own `grep -cv ' 200$'` counting 3, and the unchanged default grammar.",
  "deviations": [
    "The case spawns the script a fourth time, with POLL_MAX_SECONDS=1 and POLL_EXPECT='The Factory .* Harness' — regex-shaped text the page does not contain literally — because the task's MUST (match as a fixed string, not a pattern) had no proof among the three named runs: `holocron-canary-serving` fails as a pattern too. Cost is one extra sample (~0.3 s); the three named runs are unchanged.",
    "The reference pattern's `grep -qF -- \"$POLL_EXPECT\" <<<\"$body_and_code\"` searched body-plus-status together; I split the capture into `body` and `code` and search `body` only, still from the one curl call, so the status line cannot satisfy the expectation.",
    "Scratch writes outside the worktree: probe output and intermediate logs went to /tmp (and one page-body probe to ~/.cache/agent-scratch) before I settled the evidence; both were deleted and nothing of the page body remains on disk. The only files that persist outside the worktree are the evidence artifacts under the evidence root.",
    "`pnpm biome check --write` reformatted the new test file once (biome's line wrapping of long template literals); no assertion changed. The script itself is skipped by the root biome config, which excludes packages/web."
  ],
  "concerns": [
    "The '3 lines' assertion depends on the contract's own numbers (POLL_MAX_SECONDS=25, interval 10) plus a curl that returns in under ~2.5 s. A sample that stalled near --max-time 5 would yield 2 lines and fail; the failure message dumps every line so that reads as a slow service, not a broken poller.",
    "The test asserts status 200 on the live link in all three forms, so a genuinely red production reader turns this gate red. That is what the integration tier means here, but it makes the gate depend on the reader's availability, not only on the script.",
    "TC-3 (default grammar) already held at base — it is a regression guard on 'never change the output when POLL_EXPECT is unset' rather than new behaviour. Its recorded RED is the case-level failure (red/ac-1.txt) plus the base default-form baseline, not a base that printed the wrong grammar.",
    "The mismatch suffix is only appended when the status is exactly 200, so a 200-with-empty-body is a mismatch (correct) while a 304 or 503 stays ` 000`/` 503` with no suffix — the gate's counter still counts them, which matches the task file's COUNT note.",
    "Root `pnpm run lint` exits 0 but prints pre-existing warnings in files outside this diff (packages/mobile, packages/archive sprint-01/02 tests, vitest.setup.ts). None touch this task; the proof is in green/ac-1-lint-preexisting-after.txt."
  ],
  "findings": [
    "The fixture still answers as recorded: 200, `<h1 class=\"reading-title\">The Factory as One Harness Runtime — Wrapping the DeepSeek Harness into a Governed Software Factory`, 66,329 bytes, 0 occurrences of `holocron-canary-serving`. The body also carries a second `<h1>The Factory as One Harness Runtime`, so the heading expectation is robust to which h1 a page template renders.",
    "`curl -s -w '\\n%{http_code}'` yields `\\n000` on a failed fetch, so splitting on the last newline gives an empty body and the 000 path needs no special case — the existing `case \"$code\"` guard is enough.",
    "The root gate is `tsgo --noEmit` (TypeScript 7) and it type-checks packages/archive tests even though the root tsconfig excludes `tests/**`; it rejected `Record<string, string | undefined>` for spawnSync's env because this repo's `NodeJS.ProcessEnv` requires NODE_ENV, so an explicit `NodeJS.ProcessEnv` annotation is the portable spelling.",
    "The archive vitest lane collects `tests/sprint-*/**/*.test.ts`, so a new sprint-06 directory needs no config change; `fileParallelism: false` and `retry: 0` mean the live-link case never races another case and never hides a flake."
  ],
  "scope_impact": [],
  "feedback": [
    "AGENT INSTRUCTIONS names `.tmp/RDR-002/cycle-1/{red,green}/` while the run contract and EVIDENCE GATES name `implementer-cycle-1/{red,green}/` under the evidence root — two different paths for the same thing. I followed the run contract; the task file should point at the evidence root it is run under.",
    "The AC asks for exactly 3 lines at POLL_MAX_SECONDS=25 / interval 10, which silently requires the fastest curl path; a note that the count assumes a sample well under --max-time 5 would save the next implementer a flake scare.",
    "'Test function: RDR-002' plus 'one case titled RDR-002' leaves the describe name unspecified; I used a prose describe around an `it('RDR-002')`.",
    "The MUST 'match POLL_EXPECT as a fixed string' has no TC of its own, so proving it needs a spawn the task file does not list. A fourth case or an explicit note would make that proof in-contract."
  ]
}
```
