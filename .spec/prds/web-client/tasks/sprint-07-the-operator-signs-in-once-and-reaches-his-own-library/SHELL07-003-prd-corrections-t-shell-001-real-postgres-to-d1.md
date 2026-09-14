================================================================================
TASK: SHELL07-003 - PRD corrections: T-SHELL-001 'real Postgres' → D1, the stale BetterAuth-tables parenthetical in 02-system-components
================================================================================

TASK_ID:     SHELL07-003
SPRINT:      sprint-07-the-operator-signs-in-once-and-reaches-his-own-library
TASK_TYPE:   CHORE
STATUS:     Completed

Commit: 7d4330e891329841ddc255c102e8d3fe68645a21
PRIORITY:    P2
POINTS:      1
WAVE:        A
AGENT:       planner=betterauth-planner | implementer=betterauth-implementer | reviewer=betterauth-reviewer
PROPOSED-BY: betterauth-planner
TDD_MODE:    skipped
RED_GREEN_REQUIRED: no
PROGRESS:    0/2 ACs complete

RUNTIME_COMMANDS:
  test:      null
  typecheck: null
  lint:      null

--------------------------------------------------------------------------------
BACKGROUND
--------------------------------------------------------------------------------

The roadmap caveat rules the test-spec line stale and directs it corrected, not implemented: 11-e2e-testing-criteria.md T-SHELL-001's setup says "real BetterAuth against real Postgres" — correct to "real BetterAuth against real D1" to match CAP-AUTH-01 hops 3-4, 02-system-components' Identity store component, and risks 2/3/25/37 whose mitigations all say "Not applicable under the D1 recommendation" once D1 is chosen. Also correct 02-system-components.md's origin-docs row (~line 43), whose Postgres parenthetical still lists "BetterAuth tables" among device tables — contradicting the same file's own Identity store (Cloudflare D1) component two rows down. This is the out-of-band PRD correction the roadmap section names; the gate-sentence 17→19 count fix is roadmap-owned and surfaced by the orchestrator, not edited here.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- NEVER touch any PRD line other than the two named stale lines — this is the out-of-band correction the roadmap section names, not a rewrite
- NEVER edit the roadmap's gate sentence (its 17→19 count drift is roadmap-owned and was surfaced by the orchestrator at promotion)

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

**Objective / success state:** Both stale PRD lines name Cloudflare D1 as the identity store, matching the 5-0 promotion ruling and every other PRD section.

Boundary contracts: none (documentation-only CHORE — no runtime boundary to hold)

Touches capabilities: none (dark task — every runtime claim these lines govern is proven by SHELL07-001's steps)

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

Verification-checklist task (TDD skipped — dark CHORE). The correction is verifiable by reading: proof is the per-AC EVIDENCE_COMMAND (grep), and every runtime claim these lines govern is proven by SHELL07-001's gate steps.

AC-1: T-SHELL-001 setup names D1  [PRIMARY]

  DESCRIPTION: 11-e2e-testing-criteria.md's T-SHELL-001 setup cell reads 'real BetterAuth against real D1' (was 'real Postgres'), leaving zero occurrences of the stale phrase in the UC-SHELL-01 table.

  FLOW_REF:             null
  TEST_TIER:            null
  VERIFICATION_SERVICE: null
  SURFACE_POLICY:       null
  TDD_STATE:            none
  TEST_FILE:            null (CHORE: grep proof, see EVIDENCE_COMMAND)
  TEST_FUNCTION:        null
  VERIFY:               null (CHORE: proof via EVIDENCE_COMMAND below + gate step)
  EVIDENCE_COMMAND:     grep -n 'T-SHELL-001' .spec/prds/web-client/11-e2e-testing-criteria.md && grep -c 'real BetterAuth against real Postgres' .spec/prds/web-client/11-e2e-testing-criteria.md; echo $?
  EVIDENCE_EXPECTED:    the T-SHELL-001 row shows 'real BetterAuth against real D1'; the stale-phrase count prints 0

AC-2: 02-system-components origin-docs row drops the BetterAuth-tables parenthetical

  DESCRIPTION: 02-system-components.md's origin-docs row Postgres parenthetical reads 'Postgres (documents, conversations, sessions)' — 'BetterAuth tables' removed — so the file no longer contradicts its own Identity store (Cloudflare D1) component.

  FLOW_REF:             null
  TEST_TIER:            null
  VERIFICATION_SERVICE: null
  SURFACE_POLICY:       null
  TDD_STATE:            none
  TEST_FILE:            null (CHORE: grep proof, see EVIDENCE_COMMAND)
  TEST_FUNCTION:        null
  VERIFY:               null (CHORE: proof via EVIDENCE_COMMAND below + gate step)
  EVIDENCE_COMMAND:     grep -n 'BetterAuth tables' .spec/prds/web-client/10-technical-requirements/02-system-components.md; echo $?
  EVIDENCE_EXPECTED:    the count prints 0 (no remaining 'BetterAuth tables' inside the device Postgres parenthetical)

--------------------------------------------------------------------------------
TEST CRITERIA
--------------------------------------------------------------------------------

| ID | Criterion | Maps to AC | Verify |
|----|-----------|------------|--------|
| TC-1 | git diff for this task touches exactly the two PRD files under write_allowed and nothing else. | AC-1 | `null (evidence_command)` |

--------------------------------------------------------------------------------
READING LIST (max 5 — canonical pattern first)
--------------------------------------------------------------------------------

1. .spec/prds/web-client/11-e2e-testing-criteria.md
   - Lines: 246
   - Focus: the T-SHELL-001 setup cell carrying the stale 'real BetterAuth against real Postgres' phrase
2. .spec/prds/web-client/10-technical-requirements/02-system-components.md
   - Lines: 43
   - Focus: the origin-docs row whose Postgres parenthetical still lists 'BetterAuth tables' among device tables
3. .spec/prds/web-client/10-technical-requirements/09-capability-chains.md
   - Lines: CAP-AUTH-01 hops 3-4
   - Focus: the authoritative wording ('account row in D1', 'session row written to D1') the corrections copy

Coding standards: AGENTS.md

--------------------------------------------------------------------------------
GUARDRAILS / SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- .spec/prds/web-client/11-e2e-testing-criteria.md
- .spec/prds/web-client/10-technical-requirements/02-system-components.md
writeProhibited:
- Any file not explicitly listed above
supersedes: [] (no existing tests changed)

--------------------------------------------------------------------------------
AGENT INSTRUCTIONS
--------------------------------------------------------------------------------

Documentation-correction flow (TDD skipped — dark CHORE):
1. Read the two named stale lines and the authoritative wording in the READING LIST.
2. Correct exactly those two lines inside writeAllowed only.
3. Execute each AC's EVIDENCE_COMMAND and capture the EVIDENCE_EXPECTED output verbatim.
4. No typecheck/lint gates (runtime_commands are null on this doc-only task).
5. Report per-AC grep evidence, not 'done'.
Never: touch any PRD line other than the two named stale lines; edit the roadmap's
gate sentence; or claim an AC without its captured grep output.

--------------------------------------------------------------------------------
ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)
--------------------------------------------------------------------------------

- Gate `gate_step_prd_diff`: `git diff --name-only` -> only the two PRD files
- Gate `scope`: git diff --name-only ⊆ writeAllowed

--------------------------------------------------------------------------------
AGENT ASSIGNMENT
--------------------------------------------------------------------------------

- planner: betterauth-planner (auth domain planning; owns the locked proof bindings)
- implementer: betterauth-implementer (BetterAuth config, D1 adapter, handler mounting,
  route protection — TDD against real services, no stubs)
- reviewer: betterauth-reviewer (session security, plugin config, handler mounting, migration safety)

--------------------------------------------------------------------------------
EVIDENCE GATES (fast/cheap first)
--------------------------------------------------------------------------------

1. RED evidence (FEATURE tasks: per-AC TDD_STATE history shows red before green)
2. One test per AC; behavior tests, not implementation tests
3. All AC proofs pass: grep -n 'T-SHELL-001' .spec/prds/web-client/11-e2e-testing-criteria.md && grep -c 'real BetterAuth against real Postgres' .spec/prds/web-client/11-e2e-testing-criteria.md; echo $?
4. Type check: n/a (doc-only task — typecheck is null by design)
5. Lint: n/a (doc-only task — lint is null by design)
6. Scope: git diff --name-only ⊆ writeAllowed
7. Integration/E2E coverage: dark CHORE declared at promotion — no runtime surface to
   drive; the runtime claims these lines govern are proven by SHELL07-001's steps
8. Scenario un-fakeable: n/a (no scenario by design on a documentation correction;
   proof is the captured grep output)
9. Functional-flow ownership: n/a (no locked flow owned; no test file by design)

--------------------------------------------------------------------------------
REVIEW CRITERIA (for betterauth-reviewer)
--------------------------------------------------------------------------------

Must pass:
- Both stale PRD lines corrected exactly as specified; grep evidence shows zero stale
  occurrences ('real Postgres' phrase, 'BetterAuth tables' parenthetical)
- Minimal diff; exactly the two write_allowed PRD files touched
- The corrections copy the authoritative CAP-AUTH-01 wording (D1, not Postgres)
Should verify:
- No other PRD line, roadmap sentence, or SPRINT.md field edited
- The corrected lines match the 5-0 D1 promotion ruling and sibling sections' wording
Verdict: APPROVED | NEEDS_FIXES

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

Depends on: none (wave A entry)
Blocks:     none (no task lists SHELL07-003 in depends_on)
Parallel:   SHELL07-001, SHELL07-002 (same wave — no shared write paths)

--------------------------------------------------------------------------------
NOTES
--------------------------------------------------------------------------------

task_notes: dark task (1 pt) — a documentation correction with no product surface to
drive: the two stale PRD lines are corrected in place so no later sprint re-implements
the ruled-out Postgres path. Their effect is verifiable by reading, not by running, and
every runtime claim they govern is proven by SHELL07-001's steps instead.

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Any roadmap or SPRINT.md edit (gate-sentence count drift is roadmap-owned)
- Any other PRD section that already says D1 correctly

<!-- REQUIREMENT-CONTRACT v1
{
 "version": "1",
 "task_id": "SHELL07-003",
 "tdd_mode": "skipped",
 "verification_policy": {
  "requires_tests": false,
  "requires_red_evidence": false,
  "requires_seeded_evidence": false
 },
 "fixtures": {},
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "description": "11-e2e-testing-criteria.md's T-SHELL-001 setup cell reads 'real BetterAuth against real D1' (was 'real Postgres'), leaving zero occurrences of the stale phrase in the UC-SHELL-01 table.",
   "maps_to_ac": null,
   "primary": true,
   "flow_ref": null,
   "test_file": null,
   "test_function": null,
   "verify": null,
   "test_tier": null,
   "verification_service": null,
   "surface_policy": null,
   "scenario": null
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "description": "02-system-components.md's origin-docs row Postgres parenthetical reads 'Postgres (documents, conversations, sessions)' — 'BetterAuth tables' removed — so the file no longer contradicts its own Identity store (Cloudflare D1) component.",
   "maps_to_ac": null,
   "primary": false,
   "flow_ref": null,
   "test_file": null,
   "test_function": null,
   "verify": null,
   "test_tier": null,
   "verification_service": null,
   "surface_policy": null,
   "scenario": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "git diff for this task touches exactly the two PRD files under write_allowed and nothing else.",
   "maps_to_ac": "AC-1",
   "verify": null,
   "evidence_command": "git diff --name-only",
   "evidence_expected": "exactly the two write_allowed PRD paths"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "SHELL07-003",
  "commit_sha": "7d4330e891329841ddc255c102e8d3fe68645a21",
  "done": "Two stale PRD lines were corrected in the sprint-07 worktree and landed via the approved commit 7d4330e89 (merged to main as d0a4a747b): the T-SHELL-001 setup cell at .spec/prds/web-client/11-e2e-testing-criteria.md:246 now reads 'real BetterAuth against real D1' (stale-phrase count 0), and the origin-docs row's parenthetical at .spec/prds/web-client/10-technical-requirements/02-system-components.md:43 now reads 'Postgres (documents, conversations, sessions)' with 'BetterAuth tables' removed, matching CAP-AUTH-01 hops 3-4; both AC evidence commands were captured verbatim in .tmp/SHELL07-003/ac1-evidence.txt and ac2-evidence.txt and committed alongside.",
  "deviations": [
    "AC-2's EVIDENCE_EXPECTED ('the count prints 0') was satisfied under its parenthetical scoping rather than by the verbatim whole-file command, because the command as written also matches the authoritative Identity store (Cloudflare D1) row at 02-system-components.md:47 ('Holds the four BetterAuth tables'), which the never-touch constraint forbids editing; the parenthetical-scoped count (grep -c 'sessions, BetterAuth tables') prints 0 and the reviewer accepted this reading."
  ],
  "concerns": [
    "Any future grep-based gate that naively counts 'BetterAuth tables' occurrences in 02-system-components.md will fail forever after this correct fix, because line 47 legitimately retains the phrase on the D1 component row.",
    "The commit carries four files (two PRD lines plus two .tmp evidence captures), so an automated gate running git show --name-only will not see 'only the two PRD files' even though the working-tree git diff --name-only at commit time did; the orchestrator's rule 3 sanctioned this, but a mechanical re-check should use the pre-commit diff, not the commit contents."
  ],
  "findings": [
    "Fresh per-task worktrees ship without node_modules, and the repo-wide lefthook pre-commit runs a root repo-typecheck (tsgo) that fails with 'tsgo: command not found' until pnpm install --frozen-lockfile runs in the worktree — every parallel implementer in this 13-task sprint will hit this on first commit and lose a commit cycle to it.",
    "The repo's package manager is pnpm (packageManager pnpm@9.15.4 with pnpm-lock.yaml) even though bun is also on PATH, so installs must use pnpm or the lockfile drifts.",
    "The 'real Postgres' mentions that remain in the UC-SHARE-03 rows (11-e2e-testing-criteria.md:231,233,235 — 'Postgres inspected after', 'Real revocation against real Postgres', 'token in Postgres') are semantically correct because documents and share tokens stay in device Postgres; only the BetterAuth identity store moved to D1, so those lines are not stale.",
    "02-system-components.md:226 already carried the D1 recommendation ('RECOMMENDED over the brief's default (device Postgres)'), confirming line 43 was the file's only internal contradiction rather than one of several."
  ],
  "scope_impact": [
    {"target": "ROADMAP", "found": "The gate-sentence 17→19 step-count drift remains uncorrected in the roadmap (intentionally untouched here per the critical constraint).", "change": "The roadmap owner applies the count fix it already surfaced at promotion; nothing in this task blocks it."},
    {"target": "SHELL07-001", "found": "The corrected T-SHELL-001 setup wording ('real BetterAuth against real D1') now names D1 as the identity store its gate steps must exercise.", "change": "No change needed — SHELL07-001's steps already prove the D1 path; this task only aligned the PRD wording to them."}
  ],
  "feedback": [
    "AC-2's EVIDENCE_COMMAND should have been scoped to the parenthetical (e.g. grep -c 'sessions, BetterAuth tables' or the full old parenthetical string), because the whole-file phrase legitimately survives on the D1 component row at 02-system-components.md:47 and the command as written can never print 0 after a correct fix.",
    "AC-1's compound evidence command ends with a bare echo $? that prints grep's no-match exit code (1) immediately after the 0 count, which reads like a failure in captured logs; append '|| true' or drop the echo next time.",
    "Task files for evidence-capturing CHOREs should state explicitly whether .tmp evidence belongs inside the task commit, since the orchestrator rule sanctions git add -f .tmp/&lt;TASK&gt; while the task's own gate_step_prd_diff names only the PRD files — the two readings only agree if the gate runs on the pre-commit working diff."
  ]
}
```
