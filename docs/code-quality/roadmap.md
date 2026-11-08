# Code-quality roadmap — holocron

Last run: 2026-11-08 — `clean-code-plan sprint sprint-03-fulcrum-runs-on-its-own --go` (start `ef9791ce2`, end `8897dd1cf`).

Previous run: 2026-11-08 — `clean-code-plan sprint sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door --go` (start `32d20afcd`, end `9e19367a9`); before that, 2026-11-06 (start `23b656152`, end `28f6c45d6`).

## Decisions

- The sprint-01 archive-door work (29 tasks) is the first body of work to clean. Its 81 product files are tested and reviewed; the first pass looks for structural regressions the sprint may have introduced, not for new features.

## Ranked work list

1. **Archive door structure** — `packages/archive/src/door/` and `src/door/tools/`: confirm one admission gate, thin handlers, no duplicated limits.
2. **Archive test lanes** — `packages/archive/tests/`: confirm the node-pool and workerd lanes stay disjoint and no test mocks D1/R2.
3. **Platform CLI** — `packages/platform/src/cli/`: confirm client commands stay one job each.
4. **Web e2e contracts** — `packages/web/e2e/contracts/`: confirm the origin-contract pins stay a faithful copy of the device parser.

## Next up

Sprint-03's cleanup left eleven deferred units in `known-problems.md` ("Added 2026-11-08 (sprint-03 cleanup)"). Next run: start with the `KEY=value` env-file grammar (four copies, two for the same `hive.env`, where a quoted value already makes `start`/`status` disagree with the hive process), then the duplicated hive-test env helpers and the duplicated wait/failed refusals in `hive-run.ts`. The sprint-02 units the previous run left blocked (U1/U2/U6, then U7/U8) are still open in its own plan.

## Log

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
