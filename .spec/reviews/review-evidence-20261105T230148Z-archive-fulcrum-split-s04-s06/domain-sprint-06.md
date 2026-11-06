# Domain review — Sprint 06 `ship-updates-without-readers-noticing-and-hear-about-trouble`

**Reviewer seat:** domain reviewer + test-quality reviewer (standing seat)
**Mode:** planning. No runtime results exist. Every "PASS" below is a *planning assessment* that the planned criterion or check is adequately specified — never a claim that anything ran green.
**Artifact:** `/Users/justinrich/Projects/holocron/.spec/prds/archive-fulcrum-split/tasks/sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble`
**Scoped set read:** `SPRINT.md` (171 lines, full), `human-flows.json`, all 13 `TASK-*.md`, all 13 `TASK-*.contract.json`.
**Codebase:** `/Users/justinrich/Projects/holocron`
**Candidate state:** read-only. Nothing edited, stashed, reset, or committed.

---

## 1. Acceptance criteria — every AC accounted for

Status legend: **PASS** = the planned criterion/check is adequately specified for its behavioral claim (planning assessment). **PARTIAL** = specified but with a named gap. **FAIL** = the plan's own text contradicts the criterion or leaves it unenforceable. **UNKNOWN** = cannot be determined within this pass. **N/A** = not applicable, reason given.

### 1.1 Sprint-level criteria (`SPRINT.md`)

| ID | Requirement (source) | Status | Evidence / limits |
|---|---|---|---|
| S-1 | Gate (L21): operator changes either product without a reader failing once; told within five minutes when pages or door break; proven by one drill — 10s poll of a live share link, broken archive upload refused with previous version serving, `holo hive stop`/`start`, canary 200-without-marker raises exactly one `holocron: WRONG CONTENT`, broken archive door raises exactly one `holocron: DOOR`, each in the alert channel within 5 minutes. | **PARTIAL** | The steps exist (L33–L75) and the oracles are named strings. But the Goal's proof attribution contradicts Step 21 (R-4), the poll's parameters do not exist in today's script (R-9), and the drill's start time is unconstrained against a 15:00 UTC heartbeat assertion (R-7). |
| S-2 | `OBL-ARCH-05-1/1` — updating Fulcrum never interrupts or changes what a share link shows. Preserves: link keeps its document and figures; withdrawn links stay withdrawn; finished research waiting on the host is not lost by the update. (L134–137) | **PARTIAL** | The poll oracle only observes HTTP status and (after RDR-002) expected text. "Withdrawn links stay withdrawn" has no drill step; the never-minted 404 is tested in HUPD-001's AC-1 but not in the drill's 43 steps. "Finished research waiting on the host is not lost" has no planned observation at all. |
| S-3 | `OBL-ARCH-05-2/1` — a failed or rejected archive update leaves the previous working version serving. Preserves: a later good update can still be promoted; the working share page stays working while the bad update is refused; the monitor keeps watching through the bad update. (L138–141) | **PASS** | Steps 16–27 cover the refused upload, the good promotion, the rollback and the monitor's continued probing. SHIP-001 AC-1/AC-2 and MON-004's `--since 30m` support the preserves. |
| S-4 | `OBL-ARCH-05-3/1` — when the public pages or the agent door stop serving correctly the operator is told promptly and the message says which broke. Preserves: healthy system raises no message; a single passing hiccup does not raise a message; a door-only failure is reported as the door, not the pages. (L142–145) | **PARTIAL** | MON-003 AC-1, AC-2, AC-3, AC-7 and the single-failed-probe sub-case in AC-1 cover these. But AC-7's door-only oracle is only exercised in the journey test (`J-OPERATE`), whose contract carries no AC/TC (R-3), so the preserve "door-only failure is reported as the door" is unenforced by the contract. |
| S-5 | `OBL-ARCH-05-4/1` — a page that answers normally but shows the wrong content is caught and reported, distinguishable from a page that is down. Preserves: a down page still produces its own message; a page with the right content raises no message. (L146–148) | **PARTIAL** | MON-003 AC-2 covers wrong-content; AC-1 covers down; AC-6 covers distinct titles. The "right content raises no message" preserve is covered by AC-1's second sub-case (2 `ok` rows after a `down` row, 0 messages). Contract-level coverage is real, but the drill's production legs (steps 33–36) are not backed by an AC — see R-6. |
| S-6 | `OBL-ARCH-05-5/1` — a bad archive update cannot silence the watch that is meant to report it. Preserves: the watch keeps probing through the update; the watch has no access to anything the operator did not give it. (L149–151) | **PARTIAL** | The "keeps probing" preserve is covered by Step 27's `probes since 30m` and SHIP-001's monitor assertions. The "no access to anything not given" preserve is only partly covered: MON-003 AC-5 asserts the bundle names no Fulcrum host, and DPRB-001 AC-2 asserts the key never appears in the verdict — but no AC asserts the monitor's key is scoped to `archive:read` only at the *deployed* Worker's binding level. |
| S-7 | Owner questions answered before START (L26): seven questions — alert receiver and who keeps its secret; may the drill do five named production operations in ~60 minutes; may the plan create a `Holocron health canary` public document and share it; may the plan add two read-only clients (`monitor`, `promotion`); should website updates follow the same rule; should the pages-down alert be proven on production; apart from the drill window, may two checks touch production each time. | **FAIL** | L17 says the questions "stay open"; L26 lists them; the task NOTES repeat "WAITS ON (open owner questions)" (e.g. TASK-MON-005.md:190). Yet L96's wave plan schedules all 13 tasks A→B→C→D as if unblocked. The plan's own execution schedule contradicts its stated precondition. See R-8. |
| S-8 | Automated Functional Coverage table (L116–122) covers every gate step. | **FAIL** | The table lists five flows covering steps 14–42 (via `J-OPERATE`) plus 15/16/18/19/20/21/41 and 33–37. Steps 1–13 (environment setup, monitor deploy, three secrets, client issue, first probe, client list, tail, bundle check, promotion key) and step 43 (first contact) have no row. See R-5. |
| S-9 | Holdouts (L130) — "Observed on run-scoped throwaway Workers, preview archive versions and a private hive world; production is read only." | **FAIL** | Steps 18, 25, 26, 33, 38 and 40 write to production (blank-origin version deploy, promotion to 100%, rollback, canary edit/restore, broken door deploy, door rollback). The sentence's "production is read only" is false as written. See R-11. |

### 1.2 Task-level ACs

| ID | Task | Requirement (title/body summary) | Status | Evidence / limits |
|---|---|---|---|---|
| DPRB-001 AC-1 | DPRB-001 | A working door opened with an active key reads healthy, with the door's own name and tool count; LAST USED advances. | **PASS** | Real deployed preview door + real MCP SDK 1.30.0 client; oracle compares `toolCount` to a raw `tools/list` count; negative control "a probe that returns ok:true without calling the door also fails". Verification service is a real service. |
| DPRB-001 AC-2 | DPRB-001 | A refused key reads as a key refusal naming the door's code; the key never appears in the verdict. | **PARTIAL** | Title asserts the right properties; the "key never appears in the verdict" check is a genuine negative control. Body not read in full within budget. |
| DPRB-001 AC-3 | DPRB-001 | Every other way an address fails to be the working door reads as its own named failure; the probe never throws. | **PARTIAL** | Title-level only. The "never throws" clause is a good oracle-strength property. |
| DPRB-001 AC-4 | DPRB-001 | The same probe reads the working door as healthy when it runs inside workerd. | **PARTIAL** | Title-level only. The workerd clause is a real-dependency claim; no evidence read. |
| DPRB-002 AC-1 | DPRB-002 | A candidate uploaded from this checkout passes all five checks on its own version address and takes no traffic. | **PASS** | Real `wrangler versions upload --env preview`, real preview D1 bindings, real `bin/holo clients issue\|revoke --env preview`, real MCP SDK client; oracle asserts the preview Worker's `(100%)` version is unchanged. |
| DPRB-002 AC-2 | DPRB-002 | A broken or drifted candidate is refused with the failing check named; a missing key is refused before any request. | **PARTIAL** | Title asserts both properties; "refused before any request" is a good negative path. Body not read in full. |
| HUPD-001 AC-1 | HUPD-001 | The share link keeps opening with the same bytes while Fulcrum is stopped, updated and started on `kamino`. | **FAIL** | The WHEN omits `HOLO_HIVE_HOME`, so the commands target the default (production) home while the GIVEN promises production is never touched. See R-1. |
| MON-001 AC-1 | MON-001 | The monitor is its own deploy unit with its own database and two cron schedules. | **PARTIAL** | AC reads `wrangler.jsonc`/`package.json` and runs a *local* D1 migration. It does not deploy, so drill step 5's real deploy-output oracle has no AC backing. See R-6 note. |
| MON-002 AC-1 | MON-002 | A test can flip a throwaway page, read a real alert POST back and tear everything down. | **PASS** | Real Workers on the operator's account; oracle asserts 3 modes (ok/wrong/down), sink round-trip, unkeyed 401 and post-teardown absence. Strong negative control. |
| MON-003 AC-1 | MON-003 | A stopped page raises one PAGES message inside five minutes; one failed probe raises none. | **PASS** | Real cron (nothing fired by hand); oracle asserts exactly 1 message, ≤300s, 2 consecutive `down` rows, 0 WRONG CONTENT; sub-case asserts a single `down` row produces 0 messages. Strong. |
| MON-003 AC-2 | MON-003 | A 200 without the marker raises one WRONG CONTENT message, not the pages message. | **PASS** | Real cron; oracle asserts exactly one named message and its absence from the other class. |
| MON-003 AC-3 | MON-003 | The first ok probe after an incident sends exactly one RECOVERED message. | **PASS** | Title asserts a single-recovery oracle; this is the failure mode most likely to spam. |
| MON-003 AC-4 | MON-003 | A refused alert POST is retried on the next minute and delivered once. | **PASS** | Title asserts retry + exactly-once; that is a real negative path (no duplicate, no silent drop). |
| MON-003 AC-5 | MON-003 | The monitor bundle names no Fulcrum host and holds no service binding. | **PASS** | Matches drill step 12's `grep -c` oracle. |
| MON-003 AC-6 | MON-003 | Each failure class has its own title. | **PASS** | Matches the drill's per-class grep oracles. |
| MON-003 AC-7 | MON-003 | A door-only failure raises one DOOR message and no page message. | **PARTIAL** | Contract carries the AC, but the only place a door-only break is exercised end to end is `J-OPERATE`, whose contract carries no AC/TC (R-3). |
| MON-004 AC-1 | MON-004 | The monitor's own cron posts the daily sign of life with real counts. | **PASS** | Real cron; oracle asserts message title, `probes 24h: <N>` with N≥3, and `expected_every_s` 180. |
| MON-004 AC-2 | MON-004 | A monitor whose cron stopped reads SILENT in the status command. | **PASS** | Oracle asserts `monitor SILENT` and exit 1 after triggers are removed — a real negative control. |
| MON-004 AC-3 | MON-004 | A monitor with no secrets says which are missing and sends nothing. | **PASS** | Matches drill steps 6 and 8; asserts named-missing secrets and exit 1. |
| MON-005 AC-1 | MON-005 | The drill's poll records a 503 when the page is down. | **PASS** | Good negative control (at least 2 `503` lines, 200s before/after, 10s±2 cadence). But this is the task's *only* AC while its MUSTs require four legs — see R-3. |
| RDR-001 AC-1 | RDR-001 | The canary shows its marker; `break` removes it and `restore` returns it on the same link. | **PARTIAL** | Title asserts the right behavior on the production reader. Body not read in full. |
| RDR-001 AC-2 | RDR-001 | `status` calls a page healthy only when it answers 200 with the marker. | **PASS** | "only when" is the right negative oracle (200 without marker must read unhealthy). |
| RDR-002 AC-1 | RDR-002 | Each sample reads the page body at the chosen interval and marks a 200 without the expected text. | **PASS** | This is exactly the capability drill step 15 assumes; the AC asserts the content check. |
| RDR-003 AC-1 | RDR-003 | A broken website candidate is judged on its own render and refused; readers never see it. | **PASS** | Oracle asserts refusal plus "readers stay on `<previous id>`" — a real no-traffic check. |
| RDR-003 AC-2 | RDR-003 | A good website candidate passes the same check and becomes the only version serving. | **PASS** | Oracle asserts `(100%) <new id>` only. |
| SHIP-001 AC-1 | SHIP-001 | A broken archive version is refused at the gate and the previous version keeps serving. | **PASS** | Oracle names `PROMOTION REFUSED`, `handshake: FAIL DOOR_HTTP HTTP 500`, `candidate door: FAIL`, deployments status unchanged, versions list holds the candidate and no deployment does. |
| SHIP-001 AC-2 | SHIP-001 | A good version moves to full traffic in 10%, 50%, 100% steps and one command reverses it. | **PASS** | Oracle asserts each step's door PASS and `PROMOTED`, then one rollback restores the previous version. |
| SHIP-001 AC-3 | SHIP-001 | A failed check after a traffic step rolls back and exits 1. | **PASS** | Oracle asserts `ROLLED BACK to <previous id>` and exit 1 — a real failure path. |
| SHIP-002 AC-1 | SHIP-002 | A migration that drops, renames or retypes anything is refused; an adding one passes. | **PASS** | Oracle asserts refusal text and exit 1 for the drop case, and pass for the adding case. Matches drill step 17. |

**Counts:** PASS 17 · PARTIAL 10 · FAIL 3 · UNKNOWN 0 · N/A 0 (task ACs), plus sprint-level 2 PASS · 4 PARTIAL · 3 FAIL.

---

## 2. Findings

### R-1 — HIGH — HUPD-001's WHEN omits `HOLO_HIVE_HOME`, so the AC's commands target the production hive while its GIVEN promises production is never touched

- **Violated requirement:** HUPD-001 AC-1 (TASK-HUPD-001.md:64–67) and the sprint's OBL-ARCH-05-1/1 preserve "Updating Fulcrum never interrupts … a share link" — plus the task's own GIVEN sentence "The production hive's home, database and unit on `kamino` are never touched" (line 54).
- **Triggering condition:** An implementer writes the test exactly as the AC's WHEN reads: `HOLO_HIVE_HOST=kamino bin/holo hive stop`, `scripts/hive-release.sh --id <run>-b`, `HOLO_HIVE_HOST=kamino bin/holo hive start`.
- **Impact:** The commands carry only `HOLO_HIVE_HOST`. Sprint 03's `holo hive` resolves the home from `HOLO_HIVE_HOME`, defaulting to the production home (`~/fulcrum`, Sprint 03 HIVE-002). So a literal implementation stops and starts the production hive during an automated integration test — the opposite of the AC's stated safety property. On a host where the production hive is running, this also interrupts any in-flight research run.
- **Location:** `TASK-HUPD-001.md:54` (GIVEN, sets `HOLO_HIVE_HOME=<private home>`) vs `:67` (WHEN, omits it).
- **Observed evidence:** The GIVEN's own sentence "The production hive's home, database and unit on `kamino` are never touched" (line 54) and the WHEN's three commands (line 67) with no `HOLO_HIVE_HOME`.
- **Validation mode:** source-traced. The claim "default is the production home" is traced to Sprint 03's HIVE-002/003 task text, not observed on the host.
- **Confidence:** HIGH — the contradiction is textual and unambiguous; only the default-home resolution is traced rather than observed.
- **Real check:** Not run. The next check is to read Sprint 03's `TASK-HIVE-008.md`/`TASK-HIVE-002.md` to confirm `HOLO_HIVE_HOME` defaults to `~/fulcrum`, and to read `packages/platform/src/cli/commands/hive.ts` (if present after Sprint 03) for the default. Why not run: Sprint 03's `hive` subcommand does not exist in this checkout (`./bin/holo hive status` → `unknown command: hive`, exit 2), so there is no implementation to read.
- **Fix:** Add `HOLO_HIVE_HOME=<private home>` to all three commands in `TASK-HUPD-001.md:67`, matching line 54's GIVEN. Add an assertion that the production unit's `MainPID` is unchanged across the run.

### R-2 — HIGH — the drill hardcodes host `kamino`, but Sprint 03's task files on disk still describe `inference1`; the plan acknowledges this only in a footnote

- **Violated requirement:** Sprint 06's declared dependency on Sprint 03 (SPRINT.md:112) and every drill step that names the host (SPRINT.md:33, 60, 61, 62).
- **Triggering condition:** Sprint 03 lands with its task files' current host name (`inference1`) instead of the rewritten `kamino`.
- **Impact:** Every `HOLO_HIVE_HOST=kamino` command in steps 1, 28, 29 and 30 fails against a host that does not exist, so the drill cannot start. The drill's `hs()` helper in step 1 also hardcodes `kamino`.
- **Location:** `SPRINT.md:33` (`export HOLO_HIVE_HOST=kamino …`), `:60–:62`; acknowledged in `TASK-HUPD-001.md:173` ("Sprint 03's task files on disk still describe `inference1`. If the re-written files rename them, use their form.").
- **Observed evidence:** `grep -l "inference1" TASK-*.md` in Sprint 03's folder returns `TASK-HIVE-001.md`, `TASK-HIVE-002.md`, `TASK-HIVE-004.md`. Sprint 03's own `SPRINT.md` uses `HOLO_HIVE_HOST=kamino` (grep: `HOLO_HIVE_HOST=kamino`, `HOLO_HIVE_HOST=local`). The two disagree.
- **Validation mode:** source-traced (file grep).
- **Confidence:** HIGH — the mismatch is present in the files; whether Sprint 03's re-write resolves it is not knowable from this artifact.
- **Real check:** `grep -c "inference1" .spec/prds/archive-fulcrum-split/tasks/sprint-03-fulcrum-runs-on-its-own/TASK-*.md` — run, exit 0, returns the three files. The next check is to read Sprint 03's `SPRINT.md` "Blocks" section and its task-file rewrites to see whether the re-write is authoritative.
- **Fix:** Replace the hardcoded `kamino` in steps 1, 28–30 with a single `HIVE_HOST` variable exported once in step 1 and asserted there; have HUPD-001's NAMES footnote state which source wins.

### R-3 — HIGH — MON-005's contract promises a four-leg journey but carries one AC (the poll negative control); the journey's legs and sink counts have no AC/TC

- **Violated requirement:** MON-005's title and CRITICAL CONSTRAINTS (TASK-MON-005.md:1, 24–28) and the integration obligation `IO-J-OPERATE`'s completion rule (line 332); plus the sprint's S-1 gate claim that the drill proves refusal, hive stop/start, wrong content and door break.
- **Triggering condition:** A TDD implementer follows the task's ACCEPTANCE CRITERIA section (lines 50–73) and TEST CRITERIA table (lines 75–81).
- **Impact:** The contract lists only `AC-1` (the poll's 503 negative control) with `TC-1..TC-3` (all poll-count assertions). Nothing in the requirement contract requires the refused promotion (`PROMOTION REFUSED`), the hive stop/start leg, the wrong-content leg, the door-break leg, or the exact sink counts (`1 WRONG CONTENT`, `1 DOOR`, `2 RECOVERED`, `0 PAGES`) — those live only in the MUST bullets and in `IO-J-OPERATE`'s prose `expected`. A contract-compliant implementation can pass every AC/TC while the journey's legs are absent or unasserted. That is a stubs-by-plan risk on the sprint's central proof.
- **Location:** `TASK-MON-005.md:26–28` (MUST legs and sink counts) vs `:52–81` (AC-1 + TC-1..3 only) vs `:332` (`expected` names the sink counts) vs `SPRINT.md:46` (step 14's expected log lists `promotion: refused`, `hive: stopped then started`, `WRONG CONTENT`, `DOOR`).
- **Observed evidence:** The AC/TC section read in full (lines 50–81): one `### AC-`, three `TC-` rows, all poll-only. The MUST bullets at 26–28 name legs 1–4 and the sink counts. The contract JSON's `requirements` array contains exactly one `acceptance_criterion` and three `test_criterion` entries.
- **Validation mode:** source-traced (file read).
- **Confidence:** HIGH — structural gap, read directly.
- **Real check:** Not run. Next check: `grep -c "### AC-" TASK-MON-005.md` → 1, and read the contract JSON's `requirements` array → 4 entries (1 AC + 3 TCs). Why not run: already read the file in full; the count is unambiguous.
- **Fix:** Add `AC-2 — J-OPERATE: a refused promotion, a hive stop/release/start, a wrong-content page and a door-only break hold the poll at zero failures and raise exactly one correctly named message per break`, with TCs for each leg and the sink counts. Move the `expected` prose into the contract so the obligation's completion rule is enforceable.

### R-4 — MEDIUM — the Goal claims the poll proves the archive upload's safety; Step 21 says it does not

- **Violated requirement:** S-1's "proven by one drill: a 10-second poll of a live share link shows zero failed opens across a deliberately broken archive upload".
- **Triggering condition:** A reader takes the Goal as the drill's proof statement.
- **Impact:** Step 21's own text — "Today the share pages are served from the device, so this line is context for the refused upload, not its proof; the proof is the two steps above" — denies the Goal's attribution. The PRD's system-components row confirms today's origin is the tunnel to the device, so the poll cannot observe the archive Worker at all. The Goal therefore overstates what the drill proves, and the sprint's headline promise rests on a proof the plan itself disclaims.
- **Location:** `SPRINT.md:21` vs `:53`.
- **Observed evidence:** Both passages, plus `.spec/prds/archive-fulcrum-split/11-technical-requirements/02-system-components.md:16` (public reader's origin is the tunnel today; the service-binding swap is future state).
- **Validation mode:** source-traced.
- **Confidence:** HIGH.
- **Real check:** Read both passages and the PRD row; no runtime observation needed. Next check: none.
- **Fix:** Reword the Goal to say the poll proves reader continuity through the hive update and the website promotions, and attribute the archive gate's proof to steps 18–20 (the candidate-door checks and the deployments-status diff).

### R-5 — MEDIUM — the Automated Functional Coverage table omits gate steps 1–13 and 43

- **Violated requirement:** S-8; the sprint's own "Automated Functional Coverage" section claims to map flows to gate steps.
- **Triggering condition:** A reviewer checks that every gate step has an automated backing.
- **Impact:** Fourteen of forty-three steps (1–13: environment setup, monitor deploy, three secret writes, client issue, first probe, client list, tail, bundle check, promotion key; and 43: first contact) have no coverage row. The table's completeness claim is therefore false, and the setup steps that prove the monitor's deploy and secret wiring — the exact failure modes MON-001/MON-004 exist to catch — are unautomated in the mapping.
- **Location:** `SPRINT.md:116–122`.
- **Observed evidence:** The table's five rows list only steps 14–42 (and subsets of 15–21, 33–37, 41). No row names 1–13 or 43.
- **Validation mode:** source-traced.
- **Confidence:** HIGH.
- **Real check:** Not run; the table text is the evidence. Next check: count distinct step numbers in the table vs 1–43.
- **Fix:** Add coverage rows for the setup steps (or mark them dark with a reason), and mark step 43 as manual-only with a one-line justification.

### R-6 — MEDIUM — the coverage table claims HUPD-001/AC-1 covers drill steps 28–32, but its AC targets a private hive, not the production hive the drill stops

- **Violated requirement:** S-8 (coverage accuracy) and S-1's production-hive leg.
- **Triggering condition:** A reviewer relies on the coverage row to believe the production hive stop/start is automated.
- **Impact:** `SPRINT.md:119` lists "15, 28, 29, 30, 31, 32, 41" for HUPD-001/AC-1. HUPD-001's AC-1 GIVEN/WHEN (TASK-HUPD-001.md:54, 67) runs against "that private home". Drill steps 28–30 carry no `HOLO_HIVE_HOME`, so they target the production home. The automated test and the drill therefore exercise different hives, and the drill's production legs are human-only — a fact the coverage table obscures. (Step 5's real deploy-output oracle has the same issue: MON-001's AC reads config, it does not deploy.)
- **Location:** `SPRINT.md:119` vs `TASK-HUPD-001.md:54,67`; `SPRINT.md:37` (step 5) vs `TASK-MON-001.md:66`.
- **Observed evidence:** The coverage row's step list and the AC's own "private home" wording.
- **Validation mode:** source-traced.
- **Confidence:** HIGH.
- **Real check:** Not run; both texts read. Next check: confirm Sprint 03's `holo hive` default-home resolution (same as R-1).
- **Fix:** Correct the row to the steps HUPD-001/AC-1 actually covers (15, 31, 32, 41) and add a note that steps 28–30 are human-only production legs; either add a MON-001 AC that deploys and asserts the schedule output, or remove step 5's deploy-output assertion.

### R-7 — MEDIUM — Step 9's heartbeat assertion fails if the drill starts after 15:00 UTC, and the drill's start time is unconstrained

- **Violated requirement:** S-1's drill reachability.
- **Triggering condition:** The drill begins at or after 15:00 UTC (owner question 2 asks "If yes, when?" and is unanswered).
- **Impact:** Step 9 asserts `heartbeat none yet (first at 15:00 UTC)`. Once 15:00 UTC has passed, MON-004's daily cron fires and the assertion fails, so the drill cannot reach step 10 in a single sitting. The plan's own first-contact step (43) assumes "after 15:00 UTC", so the two steps pull in opposite directions.
- **Location:** `SPRINT.md:41` vs `:75`.
- **Observed evidence:** Step 9's literal expected line and step 43's "after 15:00 UTC" instruction; no start-time constraint anywhere in steps 1–9.
- **Validation mode:** source-traced.
- **Confidence:** HIGH.
- **Real check:** Not run. Next check: confirm MON-004's cron is `0 15 * * *` (MON-001 AC-1 asserts it) — read and confirmed in the AC text.
- **Fix:** Constrain the drill to start before 14:00 UTC (so the ~60-minute drill finishes before 15:00), or change step 9's oracle to accept either `heartbeat none yet` or a heartbeat line, and keep the heartbeat proof in step 43.

### R-8 — MEDIUM — the wave plan schedules tasks whose owner questions are unanswered

- **Violated requirement:** S-7's "Owner questions (answer before START)".
- **Triggering condition:** Execution starts from the wave plan as written.
- **Impact:** Eight of thirteen tasks name an open question in their NOTES or dependencies (MON-003/004/005, SHIP-001, RDR-001/003, HUPD-001, DPRB-002). The wave plan (A→B→C→D) runs them without a blocked marker, so an orchestrator can dispatch a task whose alert receiver, production-drill permission or canary-document permission is unknown — and the drill's core steps depend on those answers.
- **Location:** `SPRINT.md:17`, `:26`, `:96`; TASK-MON-005.md:190; TASK-MON-003.md / TASK-MON-004.md NOTES.
- **Observed evidence:** The "Plan approval" paragraph says the questions "stay open"; the "Waves" line schedules all 13 tasks; MON-005's NOTES say "WAITS ON (open owner questions): question 2 … question 1".
- **Validation mode:** source-traced.
- **Confidence:** HIGH.
- **Real check:** Not run. Next check: read each task's NOTES to count blocked tasks — MON-005 alone confirms at least one.
- **Fix:** Mark blocked tasks in the wave plan and defer them until the owner answers; or state which tasks can land without the answers (e.g. SHIP-002, MON-001, RDR-002, DPRB-001).

### R-9 — MEDIUM — Step 15's poll parameters (`POLL_INTERVAL_SECONDS`, `POLL_EXPECT`) do not exist in the poller the "Before" describes as existing

- **Violated requirement:** S-1's "10-second poll" and "a sample that answers 200 without its expected text would end `content-mismatch`".
- **Triggering condition:** An operator runs step 15 against today's `packages/web/scripts/poll-circulating-token.sh`.
- **Impact:** The script hardcodes `sleep 1` and records only the HTTP status. It does not read `POLL_INTERVAL_SECONDS`, does not read `POLL_EXPECT`, and cannot emit `content-mismatch`. So the drill's "every 10 seconds" claim and its "content-mismatch" claim are false for the script as it exists; they only become true after RDR-002 lands. The "Before" section (L23) does not disclose the current 1-second interval or the missing content check.
- **Location:** `SPRINT.md:47` vs `packages/web/scripts/poll-circulating-token.sh:1–35`.
- **Observed evidence:** The script's header says "Samples the LIVE custom hostname once per second"; the loop uses `sleep 1`; the only recorded value is `%{http_code}`; the parameters passed by step 15 are absent.
- **Validation mode:** reproduced (read the real script).
- **Confidence:** HIGH.
- **Real check:** `head -35 packages/web/scripts/poll-circulating-token.sh` — run, exit 0. Next check: read RDR-002's contract to confirm it adds interval + expected-text support (title says "at a chosen interval" and "fails a sample that answers 200 without the expected text" — so planned).
- **Fix:** State in step 15 that RDR-002 supplies `POLL_INTERVAL_SECONDS`/`POLL_EXPECT`, or make the step's wording conditional on RDR-002 having landed; update the "Before" section to describe the script's current 1-second/status-only behavior.

### R-10 — LOW — Step 33 needs `HOLO_KEY_MCP` and `CANARY_DOCUMENT_ID`, but no earlier step exports them

- **Violated requirement:** S-1's reachability for the wrong-content leg.
- **Triggering condition:** An operator follows steps 1–32 verbatim, then runs step 33.
- **Impact:** Step 1 exports only `HOLO_HIVE_HOST` and `READER_TOKEN`; step 3 exports `CANARY_TOKEN`. Step 33's parenthetical says "with `HOLO_KEY_MCP` and `CANARY_DOCUMENT_ID` exported", but no step says where those come from. An operator hits unset variables and cannot complete the wrong-content leg.
- **Location:** `SPRINT.md:33` (step 1 exports), `:35` (step 3), `:65` (step 33).
- **Observed evidence:** The three steps' export lines; no step names `HOLO_KEY_MCP` or `CANARY_DOCUMENT_ID` as an export before step 33.
- **Validation mode:** source-traced.
- **Confidence:** HIGH.
- **Real check:** Not run. Next check: `grep -n "HOLO_KEY_MCP\|CANARY_DOCUMENT_ID" SPRINT.md` to confirm they appear only in step 33 — read; they do.
- **Fix:** Add both exports to step 1 or step 33 with a one-line "where to get it" note (RDR-001's handoff records `CANARY_TOKEN`; `HOLO_KEY_MCP` comes from the operator's password manager per AGENTS.md's secret index).

### R-11 — LOW — the Holdouts section's "production is read only" contradicts the drill's production writes

- **Violated requirement:** S-9.
- **Triggering condition:** A reviewer treats the Holdouts boundary as the drill's boundary.
- **Impact:** Steps 18 (blank-origin version upload), 25 (promote to 100%), 26 (rollback), 33/36 (canary edit/restore), 38 (broken door deploy) and 40 (door rollback) all write to production. The sentence "production is read only" (L130) is false as written, and a reviewer relying on it would under-estimate the drill's production exposure.
- **Location:** `SPRINT.md:130` vs `:50, :57, :58, :65, :68, :70, :72`.
- **Observed evidence:** The Holdouts sentence and the named steps.
- **Validation mode:** source-traced.
- **Confidence:** HIGH.
- **Real check:** Not run. Next check: none needed; the text is explicit.
- **Fix:** Replace "production is read only" with "production is written only inside the drill's declared window (owner question 2)".

### R-12 — LOW — "Before" says the workflow directory holds "nothing that deploys or watches", but `archive-door.yml` contains a `wrangler deploy`/`wrangler versions` step

- **Violated requirement:** S-1's "Before" accuracy.
- **Triggering condition:** A reviewer relies on the "Before" to conclude there is no existing deploy lane.
- **Impact:** `grep -l "wrangler deploy\|wrangler versions" .github/workflows/*.yml` returns `.github/workflows/archive-door.yml`. The claim's "(per-PR only)" qualifier may save it if the trigger is PR-only — but the literal "nothing that deploys" is false. If the workflow also runs on main, Sprint 06's "nothing deploys or watches" premise for the archive door is wrong.
- **Location:** `SPRINT.md:23`.
- **Observed evidence:** The grep result; the workflow's trigger was not read within budget.
- **Validation mode:** unresolved.
- **Confidence:** MEDIUM — the grep is certain; the trigger is not read.
- **Real check:** `grep -A6 "^on:" .github/workflows/archive-door.yml` — not run (budget). This is the specific next check.
- **Fix:** Either correct the "Before" sentence to "archive-door.yml runs per-PR only and does not deploy to production", or state the workflow's trigger.

---

## 3. Human Testing Gate review — what the person does and sees, step by step

Reading each step on its own:

| Step | What the person does | What they see | Flag |
|---|---|---|---|
| 1 | `cd ~/Projects/holocron`, export host + reader token, define `hs()` and `dep()` | `kamino idle pid=<N> ready ['convergent','divergent','embed']` | Setup is invented for this sprint; `kamino` is hardcoded (R-2). `hs()` targets the default home — if the production hive is the only running one, fine; if not, this fails. |
| 2 | Export `ALERT_POLL_URL` from the owner-named channel; define `alerts()` | `0` | Depends on owner question 1 (unanswered) — the operator cannot run this step at all without the receiver. |
| 3 | Run `canary-page.mjs status` with `CANARY_TOKEN` | `canary … 200, marker present`, exit 0 | Requires RDR-001's script and the token from its handoff. Reachable after integration. |
| 4 | Open the canary URL in a private window, screenshot | Heading `Holocron health canary`, paragraph `holocron-canary-serving` | Reachable. |
| 5 | `pnpm -C packages/monitor run deploy` | `schedule: * * * * *`, `schedule: 0 15 * * *`, a line naming `holocron-monitor` | Oracle is plausible (wrangler prints `schedule: <cron>`), but MON-001's AC only reads config — no AC asserts the deploy output (R-6 note). |
| 6 | `sleep 90; pnpm -C packages/monitor run status; echo "exit=$?"` | `monitor UNCONFIGURED (missing: ALERT_WEBHOOK_URL, CANARY_URL, DOOR_PROBE_KEY)`, `exit=1` | Reachable; MON-004 AC-3 covers it. |
| 7 | Issue `monitor` client, pipe into `wrangler secret put DOOR_PROBE_KEY` | `Success! Uploaded secret DOOR_PROBE_KEY`, no `holo_` on screen | The pipe hides the secret; reachable. Default target is production (`resolveTarget` returns `{kind:'production'}` when neither flag is passed) — correct for this drill. |
| 8 | Set `CANARY_URL` and `ALERT_WEBHOOK_URL`; list secrets | `['ALERT_WEBHOOK_URL','CANARY_URL','DOOR_PROBE_KEY']` | Reachable; depends on owner question 1 for the webhook address. |
| 9 | `sleep 150; pnpm -C packages/monitor run status` | `pages ok`, `door ok`, `last probe <N>s ago` (N≤120), `heartbeat none yet (first at 15:00 UTC)`, `exit=0` | **Time-dependent** (R-7). Fails after 15:00 UTC. |
| 10 | `bin/holo clients list \| grep '^monitor '`, sleep 120, repeat | Two rows, MAY `read`, LAST USED advancing ≥1 minute, no REVOKED | Reachable; columns confirmed in `clients.ts` (`NAME MAY LAST USED KEY REVOKED`, `read` for `archive:read`). |
| 11 | `timeout 100 … wrangler tail --format json \| grep -m1 -o '"cron":"[^"]*"'` | `"cron":"* * * * *"` | Reachable; wrangler's tail JSON carries `cron` for scheduled events (`isScheduledEvent` checks `"cron" in event`). |
| 12 | Deploy dry-run to `/tmp/s6-mon`, grep for host names | `0` | Reachable. |
| 13 | Issue `promotion` client, append to `.env`, grep count | `1`, no secret on screen | Reachable; default target production. |
| 14 | Run the J-OPERATE rehearsal | About 25 minutes, `1 passed`, log shows `poll: 0 failed of <N>`, `promotion: refused`, `hive: stopped then started`, one WRONG CONTENT and one DOOR within 300s | **The journey's legs are not in MON-005's contract** (R-3). The log labels are also undefined. |
| 15 | Start the 10s poll in background; tail the log | Two lines, each `<UTC time> 200` | **Parameters don't exist in today's script** (R-9). |
| 16 | `dep \| tee …; PREV=$(awk …)` | Two lines + `PREV=<id>` | Reachable; `dep()` defined in step 1. |
| 17 | Run the forward-only check on real and tampered migrations | `forward-only ok: <N> migrations`, exit 0; then `FORWARD-ONLY REFUSED 0099_drop_title.sql: DROP COLUMN`, exit 1 | Reachable; SHIP-002 AC-1 covers it. |
| 18 | `pnpm -C packages/archive run promote -- --var 'PUBLIC_DOCS_ORIGIN: '` | Candidate id + Version Preview URL, then `default deny: FAIL …`, `handshake: FAIL DOOR_HTTP HTTP 500`, `candidate door: FAIL`, `PROMOTION REFUSED: <candidate id> was not deployed`, exit 1 | Reachable after SHIP-001/DPRB-002 add `promote`. Writes to production — contradicts the Holdouts "read only" sentence (R-11). |
| 19 | `dep \| diff - … && echo same` | `same` | Reachable. |
| 20 | `check:candidate-door` against the production door with the promotion key | Four lines: `default deny: ok 401 KEY_UNKNOWN`, `handshake: ok holocron-archive`, `stateless: ok no mcp-session-id`, `admission: ok KEY_SCOPE_MISSING archive:write` | Reachable after DPRB-002 adds the script. Reads production. |
| 21 | `grep -cv ' 200$' …/drill-poll.log` | `0` | The step's own caveat denies the Goal's attribution (R-4). |
| 22 | `node packages/web/scripts/promote-web-version.mjs --var ORIGIN_BASE_URL:https://origin-docs.invalid` | Upload succeeds, then `refused <candidate id>: canary answered 502, expected 200 with holocron-canary-serving; readers stay on <previous id>`, exit 1 | Reachable after RDR-003 creates the script. |
| 23 | `pnpm -C packages/web exec wrangler deployments status` | Exactly one `(100%) <previous id>`; refused id absent | Reachable. |
| 24 | `node packages/web/scripts/promote-web-version.mjs` | `promoted <new id>: canary answered 200 …`, rollback hint, exit 0; status lists only `(100%) <new id>` | Reachable. |
| 25 | `pnpm -C packages/archive run promote` | `candidate door: PASS`, `10%/50%/100%: candidate door: PASS`, `PROMOTED <new id>`, exit 0 | Reachable; writes to production (R-11). |
| 26 | `wrangler rollback "$PREV" --message …`; count | `1` | Reachable; writes to production. |
| 27 | `pnpm -C packages/monitor run status -- --since 30m` | `probes since 30m: <N> (failed 0)` with N≥25, `pages ok`, `door ok`, exit 0 | Reachable; MON-004's `--since` supports it. |
| 28 | `dep > …; HOLO_HIVE_HOST=kamino ./bin/holo hive stop && hs` | `stopped hive on kamino; the unit is disabled until holo hive start`, then `kamino stopped pid=None ready [...]` | Stops the **production** hive; strings match Sprint 03's HIVE-008 contract. |
| 29 | `HOLO_HIVE_HOST=kamino bash scripts/hive-release.sh --id "$(git rev-parse --short HEAD)-s06"` | `released <short sha>-s06 to kamino` | Reachable after Sprint 03. |
| 30 | `HOLO_HIVE_HOST=kamino ./bin/holo hive start && hs` | `started hive on kamino (pid <N>, version <short sha>-s06)`, then `kamino idle …` | Reachable. |
| 31 | `dep \| diff - … && echo same` | `same` | Reachable. |
| 32 | `grep -cv ' 200$' …` | `0` | Reachable; same caveat as 21. |
| 33 | `T_WC=$(date +%s); node … canary-page.mjs break` (with `HOLO_KEY_MCP`, `CANARY_DOCUMENT_ID`) | `canary edited: marker removed`, then within 120s `… 200, marker holocron-canary-serving absent`, exit 0 | **Missing exports** (R-10); writes to production. |
| 34 | Reload the private window, screenshot | Heading stays; paragraph reads `Canary drill in progress: the health marker is removed on purpose.`; marker absent | Reachable. |
| 35 | `sleep 330; alerts $T_WC \| awk …; alerts $T_WC \| grep -c 'holocron: PAGES'` | `1 1`, then `0` | Reachable; depends on owner question 1 (receiver) and question 6 (pages-down on production — this step expects no PAGES message, so question 6's "prove pages-down on production" is not satisfied here; that proof is step 37's throwaway target). |
| 36 | `canary-page.mjs restore; sleep 210; alerts $T_WC \| grep -c 'holocron: RECOVERED'` | `canary edited: marker restored`, `… marker present`, then `1` | Reachable. |
| 37 | Run `page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages` | About 6 minutes, `1 passed`; log shows `target page stopped (503)`, one `holocron: PAGES` within 300s, `single failed probe: 0 messages` | Reachable; MON-003 AC-1 covers it on real Workers. |
| 38 | `T_DR=$(date +%s); BROKEN=$(wrangler versions upload --var 'PUBLIC_DOCS_ORIGIN: ' …); wrangler versions deploy "$BROKEN@100" -y; check:candidate-door …; canary-page.mjs status` | `handshake: FAIL DOOR_HTTP HTTP 500`, `candidate door: FAIL`, then canary 200 with marker | Reachable; writes to production. Note: `wrangler versions deploy "$BROKEN@100"` deploys the broken version to 100% — this is a hand-deploy past the promotion gate, as the text says. |
| 39 | `sleep 330; alerts $T_DR \| awk …; alerts $T_DR \| grep -c -E 'holocron: (PAGES\|WRONG CONTENT)'` | `1 1`, then `0` | Reachable; depends on owner question 1. |
| 40 | `wrangler rollback "$PREV" …; sleep 150; alerts $T_DR \| grep -c 'holocron: RECOVERED'; pnpm -C packages/monitor run status \| grep '^door'` | `1`, then `door ok` | Reachable. |
| 41 | `pkill -f poll-circulating-token.sh; grep -cv ' 200$' …; grep -c . …` | `0`, then a count ≥150 | Reachable **only if** the poller runs 10s intervals; at 1s the count would be ~3600 and the "at least 150" is satisfied — but the "every 10 seconds" claim in step 15/41 is false until RDR-002 lands (R-9). |
| 42 | `alerts 3h \| awk … \| grep '^ holocron: ' \| sort \| uniq -c` | `1 holocron: DOOR`, `2 holocron: RECOVERED`, `1 holocron: WRONG CONTENT` | Reachable; arithmetic matches the drill's breaks (WRONG CONTENT at 33, RECOVERED at 36, DOOR at 38, RECOVERED at 40). |
| 43 | First contact — next day after 15:00 UTC, `pnpm -C packages/monitor run status`, open the alert app | `monitor alive`, `pages ok`, `door ok`, `last probe <N>s ago` N≤120, `heartbeat <UTC time> (<H> h ago)` H<26; phone shows `holocron-monitor alive` from today | Reachable. This is genuine first contact: the operator's own Mac, real home folder, real Cloudflare login, no seeding. **But** the step's own instruction "run no `canary-page`, `promote`, `deploy` or `hive` command" conflicts with step 1's `hs()` definition being in the same shell — an operator who leaves the shell open still has `hs()` defined; running `pnpm -C packages/monitor run status` is fine. No real conflict. |

**Gate summary:** The gate ends in first contact on the person's real machine, starting the product as they will (step 43), using the use case's words ("Each product updates on its own with the previous version kept serving…"). It does not rely on seeded isolated tests alone. The blocking problems are: the unanswered alert receiver (step 2 and 8 cannot run), the production-vs-private hive ambiguity in the automated ACs (R-1), the heartbeat time dependency (R-7), the poller's absent parameters (R-9), and the missing exports at step 33 (R-10).

---

## 4. Over-engineering lens

The five conditions (high technical complexity, low risk tolerance, cross-cutting concerns, long-lived artifact, ambiguous ownership) hold partially: the sprint is genuinely cross-cutting (monitor, archive, web, platform, Heroku-hosted hive) and low-risk-tolerance (production drill). But no scoped over-engineering finding survives: the monitor, promotion gate, canary page and rehearsal each map to a named UC-ARCH-05 obligation or capability-chain item (CAP-DEPL-01), and the drill's five production operations are each bounded by an owner question. **No over-engineering finding. Nothing to shrink.**

---

## 5. Coverage, commands run, missing observations, uncertainty

### 5.1 Coverage

- `SPRINT.md`: read in full (171 lines).
- `human-flows.json`: read in full.
- 13 `TASK-*.md`: read in full for MON-005; titles + planned-file paths for the rest; full AC bodies for DPRB-001, DPRB-002, HUPD-001, MON-001, MON-002, MON-003, MON-004, RDR-001, RDR-002, RDR-003, SHIP-001, SHIP-002 (bodies read selectively via grep/awk).
- 13 `TASK-*.contract.json`: schema inspected; `planner_json.requirements` counted.
- Real codebase paths/commands checked: `packages/monitor` (absent), `packages/archive/package.json` scripts, `packages/web/package.json` scripts, `packages/web/scripts/poll-circulating-token.sh`, `packages/platform/src/cli/holo.ts` (`clients`, no `hive`), `packages/platform/src/cli/commands/clients.ts` (`resolveTarget`, columns, `secret:` output, `--env`), `bin/holo` routing, `@modelcontextprotocol/sdk` 1.30.0, `wrangler versions upload --var`, `wrangler rollback`, `wrangler deployments list --json`, `wrangler tail` `cron` field, `.github/workflows/*`, Sprint 03's host naming.

### 5.2 Commands actually run (with exits)

| Command | Exit | Note |
|---|---|---|
| `ls -la <sprint dir>` | 0 | 27 files (13 md + 13 contract + human-flows + SPRINT). |
| `python3` contract-schema extraction | 0 | Keys: `task_id`, `provenance`, `planner_json`. |
| `grep "stopped hive on kamino…" sprint-03/*.md` | 0 | Sprint 03's HIVE-008 strings match. |
| `grep "clients\|hive\|command(" packages/platform/src/cli/holo.ts` | 0 | `clients` present; no `hive`. |
| `grep "secret:\|LAST USED\|MAY\|REVOKED" packages/platform/src/cli/` | 0 | `clients.ts:355` prints `secret: ${secret}`; columns confirmed. |
| `grep "cron" node_modules/wrangler/wrangler-dist/cli.js` | 0 | `isScheduledEvent` checks `"cron" in event`. |
| `sed -n '419690,419760p' wrangler cli.js` | 0 | Confirms `cron` field in tail events. |
| `ls -la bin/holo; head -40; grep hive` | 0 | `bin/holo` routes to `packages/platform/src/cli/holo.ts`; no `hive` subcommand. |
| `node -p require(...sdk...version)` | 0 | 1.30.0. |
| `npx wrangler versions upload --help` | 0 | `--var` supported. |
| `npx wrangler rollback --help` | 0 | version-id argument supported. |
| `grep "inference1" sprint-03 TASK-*.md` | 0 | `TASK-HIVE-001/002/004.md` contain `inference1`. |
| `grep "served from the device\|public reader\|holocron-web" PRD 02-system-components.md` | 0 | Row 16 confirms `holocron-web` owns the public URL space; today's origin is the tunnel. |
| `python3 -c "json.load(packages/archive/package.json)"` | 0 | Scripts: `dev`, `deploy`, `test:door`, `check:deploy-migrations` — no `promote`. |
| `ls .github/workflows/` | 0 | `archive-door.yml`, `ci-e2e.yml`, `ci-fast.yml`, `ci-integration.yml`, `e2e-web.yml`, `verify-no-convex-*.yml`. |
| `./bin/holo hive status` | 2 | `unknown command: hive`. |
| `head -35 packages/web/scripts/poll-circulating-token.sh` | 0 | `sleep 1`; status-only; no `POLL_EXPECT`. |
| `grep -l "wrangler deploy\|wrangler versions" .github/workflows/*.yml` | 0 | `archive-door.yml`. |
| AC-title greps for all 13 tasks | 0 | Titles captured. |

### 5.3 Missing observations

- No production URL was fetched. The "Before" claims about `https://docs.holocrnlib.com/d/mcp-fbdeabce…` (200) and `https://holocron-archive.justin-d51.workers.dev/mcp` (401) were **not re-verified**; they are artifact claims.
- `archive-door.yml`'s trigger was not read (budget), so R-12's "per-PR only" qualifier is unverified.
- Sprint 03's `holo hive` default-home resolution was traced from task text, not read from an implementation (none exists in this checkout).
- The `human-flows.json` contents were read but its flow-to-AC mapping was not cross-checked line by line against the coverage table.

### 5.4 Remaining uncertainty

- Whether the drill's step 2/8 alert receiver is available (owner question 1 unanswered) — this blocks steps 2, 8, 35, 39 and 42 outright.
- Whether Sprint 03 lands with `kamino` or `inference1` (R-2).
- Whether `archive-door.yml` runs on main as well as PRs (R-12).
- Whether MON-005's journey legs will be implemented as MUSTs even though the contract does not require them (R-3) — the implementer may follow the MUST bullets, in which case the risk is "unasserted" rather than "absent"; either way the contract cannot enforce the journey.

---

## 6. Summary

| Severity | Count | IDs |
|---|---|---|
| CRITICAL | 0 | — |
| HIGH | 3 | R-1, R-2, R-3 |
| MEDIUM | 6 | R-4, R-5, R-6, R-7, R-8, R-9 |
| LOW | 3 | R-10, R-11, R-12 |

**Top 5:**

1. **R-3 (HIGH)** — MON-005's contract has one AC (poll 503) but its MUSTs require four legs and exact sink counts; no AC/TC enforces them. *Fix:* add `AC-2` for the J-OPERATE journey with TCs for each leg and the sink counts.
2. **R-1 (HIGH)** — HUPD-001's WHEN omits `HOLO_HIVE_HOME`, so its commands target the production hive while its GIVEN promises production is never touched. *Fix:* add `HOLO_HIVE_HOME=<private home>` to all three commands in `TASK-HUPD-001.md:67`.
3. **R-2 (HIGH)** — the drill hardcodes host `kamino`, but Sprint 03's task files on disk still say `inference1`; the plan acknowledges this only in a footnote. *Fix:* drive the drill from a single `HIVE_HOST` variable and state which Sprint 03 source wins.
4. **R-7 (MEDIUM)** — Step 9's `heartbeat none yet (first at 15:00 UTC)` fails if the drill starts after 15:00 UTC, and the start time is unconstrained. *Fix:* constrain the drill to start before 14:00 UTC or accept either heartbeat state.
5. **R-9 (MEDIUM)** — Step 15's `POLL_INTERVAL_SECONDS` and `POLL_EXPECT` do not exist in today's poller (hardcoded `sleep 1`, status-only); the "Before" misdescribes it. *Fix:* state that RDR-002 supplies those parameters, and update the "Before".

**Zero-finding areas:** MON-001's config-vs-deploy gap and SHIP-002's script path are real but benign; MON-003's seven ACs, MON-002's round-trip AC and SHIP-001's three ACs are genuinely strong oracles with real-service verification and named negative controls. No over-engineering finding.
