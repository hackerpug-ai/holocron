# Handoff — Finish the Holocron migration rehearsal

**Written** 2026-12-18T06:40:14Z by Codex
**Repository** Holocron · **Local sprint branch** `main` · **Sprint checkpoint** `0abb5b8b1cf5748010c632a57f776a5bec3b992b`
**Publication branch** `handoff/oc-move-known-worked-20261218`

Start in the original checkout at `/home/user/Projects/holocron` when it is available. The publication branch carries the checkpoint and this document. The original checkout retains untracked verification evidence and local question records. Recheck §4 before opening an acceptance window.

## 1. Mission

Finish `oc-move-known-worked`, which proves that Holocron can move its archive with counts and known search answers intact. Completion requires the original 32-step Product Verification Gate on `main`, then a checked sprint close and outcome sync.

**Scope limits.** Preserve the approved gate, locked flow definitions, and the original MOVE-014 handoff. Preserve FIX-RH-05 as `landed` at `721237ed48373279c7f5ba2a3b12ea1bc21456f4`. The owner ruled out a substitute-author handoff, reimplementation of that task, Brain tool edits for this recovery, and closing through the outcome runner.

## 2. Start here

Use the original checkout and run these read-only checks:

```bash
cd /home/user/Projects/holocron
brain=/home/user/Projects/home-one/lib/brain
python3 "$brain/tools/sprint-handoff/sprint_handoff.py" integration-status \
  --repo "$PWD" --sprint oc-move-known-worked --final-ready
python3 "$brain/tools/kb-watch/stop_record.py" show \
  --repo "$PWD" --sprint oc-move-known-worked
```

1. Resolve the two inputs in §7 through the existing question records. Confirm the approval file with the migration CLI's strict record checker and confirm non-production Workers preview access before opening the snapshot window.
2. Follow the [sprint's original acceptance procedure](../.spec/tasks/oc-move-known-worked/SPRINT.md) with the workflow in `/home/user/Projects/home-one/lib/brain/skills/kb-run-product-verification/SKILL.md`. Use `holocron@holocron` directly. The owner approved a short snapshot window after preflight. Follow the gate's scheduler restart and health checks on every exit.
3. After the gate passes, close through the sprint runner and sync the outcome with a proven note based on the actual observations. Run from the original checkout.

```bash
python3 "$brain/tools/prd-state/prd_state.py" close \
  --sprint-dir .spec/tasks/oc-move-known-worked --sprint oc-move-known-worked
python3 "$brain/tools/outcome-state/outcome_state.py" sync-sprint \
  --sprint-dir .spec/tasks/oc-move-known-worked \
  --note-file "$PROVEN_NOTE" \
  --red-hat-file .kb-run-sprint/oc-move-known-worked/red-hat-open.json
```

Set `PROVEN_NOTE` to the actual verified note path before syncing. Commit only the resulting outcome state file for that sync.

## 3. State of play

| Task | Recorded state | Merge |
|---|---|---|
| FIX-RH-05 | Landed | `721237ed48373279c7f5ba2a3b12ea1bc21456f4` |
| MOVE-014 | Completed | `0d180e6b412790fc637d52998f2f1266b3644702` |
| FIX-MOVE-014-GATE | Completed | `0b8c252ffcdf4e74d5c3543e39d00969cb522674` |
| FIX-MOVE-014-VECTOR-OUTPUT | Completed | `e37fb6fc5782001e05dd9d37a1479558c2718ba8` |
| FIX-MIGR-PARITY-COUNT-FORMAT | Completed | `e361eebd7b7e3d849751b8f906c3fb7e5b1d2efa` |

- **VERIFIED** · Sprint inspection shows no dispatchable or in-flight tasks and no deferred obligations for the four completed tasks. Both trackers preserve the historical FIX-RH-05 SHA. The sprint and outcome are `in_progress`. See §10.
- **VERIFIED** · Integration readiness is green with one of one required obligations passed and no derived drift. The retained attempt `run-20261218T051722118750Z-3bd55787` checked 220 of 220 vectors and 200 of 200 embedded documents. It covered the available rehearsal data. Full-snapshot acceptance is still due.
- **VERIFIED** · Cleanup passed for five landings. The final adversarial report passed its seven structural checks and recorded F-005 (full-scale Vectorize settle deadline) and F-006 (transient state-read failure). Both are final-cycle findings to carry into acceptance and outcome sync.
- **VERIFIED** · `check-close` refuses because there is no final-acceptance gate of record. A dry-run acceptance plan matched all 32 expectations. The snapshot and live gate have yet to run.

## 4. Perishable — check before touching anything

**VERIFIED at 2026-12-18 06:37 UTC.** The original checkout was clean at `0abb5b8`, with no landing lock or partial merge. It held eight older detached worktrees listed in §10. The finished worker sessions were retired. `hc ls` showed the sprint watcher `t1y` waiting under terminal `t5`, with no task workers. The watcher recorded delivery of the pending decision. Retain the old worktrees and local records until their evidence has been accounted for.

**VERIFIED at 2026-12-18 06:37 UTC.** A read-only Docker inspect over `ssh holocron@holocron` showed the production scheduler `running healthy`. The approval file was absent on the Mac and the runner. Recheck before any snapshot work:

```bash
test -f "$HOME/known-answers-approval.txt" && echo "runner approval present"
ssh -o BatchMode=yes holocron@holocron '
  test ! -f "$HOME/known-answers-approval.txt" || echo "Mac approval present"
  export PATH=/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin
  docker inspect --format "{{.State.Status}} {{.State.Health.Status}}" holocron-production-scheduler-1
'
```

For a new driver session, start the chat from the repository directory. **VERIFIED in this session.** The existing conversation is visible in Herdr Desktop as `holocron-12/t5`. The local command `hc read t5 --lines 200` showed the owner's pane message. The launch resolver rejected a claim because the chat was recorded with cwd `/home/user` and the pane had cwd `/home/user/Projects/holocron`. The local resolver also rejected a machine-prefixed claim. Run `python3 "$brain/skills/kb-run-prd/scripts/driver_terminal.py" --id` in the replacement session before starting agents.

## 5. Decisions to preserve

- **FIX-RH-05 original authorship and evidence** · Owner ruling q-01-02 keeps the task landed at the specified SHA. The native sprint run did not have its original implementer session and the historical merge was already on main. The retained evidence is under the original checkout's `.kb-run-sprint/oc-move-known-worked/FIX-RH-05/evidence/`.
- **MOVE-014 gate repair** · Owner rulings q-01-04 and q-01-06 authorized the dedicated FIX task and the refreshed attempt binding. The product command and assertions remain intact. The proof declaration names the tracked provenance files because the live CLI emits stdout and the private replay produces the separate JSON artifact.
- **Outcome close** · Owner ruling q-01-02 requires the sprint lane on this host. The original outcome runner's close path depends on historical macOS handoff and owner-word files. The sprint lane accepts the historical landed record and checks the full live gate separately.
- **Direct migration route** · The source and scheduler are on the device `holocron`, reached as `holocron@holocron`. The owner approved the short snapshot window after the prerequisites are ready.
- **Latest owner chat approval** · The owner replied “approve” after the two pending inputs were listed. It approves the q26/q27 content. The recorded instruction requires the owner to author the approval file. The owner has yet to expressly delegate transcription from the chat or provide the file.

## 6. Dead ends and traps

- **Workers preview authorization** · The pinned Wrangler preview returned HTTP 403 with code 10000. A disposable newer Wrangler attempt reported no access to the Worker resource. The two temporary stacks were cleaned up. The token can read D1 and Vectorize for the enrolled rehearsal command. Preview access is a separate capability. Rerun the private replay after credentials or login change.
- **Historical autorun completion** · Calling the sprint runner's historical `record-handoff` or `complete-task` for FIX-RH-05 does not recreate its missing native landing record. Use the existing landed entry and evidence.
- **Final-cycle findings** · Full-size fake-clock evidence reproduced a settle deadline overrun and an unsettled result after a marker change. The injected Vectorize state-read test reproduced an immediate exit 4 on a transient error. The final red-hat cycle records these findings for the acceptance run. Route any actual gate failure through the usual repair path.
- **Scope of Git evidence** · The branch carries the code, tracked plans, and this handoff. The original checkout's ignored files contain the run receipts, review artifacts, and stop record. If resuming on another machine, locate those files on the original runner and restore verified evidence through the tool's normal intake. A source checkout alone does not establish a passed gate.
- **Handoff branch push check** · The pre-push suite exposed a stale assertion in `tests/monorepo-packages-layout.test.ts`. The branch updates it to assert both promotion commands and the production job's explicit dependency on preview in the actual archive release workflow. The sprint checkpoint remains the commit named above.

## 7. Blockers

1. **q-01-03** · The owner supplies `~/known-answers-approval.txt` for q26 and q27 or expressly authorizes transcription from the recorded chat approval. The forwarded question at the original checkout gives the exact lines and file format. Use the approved existing baseline. Keep the approval file outside Git.
2. **q-01-05** · The Cloudflare owner or administrator enables Workers preview for the runner's non-production credentials, or completes a compatible Wrangler login. The existing development token passed the read-only rehearsal checkpoint. Its preview requests were refused. Use the existing forwarded question for the approved access routes.

## 8. Map

| Record | Location |
|---|---|
| Sprint and acceptance gate | `.spec/tasks/oc-move-known-worked/SPRINT.md` |
| Task and outcome trackers | `.spec/tasks/oc-move-known-worked/state.json` and `.spec/state.json` |
| Locked flow | `.spec/tasks/oc-move-known-worked/human-flows.json` |
| Original watcher record | `.kb-run-sprint/oc-move-known-worked/stop.json` |
| Owner questions on the original runner | `.git/kb-run-prd/oc-move-known-worked/oc-move-known-worked/questions/q-01-03.json` and `q-01-05.json` |
| Historical verification evidence | `.kb-run-sprint/oc-move-known-worked/FIX-RH-05/evidence/` |
| Live checkpoint | `.kb-run-sprint/oc-move-known-worked/integration/IO-FLOW-MIGR01-vectors-remote-before-switch/attempts/run-20261218T051722118750Z-3bd55787/` |
| Cleanup evidence on the original runner | `.tmp/clean-code-plan/sprint-oc-move-known-worked/` and `.tmp/oc-move-known-worked/subgates/cleanup.json` |
| Final review and sync input | `.kb-run-sprint/oc-move-known-worked/cycle-2/red-hat-report.md` and `.kb-run-sprint/oc-move-known-worked/red-hat-open.json` |
| Checked dry plan and close refusal | `.tmp/kb-outcome-tasks-plan/oc-move-known-worked/product-gate-dry-run-0abb5b8/` and `.tmp/kb-outcome-tasks-plan/oc-move-known-worked/close-preflight-final.json` |
| Known-answer baseline and approval checker | Original runner home file `known-answers.json` and `packages/platform/src/migrate/known-answers.ts:973` |

## 9. Environment and bootstrap

- **VERIFIED in this session** · Install with `pnpm install --frozen-lockfile --prefer-offline --ignore-scripts`. The package manifest pins pnpm 9.15.4.
- **VERIFIED in this session** · `pnpm run typecheck` and `pnpm -C packages/platform run typecheck` passed. `pnpm exec vitest run --project unit packages/platform/tests/unit` passed 239 tests with one skipped at the cleanup checkpoint.
- **VERIFIED in this session** · The isolated D1 selector `PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t FIX-RH-02-LOCAL` passed four selected cases. The corresponding `FIX-RH-03-LOCAL` selector on `known-answers.test.ts` and `delta-time.test.ts` passed 19 selected cases.
- **VERIFIED in this session** · The actual enrolled command `./bin/holo migrate vectors --env rehearsal` passed with `DATABASE_URL` and `PG*` removed. The runner obtains its approved `CLOUDFLARE_API_TOKEN` through Doppler `holocron/dev`. Evidence for the private preview replay and the production-size acceptance comes from the live gate.

## 10. Evidence appendix

The following read-only outputs come from the original checkout before writing the handoff. Git uses an empty output for a clean status, empty diffs, and an empty stash list.


```text
$ git rev-parse --short HEAD
0abb5b8
```

```text
$ git branch --show-current
main
```

```text
$ git status --porcelain=v1
```

```text
$ git log --oneline -15
0abb5b8 chore(sprint): record pending migration acceptance inputs
96124ee docs(code-quality): log clean-code-plan oc-move-known-worked repairs
4b427e4 merge(clean-code-plan/U1): Vector fixtures and report documentation
85f6e66 docs(U1): align vector count comments and attach runVectors JSDoc
0ec55d9 refactor(U1): reuse private target and rehearsal fixture builders in vector settle test
91aa4c9 chore(sprint): persist completed parity count repair status
f56c01c task(FIX-MIGR-PARITY-COUNT-FORMAT): record approved handoff and completion
e361eeb merge(FIX-MIGR-PARITY-COUNT-FORMAT): match parity failure counts to the gate
8bd7af8 task(FIX-MOVE-014-VECTOR-OUTPUT): record approved handoff and completion
e37fb6f merge(FIX-MOVE-014-VECTOR-OUTPUT): repair vector verification reporting and proof
6eeeebe fix(migrate): format parity mismatch summary counts with formatCount (FIX-MIGR-PARITY-COUNT-FORMAT)
043aec5 plan(ask-add-fix-migr-parity-count-format-index-f82c5410): publish add from mastra-planner
e87cbfe fix(migrate): report vectors before passages, exit 4 on unreadable vector checks, and assert local-D1 space filter (FIX-MOVE-014-VECTOR-OUTPUT)
8107a4b plan(ask-add-fix-move-014-vector-output): publish add from mastra-planner
d775565 docs(code-quality): log clean-code-plan oc-move-known-worked
```

```text
$ git diff --stat
```

```text
$ git diff --cached --stat
```

```text
$ git stash list
```

```text
$ git worktree list
/home/user/Projects/holocron                                                                          0abb5b8 [main]
/home/user/Projects/holocron-handoff-oc-move-known-worked                                             0abb5b8 [handoff/oc-move-known-worked-20261218]
/home/user/Projects/holocron/.kb-run-sprint/worktrees/oc-move-known-worked/approval-manager-74fc4928  ea29eb7 (detached HEAD)
/home/user/Projects/holocron/.kb-run-sprint/worktrees/oc-move-known-worked/enrollment-f4a0d625        50ea9dc (detached HEAD)
/home/user/Projects/holocron/.kb-run-sprint/worktrees/oc-move-known-worked/handoff-manager-4cec853a   27e5db0 (detached HEAD)
/home/user/Projects/holocron/.kb-run-sprint/worktrees/oc-move-known-worked/recovery-manager           94bd6cb (detached HEAD)
/home/user/Projects/holocron/.kb-run-sprint/worktrees/oc-move-known-worked/recovery-reviewer          721237e (detached HEAD)
/home/user/Projects/holocron/.kb-run-sprint/worktrees/oc-move-known-worked/typecheck-baseline         92e89b9 (detached HEAD)
/home/user/Projects/holocron/.kb-run-sprint/worktrees/oc-move-known-worked/typecheck-head             94bd6cb (detached HEAD)
/home/user/Projects/holocron/.kb-run-sprint/worktrees/oc-move-known-worked/typecheck-landed           721237e (detached HEAD)
```

### Sprint and scheduler recheck

```text
2026-12-18T06:40:14Z
{"ready":true,"head":"0abb5b8b1cf5748010c632a57f776a5bec3b992b","demonstrated":1,"required":1,"derived_drift":[]}
{"dispatch_now":[],"in_flight":[]}
{"overall":"PASS","landings":5}
{"gates_passed":7,"gates_failed":0}
[{"address":"t1y","parent":"t5","status":"blocked"}]
Runner approval absent
Mac approval absent
running healthy
```
