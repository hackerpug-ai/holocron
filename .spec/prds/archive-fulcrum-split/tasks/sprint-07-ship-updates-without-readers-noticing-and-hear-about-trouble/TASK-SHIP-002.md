# SHIP-002 — A migration that drops, renames or retypes anything is refused before it can ship

> Sprint: [`sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble`](./SPRINT.md) · Wave: A
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> POINTS: 2 · TYPE: FEATURE · PRIORITY: P1
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

Proposed By: cloudflare-workers-planner

## BACKGROUND

**Problem.** Nothing checks that a migration shipped with an archive version only adds: a version with a dropped column, once rolled back, leaves the old code reading a column that no longer exists.

**Why it matters.** CAP-DEPL-01's boundary says schema changes are forward-only (expand then contract) so a code rollback never needs a schema rollback. Gate step 17 runs the check on the real migrations and on a copy with a drop.

**Current.** `packages/archive/migrations` holds `0001_door_v1.sql`, `0002_delivery_staging.sql` and `0003_embedding_and_research.sql`. `scripts/check-deploy-migrations.mjs` checks the remote database against `migrations/` and says nothing about what a migration does.

**Desired.** `node scripts/check-forward-only-migrations.mjs [--dir <path>]` and an importable `checkForwardOnly(dir)` that scan every `.sql` file in order, ignore comments, and refuse `DROP TABLE`, `DROP COLUMN`, `RENAME COLUMN`, `RENAME TO` and `ALTER COLUMN` with the file name and the statement kind.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Scan every `*.sql` file in the directory in file-name order, strip `--` line comments and `/* */` block comments first, and match statements case-insensitively.
- MUST: Refuse `DROP TABLE`, `DROP COLUMN`, `RENAME COLUMN`, `RENAME TO` and `ALTER COLUMN`. Print `FORWARD-ONLY REFUSED <file>: <kind>` for each hit, with `<kind>` one of `DROP TABLE`, `DROP COLUMN`, `RENAME COLUMN`, `RENAME TO`, `ALTER COLUMN`, and exit 1.
- MUST: On success print `forward-only ok: <N> migrations` with N the count of files scanned, and exit 0. `--dir <path>` selects another directory; the default is `packages/archive/migrations` found from the script's own location.
- MUST: Export `checkForwardOnly(dir)` returning the list of `{ file, kind }` findings, so SHIP-001 imports it and runs it before any upload.
- MUST: Add a `check:forward-only` script to `packages/archive/package.json`.
- NEVER: Allow `DROP INDEX` to hide a table drop: only the five kinds above are refused, and `CREATE`, `ADD COLUMN` and `CREATE INDEX` pass.
- NEVER: Read a statement inside a comment as a statement.
- NEVER: Stop at the first finding: every finding in every file is printed.
- NEVER: Edit any existing migration file.
- STRICTLY: The check is a text scan and cannot see a destructive statement built at run time. Say so in the script header as the known ceiling.
- STRICTLY: Name the one case `SHIP-FORWARD-ONLY-REFUSES-DESTRUCTIVE` at the start of its `it()` title; it runs the script as a real node subprocess on the real directory and on real temporary copies.

## SPECIFICATION

**Objective:** Refuse a migration that drops, renames or retypes anything before it can ship with an archive version.

**Success state:** `SHIP-FORWARD-ONLY-REFUSES-DESTRUCTIVE` passes: the real `migrations/` directory prints `forward-only ok: 3 migrations` (or the current count) and exits 0; a copy with `ALTER TABLE documents DROP COLUMN title;` prints `FORWARD-ONLY REFUSED 0099_drop_title.sql: DROP COLUMN` and exits 1; an added column and a commented-out drop pass; each of the other four kinds is printed by name.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **archive_migrations_dir** (cli): The real packages/archive/migrations/ directory (every numbered .sql file in it), copied per case into a fresh temporary folder, with extra files written by the case.
  - 8 or more .sql files from the real directory
  - 1 extra file written per case

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A migration that drops, renames or retypes is refused, and an adding one passes [PRIMARY]

**GIVEN** The real packages/archive/migrations/ directory (every numbered .sql file in it), copied per case into a fresh temporary folder, with extra files written by the case.  
**WHEN** run the command against the real migrations/ directory; copy migrations/ to a temporary folder and add `0099_drop_title.sql` with `ALTER TABLE documents DROP COLUMN title;`, then run the command with `--dir` on the copy; add a third copy whose extra file holds only `ALTER TABLE documents ADD COLUMN note TEXT;` and `-- DROP TABLE documents;`, then run it again  
**THEN** the real directory prints `forward-only ok: ` followed by its file count and exits 0; the first copy prints `FORWARD-ONLY REFUSED 0099_drop_title.sql: DROP COLUMN` and exits 1; the second copy prints `forward-only ok: ` and exits 0, because an added column and a commented-out statement are not destructive; `DROP TABLE`, `RENAME COLUMN`, `RENAME TO` and `ALTER COLUMN` each print their own kind in a fourth case

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-06/forward-only-migrations.test.ts` |
| Test function | `SHIP-FORWARD-ONLY-REFUSES-DESTRUCTIVE` |
| Tier | `integration` |
| Verification service | the real node process running packages/archive/scripts/check-forward-only-migrations.mjs over the package's real migrations/ directory and real temporary copies of it on the real filesystem |
| Surface policy | `null` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-06/forward-only-migrations.test.ts -t SHIP-FORWARD-ONLY-REFUSES-DESTRUCTIVE` |
| Positive example | a temporary copy of migrations/ plus a file `0099_drop_title.sql` holding `ALTER TABLE documents DROP COLUMN title;` makes the command print `FORWARD-ONLY REFUSED 0099_drop_title.sql: DROP COLUMN` and exit 1, while the real directory prints `forward-only ok` and exits 0 |
| RED input | a destructive migration shipped with code that is then rolled back leaves the old code reading a column that no longer exists |

SCENARIO_SUMMARY: The command runs on the real migrations, on a copy with a dropped column, and on copies whose extra file only adds or only comments a drop.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | the real directory prints `forward-only ok: ` followed by its file count and exits 0. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-06/forward-only-migrations.test.ts -t SHIP-FORWARD-ONLY-REFUSES-DESTRUCTIVE` |
| TC-2 | the first copy prints `FORWARD-ONLY REFUSED 0099_drop_title.sql: DROP COLUMN` and exits 1. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-06/forward-only-migrations.test.ts -t SHIP-FORWARD-ONLY-REFUSES-DESTRUCTIVE` |
| TC-3 | the second copy prints `forward-only ok: ` and exits 0, because an added column and a commented-out statement are not destructive. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-06/forward-only-migrations.test.ts -t SHIP-FORWARD-ONLY-REFUSES-DESTRUCTIVE` |
| TC-4 | `DROP TABLE`, `RENAME COLUMN`, `RENAME TO` and `ALTER COLUMN` each print their own kind in a fourth case. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-06/forward-only-migrations.test.ts -t SHIP-FORWARD-ONLY-REFUSES-DESTRUCTIVE` |

## READING LIST (canonical pattern first)

- packages/archive/migrations :all — the real migrations, which must pass unchanged
- packages/archive/scripts/check-deploy-migrations.mjs :1-85 — the sibling deploy check; same exit-code and message style
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md :93-106 — CAP-DEPL-01 boundary: schema changes forward-only

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/scripts/check-forward-only-migrations.mjs (NEW)
- packages/archive/package.json (MODIFY)
- packages/archive/tests/sprint-06/forward-only-migrations.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/archive/migrations/** - read as input, never changed
- packages/archive/src/** and packages/archive/tests/harness/** - not this task's
- packages/archive/scripts/check-deploy-migrations.mjs - the sibling check stays as it is

## CAPABILITY CHAIN

- **touches**: CAP-DEPL-01
- **prd**: 09-capability-chains.md (CAP-DEPL-01 boundary contracts), UC-ARCH-05 AC-2
- **provide**: forward-only migration check (an importable function `checkForwardOnly(dir)` and the command `node scripts/check-forward-only-migrations.mjs [--dir <path>]`)
- **boundary_contract**: schema changes ship expand-then-contract so a code rollback never needs a schema rollback; the check is a text scan and cannot see a destructive statement built at run time (known ceiling)

## DESIGN / CODE PATTERN

**References**

- packages/archive/migrations (the real migrations, which must pass unchanged)
- packages/archive/scripts/check-deploy-migrations.mjs (the sibling deploy check; same exit-code and message style)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md (CAP-DEPL-01 boundary: schema changes forward-only)

**Interaction notes**

- STYLE: follow `check-deploy-migrations.mjs`: a short header comment that says why the check exists, plain `console.error` lines, `process.exit(1)` on failure.
- IMPORT: SHIP-001 imports `checkForwardOnly`; keep the module free of side effects when imported, and run the command only when the file is the entry point.

**Pattern:**

```
export function checkForwardOnly(dir) {
  const findings = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    const sql = stripComments(readFileSync(join(dir, file), 'utf8'));
    for (const kind of KINDS) if (kind.re.test(sql)) findings.push({ file, kind: kind.name });
  }
  return findings;
}
```

**Pattern source:** packages/archive/scripts/check-deploy-migrations.mjs

**Anti-pattern:** A regex over raw text that reads comments as statements; stopping at the first hit; refusing `ADD COLUMN`.

## AGENT INSTRUCTIONS (TDD Flow)

Read `check-deploy-migrations.mjs` and the three migrations. Write `forward-only-migrations.test.ts` first and run its verify command: it fails because the script does not exist. Save the RED output under `.tmp/SHIP-002/cycle-1/red/`, then write the script and turn it GREEN, saving under `.tmp/SHIP-002/cycle-1/green/`.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-06/forward-only-migrations.test.ts -t SHIP-FORWARD-ONLY-REFUSES-DESTRUCTIVE` | exit 0 | a temporary copy of migrations/ plus a file `0099_drop_title.sql` holding `ALTER TABLE documents DROP COLUMN title;` makes the command print `FORWARD-ONLY REFUSED 0099_drop_title.sql: DROP COLUMN` and exit 1, while the real directory prints `forward-only ok` and exits 0 |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/scripts/check-forward-only-migrations.mjs packages/archive/package.json packages/archive/tests/sprint-06/forward-only-migrations.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where packages/monitor and packages/archive import nothing from packages/platform or packages/web |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: A deploy-pipeline script beside the existing migration check, in the Workers domain.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/SHIP-002/cycle-N/`
- the GREEN logs hold the observations the scenarios name and hold no key, webhook address or token
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- The real directory passes and the drop copy fails for the stated reason
- A commented-out `DROP TABLE` does not fail the check
- The function export exists and the module does nothing on import
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** none
- **Blocks:** SHIP-001

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

WAITS ON: no open owner question.

CEILING: a text scan cannot see a destructive statement built at run time; expand-then-contract stays a review rule for the cases the scan cannot see.

SHIP-001 depends on this task for `checkForwardOnly`.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "SHIP-002",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "archive_migrations_dir": {
   "description": "The real packages/archive/migrations/ directory (every numbered .sql file in it), copied per case into a fresh temporary folder, with extra files written by the case.",
   "seed_method": "cli",
   "records": [
    "8 or more .sql files from the real directory",
    "1 extra file written per case"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN The real packages/archive/migrations/ directory (every numbered .sql file in it), copied per case into a fresh temporary folder, with extra files written by the case. WHEN run the command against the real migrations/ directory; copy migrations/ to a temporary folder and add `0099_drop_title.sql` with `ALTER TABLE documents DROP COLUMN title;`, then run the command with `--dir` on the copy; add a third copy whose extra file holds only `ALTER TABLE documents ADD COLUMN note TEXT;` and `-- DROP TABLE documents;`, then run it again THEN the real directory prints `forward-only ok: ` followed by its file count and exits 0; the first copy prints `FORWARD-ONLY REFUSED 0099_drop_title.sql: DROP COLUMN` and exits 1; the second copy prints `forward-only ok: ` and exits 0, because an added column and a commented-out statement are not destructive; `DROP TABLE`, `RENAME COLUMN`, `RENAME TO` and `ALTER COLUMN` each print their own kind in a fourth case",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-06/forward-only-migrations.test.ts",
   "test_function": "SHIP-FORWARD-ONLY-REFUSES-DESTRUCTIVE",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/forward-only-migrations.test.ts -t SHIP-FORWARD-ONLY-REFUSES-DESTRUCTIVE",
   "positive_example": "a temporary copy of migrations/ plus a file `0099_drop_title.sql` holding `ALTER TABLE documents DROP COLUMN title;` makes the command print `FORWARD-ONLY REFUSED 0099_drop_title.sql: DROP COLUMN` and exit 1, while the real directory prints `forward-only ok` and exits 0",
   "red_input": "a destructive migration shipped with code that is then rolled back leaves the old code reading a column that no longer exists",
   "test_tier": "integration",
   "verification_service": "the real node process running packages/archive/scripts/check-forward-only-migrations.mjs over the package's real migrations/ directory and real temporary copies of it on the real filesystem",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real node process running packages/archive/scripts/check-forward-only-migrations.mjs over the package's real migrations/ directory and real temporary copies of it on the real filesystem",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the check is a no-op that always exits 0, so the DROP COLUMN copy passes",
      "the scanner reads comments as statements and refuses the real directory",
      "the scanner stops at the first file and misses a later migration",
      "the refusal omits the file name"
     ],
     "red_input": "a destructive migration shipped with code that is then rolled back leaves the old code reading a column that no longer exists"
    },
    "evidence": {
     "forms": [
      "stdout"
     ],
     "examples": [],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves expand-only migrations pass and drop, rename and retype statements are refused with the file and the statement kind",
     "examples": [
      "a statement scanner over every *.sql file in order"
     ]
    },
    "cases": [
     {
      "start_ref": "archive_migrations_dir",
      "action": {
       "actor": "operator",
       "steps": [
        "run the command against the real migrations/ directory",
        "copy migrations/ to a temporary folder and add `0099_drop_title.sql` with `ALTER TABLE documents DROP COLUMN title;`, then run the command with `--dir` on the copy",
        "add a third copy whose extra file holds only `ALTER TABLE documents ADD COLUMN note TEXT;` and `-- DROP TABLE documents;`, then run it again"
       ]
      },
      "end_state": {
       "must_observe": [
        "the real directory prints `forward-only ok: ` followed by its file count and exits 0",
        "the first copy prints `FORWARD-ONLY REFUSED 0099_drop_title.sql: DROP COLUMN` and exits 1",
        "the second copy prints `forward-only ok: ` and exits 0, because an added column and a commented-out statement are not destructive",
        "`DROP TABLE`, `RENAME COLUMN`, `RENAME TO` and `ALTER COLUMN` each print their own kind in a fourth case"
       ],
       "must_not_observe": [
        "exit 0 for the DROP COLUMN copy",
        "no output at all"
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
   "description": "the real directory prints `forward-only ok: ` followed by its file count and exits 0.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/forward-only-migrations.test.ts -t SHIP-FORWARD-ONLY-REFUSES-DESTRUCTIVE",
   "positive_example": "a temporary copy of migrations/ plus a file `0099_drop_title.sql` holding `ALTER TABLE documents DROP COLUMN title;` makes the command print `FORWARD-ONLY REFUSED 0099_drop_title.sql: DROP COLUMN` and exit 1, while the real directory prints `forward-only ok` and exits 0"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "the first copy prints `FORWARD-ONLY REFUSED 0099_drop_title.sql: DROP COLUMN` and exits 1.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/forward-only-migrations.test.ts -t SHIP-FORWARD-ONLY-REFUSES-DESTRUCTIVE",
   "positive_example": "a temporary copy of migrations/ plus a file `0099_drop_title.sql` holding `ALTER TABLE documents DROP COLUMN title;` makes the command print `FORWARD-ONLY REFUSED 0099_drop_title.sql: DROP COLUMN` and exit 1, while the real directory prints `forward-only ok` and exits 0"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "the second copy prints `forward-only ok: ` and exits 0, because an added column and a commented-out statement are not destructive.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/forward-only-migrations.test.ts -t SHIP-FORWARD-ONLY-REFUSES-DESTRUCTIVE",
   "positive_example": "a temporary copy of migrations/ plus a file `0099_drop_title.sql` holding `ALTER TABLE documents DROP COLUMN title;` makes the command print `FORWARD-ONLY REFUSED 0099_drop_title.sql: DROP COLUMN` and exit 1, while the real directory prints `forward-only ok` and exits 0"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`DROP TABLE`, `RENAME COLUMN`, `RENAME TO` and `ALTER COLUMN` each print their own kind in a fourth case.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/forward-only-migrations.test.ts -t SHIP-FORWARD-ONLY-REFUSES-DESTRUCTIVE",
   "positive_example": "a temporary copy of migrations/ plus a file `0099_drop_title.sql` holding `ALTER TABLE documents DROP COLUMN title;` makes the command print `FORWARD-ONLY REFUSED 0099_drop_title.sql: DROP COLUMN` and exit 1, while the real directory prints `forward-only ok` and exits 0"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/scripts/check-forward-only-migrations.mjs (NEW)",
   "packages/archive/package.json (MODIFY)",
   "packages/archive/tests/sprint-06/forward-only-migrations.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/archive/migrations/** - read as input, never changed",
   "packages/archive/src/** and packages/archive/tests/harness/** - not this task's",
   "packages/archive/scripts/check-deploy-migrations.mjs - the sibling check stays as it is"
  ]
 },
 "exclusive_resources": [],
 "integration_obligations": []
}
-->

## Handoff

```json
{
  "task": "SHIP-002",
  "commit_sha": "7f09dd1c47a5d5b221bc6d3d960d2ceded7361d9",
  "done": "Added packages/archive/scripts/check-forward-only-migrations.mjs, an importable-and-runnable scan that refuses a migration which drops, renames or retypes anything. It reads every *.sql file in the target directory in file-name order, strips -- and /* */ comments before matching, and reports DROP TABLE, DROP COLUMN, RENAME COLUMN, RENAME TO and ALTER COLUMN as `FORWARD-ONLY REFUSED <file>: <kind>` (all findings, every file, exit 1); on success it prints `forward-only ok: <N> migrations` and exits 0, with `--dir <path>` overriding the default found from the script's own location. It exports checkForwardOnly(dir) returning the findings for SHIP-001's upload path and does nothing when imported, and its header states the known ceiling of a text scan. packages/archive/package.json now wires `check:forward-only`, and SHIP-FORWARD-ONLY-REFUSES-DESTRUCTIVE runs the real script as its own node process over the real migrations/ directory (3 files, ok, exit 0) and over four real temp copies: a DROP COLUMN copy (refused, exit 1), an additive copy with an added column plus a commented-out DROP TABLE (ok), a copy with the other four kinds in four files (four refusal lines in file-name order, exit 1), and a DROP INDEX / CREATE INDEX / CREATE TABLE copy (ok); it also proves the wired package script runs and the export surface behaves. RED was captured before implementing (module absent, exit 1).",
  "deviations": [
    "The fixture declares `8 or more .sql files from the real directory`; the real packages/archive/migrations has 3 (0001_door_v1.sql, 0002_delivery_staging.sql, 0003_embedding_and_research.sql). The test derives the expected count from the real directory listing and asserts it is greater than zero instead of pinning 8, so the case tracks the directory rather than a stale number.",
    "The task's AGENT INSTRUCTIONS name `.tmp/SHIP-002/cycle-1/red|green/`, while the run's rule 2 names the evidence root; the logs are written to the run's evidence root (`.../SHIP-002/evidence/implementer-cycle-1/red|green/`) and nothing was written to `.tmp/`.",
    "The green log holds two invocations of the verify command: the verbatim one, and the same command with `--reporter=verbose --silent=false`, because this repo's non-TTY default reporter prints no console output for a passing test and the observations the scenario names (the `forward-only ok` and `FORWARD-ONLY REFUSED` lines and each exit code) would otherwise be missing from the log. Both runs are exit 0 and neither changes test behavior. A third section captures `pnpm -C packages/archive run check:forward-only`, proving the wired script.",
    "Beyond the four cases the specification names, the same `it()` also asserts the MUST clauses that no case covered: DROP INDEX / CREATE INDEX / CREATE TABLE pass, package.json declares `check:forward-only`, and importing the module exposes checkForwardOnly without scanning, printing or exiting.",
    "The RED log was captured before implementation and therefore carries vitest's ANSI colour codes; it is the original capture and was not rewritten."
  ],
  "concerns": [
    "The ceiling is real: a migration that assembles a destructive statement at run time (string concatenation, or a destructive statement that only surfaces when a trigger body executes) passes this scan. Expand-then-contract stays a review rule for those cases; the script header says so.",
    "The stripper is text-level, so a `--` inside a quoted string literal would truncate the rest of that line before matching; no current migration has one, and the same ceiling sentence covers it.",
    "The check reads files, not a database, so it says nothing about a remote D1 that is behind migrations/ — check-deploy-migrations.mjs still owns that, unchanged.",
    "SHIP-001 must call checkForwardOnly() before an upload for this to gate anything; the export exists and is tested here, but nothing in the upload path uses it yet."
  ],
  "findings": [
    "Vitest 4.1's default reporter, when stdout is not a TTY, prints no console output for a passing test, so a passing case's captured observations vanish from a default `vitest run` log; `--reporter=verbose --silent=false` restores them.",
    "packages/archive/vitest.config.ts already includes `tests/sprint-*/**/*.test.ts`, so a new sprint-06 test file is collected by `pnpm -C packages/archive exec vitest run` with no config change — which is why no vitest config file was in WRITE-ALLOWED.",
    "The real migrations contain the words `dropped`, `rename`, `DROP TABLE` and similar only inside comments, so the real directory is an honest negative control: a scanner that fails to strip comments turns it red immediately.",
    "`pnpm run lint` (biome check .) emits 731 warnings across the repo but exits 0; the task's lint gate uses `--diagnostic-level=error`, which is the level that actually fails."
  ],
  "scope_impact": [],
  "feedback": [
    "The FIXTURES record `8 or more .sql files` does not match the directory it names (3 files); a fixture count should be derived or the record should state the real count.",
    "The task file gives two different evidence locations (AGENT INSTRUCTIONS `.tmp/SHIP-002/cycle-1/` and the run's evidence root); one location should be named once and referenced.",
    "AC-1 and all four TCs share one verify command and one `it()`, so the proof table is five rows of the same log; that is honest but a reviewer should know the four TCs are distinguished by the assertions inside the case, not by separate runs.",
    "The STRICTLY clause says to name `the one case` at the start of its `it()` title while the verify uses `-t` substring matching; a single case is what was built, but the wording implies the same."
  ]
}
```
