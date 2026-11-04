# HANDOFF — sprint-02 "every tool name an agent knew still answers at the cloud door"

**Written** 2026-11-04T22:40Z by opencode/deepseek-v4.1-flash-1017 (sprint driver)
**Repo** holocron · **Branch** `main` · **HEAD** `55faf1d4f`
**State** 8 of 9 tasks landed or completed. **The 43-step human gate has NOT run.**
**Read §1, then §2.** Claims are VERIFIED / CLAIMED / ASSUMED.

## 1. Where it stopped, and the one decision that unblocks it

`TOOL-007` (deploy the full catalog to the preview door) is **approved but not
landed**. Its review is `APPROVED` at `8e7fa352475bc125d4a7bdc3990825b674898307`
(cycle 1, three ADVISORY findings, none blocking) and the reviewer reproduced both
e2e cases green on the deployed door. VERIFIED.

What blocks the merge is the **holdout check**, which the land door reads:

| Frozen cases | Result |
|---|---|
| 8 | PASS |
| 3 | INCOMPLETE (`sweep-negative`, `rename-negative`, `idempotent-negative`) |
| 1 | **FAIL** — `retr02-rename-positive` |

`check-review` accepts only `PASS | INCOMPLETE | NONE_BOUND` for the approved SHA,
so a FAIL cannot be landed. VERIFIED by reading the refusal contract and the check.

### The cause, measured — not inferred

The deployed preview door lists `search_vector`'s `inputSchema.required` as
`["embedding"]`. `embeddingSpaceId` is present in `properties` but **optional**
(`z.string().min(1).optional()` in `packages/archive/src/door/tools/vector.ts`).
`04-api-design.md:79` says the input "gains **required** `embeddingSpaceId`", and
the holdout case's promise repeats "gains its documented required input". VERIFIED
in the source, in the pre-split capture (`required: ["embedding"]`), and by the
implementer's deployed-door probe.

**Why TOOL-004 left it optional** (do not undo this): `12-e2e-testing-criteria.md`
T-ARCH-012 / T-RETR-004 require a legacy caller that sends only an address, a key
and a raw vector to read the NAMED refusal `EMBEDDING_SPACE_MISMATCH`, not the
SDK's `-32602 Input validation error`. A genuinely required Zod field answers
`-32602` before the handler runs and destroys that promise.

**Both PRD lines hold at once** if the **registered** Zod input stays optional and
the **listed** definition advertises the member as required. One field on
`catalog.ts`'s `search_vector` row, merged into `definition.inputSchema.required`
by `endpoint.ts`'s `executableDefinition()`.

## 2. Start here

A complete, reviewed-by-nobody FIX task is **staged but unpublished**:

- `.kb-run-sprint/sprint-02-…/FIX-TOOL-007-1/proposal.json` — the planner's
  proposal (task file content + `task_plan`).
- `ask-FIX-TOOL-007-1` is recorded in run state as **`dispatched`** and has no
  published result. That is the only dangling planning state.

**Why it is not published:** an `add` ask must publish `SPRINT.md` *and*
`ROADMAP.md` as complete byte-exact files. `ROADMAP.md` is 288 KB / 1,878 lines.
The planner returned a correct terminal refusal — it cannot re-emit that inside one
message, and shipping truncated bytes would destroy the roadmap for every later
sprint. VERIFIED (its refusal quotes both file sizes and their current SHA-256).

So there are exactly two ways forward, and the owner has to pick one:

**(a) Publish the bundled task, mechanically.** The planner supplied
`file_edits_to_apply` in its refusal: four anchored replacements in `SPRINT.md`
(at `a4829ffd…`) and two in `ROADMAP.md` (at `479a3a2e…`), plus the 21 KB
`TASK-FIX-TOOL-007-1.md` it already wrote. Each anchor is unique in its file.
Then dispatch `mcp-implementer` on that task, review it, land it, and re-dispatch
`TOOL-007` — its branch already holds everything at `502221e6`, which additionally
closes two of the three advisories and strengthens the gate with a pre-split
oracle comparison.

**(b) Accept the holdout FAIL for now** and run the gate anyway. Read this first:
`check-review` will refuse the merge while the projection says FAIL, so (b) means
landing TOOL-007 is deferred to the END holdout run or to a later sprint. That is a
real product promise left unproven, not a formality.

My recommendation is **(a)**: it is one catalog field, one listing merge, and two
test allowances, and the task file for it is already complete and precise.

## 3. State of play — VERIFIED by `inspect --summary`

| Task | Status | Trunk |
|---|---|---|
| EMB-001 | landed (`046a2dc26`, merge `1d02d0d24`) | yes |
| EMB-002 | landed (`50a5e396a`, merge `b54ed58c2`) | yes |
| TOOL-001 | completed (`39b9a202b`) | yes |
| TOOL-002 | completed (`ab061c7fc`, merge `083f084ec`) | yes |
| TOOL-003 | completed (`10a81ddb2`) | yes |
| TOOL-004 | completed (`518078b80`, merge `f9468242f`) | yes |
| TOOL-005 | completed (`d81d211bf`) | yes |
| TOOL-006 | completed (`22514d990`, merge `4d9ab04b8`) | yes |
| TOOL-007 | **in_review, approved, unlanded** | no |

**Trunk runs the 50-name catalog and the preview Worker serves it** — deployed from
this tree, version `3b458124-d1bc-4638-8a85-1ade6ccc5563` at last check. The
preview door now answers `tools/list` with 50 names, `hybrid_search` finds its
marker, `add_subscription` answers `TOOL_RETIRED`, a bad key answers `401
KEY_UNKNOWN`, and a job reset to `pending` with no request behind it reads
`complete` again inside 300s from the cron. VERIFIED by two independent reviewer
runs.

## 4. Things that cost this session time — do not re-discover

- **`TOOL-002`'s holdout is INCOMPLETE by design, not by defect.** Its frozen cases
  call the *deployed* preview door, and at the time the door still served Sprint
  01's seven tools. That is now fixed by TOOL-007's deploy, so the END run of the
  pack can actually pass. Its projection records `result: INCOMPLETE` with
  `check_result: FAIL` — that pair is honest, do not "correct" it.
- **The holdout harness reports `bytes: 0` on stdout for a case that never ran.**
  A zero-byte stdout with exit 1 is the pack not running, not a wrong answer.
  Distinguish that before filing a product defect; it cost the implementer an hour.
- **Two drivers**: PID 60554 is the `/kb-run-prd` launcher and only reads state.
  This session wrongly concluded it was a second driver and dispatched a duplicate
  reviewer. That duplicate **overwrote two artifacts** the recorded TOOL-004
  cycle-4 verdict cites: `TOOL-004/evidence/reviewer-cycle-4-r0/ac-1.log`
  (recorded `d73aa1e5…`, now `f61e2523…`) and `scope.log` (recorded `f8d4288e…`,
  now `678be245…`). The originals are gone; the observations survive in the same
  folder's `observed/*.txt`. **TOOL-004 is merged so nothing is blocked**, but a
  later audit will find those two mismatches and they are this session's, not
  tampering. Do not re-mint the hashes.
- **`packages/archive/tests/sprint-01/door-search.test.ts:335-336`** still asserts
  `hybrid_search`/`search_vector` stay absent. It is outside every task's write
  boundary here and the 43-step gate never runs that file. Repo hygiene for a
  later integrator; not a sprint-02 blocker.
- **Agent-format refusals** now cost real round trips: a blocked report may not
  carry `review_responses`; non-command evidence rows must use `null`
  command/cwd/exit; `remediation.suggested_owner` accepts only
  `reviewer|implementer|orchestrator|human`; every finding must be linked back from
  each check it names. Each of these refused a recorded handoff once.
- **`/Users/justinrich/.cache/agent-scratch/sprint02-capture` was reaped twice**
  mid-run by disk hygiene. Use `.kb-run-sprint/<sprint>/origins/` for captures.

## 5. Environment

```bash
# door lane (binds the fixed port 8791; run ONE at a time)
pnpm -C packages/archive exec vitest run <test file> -t <token>
pnpm typecheck && pnpm fallow:boundaries
# deployed preview door
npx wrangler deploy --env preview      # preview only, NEVER production
npx wrangler versions list --env preview
```

`DOOR_URL` for preview is read from `env.preview.vars.DOOR_URL` in
`packages/archive/wrangler.jsonc`; never spell a `workers.dev` host in a test.
A fresh worktree has no `node_modules`: `pnpm install --frozen-lockfile` first.
Holdouts are ON (`sel-6d8be09dcf3d644c`, 12 cases, shadow mode); the pack root is
`~/.local/state/kb-holdouts/holocron/<canonical-sprint-id>/holocron-task/`.

## 6. Pointers

| What | Where |
|---|---|
| Sprint contract + 43-step gate + task table | `.spec/prds/archive-fulcrum-split/tasks/sprint-02-…/SPRINT.md` |
| Run state (authoritative) | `.kb-run-sprint/sprint-02-…/state.json` |
| TOOL-007 blocked report + scope item | `.kb-run-sprint/sprint-02-…/TOOL-007/cycle-2.blocked.json` |
| Five-question decision for that item | `.kb-run-sprint/sprint-02-…/origins/decisions/decision-fix-shape.json` |
| The staged FIX task proposal | `.kb-run-sprint/sprint-02-…/FIX-TOOL-007-1/proposal.json` |
| Holdout projections | `.kb-run-sprint/sprint-02-…/<TASK>/holdout-<sha>.json` |
| PRD state | `.spec/prds/archive-fulcrum-split/state.json` (written only through the tools) |
