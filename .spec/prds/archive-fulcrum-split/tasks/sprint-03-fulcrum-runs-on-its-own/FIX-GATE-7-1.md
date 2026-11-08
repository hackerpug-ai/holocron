# FIX-GATE-7-1 — Keep a template's identity free of the release it was compiled in, and let a release id be claimed again when no hive runs from it

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Wave: D (remediation)
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 5 · TYPE: FIX · PRIORITY: P0 · DEPENDS ON: none · PROPOSED-BY: mastra-planner
> TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

Two defects surfaced while driving this sprint's own human testing gate on the prepared host (`kamino`), at candidate `1ab1e97cf5b4c2c1ef9829eee03e9ccaa8e9599f` (gate run `20261108T134204Z`, 26 steps, 18 passed, 8 failed). One blocks the sprint's promise; the other makes the gate's own release step not repeatable. Neither is caught by any case the sprint shipped.

1. **A mission template's immutable identity includes the release directory it was compiled in.** Gate step 7 failed with:

   ```
   holo hive: MISSION_RUNTIME_FAILED: run 9a9e2074-b275-49ef-8749-ee96f5ffcfc6 on kamino failed. The run stopped.
   ```

   and the host journal's reason at 13:46:31Z:

   ```
   hive: run 9a9e2074... failed: MISSION_RUNTIME_FAILED: immutable mission template conflict for evidence-research@1.0.8: persisted row drifted from this compile on fleet_manifest_path
   ```

   The two values are the same manifest, read from the same commit, in two different releases:

   | Where | Value |
   |---|---|
   | persisted row (`mission_template_versions`) | `/home/dev/fulcrum/releases/s03prep-6ab0c83ff/packages/platform/fleet/manifest.json` |
   | this compile (current release `1ab1e97cf-u1`) | `/home/dev/fulcrum/releases/1ab1e97cf-u1/packages/platform/fleet/manifest.json` |

   Read read-only on `kamino` for this trunk: all 7 rows of `mission_template_versions` carry the same absolute path into the `s03prep-6ab0c83ff` release. The manifest's `fleet_manifest_hash` is `sha256Hex(manifest)` over the content, so the hash does not change between releases; only `fleet_manifest_path` does.

   **Why:** `defaultManifestPath()` (`manifest.ts` :38-50) returns `join(platformPackageRoot(), 'fleet', 'manifest.json')` — an absolute path inside whichever release is running. `compileMissionTemplateDefinition()` (`compiler.ts` :133) takes it and records it verbatim as `fleetManifestPath` (:268). `repository.ts` :110-134 lists `fleet_manifest_path` among `IMMUTABLE_SURFACE_FIELDS`, :188-198 compares those fields with `canonicalJsonString`, and :437-441 throws `immutable mission template conflict for <key>@<version>: persisted row drifted from this compile on <fields>`. So the same commit, the same manifest bytes, in a different release directory, is a different "immutable surface".

   **Consequences measured in the same run:** step 7's `hive_runs` row `status=failed error_code=MISSION_RUNTIME_FAILED`, created 13:46:30.976 → finished 13:46:31.176 (200 ms), and **no `mission_runs` row was created**. Steps 8, 9, 10, 11 and 18 then failed as its consequences: `kamino waiting=0`, `hive_delivery_outbox` 0 rows, no `deliveryId` to survive a stop, and step 18's `diff` printed `same` only because both sides were empty. Step 26 failed because there was no waiting delivery to read. So the sprint's promise — "a research run finishes with the archive unreachable and its delivery waits" — is unproven for a reason that has nothing to do with the archive.

   Nothing reads the mission row's `fleet_manifest_path` as a filesystem path: `runtime.ts` :2620 passes it through as an identity string, and the manifest the runtime actually uses is `run.fleet_manifest_json`. `http/missions.ts`, `cycle.ts` and `scheduler-worker.ts` only echo it into SQL. So the field's only job is identity.

2. **`hive-release.sh` refuses a release id whose directory exists, so its own release step is not repeatable.** Gate step 16 failed:

   ```
   hive-release: release 1ab1e97cf-u1 already exists
   ```

   with `exit=1`; the expected `released 1ab1e97cf-u1 to kamino` never printed and the chained `hs` never ran. The host's `~/fulcrum/releases/` holds three directories from earlier drives of this same gate: `1ab1e97cf-u1`, `667ae83f7`, `s03prep-6ab0c83ff`. `scripts/hive-release.sh` :114-125 refuses **any** existing directory:

   ```sh
   if [ -e "$d" ]; then exit 9; fi
   ```

   The host's `current` link points at `releases/1ab1e97cf-u1` and `fulcrum-hive.service` is active on it. So an id that is **not** the current one cannot be re-claimed at all, and a step that is a plain release fails verbatim on a host that has released before.

**Desired.** A template's identity is the repository's, not the release's: the compile records a release-independent path, and the drift comparison compares repository-relative suffixes, so the same manifest in a new release is the same identity and the existing rows are never touched. And a release id is claimable again unless the host is currently serving it: the current release is still refused, and any other existing id is replaced atomically so a release never leaves a half-written directory. The schema, every migration, the mission runtime, the registry, the gate's floors and the HTTPS/MCP surface are untouched.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Put the identity in `packages/platform/src/fleet/manifest.ts`, the module that owns the manifest's path. Export two pure functions: `manifestIdentity(path: string): string` — the repository-relative suffix of a manifest path, or the path as given when it lies outside the repository — and `packageRelativeManifestPath(path: string): string` — the path relative to the package root when it lies inside the repository, else the path as given. No filesystem access, no `process.cwd()`, no environment read: a pure function of its argument.
- MUST: Record the release-independent form in `compileMissionTemplateDefinition()`: `fleetManifestPath: packageRelativeManifestPath(manifestPath)`, keeping the existing absolute `manifestPath` as the argument to `loadFleetManifest()` (the loader must still open the real file). `fleetManifestHash` stays `sha256Hex(manifest)` over the content, so it does not move.
- MUST: Compare by identity in `repository.ts`, not by string. Add one optional `normalize?: (value: unknown) => unknown` to the `IMMUTABLE_SURFACE_FIELDS` entry type, set it on `fleet_manifest_path` to `manifestIdentity`, and apply it in the `immutableSurfaceDriftFields` filter (:188-198) so every other field keeps its exact comparison. No migration, no schema change, no rewrite of the persisted rows: the existing absolute paths keep their meaning because they normalize to the same suffix.
- MUST: Keep the conflict message and its trigger intact for a genuine drift: a persisted row and a compile whose identities differ (a different manifest file, a different filename, a path outside the repository) still throw `immutable mission template conflict for <key>@<version>: persisted row drifted from this compile on <fields>` with the field list. The normalization must not turn a real conflict into a silent pass.
- MUST: Leave the repository's write path alone: `registerMissionTemplate` still inserts a row only when no version row exists, still returns the existing row with `created: false`, and never updates a row's `fleet_manifest_path`.
- MUST: Narrow the release guard in `scripts/hive-release.sh` to the release the host is currently serving: refuse only when the resolved `<home>/current` link points at `releases/<id>`. Everything else that exists is replaced. Keep the refusal's bytes exactly as they are: `hive-release: release <id> already exists` on stderr, exit 1, and the directory and the `current` link untouched.
- MUST: Replace atomically, on the host, in one rename: when the directory exists and is not the current release, `mv` it to `<id>.replaced` before creating the new one, and remove `<id>.replaced` only after the release lands. A failed ship, extract or install removes the new directory and restores `<id>.replaced` to `<id>`, so an operator never loses the previous tree and never sees a partial directory.
- MUST: Read the `current` link in the host's shell, in the same script that owns the guard, expanding `~` exactly as the existing `HOME_SH` does. Compare against both `releases/<id>` (the relative link the script writes) and the absolute `<home>/releases/<id>`, so a link written by hand is still recognized.
- MUST: Change `HIVE-HOST-RELEASE`'s third phase in `packages/platform/tests/integration/hive/host-prepare.test.ts`, which currently asserts the defect (`repeated.status === 1`, `stderr` contains `release ${RUN}-a already exists`, `current` stays `releases/${RUN}-b`). It must now assert that re-releasing `${RUN}-a` (not the current release) succeeds, prints `released ${RUN}-a to <HOST>`, and leaves `current` at `releases/${RUN}-b`; and its own first two phases stay byte-exact.
- MUST: Add one new case to `host-prepare.test.ts` that proves the refusal is confined to the current id, runnable on the operator's own machine with `HOLO_HIVE_HOST=local`: a private home with `releases/<current>` and `releases/<old>` and `current` → `releases/<current>`, releasing `<old>` must not print `already exists` (it reaches the install step, and the case asserts only the guard's absence, not the install's outcome), releasing `<current>` must be refused with the exact bytes and exit 1, and the `current` link must read `releases/<current>` after both.
- NEVER: Change the schema, any migration, `packages/platform/src/db/**`, the mission runtime (`src/mission/runtime.ts`), the mission cycle (`src/mission/cycle.ts`), the registry (`src/mission/registry.ts`), the gate's floors, `packages/platform/src/http/**`, or the HTTPS/MCP surface.
- NEVER: Bump `MISSION_COMPILER_VERSION` (`registry.ts` :26). It is itself an immutable field, so a bump would create a real conflict on every existing row.
- NEVER: Rewrite the persisted rows' `fleet_manifest_path` to the relative form, and never add a migration that does. The comparison must accept both forms.
- NEVER: Add a `systemctl` or process check to the release script. The gate's step 15 stops the hive before step 16, so "in use" is the `current` link, which is the definition the operator gave.
- NEVER: Weaken, delete, retitle or skip any assertion in `host-prepare.test.ts` outside the one phase named above; the new case is additive.
- STRICTLY: Every case runs on the real stack — the real unit lane for the two pure functions, the real `bin/holo` on the host named by `HOLO_HIVE_HOST` for the mission run, and the real `scripts/hive-release.sh` on that host and on the operator's machine. No mock, no stub, no skip, no hand-written `mission_template_versions` row.

## SPECIFICATION

**Objective.** Make a mission template's identity a property of the repository rather than of the release it was compiled in, and make a release id claimable again unless the host currently serves it.

**Exports.** `manifest.ts` (MODIFIED): `manifestIdentity(path)`, `packageRelativeManifestPath(path)` — pure, exported. `compiler.ts` (MODIFIED): `compileMissionTemplateDefinition()` records `fleetManifestPath: packageRelativeManifestPath(manifestPath)`; the absolute `manifestPath` still feeds `loadFleetManifest()`. `repository.ts` (MODIFIED): the field table's entry type gains `normalize?`; `fleet_manifest_path`'s entry sets `normalize: manifestIdentity`; `immutableSurfaceDriftFields` applies it. `hive-release.sh` (MODIFIED): the guard reads the `current` link, refuses only the served release, and replaces anything else atomically. `mission-manifest-identity.test.ts` (NEW): the two pure functions and the drift comparison. `host-prepare.test.ts` (MODIFIED): `HIVE-HOST-RELEASE`'s third phase flips to a successful replacement; one new case for the narrowed refusal.

**Mechanism.** (1) `platformPackageRoot()` is absolute, so a path recorded from it is a function of where the release happens to live; the manifest's *content* is not. (2) The identity that matters is the repository-relative suffix — `packages/platform/fleet/manifest.json` — which is the same string in every release, in a worktree, and in the host's own home. (3) A per-field `normalize` keeps the comparison exact for the other 19 fields while making the one path field compare by identity. (4) The `current` link is a single, already-written pointer to the release the host serves, so it is the honest definition of "in use" without teaching the release script about systemd. (5) A rename is atomic and never destroys the previous bytes in place, so a failed release leaves the operator's previous tree intact.

## IMPLEMENTATION STEPS

1. **RED first.** Add the new unit test file and capture RED under `.tmp/FIX-GATE-7-1/cycle-1/red/`: `manifestIdentity` and `packageRelativeManifestPath` do not exist yet, and the two real path values compare unequal. Then flip `HIVE-HOST-RELEASE`'s third phase and capture its RED on the host: `repeated.status` is `1` and `stderr` holds `release <RUN>-a already exists`.
2. `manifest.ts`: add `REPOSITORY_ROOT` (`'packages/platform'`), `manifestIdentity()` and `packageRelativeManifestPath()`, pure, with the outside-repository case returning the path as given.
3. `compiler.ts`: record `packageRelativeManifestPath(manifestPath)` at :268, keep the loader on the absolute path.
4. `repository.ts`: add `normalize?` to the field type, set it on `fleet_manifest_path`, apply it in `immutableSurfaceDriftFields`.
5. `hive-release.sh`: read the `current` link in the host's shell, exit 9 only for the served release, rename the existing directory aside for anything else, and restore it on any failure.
6. `host-prepare.test.ts`: flip `HIVE-HOST-RELEASE`'s third phase; add `FIX-GATE-7-1-the-release-refuses-only-the-id-the-host-is-serving`.
7. Run the unit case, the two integration cases, and the regressions; keep every output; then `pnpm typecheck`, `pnpm fallow:boundaries`, `pnpm test:lanes` and biome over the touched files.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **persisted_absolute_row** (unit): the real value read from `kamino`'s `mission_template_versions` for this trunk — `/home/dev/fulcrum/releases/s03prep-6ab0c83ff/packages/platform/fleet/manifest.json` — used as a literal string. No database, no filesystem, no host. 7 rows hold it; the unit case needs the one string.
- **compiled_relative_value** (unit): the value the fixed compiler records from the repository's own `packages/platform/fleet/manifest.json` — `fleet/manifest.json`. No database. 0 rows written.
- **local_release_home** (cli): a private `mkdtempSync` home under `OPERATOR_TMP` with `releases/current-one`, `releases/old-one` and `current` → `releases/current-one`, run under `HOLO_HIVE_HOST=local`. Removed by the case. 0 releases on any host.
- **private_release_home** (cli): the suite's `PRIVATE_HOME` (`~/fulcrum-it/<RUN>`) on the host named by `HOLO_HIVE_HOST`, prepared by `scripts/hive-host-prepare.sh`, released twice as `<RUN>-a` then `<RUN>-b`. Removed by its own `afterAll`. 0 units left behind.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The same manifest in a different release is the same template identity, so the existing row does not drift [PRIMARY]

**GIVEN** `persisted_absolute_row` and `compiled_relative_value`. **WHEN** `manifestIdentity()` is applied to both and the two results are compared. **THEN** both are the single string `packages/platform/fleet/manifest.json`, the comparison is `true`, and a drift comparison built on the two identities reports no differing field; a path outside the repository (`/opt/elsewhere/manifest.json`) is returned unchanged by both functions, so a genuine override is still compared exactly.

| Field | Value |
|---|---|
| Primary | `true` |
| Test | `mission-manifest-identity.test.ts :: FIX-GATE-7-1-the-same-manifest-in-a-new-release-is-the-same-identity` |
| Verify | `pnpm vitest run --project unit packages/platform/tests/unit/mission-manifest-identity.test.ts -t 'FIX-GATE-7-1-the-same-manifest-in-a-new-release-is-the-same-identity'` |
| Positive example | `manifestIdentity('/home/dev/fulcrum/releases/s03prep-6ab0c83ff/packages/platform/fleet/manifest.json')` → `packages/platform/fleet/manifest.json`; the same for `fleet/manifest.json`; `manifestPathDrift` between them is `false` |
| RED input | at `1ab1e97cf` the two values are different strings, and `repository.ts` :188-198 compares them with `canonicalJsonString`, so `immutableSurfaceDriftFields` reports `['fleet_manifest_path']` — the exact field the host's journal named at 13:46:31Z |

SCENARIO_SUMMARY: Two real strings, one release each, reduced to one identity: the same manifest, the same template, and the outside-repository override still compared exactly.

### AC-2 — The compile records a release-independent path, and the row's identity stays the repository's [PRIMARY]

**GIVEN** `compiled_relative_value`. **WHEN** `packageRelativeManifestPath()` is applied to the repository's own absolute manifest path and to the release's absolute manifest path. **THEN** both yield `fleet/manifest.json` — no release id, no leading `/`, no absolute prefix — and `defaultManifestPath()` still returns the absolute path the loader opens; the manifest hash is unchanged because it is taken over the content.

| Field | Value |
|---|---|
| Primary | `true` |
| Test | `mission-manifest-identity.test.ts :: FIX-GATE-7-1-the-compile-records-a-release-independent-path` |
| Verify | `pnpm vitest run --project unit packages/platform/tests/unit/mission-manifest-identity.test.ts -t 'FIX-GATE-7-1-the-compile-records-a-release-independent-path'` |
| Positive example | `packageRelativeManifestPath('/home/dev/fulcrum/releases/1ab1e97cf-u1/packages/platform/fleet/manifest.json')` → `fleet/manifest.json`; `defaultManifestPath()` → `/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-03-fulcrum-runs-on-its-own/FIX-GATE-7-1/packages/platform/fleet/manifest.json` |
| RED input | at `1ab1e97cf` `compiler.ts` :268 records the absolute `defaultManifestPath()` verbatim, so the row's `fleet_manifest_path` names a release that the next release cannot read |

SCENARIO_SUMMARY: The recorded value loses its release, keeps its meaning, and the loader still opens the real file.

### AC-3 — A research run finishes on the host's existing row instead of failing on the release path [PRIMARY]

**GIVEN** `kamino`'s prepared survivor database with its 7 `mission_template_versions` rows carrying absolute paths into `s03prep-6ab0c83ff`, and the hive started from a release. **WHEN** the operator runs one research topic through `holo hive run` on the host. **THEN** the run finishes, `hive_runs` holds a `status=finished` row with a `deliveryId`, `mission_runs` holds a row for it, and the host journal carries no `MISSION_RUNTIME_FAILED` and no `immutable mission template conflict`; the persisted rows are unchanged and still hold their absolute paths.

| Field | Value |
|---|---|
| Primary | `true` |
| Test | `sprint gate S7 (no lane test: needs the hive host with its prepared database)` |
| Verify | `HOLO_HIVE_HOST=kamino holo hive run 'What limits does SQLite FTS5 place on bm25 ranking?' \| python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["host"], d["status"], len(d["localRunId"]), len(d["deliveryId"]))'` |
| Positive example | `kamino finished 36 36` within 25 minutes; `hive_runs` one `finished` row; `mission_runs` one row; journal has no `MISSION_RUNTIME_FAILED` |
| RED input | at `1ab1e97cf` the same command answers `MISSION_RUNTIME_FAILED` on stdout with `{host: kamino, localRunId: …, status: failed, error: MISSION_RUNTIME_FAILED, role: null}`, no `deliveryId`, and the journal reads `immutable mission template conflict for evidence-research@1.0.8: persisted row drifted from this compile on fleet_manifest_path`; the `hive_runs` row failed in 200 ms and no `mission_runs` row was created |

SCENARIO_SUMMARY: The sprint's own promise, re-run on the host's own rows: the run finishes, the delivery waits, and the template table is untouched.

### AC-4 — A release id the host does not serve is replaced atomically and the release succeeds [PRIMARY]

**GIVEN** `private_release_home`, prepared once, released as `<RUN>-a` then `<RUN>-b`, so `current` → `releases/<RUN>-b` and `releases/<RUN>-a` still exists. **WHEN** `<RUN>-a` is released again. **THEN** the script exits 0 and prints `released <RUN>-a to <HOST>`; the previous directory is replaced in one rename (no partial directory, no leftover `.replaced`); `releases/<RUN>-a/bin/holo --help` exits 0 and prints `holo — holocron operator CLI`; and `current` still reads `releases/<RUN>-b`.

| Field | Value |
|---|---|
| Primary | `true` |
| Test | `host-prepare.test.ts :: HIVE-HOST-RELEASE — the candidate tree lands under a private hive home, runs there, \`current\` is repointed, and nothing starts` |
| Verify | `PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/host-prepare.test.ts -t 'HIVE-HOST-RELEASE'` |
| Positive example | `released <RUN>-a to kamino`, exit 0; `readlink <home>/current` = `releases/<RUN>-b`; `releases/<RUN>-a/bin/holo --help` exit 0; no `releases/<RUN>-a.replaced` |
| RED input | at `1ab1e97cf` the same phase exits 1 with `hive-release: release <RUN>-a already exists`, prints no `released` line, and the shipped `releases/<RUN>-a` is the one from the earlier release — the phase is a plain refusal, not a replacement |

SCENARIO_SUMMARY: A release id the host is not serving is claimed again: the new tree lands, the old tree leaves in one rename, and the current pointer stays where the operator left it.

### AC-5 — A release id the host is serving is still refused, and the current link stays untouched

**GIVEN** `local_release_home`, with `current` → `releases/current-one` and `releases/current-one` present. **WHEN** `current-one` is released under `HOLO_HIVE_HOST=local`, and then `old-one` is released under the same home. **THEN** the `current-one` run exits 1 with stderr `hive-release: release current-one already exists`, prints no `released` line, leaves `releases/current-one` and `current` untouched; the `old-one` run prints no `already exists` and reaches the install step, and `current` still reads `releases/current-one`.

| Field | Value |
|---|---|
| Primary | `false` |
| Test | `host-prepare.test.ts :: FIX-GATE-7-1-the-release-refuses-only-the-id-the-host-is-serving` |
| Verify | `PLATFORM_IT=1 HOLO_HIVE_HOST=local pnpm vitest run --project integration packages/platform/tests/integration/hive/host-prepare.test.ts -t 'FIX-GATE-7-1-the-release-refuses-only-the-id-the-host-is-serving'` |
| Positive example | `current-one`: `hive-release: release current-one already exists` on stderr, exit 1; `old-one`: no `already exists`, and `readlink current` = `releases/current-one` after both |
| RED input | at `1ab1e97cf` both runs print `hive-release: release <id> already exists` and exit 1, so a release the host is not serving cannot be claimed at all |

SCENARIO_SUMMARY: The refusal read as the operator reads it: the served id is refused with its bytes unchanged, and a sibling id is not refused by the same guard.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `manifestIdentity` returns `packages/platform/fleet/manifest.json` for the host's persisted absolute path and for the compile's relative value. | AC-1 | happy_path | AC-1 verify |
| TC-2 | `manifestIdentity` returns a path outside the repository unchanged, so a genuine override is still compared exactly. | AC-1 | boundary | AC-1 verify |
| TC-3 | The drift comparison between the two real values reports no differing field, while a different manifest filename still reports `fleet_manifest_path`. | AC-1 | error_handling | AC-1 verify |
| TC-4 | `packageRelativeManifestPath` returns `fleet/manifest.json` for both a release's absolute path and the repository's absolute path, and returns an outside path unchanged. | AC-2 | happy_path | AC-2 verify |
| TC-5 | `defaultManifestPath()` still returns the absolute path the loader opens, and `fleetManifestHash` is unchanged between the two releases. | AC-2 | boundary | AC-2 verify |
| TC-6 | The host run finishes with `status: finished`, a `deliveryId`, and a `mission_runs` row. | AC-3 | happy_path | AC-3 verify |
| TC-7 | The host journal holds no `MISSION_RUNTIME_FAILED` and no `immutable mission template conflict` for that run. | AC-3 | error_handling | AC-3 verify |
| TC-8 | The 7 `mission_template_versions` rows are unchanged: same `fleet_manifest_path`, same count. | AC-3 | security | AC-3 verify |
| TC-9 | Re-releasing a non-current id exits 0, prints `released <RUN>-a to <HOST>`, and leaves `current` at `releases/<RUN>-b`. | AC-4 | happy_path | AC-4 verify |
| TC-10 | The replaced release's own `bin/holo --help` exits 0, and no `.replaced` directory remains. | AC-4 | boundary | AC-4 verify |
| TC-11 | Releasing the current id is refused with the exact bytes, exit 1, and the directory and `current` untouched. | AC-5 | error_handling | AC-5 verify |
| TC-12 | A sibling id is not refused by the same guard, and `current` is unchanged after both runs. | AC-5 | boundary | AC-5 verify |
| TC-13 | The diff is a subset of WRITE-ALLOWED and no assertion in `host-prepare.test.ts` outside the named phase was deleted, relaxed or retitled. | all | security | `git diff --name-only 1ab1e97cf5b4c2c1ef9829eee03e9ccaa8e9599f...HEAD` and `git diff 1ab1e97cf5b4c2c1ef9829eee03e9ccaa8e9599f...HEAD -- packages/platform/tests/integration/hive/host-prepare.test.ts` |

## READING LIST (canonical pattern first)

- `packages/platform/src/fleet/manifest.ts` :38-56 — `platformPackageRoot()`, `defaultManifestPath()`, `loadFleetManifest()`
- `packages/platform/src/mission/compiler.ts` :133-137, :255-280 — the manifest path, its load, and the compiled template's fields
- `packages/platform/src/mission/repository.ts` :110-134, :136-160, :163-186, :188-198, :425-441 — the field table, both surface projections, the drift comparison, the conflict
- `packages/platform/src/mission/runtime.ts` :2600-2625 — `fleet_manifest_path` passed through as an identity string, never opened
- `packages/platform/tests/integration/hive/host-prepare.test.ts` :25-140, :178-235, :401-445 — the suite's `HOST`/`IS_LOCAL`, `onHost`, `runScript`, `operatorEnv`, `requireHost`, and the release case whose third phase this task changes
- `packages/platform/tests/integration/fulcrum-fail-closed.test.ts` :129-150 — `alignFleetManifestPath()`, which reads the persisted path and only sets `FLEET_MANIFEST_PATH` when it exists; a relative value still resolves from the repository root
- `scripts/hive-release.sh` :20-28, :49-95, :110-125, :159-201 — `die`, `host_sh`, `HOME_SH`, the guard, and the failure/install paths
- `packages/platform/src/cli/commands/hive.ts` :194-198 — `hiveUnitName()`, the unit naming rule the release script deliberately does not learn
- `scripts/check-test-lanes.ts` :108-143 — the unit lane's roots and its 55-120 band

## GUARDRAILS

**WRITE-ALLOWED:** `packages/platform/src/fleet/manifest.ts` (MODIFY); `packages/platform/src/mission/compiler.ts` (MODIFY); `packages/platform/src/mission/repository.ts` (MODIFY); `scripts/hive-release.sh` (MODIFY); `packages/platform/tests/unit/mission-manifest-identity.test.ts` (NEW); `packages/platform/tests/integration/hive/host-prepare.test.ts` (MODIFY — `HIVE-HOST-RELEASE`'s third phase and one new case).

`host-prepare.test.ts` is **not** in the orchestrator's stated list and is added here for one named reason: the sprint's own regression case asserts the exact behaviour this task changes (`repeated.status === 1` with `release <RUN>-a already exists`), so leaving it untouched would make the suite fail on the fix. The handoff must state that change. No other assertion in that file moves.

**WRITE-PROHIBITED:** `packages/platform/src/mission/runtime.ts`, `packages/platform/src/mission/cycle.ts`, `packages/platform/src/mission/registry.ts`, `packages/platform/src/db/**` (including `src/db/schema/mission.ts`), any migration, `packages/platform/src/http/**`, `packages/platform/src/cli/**`, `scripts/hive-host-prepare.sh`, `packages/platform/src/hive/**`, `packages/archive/**`, `packages/web/**`, `.spec/e2e-policy/**`, `vitest.workspace.ts`, `vitest.config.ts`, `scripts/check-test-lanes.ts`.

**SUPERSEDES:** none. **EXCLUSIVE RESOURCES:** none — the unit case is pure, the release case runs in its own private home, and the host run uses the host's own database.

## CAPABILITY CHAIN

- **touches**: CAP-HIVE-01 (the hive's own product path), CAP-MISSION-01 (the mission template registry)
- **provide**: a release-independent manifest identity — `manifestIdentity(path)` and `packageRelativeManifestPath(path)`, pure, so the same manifest in a new release is the same template and the existing rows keep their meaning
- **provide**: a claimable release id — `scripts/hive-release.sh` refuses only the release `<home>/current` points at, and replaces anything else in one rename
- **consume**: `platformPackageRoot()`, `defaultManifestPath()`, `loadFleetManifest()`, `sha256Hex(manifest)`, `canonicalJsonString`, the `IMMUTABLE_SURFACE_FIELDS` table, `HOME_SH`, `host_sh`, `die`, `runScript`, `onHost`, `operatorEnv`
- **boundary_contract**: a genuine drift still throws the same conflict; the persisted rows are never rewritten; the schema and every migration are untouched; the served release is never replaced; the mission runtime is never changed

## DESIGN / CODE PATTERN

**References:** `manifest.ts` :38-56 (`platformPackageRoot`, `defaultManifestPath`); `compiler.ts` :133, :268; `repository.ts` :110-134, :188-198, :437-441; `hive-release.sh` :114-125, :159-201; `host-prepare.test.ts` :401-445.

**Interaction notes**

- ORDER: RED for the unit functions and the release phase first, then `manifest.ts` (the identity), then `compiler.ts` (the record), then `repository.ts` (the comparison), then `hive-release.sh` (the guard), then the integration case.
- Why the identity lives in `manifest.ts`: it is the module that already decides where the manifest is and how it is loaded; `mission.ts` would have to import it and the compiler already does.
- Why the comparison is a `normalize` hook and not a special case: `immutableSurfaceDriftFields` is one filter over 20 fields; adding one optional normalizer keeps the other 19 byte-exact and makes the path's rule visible in the table.
- Why no migration: the persisted rows already hold absolute paths; the identity reduces them to the same suffix, so the row is correct as it stands. Rewriting them would need a migration and would make a rollback impossible.
- Why the release script reads `current` and not systemd: `current` is already written by the script's own rename, and it is the pointer the operator's own `readlink` shows. The unit name is a CLI concern and stays there.
- Why the replacement is a rename: `rm -rf` followed by `mkdir` leaves a window where the id has no directory at all; one rename leaves the old tree whole and the id always present.

**Pattern:**

```ts
// fleet/manifest.ts — the manifest's identity is the repository's, not the release's.
const REPOSITORY_ROOT = 'packages/platform';
const MARKER = `/${REPOSITORY_ROOT}/`;

/** The repository-relative suffix of a manifest path, or the path as given when it is outside the repository. */
export function manifestIdentity(path: string): string {
  const posix = path.replaceAll('\\', '/').replace(/\/+/g, '/');
  const at = posix.indexOf(MARKER);
  if (at >= 0) return posix.slice(at + 1);
  if (posix.startsWith(`${REPOSITORY_ROOT}/`)) return posix;
  if (posix.startsWith('/')) return posix; // outside the repository: a genuine override, compared as given
  return `${REPOSITORY_ROOT}/${posix.replace(/^\.\//, '')}`;
}

/** The path the compile records: relative to the package root, so it carries no release id. */
export function packageRelativeManifestPath(path: string): string {
  const posix = path.replaceAll('\\', '/').replace(/\/+/g, '/');
  const at = posix.indexOf(MARKER);
  if (at >= 0) return posix.slice(at + MARKER.length);
  if (posix.startsWith(`${REPOSITORY_ROOT}/`)) return posix.slice(REPOSITORY_ROOT.length + 1);
  if (posix.startsWith('/')) return posix;
  return posix.replace(/^\.\//, '');
}

// mission/compiler.ts — record the release-independent form, load the absolute one.
const manifestPath = defaultManifestPath();
const manifest = loadFleetManifest(manifestPath);
// ...
fleetManifestPath: packageRelativeManifestPath(manifestPath),

// mission/repository.ts — one field compares by identity; the rest stay byte-exact.
const IMMUTABLE_SURFACE_FIELDS: ReadonlyArray<{
  label: string;
  read: (surface: MissionTemplateImmutableSurface) => unknown;
  normalize?: (value: unknown) => unknown;
}> = [
  // ...
  { label: 'fleet_manifest_path', read: (s) => s.fleetManifestPath, normalize: (v) => manifestIdentity(v as string) },
  // ...
];

return IMMUTABLE_SURFACE_FIELDS.filter(({ read, normalize }) => {
  const a = read(existing);
  const b = read(incoming);
  const left = normalize ? normalize(a) : a;
  const right = normalize ? normalize(b) : b;
  return canonicalJsonString(left) !== canonicalJsonString(right);
}).map(({ label }) => label);
```

```sh
# scripts/hive-release.sh — refuse only the release the host is serving; replace anything else in one rename.
set +e
created=$(host_sh "$HOME_SH"'; d="$h/releases/$2"
  if [ -e "$d" ]; then
    cur=$(readlink "$h/current" 2>/dev/null || true)
    case "$cur" in
      "releases/$2"|"$h/releases/$2") exit 9 ;;
      *) mv "$d" "$d.replaced" && mkdir -p "$d" && printf "%s\n" "$d" ;;
    esac
  else
    mkdir -p "$d" && printf "%s\n" "$d"
  fi' sh "$HIVE_HOME" "$ID" 2>&1)
rc=$?
set -e
if [[ $rc == 9 ]]; then
  echo "$SELF: release $ID already exists" >&2
  exit 1
fi
[[ $rc == 0 ]] || die "release_prepare_failed: $HOST did not make room for $ID: $created" 1
```

and on each failure path, `rm -rf "$d"` plus `[ -e "$d.replaced" ] && mv "$d.replaced" "$d"`; on success, `rm -rf "$d.replaced"`.

**Anti-pattern:** recording the absolute path; comparing the path with a string compare; adding a migration to rewrite the rows; bumping `MISSION_COMPILER_VERSION`; teaching the release script about `systemctl`; `rm -rf` before `mkdir`; leaving a `.replaced` directory behind on success; deleting the previous tree on a failed release; asserting the old refusal as correct; weakening or deleting the release case's first two phases; writing the unit test under `src/mission/__tests__/` (no lane collects it).

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing case FIRST and capture RED under `.tmp/FIX-GATE-7-1/cycle-1/red/` — the two pure functions do not exist (AC-1, AC-2), the re-release of a non-current id exits 1 with `release <RUN>-a already exists` (AC-4), and the sibling id is refused by the same guard (AC-5). AC-3 has no lane case: it is the sprint's own gate step 7, so record its RED from the run in `.gate-evidence/` and its GREEN from the host run after the change. Then implement until GREEN, re-running each case on its own. Every case runs on the real stack: the unit lane for the pure functions, the host named by `HOLO_HIVE_HOST` for the release and the mission run. Afterwards check the host's `~/fulcrum/current` is still `releases/1ab1e97cf-u1`, the `fulcrum-hive.service` unit is still active, and no `releases/*.replaced` remains under any private home.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| AC-1 | AC-1 verify | exit 0: both identities `packages/platform/fleet/manifest.json`, no drift, the outside path unchanged |
| AC-2 | AC-2 verify | exit 0: `fleet/manifest.json` from both paths, `defaultManifestPath()` absolute, the hash unchanged |
| AC-3 | AC-3 verify | `kamino finished 36 36`, a `finished` `hive_runs` row, a `mission_runs` row, no conflict in the journal |
| AC-4 | AC-4 verify | exit 0: `released <RUN>-a to kamino`, `current` still `releases/<RUN>-b`, the release's own `bin/holo --help` exit 0, no `.replaced` |
| AC-5 | AC-5 verify | exit 0: `current-one` refused with the exact bytes, `old-one` not refused, `current` unchanged |
| repository gate (unit lane) | `pnpm test:unit` | exit 0 |
| repository gate (typecheck) | `pnpm typecheck` | exit 0 |
| repository gate (boundaries) | `pnpm fallow:boundaries` | exit 0 |
| repository gate (lanes) | `pnpm test:lanes` | exit 0: unit 97 files (band 55-120) |
| lint (files) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error` over the six touched files | exit 0 |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: the mission template registry, the fleet manifest loader and the hive's own release script are the platform's agent runtime; the mastra suite owns it.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/FIX-GATE-7-1/cycle-N/` for AC-1, AC-2, AC-4 and AC-5, plus AC-3's gate-run RED and host-run GREEN
- the two real path strings printed side by side, and their two identities printed equal
- the host's `mission_template_versions` `fleet_manifest_path` values and row count before and after the host run (read-only, unchanged)
- the host's `hive_runs` and `mission_runs` rows for the AC-3 run, with the journal line absent
- the release script's guard output for both ids on the private home, and the host's `readlink ~/fulcrum/current` after the replacement case
- no stub, no mock, no skipped test; no hand-written `mission_template_versions` row

## REVIEW CRITERIA

- the identity is a pure function of its argument, in `fleet/manifest.ts`, with no `process.cwd()` and no environment read
- the compile records the package-relative form and still loads the absolute file
- `fleet_manifest_path` is the only field whose comparison normalizes; the other 19 keep their exact comparison
- a genuine drift still throws the same message with the same field list, and no persisted row is rewritten
- `MISSION_COMPILER_VERSION` is unchanged, no migration was added, and the runtime, cycle, registry and HTTP surface are untouched
- the release script refuses only the id `current` resolves to, and the refusal's bytes are unchanged
- the replacement is one rename, a failed release restores the previous tree, and no `.replaced` remains on success
- `HIVE-HOST-RELEASE`'s first two phases are byte-exact and its third phase asserts the replacement
- the new local case runs on the operator's machine under `HOLO_HIVE_HOST=local` and asserts only the guard's decision
- the diff is a subset of WRITE-ALLOWED, and no assertion outside the named phase was deleted, relaxed or retitled

## DEPENDENCIES

- **Depends on:** none — every file it builds on is on the trunk at `1ab1e97cf`
- **Blocks:** the sprint's human testing gate (step 7 and step 16) and its promise to UC-HIVE-01

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- Provenance: the sprint's planner designed this file after the gate run's evidence; the route is the sprint's own precedent (`FIX-HIVE-005-1`, `FIX-HIVE-005-2`, `FIX-HIVE-006-1`, `FIX-HIVE-008-1`): an implementer authors the file from this design, commits it, an independent reviewer approves that commit, and the orchestrator merges.
- **Why the unit test is under `tests/unit/` and not `src/mission/__tests__/`:** the orchestrator's direction named `src/mission/__tests__/`, but no lane collects it — `vitest.workspace.ts` :69 includes `packages/platform/tests/unit/**/*.{test,spec}.ts` and `scripts/check-test-lanes.ts` :110-121 lists `packages/platform/tests/unit` as a unit root, while `src/mission/__tests__` appears in neither. A file there would be collected by NO lane and would vanish silently, which is the failure the workspace's own comment at :61 warns about. The file lives in `packages/platform/tests/unit/` so the unit lane runs it; the deviation is recorded here, not hidden.
- **Why `host-prepare.test.ts` is in WRITE-ALLOWED:** the orchestrator's list did not include it, but its `HIVE-HOST-RELEASE` third phase asserts the defect (`repeated.status === 1`, `stderr` contains `release ${RUN}-a already exists`). The fix changes that behaviour, so the phase must change with it. One phase changes; the first two stay byte-exact.
- **The residual this task leaves:** a re-drive of the gate from the *same* commit still refuses at step 16, because that release id is the host's `current` one. That is the operator's own definition ("refuse only if the release is currently in use — `current` link points to it") and it is correct: replacing a directory the host is serving would be the bug. The next drive runs a new commit, so step 16's id is new and the step lands.
- **The second reading the operator's words allow:** "when no hive runs from it" in the title could mean a live process rather than the `current` link. This task implements the link, because the gate's step 15 stops the hive before step 16, so the link is the only pointer the release script already owns, and teaching the script the unit name would couple it to `hiveUnitName()` in the CLI. If the owner later wants the process check, the one-line change is a `systemctl --user is-active` on the unit the home names, in the same host shell as the guard.
- **Why the persisted rows are left absolute:** `alignFleetManifestPath()` in `fulcrum-fail-closed.test.ts` :129-150 reads that path and only sets `FLEET_MANIFEST_PATH` when it exists. A relative value still resolves when the test runs from the repository root, and an absolute value resolves from the host. Neither form is wrong, so neither needs rewriting.
- **A `MainPID`-shaped note:** `fleet_manifest_version` is `manifest.schemaVersion` and `fleet_manifest_hash` is `sha256Hex(manifest)` over the content, so neither moves between releases; the only field that drifted is the path. That is why the fix is one field's comparison, not a redesign.
- Open owner questions: none. Withdrawn permissions needed: none.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version":"1","task_id":"FIX-GATE-7-1","tdd_mode":"red_first","verification_policy":{"requires_tests":true,"requires_red_evidence":true,"requires_seeded_evidence":true},"fixtures":{"persisted_absolute_row":{"seed_method":"recorded_external","records":["the real mission_template_versions.fleet_manifest_path read read-only from kamino: /home/dev/fulcrum/releases/s03prep-6ab0c83ff/packages/platform/fleet/manifest.json","7 rows hold it and none is written"]},"compiled_relative_value":{"seed_method":"recorded_external","records":["the repository's own packages/platform/fleet/manifest.json recorded as fleet/manifest.json","0 rows written"]},"kamino_prepared_rows":{"seed_method":"migration_fixture","records":["kamino's real mission_template_versions table: 7 rows, each carrying fleet_manifest_path /home/dev/fulcrum/releases/s03prep-6ab0c83ff/packages/platform/fleet/manifest.json","prepared by the real scripts/hive-host-prepare.sh on the host named by HOLO_HIVE_HOST","the host's real hive journal and its own model router","left in place: the gate is read-only against these rows"]},"local_release_home":{"seed_method":"cli","records":["a private mkdtempSync home with releases/current-one and releases/old-one","current -> releases/current-one","run under HOLO_HIVE_HOST=local","removed by the case"]},"private_release_home":{"seed_method":"cli","records":["the suite's PRIVATE_HOME on the host named by HOLO_HIVE_HOST","prepared by scripts/hive-host-prepare.sh","released as <RUN>-a then <RUN>-b","removed by its own afterAll"]}},"guardrails":{"write_allowed":["packages/platform/src/fleet/manifest.ts","packages/platform/src/mission/compiler.ts","packages/platform/src/mission/repository.ts","scripts/hive-release.sh","packages/platform/tests/unit/mission-manifest-identity.test.ts","packages/platform/tests/integration/hive/host-prepare.test.ts"],"write_prohibited":["packages/platform/src/mission/runtime.ts","packages/platform/src/mission/cycle.ts","packages/platform/src/mission/registry.ts","packages/platform/src/db/**","packages/platform/src/http/**","packages/platform/src/cli/**","scripts/hive-host-prepare.sh","packages/platform/src/hive/**","packages/archive/**","packages/web/**",".spec/e2e-policy/**","vitest.workspace.ts","vitest.config.ts","scripts/check-test-lanes.ts"]},"exclusive_resources":[],"verification_gates":[{"gate":"AC-1","phase":"task","owner_task_id":"FIX-GATE-7-1","command":"pnpm vitest run --project unit packages/platform/tests/unit/mission-manifest-identity.test.ts -t 'FIX-GATE-7-1-the-same-manifest-in-a-new-release-is-the-same-identity'","expected":"exit 0: both identities are packages/platform/fleet/manifest.json and the drift comparison reports no differing field"},{"gate":"AC-2","phase":"task","owner_task_id":"FIX-GATE-7-1","command":"pnpm vitest run --project unit packages/platform/tests/unit/mission-manifest-identity.test.ts -t 'FIX-GATE-7-1-the-compile-records-a-release-independent-path'","expected":"exit 0: packageRelativeManifestPath yields fleet/manifest.json from both paths, defaultManifestPath stays absolute and the hash is unchanged"},{"gate":"AC-3","phase":"task","owner_task_id":"FIX-GATE-7-1","command":"HOLO_HIVE_HOST=kamino holo hive run 'What limits does SQLite FTS5 place on bm25 ranking?' | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d[\"host\"], d[\"status\"], len(d[\"localRunId\"]), len(d[\"deliveryId\"]))'","expected":"kamino finished 36 36, a finished hive_runs row, a mission_runs row, and no immutable mission template conflict in the journal"},{"gate":"AC-4","phase":"task","owner_task_id":"FIX-GATE-7-1","command":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/host-prepare.test.ts -t 'HIVE-HOST-RELEASE'","expected":"exit 0: released <RUN>-a to kamino, current stays releases/<RUN>-b, the release's bin/holo --help exits 0 and no .replaced directory remains"},{"gate":"AC-5","phase":"task","owner_task_id":"FIX-GATE-7-1","command":"PLATFORM_IT=1 HOLO_HIVE_HOST=local pnpm vitest run --project integration packages/platform/tests/integration/hive/host-prepare.test.ts -t 'FIX-GATE-7-1-the-release-refuses-only-the-id-the-host-is-serving'","expected":"exit 0: the current id is refused with the exact bytes and exit 1, the sibling id is not refused, and current reads releases/current-one after both"},{"gate":"repository gate (unit lane)","phase":"task","owner_task_id":"FIX-GATE-7-1","command":"pnpm test:unit","expected":"exit 0"},{"gate":"repository gate (typecheck)","phase":"task","owner_task_id":"FIX-GATE-7-1","command":"pnpm typecheck","expected":"exit 0"},{"gate":"repository gate (boundaries)","phase":"task","owner_task_id":"FIX-GATE-7-1","command":"pnpm fallow:boundaries","expected":"exit 0"},{"gate":"repository gate (lanes)","phase":"task","owner_task_id":"FIX-GATE-7-1","command":"pnpm test:lanes","expected":"exit 0: unit 97 files within the 55-120 band"}],"integration_obligations":[],"requirements":[{"id":"AC-1","type":"acceptance_criterion","primary":true,"test_tier":"unit","unit_test_justified":"the identity is a pure function of the path string; no database, no host and no model call is needed to decide whether two manifest paths are the same repository's","description":"The same manifest in a different release is the same template identity: manifestIdentity returns packages/platform/fleet/manifest.json for the host's persisted absolute path and for the compile's relative value, the drift comparison between them reports no differing field, and a path outside the repository is returned unchanged so a genuine override is still compared exactly.","flow_ref":null,"test_file":"packages/platform/tests/unit/mission-manifest-identity.test.ts","test_function":"FIX-GATE-7-1-the-same-manifest-in-a-new-release-is-the-same-identity","verify":"pnpm vitest run --project unit packages/platform/tests/unit/mission-manifest-identity.test.ts -t 'FIX-GATE-7-1-the-same-manifest-in-a-new-release-is-the-same-identity'","red_input":"at 1ab1e97cf the two values are different strings and repository.ts 188-198 compares them with canonicalJsonString, so the drift fields report ['fleet_manifest_path'] — the exact field the host journal named at 13:46:31Z","scenario":{"tier":"visible","test_tier":"unit","verification_service":"the unit lane, no database, no host, no filesystem","topology":"single-node","negative_control":{"would_fail_if":["the path is still compared as a plain string","the normalization is omitted and the persisted absolute path stays in the identity","the outside-repository override is silently rewritten to the repository form"]},"evidence":{"forms":["stdout","file_artifact"],"required_capture":true},"build_proof":{"range":"two real strings from one release each, reduced to one identity"},"cases":[{"start_ref":"persisted_absolute_row","action":{"actor":"unit_test","steps":["call manifestIdentity on the persisted absolute path","call manifestIdentity on the compiled relative value","compare the two identities","call manifestIdentity on a path outside the repository"]},"end_state":{"must_observe":["both identities equal packages/platform/fleet/manifest.json","the drift comparison between them reports no differing field","the outside path /opt/elsewhere/manifest.json is returned unchanged","a different manifest filename still reports fleet_manifest_path"],"must_not_observe":["the empty field list for a genuinely different manifest","no drift reported for a path that differs","nothing printed for the outside path"]}}]},"maps_to_ac":null},{"id":"AC-2","type":"acceptance_criterion","primary":true,"test_tier":"unit","unit_test_justified":"the recorded value is a pure function of the path string; no database, no host and no model call is needed","description":"The compile records a release-independent path: packageRelativeManifestPath returns fleet/manifest.json from both a release's absolute path and the repository's absolute path, returns an outside path unchanged, and defaultManifestPath still returns the absolute path the loader opens while the manifest hash stays unchanged.","flow_ref":null,"test_file":"packages/platform/tests/unit/mission-manifest-identity.test.ts","test_function":"FIX-GATE-7-1-the-compile-records-a-release-independent-path","verify":"pnpm vitest run --project unit packages/platform/tests/unit/mission-manifest-identity.test.ts -t 'FIX-GATE-7-1-the-compile-records-a-release-independent-path'","red_input":"at 1ab1e97cf compiler.ts 268 records the absolute defaultManifestPath verbatim, so the row's fleet_manifest_path names a release that the next release cannot read","scenario":{"tier":"visible","test_tier":"unit","verification_service":"the unit lane, the real repository file, no database, no host","topology":"single-node","negative_control":{"would_fail_if":["the absolute path is still recorded","the outside path is rewritten into the package form","the loader is handed the relative path instead of the absolute one"]},"evidence":{"forms":["stdout","file_artifact"],"required_capture":true},"build_proof":{"range":"the recorded value loses its release and keeps its meaning"},"cases":[{"start_ref":"compiled_relative_value","action":{"actor":"unit_test","steps":["call packageRelativeManifestPath on the release's absolute manifest path","call packageRelativeManifestPath on the repository's absolute manifest path","call defaultManifestPath","read the repository manifest and hash it"]},"end_state":{"must_observe":["both calls return fleet/manifest.json","defaultManifestPath returns an absolute path beginning with /","the hash is 64 hex characters and the same for both releases"],"must_not_observe":["a release id in the recorded value","no absolute path from defaultManifestPath","an empty manifest"]}}]},"maps_to_ac":null},{"id":"AC-3","type":"acceptance_criterion","primary":true,"test_tier":"e2e","description":"A research run finishes on the host's existing row instead of failing on the release path: with kamino's 7 mission_template_versions rows carrying absolute paths into s03prep-6ab0c83ff and the hive started, one research topic finishes with a finished hive_runs row and a deliveryId, a mission_runs row exists, the journal carries no MISSION_RUNTIME_FAILED and no immutable mission template conflict, and the persisted rows are unchanged.","flow_ref":"FLOW-HIVE01-offline-run","test_file":"sprint gate S7 (no lane test: needs the hive host with its prepared database)","test_function":"gate step 7","verify":"HOLO_HIVE_HOST=kamino holo hive run 'What limits does SQLite FTS5 place on bm25 ranking?' | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d[\"host\"], d[\"status\"], len(d[\"localRunId\"]), len(d[\"deliveryId\"]))'","red_input":"at 1ab1e97cf the same command answers MISSION_RUNTIME_FAILED on stdout with host kamino, status failed, error MISSION_RUNTIME_FAILED and no deliveryId, and the journal reads immutable mission template conflict for evidence-research@1.0.8 persisted row drifted from this compile on fleet_manifest_path; the hive_runs row failed in 200 ms and no mission_runs row was created","scenario":{"tier":"visible","test_tier":"e2e","verification_service":"the real bin/holo on the host named by HOLO_HIVE_HOST, its prepared survivor database, and the host's own model router","topology":"single-node","negative_control":{"would_fail_if":["the path is still compared as a string","the comparison is skipped for the path field","the run is allowed to finish without creating a mission_runs row"]},"evidence":{"forms":["db_query","stdout"],"required_capture":true},"build_proof":{"range":"the sprint's own promise, re-run on the host's own rows"},"cases":[{"start_ref":"kamino_prepared_rows","action":{"actor":"cli_user","steps":["read the mission_template_versions rows and count","run one research topic through holo hive run on the host","read the hive_runs and mission_runs rows","read the host journal for the run"]},"end_state":{"must_observe":["stdout reads kamino finished 36 36","hive_runs holds one row with status finished and a deliveryId","mission_runs holds one row","the journal holds no MISSION_RUNTIME_FAILED and no immutable mission template conflict","the mission_template_versions rows still number 7 and still carry the s03prep-6ab0c83ff absolute path"],"must_not_observe":["MISSION_RUNTIME_FAILED from the run","no deliveryId on the finished row","the mission_template_versions rows rewritten to the relative form"]}}]},"maps_to_ac":null},{"id":"AC-4","type":"acceptance_criterion","primary":true,"test_tier":"integration","description":"A release id the host does not serve is replaced atomically and the release succeeds: with a private home prepared once and released as <RUN>-a then <RUN>-b so current points at <RUN>-b, re-releasing <RUN>-a exits 0 and prints released <RUN>-a to HOST, the previous directory leaves in one rename with no leftover .replaced, the release's own bin/holo --help exits 0, and current still reads releases/<RUN>-b.","flow_ref":"FLOW-HIVE01-lifecycle-independent","test_file":"packages/platform/tests/integration/hive/host-prepare.test.ts","test_function":"HIVE-HOST-RELEASE — the candidate tree lands under a private hive home, runs there, current is repointed, and nothing starts","verify":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/host-prepare.test.ts -t 'HIVE-HOST-RELEASE'","red_input":"at 1ab1e97cf the third phase exits 1 with hive-release: release <RUN>-a already exists and prints no released line, so a release id the host is not serving cannot be claimed at all","scenario":{"tier":"visible","test_tier":"integration","verification_service":"the real scripts/hive-release.sh on the host named by HOLO_HIVE_HOST, with a private hive home prepared by the real scripts/hive-host-prepare.sh","topology":"single-node","negative_control":{"would_fail_if":["the guard still refuses any existing directory","the replacement deletes the old directory in place and leaves a partial tree","the current link is repointed by a release the host does not serve","the .replaced directory is left behind"]},"evidence":{"forms":["stdout","file_artifact"],"required_capture":true},"build_proof":{"range":"a release id the host is not serving is claimed again, end to end"},"cases":[{"start_ref":"private_release_home","action":{"actor":"cli_user","steps":["prepare the private home","release <RUN>-a and assert its line","release <RUN>-b and assert its line","re-release <RUN>-a","read the current link","run the released <RUN>-a/bin/holo --help"]},"end_state":{"must_observe":["the re-release prints released <RUN>-a to <HOST> and exits 0","readlink current reads releases/<RUN>-b","the <RUN>-a/bin/holo --help prints holo — holocron operator CLI and exits 0","no releases/<RUN>-a.replaced directory exists"],"must_not_observe":["hive-release: release <RUN>-a already exists","the current link repointed to <RUN>-a","a partial or empty <RUN>-a directory"]}}]},"maps_to_ac":null},{"id":"AC-5","type":"acceptance_criterion","primary":false,"test_tier":"integration","description":"A release id the host is serving is still refused and the current link stays untouched: in a local home with current pointing at releases/current-one and releases/current-one present, releasing current-one exits 1 with the exact stderr hive-release: release current-one already exists and no released line, leaves the directory and the link untouched, and releasing the sibling old-one does not print already exists and leaves current at releases/current-one.","flow_ref":null,"test_file":"packages/platform/tests/integration/hive/host-prepare.test.ts","test_function":"FIX-GATE-7-1-the-release-refuses-only-the-id-the-host-is-serving","verify":"PLATFORM_IT=1 HOLO_HIVE_HOST=local pnpm vitest run --project integration packages/platform/tests/integration/hive/host-prepare.test.ts -t 'FIX-GATE-7-1-the-release-refuses-only-the-id-the-host-is-serving'","red_input":"at 1ab1e97cf both runs print hive-release: release <id> already exists and exit 1, so a release the host is not serving cannot be claimed at all","scenario":{"tier":"visible","test_tier":"integration","verification_service":"the real scripts/hive-release.sh under HOLO_HIVE_HOST=local in a private home","topology":"single-node","negative_control":{"would_fail_if":["the current id is replaced instead of refused","the sibling id is still refused","the current link is moved by the refused run"]},"evidence":{"forms":["stdout","file_artifact"],"required_capture":true},"build_proof":{"range":"the refusal read as the operator reads it, confined to the id the host serves"},"cases":[{"start_ref":"local_release_home","action":{"actor":"cli_user","steps":["create releases/current-one and releases/old-one and current -> releases/current-one","release current-one","read the current link","release old-one","read the current link again"]},"end_state":{"must_observe":["the current-one run prints hive-release: release current-one already exists on stderr and exits 1","the old-one run prints no already exists line","readlink current reads releases/current-one after both runs","releases/current-one still exists"],"must_not_observe":["a released line from the current-one run","the current link moved to releases/old-one","the current-one directory removed"]}}]},"maps_to_ac":null},{"id":"TC-1","type":"test_criterion","maps_to_ac":"AC-1","kind":"happy_path","description":"manifestIdentity returns packages/platform/fleet/manifest.json for the host's persisted absolute path and for the compile's relative value."},{"id":"TC-2","type":"test_criterion","maps_to_ac":"AC-1","kind":"boundary","description":"manifestIdentity returns a path outside the repository unchanged, so a genuine override is still compared exactly."},{"id":"TC-3","type":"test_criterion","maps_to_ac":"AC-1","kind":"error_handling","description":"The drift comparison between the two real values reports no differing field, while a different manifest filename still reports fleet_manifest_path."},{"id":"TC-4","type":"test_criterion","maps_to_ac":"AC-2","kind":"happy_path","description":"packageRelativeManifestPath returns fleet/manifest.json for both a release's absolute path and the repository's absolute path, and returns an outside path unchanged."},{"id":"TC-5","type":"test_criterion","maps_to_ac":"AC-2","kind":"boundary","description":"defaultManifestPath still returns the absolute path the loader opens, and fleetManifestHash is unchanged between the two releases."},{"id":"TC-6","type":"test_criterion","maps_to_ac":"AC-3","kind":"happy_path","description":"The host run finishes with status finished, a deliveryId, and a mission_runs row."},{"id":"TC-7","type":"test_criterion","maps_to_ac":"AC-3","kind":"error_handling","description":"The host journal holds no MISSION_RUNTIME_FAILED and no immutable mission template conflict for that run."},{"id":"TC-8","type":"test_criterion","maps_to_ac":"AC-3","kind":"security","description":"The 7 mission_template_versions rows are unchanged: same fleet_manifest_path and same count."},{"id":"TC-9","type":"test_criterion","maps_to_ac":"AC-4","kind":"happy_path","description":"Re-releasing a non-current id exits 0, prints released <RUN>-a to HOST, and leaves current at releases/<RUN>-b."},{"id":"TC-10","type":"test_criterion","maps_to_ac":"AC-4","kind":"boundary","description":"The replaced release's own bin/holo --help exits 0, and no .replaced directory remains."},{"id":"TC-11","type":"test_criterion","maps_to_ac":"AC-5","kind":"error_handling","description":"Releasing the current id is refused with the exact bytes, exit 1, and the directory and current untouched."},{"id":"TC-12","type":"test_criterion","maps_to_ac":"AC-5","kind":"boundary","description":"A sibling id is not refused by the same guard, and current is unchanged after both runs."},{"id":"TC-13","type":"test_criterion","maps_to_ac":"all","kind":"security","description":"The diff is a subset of WRITE-ALLOWED and no assertion in host-prepare.test.ts outside the named phase was deleted, relaxed or retitled."}]}
-->
