# Sprint 14 Dogfood Gate — BLOCKED Report

**Date:** 2026-10-10 (round 9/256, 3 consecutive rounds of operator unavailability)
**Goal:** Run the Ship Commander dogfood plan for Sprint 14 to completion
**Status:** `[goal:blocked]` — operator unavailable for 3 consecutive rounds

---

## Specific step and measured cause

**Step:** Sprint 14 gate cannot run because the sprint's deliverables (`packages/web/e2e/sprint-14/`) are absent from `main`, and the mission `mis-web-client-sprint-14-revocation-v3` cannot land work due to 6 blockers requiring owner decisions.

**Measured cause:** The `ship-commander-ds` recovery review (`4ea127eb0`) documents `BLOCKED_DO_NOT_ADMIT` status with 6 concrete blockers (B1-B6) that require **owner decisions** — not agent actions. No agent can resolve these blockers because they involve proof boundaries, fixture ownership, production sequencing, and environment identity.

---

## Blockers requiring owner decisions

### B1: Design proof ordering is cyclic
- **Problem:** `s14v3-design-001` blocks `s14v3-bff-002` and `s14v3-lib-001`, but requires its GREEN proof only after `s14v3-lib-001` merges. Cycle: `design → lib → bff → design`.
- **Owner decision needed:** Approve a concrete revised proof boundary for `s14v3-design-001` that is executable before BFF/LIB land, OR approve a governed integration unit.
- **Constraint:** Must preserve all task/AC IDs and the requirement that applicable failing proof prevents merge.

### B2: No exclusive fixture owner or candidate-to-serving identity
- **Problem:** Every document-200 lane must run serially against its own authorized held R5 world. No per-checkout lifecycle binds the database, Worker, and origin to the exact candidate.
- **Owner decision needed:** Supply an authorized fixture owner and lifecycle wrapper for the document-200 lanes.
- **What's needed:** A command that starts/holds the R5 world for a specific checkout; identity proof that the Worker and origin serve the exact candidate; serial execution guarantee.

### B3: Production ownership and deployment sequencing unresolved
- **Problem:** PLAT14-002 and EDGE14-002 share one production canary and must never overlap. EDGE14-001 deploys the tree, but its task requires a tree with product tasks landed.
- **Owner decision needed:** Determine a reviewed invocation split that proves the actual candidate and honors the existing task.
- **What's needed:** Exclusive canary ownership binding; deploy sequencing; authorization binding before propagating `HOLO_REVOCATION_LIVE=1`.

### B4: Retained canary code defects
- **Problem:** `s14v3-plat-002` (retained commit `3f42a9cf0`) has null-document dereference, missing `CANARY_CONTENT` declaration, missing-revision-tree fallback scans for arbitrary release tree, and AC-6's raw substring scan should be an AST walk.
- **Owner decision needed:** Approve repair scope for `s14v3-plat-002` within its existing task files.
- **Repairs needed:** Guard `get_document` result before property access; restore `CANARY_CONTENT` declaration; replace substring scan with AST walk using `ts.createSourceFile`; keep each production test's first statement as its opt-in/CI guard.

### B5: Contributor environment and SSH identity unverified
- **Problem:** The default contributor environment allowlist contains only `PATH`, `LANG`, `LC_ALL`, `HOME`, `TMPDIR`, `TMP`, `TEMP`. No admitted local fixture tuple or SSH identity supplied.
- **Owner decision needed:** Specify exact env names required by the owned fixture and SSH identity.
- **What's needed:** Exact env names (`E2E_BASE_URL`, `E2E_ORIGIN_URL`, `DATABASE_URL`, `PG18`, specific opt-ins and fixture keys); SSH identity for `ssh holocron` and `ssh inference1`; proof that host land and child bash environments both work.

### B6: Primary lane ≠ full evidence
- **Problem:** Each task's primary command is not every AC's full evidence. One-time header regressions, surface checks, cold-boot checks, negative controls, flow-evidence commands, and independent database checks need assignment.
- **Owner decision needed:** Assign each AC's evidence to a concrete contributor/reviewer/check/land step.
- **What's needed:** Map each AC to its proof command; assign proof commands to specific steps (check, land, or manual); human-gate rows remain operator-owned.

---

## Current state (verified)

| Artifact | Status | Commit |
|---|---|---|
| Land gate (`.ship-commander/config.ts`) | UNBLOCKED | `38f1c88df` |
| Sprint-14 gate-judge skeleton | PREPARED | `389daad64`, `c5cdfd144`, `4018a90ed` |
| Owner decisions (B1-B6) | DOCUMENTED | `f1b2b9c42` |
| `DOGFOOD-LEDGER.md` | 0 of 88 closed | — |
| Sprint-14 deliverables (`packages/web/e2e/sprint-14/`) | ABSENT from `main` | — |

---

## What's blocked

1. **Build sprint-14 deliverables** — Cannot land work because of B1-B6
2. **Drive 44 gate steps** — Cannot run without deliverables
3. **Close `DOGFOOD-LEDGER.md` rows** — No runs to record

---

## Recommendation

The owner must resolve B1-B6 before Sprint 14 can proceed. This is **round 3 of 3** of operator unavailability. The goal is now `[goal:blocked]`.

---

## Reference

- Recovery review: `../ship-commander-ds/.spec/reviews/recovery-20261010T111333Z-sprint14.md`
- Proposal packet: `../ship-commander-ds/.spec/reviews/recovery-evidence-20261010T111333Z-sprint14/holocron-proposal.json`
- Config candidate: `../ship-commander-ds/.spec/reviews/recovery-evidence-20261010T111333Z-sprint14/holocron-config.proposed.ts`
- Owner decisions: `OWNER-DECISIONS.md` (this directory)
