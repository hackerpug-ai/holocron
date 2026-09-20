# SPRINT-12 TASK EXPANSION CONTEXT
You are expanding ONE OR MORE of this sprint's 12 committed tasks into full TASK-TEMPLATE v5.1
definitions. The sprint is already PROMOTED: the gate, the flows and the task set are SETTLED.
You are filling in task detail, not re-deciding scope.

## READ FIRST, IN THIS ORDER

1. `SPRINT.md` (beside this file) — the gate, all 33 verbatim steps, the task table, the waves,
   and the **Deferred (declared deviations)** section. Your task's ACs must be consistent with it.
2. `human-flows.json` (beside this file) — the two LOCKED flows. `id`, `type`, `scope`, `test`,
   `run_cmd`, `artifact`, `red_proof`, `surface_policy`, `coldboot_policy` are **frozen**. If your
   task owns a flow, its PRIMARY AC must bind that exact `flow_ref`, `test_file`, `test_function`
   and `verify` — copied, not re-derived.
3. `../../../../../.tmp/kb-sprint-tasks-plan/sprint-12-one-document-one-link-verified-before-it-is-sent/CONSOLIDATED.json`
   — your task's id, title, points, wave, suite, `write_allowed` and `brief`. **The brief is the
   spec.** Expand it; do not replace it.
4. Its sibling `proposals/<your-lens>.json` — your own earlier proposal, with the rulings and
   boundary contracts you already made. Carry them forward verbatim where they still hold.
5. `../sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/TASK-LIB11-006.md` — the
   **house form** for a task file. Match its section order, its AC table shape, its
   `<details><summary>SCENARIO</summary>` block and its trailing contract block exactly.

## THE SETTLED RULINGS — closed, do not re-open

- **Subjects:** core flow → document 7 (`…b00000000007`, `share-e2e-legacy`, THREE figures, all
  bare fileObjectIds, unique title). Edge flow → document 19 (`…b00000000013`,
  `share-e2e-revoked`). **Document 12 is disqualified** (`seed-e2e.ts:802` absolute figure URLs →
  404 mid-flow). **No seed change; `E2E_SEED_VERSION` stays 19.**
- **Never locate a row by title** — documents 12 and 18 share one. Key on `data-document-id`.
- **The label is `Public link`**, never `Share publicly` (`lib11-003:846,879` counts that literal
  to 0 page-wide in fetched SERVER HTML; a client island is SSR'd into it).
- **The share control mounts OUTSIDE `[data-testid="document-reading-column"]`.** The PRD's stated
  mount (`ProvenanceHeader`) is inside it and is unbuildable.
- **`list_documents` does NOT gain share fields.** The row's URL comes from the **mutation result**
  held in client state. Invalidation flips the **badge**; the mutation result carries the **link**.
- **`shareUrl` passes through VERBATIM.** No `docs.holocrnlib.com` literal anywhere in the BFF.
- **`revocationSlaSeconds: 60`** is a BFF-owned constant in lockstep with **`packages/web/proxy.ts:157-158`**
  (NOT `packages/docs-reader/src/reader.ts:7` — that package is the rollback incumbent).
- **The database is named literally `holocron_nonprod`** on a private cluster, port **55412**.
  Any other name makes every MCP tool, reads included, refuse.
- **Idempotence lives at the device** (`executor.ts:1896-1903` returns the existing token). The BFF
  adds no re-mint guard.
- **CSRF needs no new guard** — SameSite=Lax + tRPC's content-type gate, live-verified at
  405/415/415/401/401 with zero resolver hops. AUTH12-001 is a REGRESSION PROOF of those brakes.
- **Risk 22 is DEFERRED** to `security-reviewer`. Do not file a task for it.

## REGISTRY TRAPS (verified in the copied components — respect them)

- `<Toaster />` is **already mounted** (`app/(app)/layout.tsx:103`). No wiring task.
- The toast manager is Base UI: `toast.add({...})`. A `sonner`-style `toast(...)` **silently does nothing**.
- `toast.promise` exists but **re-throws** and requires all three of loading/success/error — use
  `.then(ok, fail)` for the ~1ms clipboard write.
- Base UI `Switch` renders `<span role="switch">`, **not a button** — `getByRole('button')` cannot find it.
- `ShareControl.tsx:64`'s `htmlFor` binds a `<label>` to a non-labelable `<span>`: **the control has
  no accessible name today.** Fix with `aria-label`/`aria-labelledby`.
- A URL readout inside `FieldLabel` is **unselectable AND toggles the switch** (`label.tsx:12`
  `select-none` + the label's activation region). It must be a **sibling** of `FieldLabel`.
- A URL inside the `···` `DropdownMenu` is **clipped to 128px and `select-none`** — it belongs on the row.
- `switch.tsx` has **no pending token**, so `disabled={pending || deviceAsleep}` renders "writing"
  and "device away" identically. The registry's answer is `spinner.tsx` (`role="status"`).
- `ShareControl`'s hardcoded id `share-toggle` **collides** once one component serves two mounts →
  `useId()`.

## VERIFICATION COMMANDS (use these exactly; never `pnpm test`, never a bare directory)

| gate | command |
|---|---|
| lint (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error <files>` |
| typecheck (web) | `pnpm --filter @holocron/web typecheck` |
| boundaries (web) | `pnpm --filter @holocron/web fallow:boundaries` |
| public-tree guard | `pnpm --filter @holocron/web verify:public-tree` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error <files>` |
| typecheck (root) | `pnpm typecheck` |
| boundaries (root) | `pnpm fallow:boundaries` |

Every AC and TC `verify` selects **this task's own test file**. A directory, `pnpm test`, or a
chained multi-lane serial is rejected as `BROAD_PROOF_COMMAND`.

## EVERY BEHAVIOURAL AC NEEDS A REAL SCENARIO

Follow `brain/docs/kanban/SCENARIO-CONTRACT-V1.md` and the house form in `TASK-LIB11-006.md`:
a task-level `fixtures` map that `start_ref` resolves against, `negative_control.would_fail_if`,
`evidence`, and `cases[]` with concrete `must_observe` / `must_not_observe` values. Seed through a
**real entrypoint** — never view-injection, never `INSERT INTO documents` (a banned pattern).
A stub, an empty response, a static shell or a mock must **fail** your ACs.
