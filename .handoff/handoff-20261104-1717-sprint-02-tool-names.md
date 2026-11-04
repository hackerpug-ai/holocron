# HANDOFF — sprint-02 "every tool name an agent knew still answers at the cloud door"

**Written** 2026-11-04T17:17Z by opencode/deepseek-v4.1-flash-1017
**Repo** holocron · **Branch** `main` · **HEAD** `b13db5ddb`
**How to use this**: read §1–§2, run every check in §4, then start at §2. Claims are labelled
VERIFIED / CLAIMED / ASSUMED — re-verify anything not VERIFIED before relying on it.
⚠ **§4 is live**: a `wrangler dev` from this sprint's own review worktree is listening on port
8791 right now, and a second driver was active on this sprint minutes before this was written.
Resolve §1's precondition before you dispatch anything.

## 1. Mission

Run `/kb-run-sprint` for sprint `sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door`
until **all 9 tasks** in its `SPRINT.md` are complete and its **43-step Human Testing Gate** passes.

**Out of scope**: the other 17 sprints in this PRD. Do not plan, close, or "improve" them.

### PRECONDITION — resolve before you run anything

**Two drivers have been writing this sprint, and only one may own it.** Evidence:

- `TOOL-002`'s registered implementer session is `ses_e58c78388ffex2gDG5cgyd0jFQ` — not the
  session this handoff's author dispatched. `VERIFIED` via
  `python3 ~/Projects/brain/tools/sprint-handoff/sprint_handoff.py inspect --repo . --sprint <id> --summary`.
- `TOOL-004`'s registered implementer session is `ses_e589dfbaeffeJN9mPS6J8vLLT5`, and
  `TOOL-004/cycle-2.context.json` carries `maker.session_id = ses_e589dfbaeffeJN9mPS6J8vLLT5`.
  This author's implementer was `ses_e58c9deaeffegP18lJm0Uv0Kpw`. `VERIFIED` by reading both files.
- `TOOL-002`'s branch advanced to `8e75d0371` ("merge main into TOOL-002; make the update proof
  deterministic") and a `cycle-2.blocked.json` was recorded there — work this author did not do.
  `VERIFIED` via `git -C <TOOL-002 worktree> log --oneline -3`.
- `TOOL-004/evidence/reviewer-cycle-2-r0/` holds a reviewer's logs (`ac-1.log`,
  `mutation-m1..m3`) but **no `cycle-2.verdict.json`** — a cycle-2 review ran and was never
  recorded. `VERIFIED` by directory listing.
- A `wrangler dev` from `TOOL-004-review` is live on port 8791. `VERIFIED` (see §4).

**Before you start**: stop the other driver and confirm you are the sole owner. Two drivers on one
`state.json` is exactly what already corrupted TOOL-004's evidence chain (§6). Confirm with:

```bash
cd /Users/justinrich/Projects/holocron
python3 ~/Projects/brain/tools/sprint-handoff/sprint_handoff.py inspect \
  --repo . --sprint sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door --summary
```

If `in_flight` names sessions you did not start, someone else is live. Do not dispatch until that
is resolved — the user has said they will do option 1 in a **new** session, so the old one should be
stopped first.

## 2. Start Here

```bash
cd /Users/justinrich/Projects/holocron
# 1. kill the orphaned door this sprint left on the shared fixed port (owned by this run's
#    TOOL-004-review worktree — safe to reap, do not touch anything else on that port)
lsof -nP -iTCP:8791 -sTCP:LISTEN
# then, only for the PIDs you just identified as the TOOL-004-review wrangler:
kill 97339 97356
# 2. commit or reset the drifted PRD state (see §4)
git diff .spec/prds/archive-fulcrum-split/state.json
```

Then work the remaining four tasks **in this order** — the order is load-bearing (§5):

1. **TOOL-004** — land it. Its code is good; only the review chain is broken (§6).
2. **TOOL-006** — `deep_research_control`, depends on TOOL-005 (landed).
3. **TOOL-002** — re-dispatch after TOOL-004 and TOOL-006 land (§6 explains why).
4. **TOOL-007** — the integration task; waits on all of the above.

## 3. State of Play

`VERIFIED` by `sprint_handoff.py inspect --summary` and `git cat-file -e main:<path>`:

| Task | Status | Code on trunk? |
|---|---|---|
| EMB-001 | landed, APPROVED (cycle 2) | yes |
| EMB-002 | landed, APPROVED (cycle 4) | yes — `packages/archive/src/embedding/{space,query,worker}.ts` |
| TOOL-001 | completed, APPROVED (cycle 3) | yes |
| TOOL-003 | completed, APPROVED (cycle 1) | yes — `packages/archive/src/door/tools/hybrid.ts` |
| TOOL-005 | completed, APPROVED (cycle 1) | yes — `packages/archive/src/door/tools/research.ts` |
| TOOL-002 | in flight (blocked report at `8e75d0371`) | no |
| TOOL-004 | in review (cycle 1 NEEDS_FIXES; cycle 2 unrecorded) | **no** — `door/tools/vector.ts` absent from `main` |
| TOOL-006 | pending | no |
| TOOL-007 | pending, waits on TOOL-002/004/006 | no |

**Landed on trunk**: `b13db5ddb` (TOOL-003 completion) ← `a279387f9` ← `10a81ddb2` ← `4bf11d1cd`
(PRD state migration) ← `b54ed58c2` (EMB-002) ← `12ff9f665` (TOOL-005) ← `70c03aaeb` (TOOL-005 merge)
← `4640f64f8` (EMB-002 AC-4 amendment).

**In progress**:
- `TOOL-004` worktree at `1054254ea` on branch `kb-run-sprint/sprint-02-.../TOOL-004`. Changed
  paths are exactly its four WRITE-ALLOWED files. Its `cycle-2.context.json` already names
  `1054254ea`, so a reviewer can be dispatched against it — but its cycle-2 review was never
  recorded.
- `TOOL-002` worktree at `8e75d0371` on branch `kb-run-sprint/sprint-02-.../TOOL-002`. Changed
  paths (vs trunk) are `packages/archive/src/door/{catalog.ts,tools/documents.ts,tools/share.ts}`,
  `packages/archive/tests/sprint-02/door-surviving-tools.test.ts`, **and**
  `.spec/prds/.../sprint-02-.../e2e-evidence/FLOW-RETR02-surviving-tools-same-name.red` — that last
  one is outside WRITE-ALLOWED and must not land (§6).

**Broken**:
- `packages/archive/tests/sprint-01/door-search.test.ts:335-336` asserts `hybrid_search stays
  absent` and `search_vector stays absent`. Both are now false. Line 335 has been red on trunk
  since TOOL-003 merged (`CLAIMED` by TOOL-003's and TOOL-004's reviewers, both of whom reproduced
  it). Needs a Sprint-01 write-boundary refresh, not a task-local fix.
- `packages/archive/tests/sprint-01/door018-reference-flow.e2e.test.ts:446-450` pins a seven-name
  `tools/list` and is unsatisfiable since TOOL-001's dispositions table. `CLAIMED` as refuted-by-
  source by TOOL-003's reviewer: it boots no local Worker and cannot be affected by local changes.

## 4. Perishable — Check Before Touching Anything

Observed **2026-11-04T17:17Z**. These expire in minutes.

- **A live door holds the shared fixed port 8791**:
  `workerd` PID 97356 (listening on 127.0.0.1:8791 and [::1]:8791), spawned by
  `node PID 97339 .../worktrees/sprint-02-.../TOOL-004-review/node_modules/.bin/wrangler dev
  --port 8791 --persist-to ~/.cache/agent-scratch/holocron-archive-C4eBek --var DOOR_MODE:live`.
  It belongs to this sprint's own review worktree, so reaping it is restoring a resource this run
  owns. Re-check with `lsof -nP -iTCP:8791 -sTCP:LISTEN`.
- **The PRD state file is dirty**: ` M .spec/prds/archive-fulcrum-split/state.json`, three status
  flips made by the other driver and never committed — `TOOL-002` pending→in_progress, `TOOL-003`
  landed→completed, `TOOL-004` pending→in_review. Decide: commit it (it matches reality) or reset
  it and let the helpers rewrite it. Do not leave it dirty across a driver change.
- **A second driver was active minutes ago** (§1). Three `build` sessions updated within 184s of
  the sweep in `~/.local/share/opencode/opencode.db`. Confirm they are gone before you dispatch.
- **Worktrees**: `sprint-01` and `sprint-02` both still hold their per-task and `-review` worktrees
  (≈70 linked worktrees in total). None are stashes of lost work; leave them until END, then reap.
- **Stashes**: `stash@{0}` is `kb-run-sprint: parked unrelated newsfeed SPRINT.md edit for the trunk
  replay` — **not** this sprint, do not drop it. `stash@{1..}` are `worktree-gc` leftovers from other
  sprints.
- **Uncommitted work beyond state.json**: none. `git status --porcelain` shows only that one file.

## 5. Decisions — Do Not Undo Without Reading

- **AC-4 was amended, not "fixed".** The original AC required `last_error` to contain
  `holocron-archive-passages-missing`. That world cannot exist: the account refuses a remote
  Vectorize binding to a nonexistent index at session setup (code 10159) before any Worker exists,
  and a deleted index answers `VECTOR_UPSERT_ERROR (code = 40027): index deleted`, which never names
  the index. `ask-amend-EMB-002-ac4` republished AC-4 to the observable overlong-namespace refusal
  (`code = 40013`). The behavioural THEN is unchanged and mutation-killed. Commit `4640f64f8`.
- **TOOL-002 must land after TOOL-004 and TOOL-006.** Its AC-1 verify is the locked flow
  `FLOW-RETR02-surviving-tools-same-name`, which lists 13 surviving tools; `hybrid_search` (TOOL-003)
  and `search_vector` (TOOL-004) and `deep_research_control` (TOOL-006) must all be registered first.
  Its `TC-1..TC-5` carry `maps_to_ac: AC-1` but **no `flow_ref`**, so the review context's deferral
  rule cannot defer them and they stay required-red until those tools exist. That is a contract gap,
  not a code bug — either land the tools first, or have a planner give TC-1..TC-5 a `flow_ref`.
- **`dispatch_set` blocks on resources held by *in-flight* tasks only**, not pending ones. So
  withdrawing a task frees `port:archive-dev`; a pending task does not hold it. Verified by reading
  `~/Projects/brain/tools/sprint-handoff/sprint_graph.py:394`.
- **Run the remaining door tasks one at a time.** Every door task binds the fixed port 8791 and the
  pidfile is keyed by port alone in the OS temp dir, so two concurrent door tasks kill each other's
  Workers and both look broken for reasons unrelated to their code.
- **`prd_state.py migrate` answer.** The migration asked about sprint-01's `FIX-CFW-007-1`, whose
  markdown says `Status ✅ Completed` while its run state says `pending`. This author answered
  `leave` — the run state is authoritative and no completion was claimed. Commit `4bf11d1cd`. If
  that task really finished, it needs its own answer; it does not affect sprint-02.

## 6. Dead Ends & Traps

- **Trap — a live implementer session after `prepare-review` invalidates the frozen candidate.**
  TOOL-004's reviewer returned `NEEDS_FIXES` on behaviour it had *proved* and mutated successfully,
  solely because the implementer committed `1054254e` over the frozen `cf7a9533` and re-minted every
  receipt against the newer commit. The proof then certified a different tree. **Freeze, then
  dispatch, and do not continue the implementer session while a review is out.**
- **Trap — `prepare-review` refuses a second context with different bytes** for the same cycle. If
  a cycle's context already exists, use the next cycle number or reuse the existing context; do not
  try to overwrite it.
- **Trap — the brain toolchain changed twice mid-run.** (a) `register-implementer` began requiring a
  `kb-prd-state/v1` file; it was created with
  `python3 ~/Projects/brain/tools/prd-state/prd_state.py migrate --prd .spec/prds/archive-fulcrum-split --by <you> --answers <file> --apply`
  (note `--answers` takes a **file path**, not inline JSON). (b) The review-context shape changed
  (`requirements` + `maker` + `previous_handoff` instead of `requirement_checks`). Re-read
  `~/Projects/brain/tools/sprint-handoff/CONTRACT.md` before you hand-build a request.
- **Trap — `register-implementer` origin validation fails with "0 matching completed subagent
  calls"** when a report arrives from a continuation rather than the original dispatch. The optional
  `--origin-source/--origin-parent-source` flags can simply be omitted; registration then records
  `origin_status: unknown`, which is accepted.
- **Trap — `record-handoff` binds only a ONE-HOP resume receipt.** EMB-002's implementer reached its
  completed report through two continuations (`call-3b5d2913` → `call-8d5b8704` → `call-1e1a807c`),
  so its report cannot be recorded against the registered handle. **Register the implementer with the
  handle that produced the report**, then no resume receipt is needed. EMB-002 is already landed with
  its handoff still owed — see §7.
- **Dead end — keeping an implementer session alive "just in case".** It produced the TOOL-004
  evidence break above and, on TOOL-002, an uncommitted edit inside the task worktree that a reviewer
  had to revert mid-run.
- **Trap — `record-review` rejects a finding closure that cites a mutation row.** Mutation probes
  exit 1, so `resolution.evidence_ids` may cite only exit-0 evidence. `findings[].evidence_ids` may
  still cite the mutation.
- **Trap — `record-review` rejects `resume.prior_report_sha256` on a revision-0 handoff.** A fresh
  cycle's handoff is an initial one; set it to `null`.
- **Trap — `initial reviewer handoff cannot name a prior report` / `finding X is not linked back from
  requirement Y` / `remediation.suggested_owner is invalid`** are three separate validator refusals
  seen this run. `suggested_owner` accepts exactly `reviewer | implementer | orchestrator | human`.
- **Dead end — committing `e2e-evidence/*.red` into the sprint folder.** TOOL-002's branch does this.
  `run_flow.py` writes flow artifacts under `.tmp/`; a committed `.spec/prds/.../e2e-evidence/*.red`
  is outside `WRITE-ALLOWED` and will fail the scope gate.

## 7. Blockers

- **EMB-002's handoff is owed.** The code is landed and reviewed at `b54ed58c2`; only the
  implementer's testimony is missing, because of the two-hop resume receipt (§6). Resolution is
  `record-handoff --substitute-authorization` with the owner's authorization — **do not fabricate a
  resume receipt**. Until it is recorded, `complete-task` for EMB-002 will refuse, so EMB-002 stays
  `landed` rather than `completed`. Landed counts as met for dependents, so the sprint can finish.
- **Sprint-01's `door-search.test.ts:335-336` needs a write-boundary refresh.** Both assertions are
  false now. It is not any sprint-02 task's file, so no task can fix it without breaking its own
  scope gate. The integrator or a FIX task must own it before the human gate reads a green suite.
- **The user's decision on driver ownership** (§1). Nothing else is waiting on them.

## 8. Map — Pointers, Not Payloads

| What | Where |
|---|---|
| Sprint contract, 43-step gate, 9-task table | `.spec/prds/archive-fulcrum-split/tasks/sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door/SPRINT.md` |
| Task contracts | same folder, `TASK-{EMB-001,EMB-002,TOOL-001..TOOL-007}.md` |
| Run state (authoritative) | `.kb-run-sprint/sprint-02-.../state.json` |
| Per-task evidence + verdicts | `.kb-run-sprint/sprint-02-.../<TASK>/` |
| PRD state (new `kb-prd-state/v1`) | `.spec/prds/archive-fulcrum-split/state.json` |
| Owning roadmap | `.spec/prds/archive-fulcrum-split/ROADMAP.md` |
| Skill | `~/.config/opencode/skills/kb-run-sprint/SKILL.md` |
| Handoff contract | `~/Projects/brain/tools/sprint-handoff/CONTRACT.md` |

## 9. Environment & Bootstrap

**Build/test from the repo root** (`VERIFIED` this session by the implementers and reviewers):

```bash
pnpm -C packages/archive exec vitest run <test file> -t <token>   # a door/embedding case
pnpm typecheck                                                    # tsgo --noEmit
pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error <files>
pnpm fallow:boundaries
```

Constraints that are not obvious from the code:

- A fresh worktree has **no `node_modules`**: run `pnpm install --frozen-lockfile` before any lane.
- Door proofs need a **real Cloudflare login** (remote Workers AI + the preview Vectorize index
  `holocron-archive-passages-preview` through `getPlatformProxy` remote bindings). They fail closed,
  never skip, without it.
- `CLOUDFLARE_ENV=preview` selects the preview bindings; a door booted with it deleted has no AI or
  Vectorize and is used deliberately to prove the `ROLE_UNAVAILABLE` / `EMBEDDING_PROVIDER_UNBOUND`
  paths.
- Evidence goes under `.kb-run-sprint/<sprint>/<TASK>/evidence/implementer-cycle-N/` — **never**
  `.tmp/`, which is outside `WRITE-ALLOWED`. Evidence is never committed.
- Holdouts are ON for this sprint (`sel-6d8be09dcf3d644c`, 12 cases, mode shadow).
- Do not launch external harness CLIs (`claude -p`, `codex exec`, `opencode run`, `grok`, `pi`);
  specialist turns go through the native `task` subagent tool.

## 10. Evidence Appendix

```text
$ git rev-parse --short HEAD
b13db5ddb
$ git branch --show-current
main
$ git status --porcelain=v1
 M .spec/prds/archive-fulcrum-split/state.json
$ git log --oneline -6
b13db5ddb task(TOOL-003): record approved handoff and completion
a279387f9 Merge commit '10a81ddb2b87fb0e6cd16c875b8004184813b895'
10a81ddb2 feat(archive): serve hybrid_search over FTS5 and Vectorize
4bf11d1cd chore(prd-state): migrate archive-fulcrum-split into state.json
b54ed58c2 Merge commit '50a5e396af076210a9844eee27c827d640767a69'
50a5e396a test(archive): drop the missing-index config AC-4 no longer uses
```

```text
$ sprint_handoff.py inspect --summary
in_flight: ['TOOL-002', 'TOOL-004']
landed:    ['EMB-001', 'EMB-002']
  EMB-001  landed      review={'cycle': 2, 'verdict': 'APPROVED'}
  EMB-002  landed      review={'cycle': 4, 'verdict': 'APPROVED'}
  TOOL-001 completed   review={'cycle': 3, 'verdict': 'APPROVED'}
  TOOL-002 in_progress review=None
  TOOL-003 completed   review={'cycle': 1, 'verdict': 'APPROVED'}
  TOOL-004 in_review   review=None
  TOOL-005 completed   review={'cycle': 1, 'verdict': 'APPROVED'}
  TOOL-006 pending
  TOOL-007 pending     unmet=['TOOL-002', 'TOOL-004', 'TOOL-006']
```

```text
$ for f in ...embedding/worker.ts ...tools/research.ts ...tools/hybrid.ts ...tools/vector.ts; do
    git cat-file -e "main:$f" && echo "YES $f" || echo "no  $f"; done
YES packages/archive/src/embedding/worker.ts
YES packages/archive/src/door/tools/research.ts
YES packages/archive/src/door/tools/hybrid.ts
no  packages/archive/src/door/tools/vector.ts
```

```text
$ lsof -nP -iTCP:8791 -sTCP:LISTEN
workerd 97356 justinrich 16u IPv4 0x84383e62654d436d 0t0 TCP 127.0.0.1:8791 (LISTEN)
workerd 97356 justinrich 17u IPv6 0x8306b5c1ff499658 0t0 TCP [::1]:8791 (LISTEN)
$ pgrep -fl "wrangler dev"
97339 node .../worktrees/sprint-02-.../TOOL-004-review/node_modules/.bin/wrangler dev \
      --port 8791 --persist-to /Users/justinrich/.cache/agent-scratch/holocron-archive-C4eBek \
      --var DOOR_MODE:live
```

```text
$ git -C <TOOL-002 worktree> log --oneline -3
8e75d0371 merge main into TOOL-002; make the update proof deterministic
b13db5ddb task(TOOL-003): record approved handoff and completion
a279387f9 Merge commit '10a81ddb2b87fb0e6cd16c875b8004184813b895'
$ git -C <TOOL-002 worktree> diff --name-only main..HEAD
.spec/prds/archive-fulcrum-split/tasks/sprint-02-.../e2e-evidence/FLOW-RETR02-surviving-tools-same-name.red
packages/archive/src/door/catalog.ts
packages/archive/src/door/tools/documents.ts
packages/archive/src/door/tools/share.ts
packages/archive/tests/sprint-02/door-surviving-tools.test.ts
```

```text
$ git diff .spec/prds/archive-fulcrum-split/state.json
-          "status": "pending",      →  "status": "in_progress",   (TOOL-002)
-          "status": "landed",       →  "status": "completed",      (TOOL-003)
-          "status": "pending",      →  "status": "in_review",      (TOOL-004)
```

```text
$ ls .kb-run-sprint/sprint-02-.../TOOL-004/
cycle-1.context.json  cycle-1.incoming.proof.json  cycle-1.request.json
cycle-2.context.json  cycle-2.incoming.proof.json  cycle-2.request.json
evidence/  origins/  cap1/
# no cycle-2.verdict.json  → the cycle-2 review was never recorded
$ ls .kb-run-sprint/sprint-02-.../TOOL-004/evidence/reviewer-cycle-2-r0/
ac-1.log  mutation-m1-space-identity.log  mutation-m2-dimension-refusal.log  mutation-m3-check-order.log
```
