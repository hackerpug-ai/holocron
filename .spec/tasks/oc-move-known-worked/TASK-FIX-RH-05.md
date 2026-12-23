================================================================================
TASK: FIX-RH-05 - Pin every CLI launch in the vector and known-answer flow tests so the outcome's pin check passes
================================================================================

TASK_TYPE:  FIX
PRIORITY:   P1
POINTS:     3
x-implementation-protocol: kb-implementation/v1
AGENT:      planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

> Proposed By: mastra-planner
> Sprint: oc-move-known-worked
> Effort: 2 (The edits are in two test files and the static oracle is fast and deterministic, but a failing control can only be diagnosed by reading real bin/holo subprocess output.)
> Covers: UC-MIGR-01/AC-4

RUNTIME_COMMANDS:
  build: python3 /Users/justinrich/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/platform/tests/integration/migrate/load-reembed.test.ts --policy .spec/e2e-policy/migrate-load-surface.json --governed
  test: python3 /Users/justinrich/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/platform/tests/integration/migrate/load-reembed.test.ts --policy .spec/e2e-policy/migrate-load-coldboot.json --governed
  typecheck: pnpm typecheck
  lint: pnpm exec biome check packages/platform/tests/integration/migrate/load-reembed.test.ts packages/platform/tests/integration/migrate/known-answers.test.ts
  verify: pnpm vitest run --project unit packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts
  x-build-known-answers: python3 /Users/justinrich/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/platform/tests/integration/migrate/known-answers.test.ts --policy .spec/e2e-policy/migration-runner-surface.json --governed
  x-test-known-answers: python3 /Users/justinrich/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/platform/tests/integration/migrate/known-answers.test.ts --policy .spec/e2e-policy/migration-runner-coldboot.json --governed
  x-typecheck-platform: pnpm -C packages/platform run typecheck

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

The unmodified pin check passes 39 of 39, because every bin/holo launch and fixture seed in load-reembed.test.ts and known-answers.test.ts runs this checkout's CLI with BUN_BIN, the alternate-root settings and every inherited PG* setting removed, and a poisoned parent in each file proves the candidate CLI answers.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- Do not edit packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts (sha256 bc17e14946680d88fad1cac44a1d442c9ad381cb2abebb7b12b1bf2e176b0fa7), packages/platform/tests/integration/migrate/harness/fixture-world.ts, human-flows.json or anything under packages/platform/src. The analyzer is the oracle and must pass as it is.
- Keep both locked flows as they are: the selectors FLOW-MIGR01-vectors-remote-before-switch and FLOW-MIGR01-parity-searches, their artifact paths under .tmp/oc-move-known-worked/e2e-evidence/, their assertions and both requirePlatformIt guards. Put the new controls in a describe whose name holds neither selector.
- Never run a hosted flow, a Cloudflare-backed case or the shared old system in task checks. The new controls stay offline: run-owned temp directories, a 192.0.2.1 libpq host that is never contacted, and a refusal that happens before any network or store.
- Add no child-process launch and no unpinned launch: every bin/holo child goes through the file's existing runHolo. The analyzer rejects a launch with process.env, an env handed to a helper that mutates it, a loop over a key list in place of named deletes, and any PG* write after the sweep.
- Never print or capture a key, a full share token or a credentialed URL. The poison script only creates an empty marker file.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] `pnpm vitest run --project unit packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts` exits 0 with 39 passed, and the file's sha256 is still bc17e14946680d88fad1cac44a1d442c9ad381cb2abebb7b12b1bf2e176b0fa7.
- [ ] AC-1's command exits 0: the aggregate test and every `FIX-RH-05-LOCAL pinned launch` case in both files pass; each launch of bin/holo migrate vectors --env production exits 2 with "holo migrate vectors: only the rehearsal archive can be checked" and leaves no marker file.
- [ ] AC-2's `-t FIX-RH-02-LOCAL` run passes 4 cases and AC-3's `-t FIX-RH-03-LOCAL` run passes 10 cases, each with 0 skipped.
- [ ] The four governed policy checks (migrate-load surface and cold-boot on load-reembed.test.ts, migration-runner surface and cold-boot on known-answers.test.ts), `pnpm typecheck`, `pnpm -C packages/platform run typecheck` and biome on the two files each exit 0.
- [ ] `pnpm -C packages/platform run typecheck:all` prints no error line naming load-reembed.test.ts or known-answers.test.ts (6 such lines on main), and no new error line elsewhere.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: On main bd8e0abe1, `pnpm vitest run --project unit packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts` fails 1 of 39: 'registered flow producers across the outcome > maps all six registered selectors to distinct artifacts and pinned launches' reports `unresolved executable or environment at line 939` for load-reembed.test.ts. The same analyzer, run per producer, also reports known-answers.test.ts at line 286 and `fixture world without pinned env` at lines 934 and 1975; both files' evidence write paths already resolve. load-reembed's cliEnv filters a key list (HOLO_CLI, HOLO_PRIMARY_ROOT, HOLO_TS, BUN_BIN), keeps HOLO_REPO_ROOT, HOLO_MIGRATIONS_DIR and every PG* setting, and spreads the caller's extras after the HOLO_CLI pin. known-answers' cliEnv spreads extras after its deletes, never removes BUN_BIN or HOLO_MIGRATIONS_DIR, never sweeps PG*, and hands the env to the mutating isolateToolConfig; its FIX-RH-03-LOCAL hostile-parent case launches bin/holo with the raw process.env, and neither buildFixtureWorld call passes env.

Gap: FIX-RH-04B tightened the analyzer (HOLO_REPO_ROOT, HOLO_MIGRATIONS_DIR, BUN_BIN, the PG* sweep and a pinned env for buildFixtureWorld) but could change only its own files, so the two producers FIX-RH-02 and FIX-RH-03 own never met the tightened rule. A planning probe of the analyzer on candidate rewrites of both files reported no problem line, so the repair fits inside these two files.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

AC-1: Both producers pass the unmodified pin check and the candidate CLI answers a poisoned parent [PRIMARY]
  GIVEN: On main bd8e0abe1 the unmodified pin check fails 1 of 39 on load-reembed.test.ts line 939 and, run per producer, also reports known-answers.test.ts lines 286, 934 and 1975. A run-owned temp directory holds an executable `bun` script (mode 0755) whose only effect is to create an empty marker file and exit 0. The test process exports a poisoned parent: BUN_BIN is that script, HOLO_CLI names an entry that does not exist, HOLO_PRIMARY_ROOT, HOLO_REPO_ROOT and HOLO_MIGRATIONS_DIR name the temp directory, and PGHOST is '192.0.2.1' (TEST-NET, never contacted) with PGPORT '1', PGDATABASE, PGUSER, PGSERVICE and PGOPTIONS also set.
  WHEN:  One command runs the pin check's aggregate test and the `FIX-RH-05-LOCAL pinned launch` cases of both integration files. Each case builds its file's CLI environment under the poisoned parent and launches the real bin/holo with `migrate vectors --env production` through that file's existing runHolo.
  THEN:  The aggregate test passes with no problem line for any of the six producers. In each file the returned environment pins HOLO_CLI to this checkout's packages/platform/src/cli/holo.ts and holds no BUN_BIN, HOLO_PRIMARY_ROOT, HOLO_REPO_ROOT, HOLO_MIGRATIONS_DIR or ^PG[A-Z] key; bin/holo exits 2 with "holo migrate vectors: only the rehearsal archive can be checked" and an empty stdout; and the marker file does not exist.

AC-2: load-reembed's existing local controls still pass under the rewritten builder
  GIVEN: The four FIX-RH-02-LOCAL cases of load-reembed.test.ts build their own local D1, private loopback PostgreSQL 18 ledger and run-owned wrangler config copies, exactly as FIX-RH-02 left them.
  WHEN:  Run FIX-RH-02's frozen command, unchanged, against the rewritten cliEnv.
  THEN:  All 4 cases pass with 0 skipped: the mislabeled override still exits 2 naming the shared preview archive's database_id before any read, the not-own --config cases still refuse, and the declared artifact path is unchanged.

AC-3: known-answers' existing local controls still pass with the raw-environment launch removed
  GIVEN: The ten FIX-RH-03-LOCAL cases of known-answers.test.ts, whose hostile-parent case today launches bin/holo once with the raw process.env.
  WHEN:  Run FIX-RH-03's frozen local command after cliEnv is rewritten, withHostileParent also poisons BUN_BIN, HOLO_MIGRATIONS_DIR and PG*, and the raw-environment launch is replaced by a value check.
  THEN:  All 10 cases pass with 0 skipped; the pinned launches still refuse with the same exit codes and texts, XDG and Wrangler state is still pinned inside the private HOME, and no launch with the raw process.env remains in the file.


--------------------------------------------------------------------------------
IMPLEMENTATION STEPS (ordered, blockers first)
--------------------------------------------------------------------------------

1. Run `pnpm vitest run --project unit packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts` and keep its message. The aggregate test stops at the first bad producer, so it names load-reembed.test.ts line 939 first; after that file is fixed it names known-answers.test.ts lines 286, 934 and 1975. Each repair must remove its line and add none.
2. load-reembed.test.ts cliEnv: keep the isolated-HOME credential strip on the inherited copy, then build one env object `{ ...inherited, CI: '1', ...(isolated HOME), ...extra }`, then the named deletes `delete env.HOLO_PRIMARY_ROOT; delete env.HOLO_REPO_ROOT; delete env.HOLO_MIGRATIONS_DIR; delete env.HOLO_TS; delete env.BUN_BIN;`, then exactly `for (const name of Object.keys(env)) { if (/^PG[A-Z]/.test(name)) delete env[name]; }`, then `env.HOLO_CLI = CLI_ENTRY; return env;`. Drop CLI_OVERRIDE_VARS if it becomes unused. inventory.test.ts candidateCliEnv is the accepted shape.
3. known-answers.test.ts cliEnv: `const env = { ...process.env, ...extra }`; delete each TOOL_CONFIG_VARS name inline; the same named deletes (HOLO_PRIMARY_ROOT, HOLO_REPO_ROOT, HOLO_MIGRATIONS_DIR, BUN_BIN) and the exact PG* sweep; then set HOME and the XDG_CONFIG_HOME, XDG_DATA_HOME, XDG_CACHE_HOME and WRANGLER_HOME pins inside home inline; then `env.HOLO_CLI = HOLO_ENTRY` last. Do not pass env to isolateToolConfig: the analyzer rejects an env handed to a helper that mutates it. withCliEnv may keep using isolateToolConfig on process.env.
4. known-answers.test.ts buildFixtureWorld: pass `env: hostedEnv(runHome)` in the parity-searches flow (line 934) and `env: cliEnv(runHome)` in the local old side (line 1975). The withCliEnv wrappers may stay.
5. known-answers.test.ts FIX-RH-03-LOCAL: extend withHostileParent to also set BUN_BIN (a path in the hostile root), HOLO_MIGRATIONS_DIR and PGHOST '192.0.2.1' with PGPORT, PGDATABASE, PGSERVICE and PGOPTIONS. Replace the line-1576 launch with the raw process.env by `expect(existsSync(process.env.HOLO_CLI ?? '')).toBe(false)`; bin/holo answers a missing entry with exit 127 by its own check. Keep every other assertion.
6. In each file add `describe('FIX-RH-05-LOCAL pinned launch', ...)` with the poisoned-parent control AC-1 names: write the poison with writeFileSync, chmodSync it to 0o755, assert it has an execute bit, never run it directly, launch through the existing runHolo (load-reembed: isolatedHome plus an explicit BUN_BIN extra; known-answers: cliEnv(home) inside withHostileParent), and restore process.env and remove the temp directory in a finally block.
7. Fix the six existing type errors in the two files type-only (load-reembed lines 1431, 1432, 1435, 1521 and 1747; known-answers line 1172): align the local ReembedBindings, HitPassageRow and target types with the product types, and guard `world` with a throw. Use no any, @ts-ignore or @ts-expect-error.
8. Run, each on its own and capturing the real exit code first: the full oracle file, the three requirement verify commands, the seven runtime commands and `pnpm -C packages/platform run typecheck:all`. Then commit.

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/tests/integration/migrate/load-reembed.test.ts (MODIFY)
- packages/platform/tests/integration/migrate/known-answers.test.ts (MODIFY)

writeProhibited:
- packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts — The pin oracle. It must pass unchanged; weakening it would hide the defect this task repairs.
- packages/platform/tests/integration/migrate/harness/fixture-world.ts — FIX-RH-04B's harness. It already passes the oracle and takes the env this task passes in.
- packages/platform/src — A test-only repair: a product change would blur what the controls prove and what a mutation kills.
- packages/platform/tests/integration/migrate/inventory.test.ts — A producer that already passes; reference only.
- packages/platform/tests/integration/migrate/counts.test.ts — A producer that already passes.
- packages/platform/tests/integration/migrate/share-links.test.ts — A producer that already passes.
- .spec/outcomes/oc-move-known-worked/human-flows.json — Registered selectors and artifact paths are read-only.
- .spec/state.json — Outcome-manager and owner authority.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Prove each builder change against the unmodified analyzer before running the integration controls; it is the fast, deterministic check.
- Restore every process.env name a poisoned parent sets, in a finally block, and remove its temp directory.
- Capture each command's real exit code before printing its log (AGENTS.md exit-capture pattern).

Ask First:
- Report a blocker instead of editing the analyzer, fixture-world.ts, human-flows.json or any product file, or if a flow case needs a hosted resource to stay green.
- Ask before removing any existing assertion. The only launch that may go is the line-1576 raw process.env launch, replaced by the value check this task names.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/platform/tests/integration/migrate/load-reembed.test.ts (MODIFY): cliEnv rebuilt as one env object followed by named deletes, the exact PG* sweep and HOLO_CLI assigned last; a `FIX-RH-05-LOCAL pinned launch` poisoned-parent control; five existing type errors fixed type-only.
- packages/platform/tests/integration/migrate/known-answers.test.ts (MODIFY): cliEnv rebuilt the same way with the XDG and Wrangler pins inline; both buildFixtureWorld calls receive a pinned env; withHostileParent also poisons BUN_BIN, HOLO_MIGRATIONS_DIR and PG*; the raw process.env launch replaced by a value check; a `FIX-RH-05-LOCAL pinned launch` control; the `world` null error fixed.

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts
   - Lines: 1140-1252
   - Focus: pinned(): HOLO_CLI must equal packages/platform/src/cli/holo.ts, and HOLO_PRIMARY_ROOT, HOLO_REPO_ROOT, HOLO_MIGRATIONS_DIR, BUN_BIN and every ^PG[A-Z] key must be provably absent. unpinned() covers every launch and every buildFixtureWorld call. Read only.
2. packages/platform/tests/integration/migrate/inventory.test.ts [PRIMARY PATTERN]
   - Lines: 120-145, 1727-1744
   - Focus: candidateCliEnv and its poisoned BUN_BIN control: the shape the analyzer already accepts.
3. packages/platform/tests/integration/migrate/load-reembed.test.ts
   - Lines: 128-147, 913-1018
   - Focus: HOLO_BIN, CLI_ENTRY, CLI_OVERRIDE_VARS, runHolo and cliEnv as they are today.
4. packages/platform/tests/integration/migrate/known-answers.test.ts
   - Lines: 273-407, 920-960, 1549-1610, 1959-1983
   - Focus: runHolo, cliEnv, isolateToolConfig, withCliEnv, withHostileParent, both buildFixtureWorld calls and the FIX-RH-03-LOCAL hostile-parent case.
5. bin/holo
   - Focus: The wrapper honours HOLO_CLI, BUN_BIN and HOLO_PRIMARY_ROOT. Its HOLO_TS is a local shell variable, not read from the environment, and a missing entry exits 127 with "platform CLI not found".

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Running or changing the hosted flows FLOW-MIGR01-vectors-remote-before-switch and FLOW-MIGR01-parity-searches; their joined replay belongs to the outcome's integration, not to this task's checks.
- Any change to the analyzer's rules, the other four producers, fixture-world.ts or the product CLI.
- The typecheck:all errors in files this task does not touch.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts is byte-identical (sha256 bc17e14946680d88fad1cac44a1d442c9ad381cb2abebb7b12b1bf2e176b0fa7) and passes 39 of 39; the aggregate test reports no line for either file.
- Each new control launches the real bin/holo through its file's runHolo under a poisoned parent, expects exit 2 with the exact refusal text, and finds no marker file; the poison is executable and never run directly.
- Classify the mutation result as received. A test-only task is killed by breaking the `migrate vectors` production refusal in packages/platform/src/cli/commands/migrate.ts, or the migrate dispatch in packages/platform/src/cli/holo.ts, and rerunning AC-1's command: the controls must fail.
- Both flow selectors, artifact paths, flow assertions and requirePlatformIt guards are unchanged. The only removed launch is the line-1576 raw process.env launch, replaced by the check that the hostile HOLO_CLI names no file.
- The type fixes change types only: no any, no @ts-ignore or @ts-expect-error, and no runtime change except a null guard that throws.

Should check:
- FIX-RH-02-LOCAL (4 cases) and FIX-RH-03-LOCAL (10 cases) pass with none skipped, so the rewritten builders changed no existing case.
- No existing caller passes PG*, BUN_BIN or HOLO_MIGRATIONS_DIR through a builder (none did on main), so the scrub drops nothing a case needs.
- The four governed policy checks still pass on both files.

--------------------------------------------------------------------------------
ENGINEERING
--------------------------------------------------------------------------------

Use test-first development with real dependencies. Report one test_summary with summary, changed_files, tests (command, result, output) and risks. Obtain independent review of the exact commit. Product verification follows landing.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** None
- Already landed, needed and on the trunk: FIX-RH-02, FIX-RH-03, FIX-RH-04B

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "guardrails": {
    "write_allowed": [
      "packages/platform/tests/integration/migrate/load-reembed.test.ts (MODIFY)",
      "packages/platform/tests/integration/migrate/known-answers.test.ts (MODIFY)"
    ],
    "write_prohibited": [
      "packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts (The pin oracle. It must pass unchanged; weakening it would hide the defect this task repairs.)",
      "packages/platform/tests/integration/migrate/harness/fixture-world.ts (FIX-RH-04B's harness. It already passes the oracle and takes the env this task passes in.)",
      "packages/platform/src (A test-only repair: a product change would blur what the controls prove and what a mutation kills.)",
      "packages/platform/tests/integration/migrate/inventory.test.ts (A producer that already passes; reference only.)",
      "packages/platform/tests/integration/migrate/counts.test.ts (A producer that already passes.)",
      "packages/platform/tests/integration/migrate/share-links.test.ts (A producer that already passes.)",
      ".spec/outcomes/oc-move-known-worked/human-flows.json (Registered selectors and artifact paths are read-only.)",
      ".spec/state.json (Outcome-manager and owner authority.)"
    ]
  },
  "read_only_tests": [
    {
      "path": "packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts",
      "sha256": "bc17e14946680d88fad1cac44a1d442c9ad381cb2abebb7b12b1bf2e176b0fa7"
    },
    {
      "path": "packages/platform/tests/integration/migrate/harness/fixture-world.ts",
      "sha256": "739350179cb7c61cc51efa678b2b0b1dc93c0968bb6a1fc373448be8a8348ea4"
    }
  ],
  "requirements": [
    {
      "description": "Both producers pass the unmodified pin check and the candidate CLI answers a poisoned parent: The aggregate test passes with no problem line for any of the six producers. In each file the returned environment pins HOLO_CLI to this checkout's packages/platform/src/cli/holo.ts and holds no BUN_BIN, HOLO_PRIMARY_ROOT, HOLO_REPO_ROOT, HOLO_MIGRATIONS_DIR or ^PG[A-Z] key; bin/holo exits 2 with \"holo migrate vectors: only the rehearsal archive can be checked\" and an empty stdout; and the marker file does not exist.",
      "given": "On main bd8e0abe1 the unmodified pin check fails 1 of 39 on load-reembed.test.ts line 939 and, run per producer, also reports known-answers.test.ts lines 286, 934 and 1975. A run-owned temp directory holds an executable `bun` script (mode 0755) whose only effect is to create an empty marker file and exit 0. The test process exports a poisoned parent: BUN_BIN is that script, HOLO_CLI names an entry that does not exist, HOLO_PRIMARY_ROOT, HOLO_REPO_ROOT and HOLO_MIGRATIONS_DIR name the temp directory, and PGHOST is '192.0.2.1' (TEST-NET, never contacted) with PGPORT '1', PGDATABASE, PGUSER, PGSERVICE and PGOPTIONS also set.",
      "id": "AC-1",
      "name": "Both producers pass the unmodified pin check and the candidate CLI answers a poisoned parent",
      "primary": true,
      "scenario": {
        "build_proof": {
          "examples": [
            "Real bin/holo subprocesses, run-owned temp directories, and the analyzer parsing both files from disk"
          ],
          "range": "The aggregate test passes with no problem line for any of the six producers. In each file the returned environment pins HOLO_CLI to this checkout's packages/platform/src/cli/holo.ts and holds no BUN_BIN, HOLO_PRIMARY_ROOT, HOLO_REPO_ROOT, HOLO_MIGRATIONS_DIR or ^PG[A-Z] key; bin/holo exits 2 with \"holo migrate vectors: only the rehearsal archive can be checked\" and an empty stdout; and the marker file does not exist."
        },
        "cases": [
          {
            "action": {
              "actor": "operator",
              "steps": [
                "Inside the poisoned parent, call load-reembed.test.ts's cliEnv({}, { isolatedHome }) and read the returned environment.",
                "Launch the real bin/holo with `migrate vectors --env production` through load-reembed.test.ts's existing runHolo with that builder and an explicit extra BUN_BIN set to the poison. Capture the exit code, stdout and stderr.",
                "Check for the marker file, then restore every process.env name the parent set and remove the temp directory."
              ]
            },
            "end_state": {
              "must_not_observe": [
                "No \"platform CLI not found\" and no exit 127: the inherited HOLO_CLI never reached the wrapper.",
                "No marker file, no PG* key in the child environment and no connection to 192.0.2.1."
              ],
              "must_observe": [
                "The returned environment has HOLO_CLI equal to `<repo>/packages/platform/src/cli/holo.ts`, BUN_BIN, HOLO_PRIMARY_ROOT, HOLO_REPO_ROOT and HOLO_MIGRATIONS_DIR undefined, and 0 keys matching ^PG[A-Z].",
                "bin/holo exits 2 and stderr contains \"holo migrate vectors: only the rehearsal archive can be checked\"; stdout is ''.",
                "The poison script has an execute bit, yet the marker file is absent after the launch: it ran 0 times."
              ]
            },
            "start_state": {
              "description": "A run-owned temp directory holds an executable `bun` script (mode 0755) whose only effect is to create an empty marker file and exit 0. The test process exports a poisoned parent: BUN_BIN is that script, HOLO_CLI names an entry that does not exist, HOLO_PRIMARY_ROOT, HOLO_REPO_ROOT and HOLO_MIGRATIONS_DIR name the temp directory, and PGHOST is '192.0.2.1' (TEST-NET, never contacted) with PGPORT '1', PGDATABASE, PGUSER, PGSERVICE and PGOPTIONS also set. The case also owns an isolated HOME.",
              "seed_method": "cli"
            }
          },
          {
            "action": {
              "actor": "operator",
              "steps": [
                "Inside the poisoned parent, call known-answers.test.ts's cliEnv(home) and read the returned environment.",
                "Launch the real bin/holo with `migrate vectors --env production` through known-answers.test.ts's existing runHolo with that builder inside withHostileParent. Capture the exit code, stdout and stderr.",
                "Check for the marker file, then restore every process.env name the parent set and remove the temp directory."
              ]
            },
            "end_state": {
              "must_not_observe": [
                "No \"platform CLI not found\" and no exit 127: the inherited HOLO_CLI never reached the wrapper.",
                "No marker file, no PG* key in the child environment and no connection to 192.0.2.1."
              ],
              "must_observe": [
                "The returned environment has HOLO_CLI equal to `<repo>/packages/platform/src/cli/holo.ts`, BUN_BIN, HOLO_PRIMARY_ROOT, HOLO_REPO_ROOT and HOLO_MIGRATIONS_DIR undefined, and 0 keys matching ^PG[A-Z].",
                "bin/holo exits 2 and stderr contains \"holo migrate vectors: only the rehearsal archive can be checked\"; stdout is ''.",
                "The poison script has an execute bit, yet the marker file is absent after the launch: it ran 0 times."
              ]
            },
            "start_state": {
              "description": "A run-owned temp directory holds an executable `bun` script (mode 0755) whose only effect is to create an empty marker file and exit 0. The test process exports a poisoned parent: BUN_BIN is that script, HOLO_CLI names an entry that does not exist, HOLO_PRIMARY_ROOT, HOLO_REPO_ROOT and HOLO_MIGRATIONS_DIR name the temp directory, and PGHOST is '192.0.2.1' (TEST-NET, never contacted) with PGPORT '1', PGDATABASE, PGUSER, PGSERVICE and PGOPTIONS also set. The case also owns a private HOME; cliEnv must still pin XDG_CONFIG_HOME, XDG_DATA_HOME, XDG_CACHE_HOME and WRANGLER_HOME inside it.",
              "seed_method": "cli"
            }
          },
          {
            "action": {
              "actor": "api_client",
              "steps": [
                "The same command runs 'registered flow producers across the outcome > maps all six registered selectors to distinct artifacts and pinned launches', which parses every producer with the TypeScript compiler and never runs it."
              ]
            },
            "end_state": {
              "must_not_observe": [
                "No problem line for either file: neither \"unresolved executable or environment\" nor \"fixture world without pinned env\"."
              ],
              "must_observe": [
                "The aggregate test passes: unpinned(true) is [] for all 6 producers and for fixture-world.ts, and writes(selector) is the one registered artifact, e.g. \".tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-parity-searches.json\"."
              ]
            },
            "start_state": {
              "description": "The unmodified analyzer packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts (sha256 bc17e14946680d88fad1cac44a1d442c9ad381cb2abebb7b12b1bf2e176b0fa7) and the read-only registry .spec/outcomes/oc-move-known-worked/human-flows.json, which names 6 producers.",
              "seed_method": "public_api"
            }
          }
        ],
        "evidence": {
          "forms": [
            "stdout",
            "file_artifact"
          ],
          "required_capture": true
        },
        "given": "On main bd8e0abe1 the unmodified pin check fails 1 of 39 on load-reembed.test.ts line 939 and, run per producer, also reports known-answers.test.ts lines 286, 934 and 1975. A run-owned temp directory holds an executable `bun` script (mode 0755) whose only effect is to create an empty marker file and exit 0. The test process exports a poisoned parent: BUN_BIN is that script, HOLO_CLI names an entry that does not exist, HOLO_PRIMARY_ROOT, HOLO_REPO_ROOT and HOLO_MIGRATIONS_DIR name the temp directory, and PGHOST is '192.0.2.1' (TEST-NET, never contacted) with PGPORT '1', PGDATABASE, PGUSER, PGSERVICE and PGOPTIONS also set.",
        "id": "FIX-RH-05/AC-1",
        "negative_control": {
          "would_fail_if": [
            "Omit `delete env.BUN_BIN` or the PG* sweep from either builder: the analyzer names that launch line, and the control finds BUN_BIN or a PG* key in the returned environment.",
            "Break the production refusal of `migrate vectors` in packages/platform/src/cli/commands/migrate.ts, or remove the migrate dispatch in packages/platform/src/cli/holo.ts: both controls fail on exit 2 and the refusal text.",
            "Leave a buildFixtureWorld call without env, or keep the raw process.env launch: the aggregate test reports that line."
          ]
        },
        "primary": true,
        "test_tier": "integration",
        "then": "The aggregate test passes with no problem line for any of the six producers. In each file the returned environment pins HOLO_CLI to this checkout's packages/platform/src/cli/holo.ts and holds no BUN_BIN, HOLO_PRIMARY_ROOT, HOLO_REPO_ROOT, HOLO_MIGRATIONS_DIR or ^PG[A-Z] key; bin/holo exits 2 with \"holo migrate vectors: only the rehearsal archive can be checked\" and an empty stdout; and the marker file does not exist.",
        "tier": "visible",
        "verification_service": "Candidate bin/holo running this checkout's CLI under Bun, and the unmodified TypeScript pin analyzer",
        "when": "One command runs the pin check's aggregate test and the `FIX-RH-05-LOCAL pinned launch` cases of both integration files. Each case builds its file's CLI environment under the poisoned parent and launches the real bin/holo with `migrate vectors --env production` through that file's existing runHolo."
      },
      "then": "The aggregate test passes with no problem line for any of the six producers. In each file the returned environment pins HOLO_CLI to this checkout's packages/platform/src/cli/holo.ts and holds no BUN_BIN, HOLO_PRIMARY_ROOT, HOLO_REPO_ROOT, HOLO_MIGRATIONS_DIR or ^PG[A-Z] key; bin/holo exits 2 with \"holo migrate vectors: only the rehearsal archive can be checked\" and an empty stdout; and the marker file does not exist.",
      "type": "acceptance_criterion",
      "when": "One command runs the pin check's aggregate test and the `FIX-RH-05-LOCAL pinned launch` cases of both integration files. Each case builds its file's CLI environment under the poisoned parent and launches the real bin/holo with `migrate vectors --env production` through that file's existing runHolo.",
      "x-selector-why": "One plain command must run the oracle and the real-CLI controls: bundle admission refuses a verify that uses shell syntax, so `&&` and a `-t` alternation are unavailable. The phrase 'pinned launch' is in the oracle's aggregate test name and in each new describe, and in no other test of these three files.",
      "x-test-files": [
        "packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts",
        "packages/platform/tests/integration/migrate/load-reembed.test.ts",
        "packages/platform/tests/integration/migrate/known-answers.test.ts"
      ]
    },
    {
      "description": "load-reembed's existing local controls still pass under the rewritten builder: All 4 cases pass with 0 skipped: the mislabeled override still exits 2 naming the shared preview archive's database_id before any read, the not-own --config cases still refuse, and the declared artifact path is unchanged.",
      "given": "The four FIX-RH-02-LOCAL cases of load-reembed.test.ts build their own local D1, private loopback PostgreSQL 18 ledger and run-owned wrangler config copies, exactly as FIX-RH-02 left them.",
      "id": "AC-2",
      "name": "load-reembed's existing local controls still pass under the rewritten builder",
      "primary": false,
      "scenario": {
        "cases": [
          {
            "action": {
              "actor": "operator",
              "steps": [
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t FIX-RH-02-LOCAL` unchanged against the rewritten cliEnv."
              ]
            },
            "end_state": {
              "must_not_observe": [
                "No CF_API error and no report line before a refusal: no case reaches a Cloudflare archive.",
                "No skipped case."
              ],
              "must_observe": [
                "4 FIX-RH-02-LOCAL cases pass and 0 are skipped.",
                "The mislabeled override exits 2 with stderr containing \"reuses the shared preview archive's database_id\" and an empty stdout.",
                "The declared artifact path is still `.tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json`."
              ]
            },
            "start_state": {
              "description": "A run-owned local D1 built by the archive's own migrations through the pinned `wrangler d1 migrations apply --local`, a private loopback PostgreSQL 18 ledger, and run-owned wrangler config copies with a mislabeled preview identity and foreign account, D1, bucket and index values.",
              "seed_method": "migration_fixture"
            }
          }
        ],
        "evidence": {
          "forms": [
            "stdout",
            "file_artifact"
          ],
          "required_capture": true
        },
        "given": "The four FIX-RH-02-LOCAL cases of load-reembed.test.ts build their own local D1, private loopback PostgreSQL 18 ledger and run-owned wrangler config copies, exactly as FIX-RH-02 left them.",
        "id": "FIX-RH-05/AC-2",
        "negative_control": {
          "would_fail_if": [
            "If the rewritten builder dropped the isolated HOME or let an inherited Cloudflare credential through, the refusal cases' no-CF_API assertions fail.",
            "If the builder removed a caller's DATABASE_URL or HOLO_MIGRATE_EXPECTED_TARGET extra, the --config refusal case fails on its target message."
          ]
        },
        "primary": false,
        "test_tier": "integration",
        "then": "All 4 cases pass with 0 skipped: the mislabeled override still exits 2 naming the shared preview archive's database_id before any read, the not-own --config cases still refuse, and the declared artifact path is unchanged.",
        "tier": "visible",
        "verification_service": "Candidate bin/holo, pinned Wrangler local D1 and a private loopback PostgreSQL 18 cluster",
        "when": "Run FIX-RH-02's frozen command, unchanged, against the rewritten cliEnv."
      },
      "then": "All 4 cases pass with 0 skipped: the mislabeled override still exits 2 naming the shared preview archive's database_id before any read, the not-own --config cases still refuse, and the declared artifact path is unchanged.",
      "type": "acceptance_criterion",
      "when": "Run FIX-RH-02's frozen command, unchanged, against the rewritten cliEnv."
    },
    {
      "description": "known-answers' existing local controls still pass with the raw-environment launch removed: All 10 cases pass with 0 skipped; the pinned launches still refuse with the same exit codes and texts, XDG and Wrangler state is still pinned inside the private HOME, and no launch with the raw process.env remains in the file.",
      "given": "The ten FIX-RH-03-LOCAL cases of known-answers.test.ts, whose hostile-parent case today launches bin/holo once with the raw process.env.",
      "id": "AC-3",
      "name": "known-answers' existing local controls still pass with the raw-environment launch removed",
      "primary": false,
      "scenario": {
        "cases": [
          {
            "action": {
              "actor": "operator",
              "steps": [
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t FIX-RH-03-LOCAL` against the rewritten cliEnv and the extended withHostileParent."
              ]
            },
            "end_state": {
              "must_not_observe": [
                "No launch with the raw process.env remains, and no pinned launch exits 127 with \"platform CLI not found\".",
                "No approval is read outside the run-owned homes."
              ],
              "must_observe": [
                "10 FIX-RH-03-LOCAL cases pass and 0 are skipped.",
                "Under the hostile parent, the pinned `migrate delta-time --env production` exits 2 with \"production is never read or written by a rehearsal command; pass --env <rehearsal stack>\", and the hostile HOLO_CLI names a file that does not exist.",
                "cliEnv(home) sets XDG_CONFIG_HOME to `<home>/.config` and WRANGLER_HOME to `<home>/.wrangler`, with WRANGLER_CONFIG and WRANGLER_CONFIG_PATH undefined.",
                "The empty home still refuses with \"approval record missing: ~/known-answers-approval.txt\"."
              ]
            },
            "start_state": {
              "description": "Two run-owned homes (one holding the fixture's approval record, one holding none) and a hostile parent whose HOLO_CLI, HOLO_PRIMARY_ROOT, HOLO_REPO_ROOT, HOME, XDG and Wrangler roots point into a run-owned other-checkout directory, now also with BUN_BIN, HOLO_MIGRATIONS_DIR and PGHOST '192.0.2.1' set.",
              "seed_method": "cli"
            }
          }
        ],
        "evidence": {
          "forms": [
            "stdout"
          ],
          "required_capture": true
        },
        "given": "The ten FIX-RH-03-LOCAL cases of known-answers.test.ts, whose hostile-parent case today launches bin/holo once with the raw process.env.",
        "id": "FIX-RH-05/AC-3",
        "negative_control": {
          "would_fail_if": [
            "Omit the XDG or Wrangler pin from the rewritten cliEnv: the case that pins Wrangler and XDG state fails.",
            "Spread the caller's extras after the HOME pin: the empty-home refusal reads another home and its 'approval record missing' assertion fails."
          ]
        },
        "primary": false,
        "test_tier": "integration",
        "then": "All 10 cases pass with 0 skipped; the pinned launches still refuse with the same exit codes and texts, XDG and Wrangler state is still pinned inside the private HOME, and no launch with the raw process.env remains in the file.",
        "tier": "visible",
        "verification_service": "Candidate bin/holo running this checkout's CLI under Bun, with run-owned private HOME directories",
        "when": "Run FIX-RH-03's frozen local command after cliEnv is rewritten, withHostileParent also poisons BUN_BIN, HOLO_MIGRATIONS_DIR and PG*, and the raw-environment launch is replaced by a value check."
      },
      "then": "All 10 cases pass with 0 skipped; the pinned launches still refuse with the same exit codes and texts, XDG and Wrangler state is still pinned inside the private HOME, and no launch with the raw process.env remains in the file.",
      "type": "acceptance_criterion",
      "when": "Run FIX-RH-03's frozen local command after cliEnv is rewritten, withHostileParent also poisons BUN_BIN, HOLO_MIGRATIONS_DIR and PG*, and the raw-environment launch is replaced by a value check."
    }
  ],
  "supersedes": [
    "packages/platform/tests/integration/migrate/load-reembed.test.ts",
    "packages/platform/tests/integration/migrate/known-answers.test.ts"
  ],
  "task_id": "FIX-RH-05",
  "task_type": "FIX",
  "version": "1",
  "x-implementation-protocol": "kb-implementation/v1"
}
-->

## Handoff

```json
{
  "commit_sha": "846b8a33406b1e46eed3d6605f7949b6db1b9373",
  "task": "FIX-RH-05",
  "test_summary": {
    "changed_files": [
      "packages/platform/tests/integration/migrate/load-reembed.test.ts",
      "packages/platform/tests/integration/migrate/known-answers.test.ts"
    ],
    "risks": [
      "pnpm install --frozen-lockfile installed 2,550 packages, then prepare exited 1 because Lefthook detected Kamino's global hooks path. The installation checks and commit hooks passed.",
      "Historical RED at bd8e0abe1 exited 1 with 38 passing and 1 failing analyzer test. The unresolved executable or environment was at load-reembed.test.ts line 939.",
      "Before the fixture fix, the pinned launch run exited 1 with 2 passing and 1 failing test. The new in-process check found the poisoned BUN_BIN.",
      "pnpm -C packages/platform run typecheck:all exited 2 on historical base bd8e0abe1 with 602 errors, including six in scope. Assigned base 8748c3da5, the stashed rerun and candidate 846b8a334 each exited 2 with the same 596 out-of-scope error lines. Their SHA-256 was 3154657e3ddb042a3eefcac82c6027db57f0af7179648eaa3fa60ec7d876d72e.",
      "Used the installed Linux Brain policy scripts. Kamino's global Git hooks remained active.",
      "Hosted flows were excluded. Prior review reported both controls caught the product mutation. Independent review of this commit remains with the sprint runner because specialist delegation is disabled."
    ],
    "summary": "Recovered the existing CLI pins from 721237ed4. Applied the same pins to in-process fixture setup, checked parent restoration and temporary directory cleanup, and tested inherited and explicit interpreter overrides. Only the two migration test files changed.",
    "tests": [
      {
        "command": "test -d node_modules/.pnpm && test -x node_modules/.bin/tsgo",
        "output": "Exit 0. Both Kamino installation checks passed.",
        "result": "pass"
      },
      {
        "command": "pnpm vitest run --project unit packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts",
        "output": "39/39 passed, including all six registered producers.",
        "result": "pass"
      },
      {
        "command": "sha256sum packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts packages/platform/tests/integration/migrate/harness/fixture-world.ts",
        "output": "Analyzer bc17e14946680d88fad1cac44a1d442c9ad381cb2abebb7b12b1bf2e176b0fa7 and fixture 739350179cb7c61cc51efa678b2b0b1dc93c0968bb6a1fc373448be8a8348ea4 matched.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=1 pnpm vitest run --project unit --project integration packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts packages/platform/tests/integration/migrate/load-reembed.test.ts packages/platform/tests/integration/migrate/known-answers.test.ts -t \"pinned launch\"",
        "output": "3 passed. Both bin/holo launches exited 2 with the rehearsal-only refusal, empty stdout and no marker.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t FIX-RH-02-LOCAL",
        "output": "4/4 selected passed using Wrangler local D1 and private PostgreSQL 18.7. Vitest filtered out 4 other tests.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t FIX-RH-03-LOCAL",
        "output": "10/10 selected passed. Vitest filtered out 14 other tests.",
        "result": "pass"
      },
      {
        "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts packages/platform/tests/integration/migrate/known-answers.test.ts -t 'FIX-RH-0[235]-LOCAL' --reporter=json --outputFile=/tmp/rh05-dXQrqIyv/selected.json",
        "output": "JSON results confirmed 4 vector, 10 known-answer and 2 pinned-launch tests passed with no selected skips.",
        "result": "pass"
      },
      {
        "command": "python3 /home/kamino/Projects/home-one/lib/brain/tools/e2e-surface/e2e_surface_check.py --test packages/platform/tests/integration/migrate/load-reembed.test.ts --policy .spec/e2e-policy/migrate-load-surface.json --governed",
        "output": "surface_ok=true",
        "result": "pass"
      },
      {
        "command": "python3 /home/kamino/Projects/home-one/lib/brain/tools/e2e-surface/coldboot_check.py --test packages/platform/tests/integration/migrate/load-reembed.test.ts --policy .spec/e2e-policy/migrate-load-coldboot.json --governed",
        "output": "coldboot_ok=true",
        "result": "pass"
      },
      {
        "command": "python3 /home/kamino/Projects/home-one/lib/brain/tools/e2e-surface/e2e_surface_check.py --test packages/platform/tests/integration/migrate/known-answers.test.ts --policy .spec/e2e-policy/migration-runner-surface.json --governed",
        "output": "surface_ok=true",
        "result": "pass"
      },
      {
        "command": "python3 /home/kamino/Projects/home-one/lib/brain/tools/e2e-surface/coldboot_check.py --test packages/platform/tests/integration/migrate/known-answers.test.ts --policy .spec/e2e-policy/migration-runner-coldboot.json --governed",
        "output": "coldboot_ok=true",
        "result": "pass"
      },
      {
        "command": "pnpm typecheck",
        "output": "Exit 0.",
        "result": "pass"
      },
      {
        "command": "pnpm -C packages/platform run typecheck",
        "output": "Exit 0.",
        "result": "pass"
      },
      {
        "command": "pnpm exec biome check packages/platform/tests/integration/migrate/load-reembed.test.ts packages/platform/tests/integration/migrate/known-answers.test.ts",
        "output": "2 files checked, no fixes or warnings.",
        "result": "pass"
      },
      {
        "command": "diff -u <(grep 'error TS' /tmp/rh05-dXQrqIyv/allbase.log) <(grep 'error TS' /tmp/rh05-dXQrqIyv/allfinal.log)",
        "output": "Exit 0, empty diff. All 596 TypeScript error lines matched byte for byte. Zero new errors and zero in either edited file.",
        "result": "pass"
      },
      {
        "command": "pnpm run lint",
        "output": "Exit 0. 1,827 files checked, 739 warnings and 219 infos.",
        "result": "pass"
      },
      {
        "command": "pnpm fallow:boundaries",
        "output": "Exit 0. No boundary violations.",
        "result": "pass"
      },
      {
        "command": "pnpm test:unit",
        "output": "811 passed, 31 skipped, 0 failed.",
        "result": "pass"
      },
      {
        "command": "git diff HEAD^ HEAD --check",
        "output": "Exit 0. Commit matched the tested patch. All applicable commit hooks passed.",
        "result": "pass"
      }
    ]
  }
}
```
