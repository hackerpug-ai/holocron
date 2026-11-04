# HANDOFF — sprint-02 "every tool name an agent knew still answers at the cloud door"

**Written** 2026-11-04T23:15Z by opencode/deepseek-v4.1-flash-1017 (sprint driver, terminal t3h)
**Repo** holocron · **Trunk when I started** `44171c50e` · **Trunk now** `6b82be130` (moved by a
*concurrent* sprint-03 planning session, NOT by me — see §5)
**State** 8 of 9 tasks landed (EMB-001, EMB-002 landed-not-completed). TOOL-007 approved, unlanded.
**The 43-step human gate has NOT run.** Nothing was landed, published or completed by this session.

Read §1, then §2. Claims are VERIFIED / CLAIMED / ASSUMED.

## 1. Why this session stopped, in one paragraph

This session was opened to publish the FIX task that unblocks TOOL-007, dispatch it, land
TOOL-007, then run the gate and close the sprint. **Three independent blockers** stop that, and
two of them are Brain-tool gaps that only the owner (or a Brain session) can clear. Nothing I could
dispatch would have moved the sprint any closer to `prd_state.py close`. So I stopped, left state
untouched, and wrote this down instead of manufacturing progress.

The owner's prescribed route (publish `FIX-TOOL-007-1` through a new ask) **cannot work as
specified**, and I proved that in code and by calling the validator directly (§2.1). The fallbacks
are also closed: the recorded decision for that item is `add` and decisions are immutable, so the
`revise` route needs an owner amendment; and completing EMB-001/EMB-002 needs either an owner
countersignature or a Brain repair (§3).

## 2. The three blockers, with the exact refusal

### 2.1 Publishing the FIX task needs a planner to re-emit a 288 KB file — impossible

VERIFIED, two ways.

`tools/sprint-handoff/sprint_handoff.py` `_validate_add_result` (line ~5997) requires, for any
`add`, that the returned `files` include the recorded `roadmap_path` **with the new task id in its
content**:

```python
roadmap_path = state.get("roadmap_path") ...
if roadmap_path:
    roadmap_file = next((item for item in files if item["path"] == roadmap_path), None)
    if roadmap_file is None or not index_contains_task(roadmap_file["content"], task_id):
        raise Blocked("add result omits the new task from ROADMAP.md", ...)
```

I called it directly with the staged planner proposal
(`.kb-run-sprint/…/FIX-TOOL-007-1/proposal.json`) and got, in order:

```text
Blocked add result omits the new task from SPRINT.md
Blocked add result omits the new task from ROADMAP.md
    repair: Re-ask the planner to add the task id to the owning ROADMAP.md Tasks table.
```

`record-result` also requires `returned == allowed` (paths **and** hashes), so ROADMAP.md must be
in the planner's `files` list; `publish-plan` then writes those exact bytes. The recorded
`roadmap_path` is `.spec/prds/archive-fulcrum-split/ROADMAP.md` — **288 338 bytes / 1 878 lines**.
A planner's final message *is* the payload (`response_receipt.payload_sha256` binds the exact
bytes, and `origin_evidence.py capture-opencode` derives them from the session export), so
publishing this add requires one model response that reproduces 288 KB byte-exactly, on top of
`SPRINT.md` and the 48 KB task file (~400 KB total). A model cannot transcribe that reliably, and a
single wrong byte silently destroys the roadmap for every later sprint. **I did not attempt it.**

**The owner's premise in the launch brief — "an add does not require a roadmap edit here" — is
false for this tool version.** It is a real defect and deserves a ticket: either accept an
anchored edit, or skip the ROADMAP round-trip when the sprint-level table is unchanged.

### 2.2 The `revise` fallback needs an owner amendment — the decision is immutable

VERIFIED by reading `cmd_record_decision`: `if existing is not None and existing != decision:
raise Blocked("item already has a different orchestrator decision", "… do not overwrite history.")`.

The five-question decision for the TOOL-007 item is already recorded (correctly) with outcome
**`add`** at `.kb-run-sprint/…/origins/decisions/decision-fix-shape.json`
(item `TOOL-007:blocked:2:scope_impact:0:ca597d4e…`). A revise ask needs a decision with outcome
`revise` (`record-ask` refuses a mismatch), so changing route needs either the owner's amendment
decision or a tool change. It is *not* something the driver may decide.

### 2.3 The two landed-but-not-completed tasks cannot record a handoff

`tasks_all_completed` (`tools/gate-evidence/gate_evidence_check.py:335`) requires **every** task in
the PRD state to be `completed`, and both of these are only `landed`. `record-handoff` refuses both,
with the exact refusals below.

- **EMB-001** — approved `046a2dc26`, its final report is from a *fresh re-dispatch* in session
  `ses_e5b6d3110…` (`EMB-001/c2/cap/response.raw`), while the registered implementer session is the
  dead `ses_e5b8ea14effewxUdiBP3Oh7SCE`:
  `"handoff response is not from the original implementer session"`.
  `register-implementer` will not re-register the replacement
  (`"task EMB-001 already has a different original implementer session"`), and report mode forbids
  `--substitute-authorization` (`"substitute authorization does not apply to an implementer
  report"`). **Only an owner-countersigned substitute-author envelope, or a Brain repair, unblocks
  this.** It is a genuine gap: a fresh re-dispatch after a dead session can never be completed.
- **EMB-002** — approved `50a5e396a`, report at `EMB-002/origins/capture-c3/response.raw`. Its
  resume receipt chain is **two hops** past the recorded handle
  (`call-3b5d2913` → `call-8d5b8704` → `call-1e1a807c`); the middle hop
  (`origins/capture-cycle-2b`, a *blocked* report) was never recorded, and
  `_verify_resume_identity` accepts only a single hop against the recorded handle:
  `"resume receipt does not bind this response to the original session"`.
  There is no command that advances a recorded dispatch handle. **Repair idea:** resume
  `ses_e59e97713ffdbbzf7gE1z7gJ8i` once and have it re-deliver its own report for `50a5e396a`
  (the refusal's own repair text is "Resume the recorded original native session and re-deliver its
  response envelope"), then capture with `--previous-dispatch-handle call-3b5d2913`. I did not do
  it: the sprint still could not close (EMB-001 and TOOL-007 are both blocked), and it needs the
  original session to still be resumable.

## 3. What is actually done and verified

| Task | Status | Trunk | Note |
|---|---|---|---|
| EMB-001 | `landed`, handoff **blocked** (§2.3) | yes | code is on the trunk; only the completion record is missing |
| EMB-002 | `landed`, handoff **blocked** (§2.3) | yes | same |
| TOOL-001 … TOOL-006 | `completed` | yes | unchanged by this session |
| TOOL-007 | `in_review`, APPROVED, **unlanded** | no | approved `8e7fa3524`; branch tip is `502221e61` (a later, unreviewed commit) |

**TOOL-007's holdout FAIL is real and I confirmed its cause from the evidence, not from the prior
handoff.** VERIFIED:

- Check: `…/kb-holdouts/holocron/<canonical>/holocron-task/evidence/task/TOOL-007/8e7fa352…/run-0ced2b80….check.json`
  — 8 PASS, 3 INCOMPLETE, 1 FAIL, `overall: FAIL`, finding `hf-02f9ec824c6c`.
- That case (`retr02-rename-positive`) failed with `exit 1` **and the probe's own stderr**:
  `search_vector input contract differs`. (The earlier handoff called this "zero-byte stdout"; it is
  zero stdout plus that one stderr line — the diagnosis is unambiguous.)
- The deployed preview door lists `search_vector.inputSchema.required = ["embedding"]`; the frozen
  case and `04-api-design.md:79` both require `embeddingSpaceId` there. `TOOL-007`'s
  implementer reproduced it independently in
  `TOOL-007/evidence/implementer-cycle-2/red/probe-advertised-diff.log` (last line:
  `search_vector advertised required: ["embedding"]`).
- The fix shape in the launch brief is correct and both PRD lines hold: keep the registered Zod
  field optional (so a legacy caller still reads the NAMED `EMBEDDING_SPACE_MISMATCH`, T-ARCH-012 /
  T-RETR-004) and mark the property required in the *listed* definition
  (`catalog.ts` row → `endpoint.ts` `executableDefinition()`).

`FIX-TOOL-007-1/proposal.json` holds a complete, precise 48.5 KB task file for exactly that fix.
It is staged and unpublished. Do not hand-trim it: `record-result` binds the receipt hash to the
exact bytes.

## 4. What the next driver should do, in order

1. **Get one decision from the owner** (all three blocker families):
   (a) may a Brain session fix `_validate_add_result` so an add can skip/anchored-edit the owning
   ROADMAP.md, or will they author an amendment authorising a `revise` of TOOL-007's contract?
   (b) owner-countersign a substitute-author envelope for EMB-001 (or authorise the Brain repair to
   `register-implementer`).
2. **EMB-002** is repairable without the owner — try the resume-and-redeliver step in §2.3 first.
3. With (a) resolved, publish `FIX-TOOL-007-1` (add) or the revised `TASK-TOOL-007.md` (revise),
   then run the normal loop on it: `mcp-implementer` → `mcp-reviewer` → holdout re-run at the new
   approved SHA with `{holdout_repair_context}` (`finding hf-02f9ec824c6c`, original check path
   above) → land TOOL-007 → `record-handoff` → `complete-task`.
4. Only then: `integration-status --final-ready`, cleanup, `/review-red-hat`, END holdout,
   `/kb-run-human-tests`, `sprint-goal-state.json`, `prd_state.py close`.

## 5. Environment warnings for the next session

- **A concurrent session is committing into this repo.** HEAD moved `44171c50e` → `75492efa1` →
  `6b82be130` (`plan(sprint-03)…`, author Justin Rich, 16:05 local) *during this run*, and that
  session committed the two files that had been invalidating the integration obligations
  (`.spec/e2e-policy/hive-coldboot.json`, `hive-surface.json`). **Do not reset the trunk** on the
  assumption that a child touched it — those commits are another sprint's. The skill's
  "trunk moved only by your merges" assertion does not hold in this shared checkout; check the
  author and subject before acting.
- Integration obligations `IO-FLOW-RETR02-moved-tool-answers-where` /
  `-retired-tool-plain` were `invalidated` with `candidate has unknown uncommitted inputs`. The
  tree is now clean, so re-run `integration-status` before assuming that reason still holds.
- `ROADMAP.md` changed (sprint-03 commit), so any future planning ask must re-hash it.
- `hc send t3h …` **failed**: `{"error":{"hint":"hc read t3h","kind":"finished","message":"t3h has
  finished"}}`. The runner terminal is gone; the owner must be reached another way.
- Holdouts are ON, `sel-6d8be09dcf3d644c`, 12 cases, shadow mode. `pilot bound --task TOOL-007`
  → 12 cases (so it is not a binding error; the case really is TOOL-007's).

## 6. Pointers

| What | Where |
|---|---|
| Sprint contract + 43-step gate | `.spec/prds/archive-fulcrum-split/tasks/sprint-02-…/SPRINT.md` |
| Run state (authoritative read) | `.kb-run-sprint/sprint-02-…/state.json` |
| TOOL-007 blocked report | `.kb-run-sprint/sprint-02-…/TOOL-007/cycle-2.blocked.json` |
| Five-question decision (outcome `add`) | `.kb-run-sprint/sprint-02-…/origins/decisions/decision-fix-shape.json` |
| The staged, complete FIX task | `.kb-run-sprint/sprint-02-…/FIX-TOOL-007-1/proposal.json` |
| TOOL-007 holdout check (FAIL) | `~/.local/state/kb-holdouts/holocron/sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door/holocron-task/evidence/task/TOOL-007/8e7fa352475bc125d4a7bdc3990825b674898307/` |
| Prior handoff (§4 "do not re-discover") | `.handoff/handoff-20261104-2240-sprint-02-blocked-on-search-vector-required.md` |
