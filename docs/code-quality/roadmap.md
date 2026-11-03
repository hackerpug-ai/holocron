# Code-quality roadmap — holocron

Last run: 2026-11-03 — `clean-code-plan sprint sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone --go` (start `f5cd82771`).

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

- 2026-11-03 — initialized at sprint-01 closeout; no run yet.

- 2026-11-03 — sprint-01 cleanup: initialized the plan files; executed U3 (dead exports + stale comments); 19 units blocked with reasons; recorded 6 known problems.
