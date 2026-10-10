# Sprint 14 — Owner Decisions Required

**Status:** BLOCKED_DO_NOT_ADMIT (from `ship-commander-ds` recovery review `4ea127eb0`)

The 6 blockers below require **owner decisions** before Sprint 14 can proceed. No agent can resolve these — they involve proof boundaries, fixture ownership, production sequencing, and environment identity.

---

## B1: Design proof ordering is cyclic

**Problem:** `s14v3-design-001` blocks `s14v3-bff-002` and `s14v3-lib-001`, but requires its GREEN proof only after `s14v3-lib-001` merges. This creates a cycle: `design → lib → bff → design`.

**Owner decision needed:** Approve a concrete revised proof boundary for `s14v3-design-001` that is executable before BFF/LIB land, OR approve a governed integration unit that can verify their combined behavior before any of those changes land.

**Options:**
1. **Split design proof** — run design's static checks before merge, defer its 5-case GREEN proof to a post-integration unit
2. **Governed integration unit** — create a combined landing mechanism that verifies design+BFF+LIB together
3. **Remove design from the dependency chain** — allow BFF/LIB to land without design's GREEN proof, then verify design separately

**Constraint:** Must preserve all task/AC IDs and the requirement that applicable failing proof prevents merge.

---

## B2: No exclusive fixture owner or candidate-to-serving identity

**Problem:** Every document-200 lane must run serially against its own authorized held R5 world (database `holocron_test_s14_gate`, 200 documents, 6 assets, counts `26|174`, document `00000000-0000-4000-8000-b000000000c8` at `f|NULL`). No per-checkout lifecycle binds the database, Worker, and origin to the exact candidate.

**Owner decision needed:** Supply an authorized fixture owner and lifecycle wrapper for the document-200 lanes.

**What's needed:**
- A command that starts/holds the R5 world for a specific checkout
- Identity proof that the Worker and origin serve the exact candidate under check/land
- Serial execution guarantee (no concurrent document-200 lanes)

---

## B3: Production ownership and deployment sequencing unresolved

**Problem:** PLAT14-002 and EDGE14-002 share one production canary and must never overlap. EDGE14-001 deploys the tree, but its task requires a tree with product tasks landed.

**Owner decision needed:** Determine a reviewed invocation split that proves the actual candidate and honors the existing task.

**What's needed:**
- Exclusive canary ownership binding (who holds it, when it's released)
- Deploy sequencing (EDGE14-001 runs after product tasks land, not from local check)
- Authorization binding before propagating `HOLO_REVOCATION_LIVE=1`

---

## B4: Retained canary code defects

**Problem:** `s14v3-plat-002` (retained commit `3f42a9cf0`) has:
- Null-document dereference (no guard before property access)
- Missing `CANARY_CONTENT` declaration
- Missing-revision-tree fallback scans for arbitrary release tree
- AC-6's raw substring scan should be an AST walk

**Owner decision needed:** Approve repair scope for `s14v3-plat-002` within its existing task files.

**Repairs needed:**
- Guard `get_document` result before property access
- Restore `CANARY_CONTENT` declaration
- Replace substring scan with AST walk using `ts.createSourceFile`
- Keep each production test's first statement as its opt-in/CI guard

---

## B5: Contributor environment and SSH identity unverified

**Problem:** The default contributor environment allowlist contains only `PATH`, `LANG`, `LC_ALL`, `HOME`, `TMPDIR`, `TMP`, `TEMP`. No admitted local fixture tuple or SSH identity supplied.

**Owner decision needed:** Specify exact env names required by the owned fixture and SSH identity.

**What's needed:**
- Exact env names: `E2E_BASE_URL`, `E2E_ORIGIN_URL`, `DATABASE_URL`, `PG18`, specific opt-ins and fixture keys
- SSH identity for `ssh holocron` and `ssh inference1`
- Proof that host land and child bash environments both work

---

## B6: Primary lane ≠ full evidence

**Problem:** Each task's primary command is not every AC's full evidence. One-time header regressions, surface checks, cold-boot checks, negative controls, flow-evidence commands, and independent database checks need assignment.

**Owner decision needed:** Assign each AC's evidence to a concrete contributor/reviewer/check/land step.

**What's needed:**
- Map each AC to its proof command
- Assign proof commands to specific steps (check, land, or manual)
- Human-gate rows remain operator-owned

---

## Next steps (after owner decisions)

1. Resolve B1-B6
2. Pass `holocron-config.proposed.ts` to `propose_config` (not before B1-B6 resolved)
3. Commit admitted configuration + approved agent/docs changes
4. Reload harness
5. Reset 5 dispatched tasks: `s14v3-bff-001`, `s14v3-design-001`, `s14v3-e2e-001`, `s14v3-plat-001`, `s14v3-plat-002`
6. New contributors port retained work into fresh clones
7. Run the sprint-14 gate (44 steps)

---

## Reference

- Recovery review: `../ship-commander-ds/.spec/reviews/recovery-20261010T111333Z-sprint14.md`
- Proposal packet: `../ship-commander-ds/.spec/reviews/recovery-evidence-20261010T111333Z-sprint14/holocron-proposal.json`
- Config candidate: `../ship-commander-ds/.spec/reviews/recovery-evidence-20261010T111333Z-sprint14/holocron-config.proposed.ts`
- Task dependency map: 12 tasks, 6 blockers, 5 dispatched tasks to reset
