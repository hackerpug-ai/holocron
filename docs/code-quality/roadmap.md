# Code-quality roadmap — holocron

Last run: 2026-12-18 — `clean-code-plan sprint oc-move-known-worked --go` (start `91aa4c920`, end `4b427e49b`).

Previous run: 2026-11-08 — `clean-code-plan sprint sprint-03-fulcrum-runs-on-its-own --go` (start `ef9791ce2`, end `8897dd1cf`); before that, sprint-02 (`32d20afcd`..`9e19367a9`), then 2026-11-06 (`23b656152`..`28f6c45d6`).

## Decisions

- The sprint-01 archive-door work (29 tasks) is the first body of work to clean. Its 81 product files are tested and reviewed; the first pass looks for structural regressions the sprint may have introduced, not for new features.

## Ranked work list

1. **Archive door structure** — `packages/archive/src/door/` and `src/door/tools/`: confirm one admission gate, thin handlers, no duplicated limits.
2. **Archive test lanes** — `packages/archive/tests/`: confirm the node-pool and workerd lanes stay disjoint and no test mocks D1/R2.
3. **Platform CLI** — `packages/platform/src/cli/`: confirm client commands stay one job each.
4. **Web e2e contracts** — `packages/web/e2e/contracts/`: confirm the origin-contract pins stay a faithful copy of the device parser.

## Next up
Sprint-04's cleanup left the migration runner's structural debt in `known-problems.md` ("Added
2026-11-09 (sprint-04 cleanup, migration runner)"). Next run: start with the **one Cloudflare client**
(the access layer exists three times and has already drifted — two `readArchiveConfig`, three JSONC
readers, two credential rules, and a `--cursor` form that breaks reset/vectors but not parity), then
**`holo migrate rehearse --env preview`**, which is accepted today and writes the stack every sibling
command refuses. After those, the `holo migrate` group file and the three flag grammars that
disagree about `--flag=value`. The sprint-03 units the previous run left open are still open in its own
plan. Restore private Workers preview access before restructuring the migration proof producers.

## Log

- 2026-12-18 — `oc-move-known-worked` post-repair cleanup (`91aa4c920..4b427e49b`), one unit merged. The vector tests share rehearsal fixture builders, and two comments describe the implemented report and command. Platform unit tests passed 239 with one skipped before and after the unit. Biome, both typechecks, and Fallow boundaries passed. Closing quality PASS. Known problems added 1, removed one fixed vectors exit-code finding. Zero directory prompts or review rules edited. Ran with `--go` without separate plan confirmation.

- 2026-12-18 — `oc-move-known-worked` cleanup, 2/2 units merged (15ff074b4, dcc19f228). The incomplete vector provenance regression catches a swapped count, and source comments describe the destination-only check. One directory prompt and one rule move in `packages/platform/AGENTS.md`. Platform unit tests 228 to 229 passed with one skipped. Lint, typecheck, and boundaries passed. Closing quality: PASS. The rule edit was accepted. Applied through `--go` without a separate plan confirmation.

- 2026-11-09 — sprint-04 cleanup (`--go`), 4/4 units merged plus 2 repairs (`U1` `1077a40ce`, `U2` `e6f8a2cc7`, `U3` `66e1c47fa`, `U4` `de1cae776`; repairs `03b6fb08b`, `b721a2ac4`).
  - U1: `runProcess`, `firstLine` and `sleep` moved to `src/migrate/proc.ts` (four, four and three copies became one each), with a new pin that proves a hung command is still SIGKILLed. The repair removed the two `sleep` copies the closing review caught and dropped a re-export kept only for a test.
  - U2: `formatCount` became the one count formatter (two exports and eight inline `toLocaleString` calls gone), `PRODUCTION_SENTENCE` now imports `PRODUCTION_REFUSAL`, two unreachable branches deleted, and three comments that recorded the sprint's division (one false) corrected.
  - U3: `docs/code-quality/profile.md` gained rows for `src/migrate/` and platform integration tests; a new `packages/platform/AGENTS.md` records `STAGES` and `MIGRATE_SUBCOMMANDS` as the two registration points. The repair corrected two claims the run itself made false.
  - U4: `check-deploy-migrations.mjs`'s verdict became `deployCheckVerdict()` with six pins, so a zero exit with an unapplied migration is a failure in a test.
  - Gates before and after identical: typecheck 0, lint 0 (735 warnings / 203 infos both sides), boundaries 0; unit lane 636 → 649 passed, 30 skipped. Closing quality review: 1 blocking finding (introduced), repaired; 3 recorded, 2 of them repaired in the same round.
  - Deferred to known-problems: the three-way Cloudflare access layer, `rehearse --env preview`, `searchDoor`'s catch-all, the deploy gate's missing timeout and `result.error`, the 829-line group file, the `PLATFORM_IT`-only safety net, and eleven more.

- 2026-11-08 — sprint-03 cleanup (`--go`), 3/3 units merged (`U1` `d502a01ef`, `U2` `e89ff7acf`, `U3` `8897dd1cf`).
  - U1: deleted a dead export (`mission/templates/evidence-research.ts`'s `FULCRUM_INSTANTIATION_TOOL_GRANTS`), corrected two stale comments and one wrong count, renamed `HiveIo` to `RunIo` inside `cli/commands/hive-run.ts` (the directory held two different `HiveIo` interfaces), renamed `releaseIdOf` to `releaseVersion` in `cli/commands/hive-read.ts`, and dropped three unread fields from `scripts/hive-router-config.ts`'s `Fleet`.
  - U2: one `sleepSync`, exported from `tests/integration/hive/harness/private-hive.ts` with six identical private copies deleted; `expect(` counts were 583 before and after per file and 1092 overall, so no assertion changed.
  - U3: new `packages/platform/src/cli/__tests__/hive-usage-refusals.test.ts` pins the `holo hive` group usage refusal (unknown verb, a flag `start` does not take, `--help`) and `holo hive run`'s three usage refusals (no topic, `--wait` without an id, `--within` out of bounds): 6/6 green in 2.5 s against the real entrypoint.
  - Gates before and after identical: typecheck 0, lint 0, boundaries 0, plus the unit case 0. Closing quality review: clean, 0 behaviour changes, 0 weakened assertions, 0 files outside the plan.
  - Deferred to known-problems: four duplicated src helpers, five over-large functions, the three unpinned hive behaviours, the copied usage constants, and the `sleepSync` copies outside the hive tree.

- 2026-11-08 — sprint-02 cleanup re-run (`--go`), 1/1 units merged (`U1`, merge `9e19367a9`, commits `c8d56330a`, `fda0c20b9`).
  - U1: the exact-score fix's loose ends — one cosine helper (`embedding/query.ts`'s exported `cosineSimilarity`, the `hybrid.ts` copy deleted), the narratives the fix had made false corrected (`vector.ts` handler doc, `hybrid.ts` cross-reference and completion cap, both module headers, the surviving-tools test header, migration 0003's due-job comment), `vector.ts`'s two unreferenced exports deleted, `readMeaningCandidates`' `filter`/`filters` renamed, and `TOOL-004-SPACE`'s readiness poll moved onto the query view its assertion reads (it had been passing on `hybrid_search` findability while the vector was not yet queryable, and failed two of my re-runs with zero rows).
  - Deferred to known-problems: DU-2..DU-7, CO-5, and the two refusal helpers that would need a product decision.


- 2026-11-03 — initialized at sprint-01 closeout; no run yet.

- 2026-11-03 — sprint-01 cleanup: initialized the plan files; executed U3 (dead exports + stale comments); 19 units blocked with reasons; recorded 6 known problems.

- 2026-11-06 — sprint-02 cleanup (`--go`): 2/2 units merged.
  - U1: the door's refusal envelope (`namedRefusal`), `sha256Hex`, `embeddingEnvOf`/`textOrNull`, and the retired-row rule each became one copy (errors.ts, research.ts, hybrid.ts, dispositions.ts).
  - U2: added characterization pins for share_document's deprecated `isPublic` branch, the retired/moved answer sentences and listed descriptions, `resolveMode`/`defaultMaxRounds` boundaries, the two provider-refusal envelopes, and `queryVectors`' empty-filter pruning plus the topK floor.
  - Gates before and after identical: typecheck 0, lint 0, boundaries 0.
  - Advisory, not fixed: `deliver.ts:184` still holds a fifth `namedRefusal` copy; `hybrid.ts` now exports two generic helpers for vector.ts; `namedRefusal` returns `unknown`; the emb002 topK pin's diagnosis is carried by an `until` predicate.
