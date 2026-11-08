# Code-quality roadmap — holocron

Last run: 2026-11-08 — `clean-code-plan sprint sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door --go` (start `32d20afcd`, end `9e19367a9`).

Previous run: 2026-11-06 — the same sprint (start `23b656152`, end `28f6c45d6`).

## Decisions

- The sprint-01 archive-door work (29 tasks) is the first body of work to clean. Its 81 product files are tested and reviewed; the first pass looks for structural regressions the sprint may have introduced, not for new features.

## Ranked work list

1. **Archive door structure** — `packages/archive/src/door/` and `src/door/tools/`: confirm one admission gate, thin handlers, no duplicated limits.
2. **Archive test lanes** — `packages/archive/tests/`: confirm the node-pool and workerd lanes stay disjoint and no test mocks D1/R2.
3. **Platform CLI** — `packages/platform/src/cli/`: confirm client commands stay one job each.
4. **Web e2e contracts** — `packages/web/e2e/contracts/`: confirm the origin-contract pins stay a faithful copy of the device parser.

## Next up

Run the blocked units: the shared harness/digest/refusal helpers (U1/U2/U6), then the endpoint and `researchDeliver` extractions (U7/U8). Start from `plan.json` in the run dir.

## Log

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
