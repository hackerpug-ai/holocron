---
sequence: 3
timeline: Phase 3
prd: ../..
planned_from_roadmap_sha: 8f3c1bd7a3d7f4ec0d07b4b1fa27af32bf49787b82c10f956e8d4e2becce63ee
planned_from_source_sha: fcf04b1901d329b83f1e4340e4d9e12939b7e72e
source_kind: git-head
planned_at: 2026-11-05T04:10:23Z
integration_schedule:
  version: "1"
---

# Sprint 3: Fulcrum runs on its own

**Proposed by:** `mastra-planner` · `mcp-planner` (re-planned 2026-11-04 after the owner's answers; see `.git/kb-run-prd/archive-fulcrum-split/sprint-03-fulcrum-runs-on-its-own/owner-answers.md`)

**Approval:** "Commit this sprint?" and "Write task files?" were approved on the owner's behalf on 2026-11-04 under the owner's delegation of this sprint's plan questions ("just do your job", 2026-11-04, session t5q; recorded in `.git/kb-run-prd/archive-fulcrum-split/sprint-03-fulcrum-runs-on-its-own/owner-answers.md`).

## Human Testing Gate

**Gate:** With `HOLO_HIVE_HOST=kamino` and the archive door address dead at `http://127.0.0.1:9/mcp`, one Fulcrum research run finishing on the hive host's survivor-only database shows in `holo hive deliveries --json` on the operator's machine as `"waiting": 1` with reason `ARCHIVE_UNREACHABLE`, `"host": "kamino"` and a `served_by` list naming only `inference1` or `inference2`, and that same waiting delivery, under the same `deliveryId`, survives a `holo hive stop`, a release and a `holo hive start` while the hive process holds no listening socket and the host's own router keeps answering its three roles.
**Entrypoint:** operator CLI `holo` on the operator's machine: `holo hive start`, `holo hive stop`, `holo hive status --json`, `holo hive deliveries --json`, `holo hive run` (PRD product surface 4). Every command reads `HOLO_HIVE_HOST` and acts on that one named machine through Herdr — `hc exec --on <host>`, `hc file read|write|edit --on <host>` — never on a machine named in source. `HOLO_HIVE_HOST=local` acts in-process, for the host itself and for test lanes. Unset, every verb answers `host_not_set` and contacts nothing.
**Shape:** product
**Before:** Observed 2026-11-04 at holocron `8d5ae5f56` and on `kamino` over Herdr. On the operator's Mac, `holo hive status --json` — with `HOLO_HIVE_HOST` set or unset — prints `unknown command: hive` plus the usage listing and exits 2; no file under `packages/`, `scripts/` or `bin/` reads `HOLO_HIVE_HOST`, `packages/platform/src/hive/` does not exist, and there is no `scripts/hive-*.sh`. The hive host `kamino` is Linux x86_64 (user `dev`, 190 GB free) with Docker 29.9.2 and bun 1.4.2, and holds no pnpm, no litellm, no `~/.fleet/config.json`, no `~/.config/fleet/router.env`, no `~/fulcrum`, no `fulcrum-hive*` container and no fulcrum unit under `~/.config/systemd/user`; nothing listens on 4111, 4545, 4546 or 5433; `launchd`/`launchctl` do not exist on it. No hive, no survivor copy, no outbox and no delivery exists on any machine.
**Demonstrates:** UC-HIVE-01
**Proves (ACs):** UC-HIVE-01: AC-1, AC-2, AC-3, AC-4
**Forecast:** ~1.9 d (4 waves × 0.5 d/wave, default) · horizon 3 d · fits

**First integrated demonstration:** Real start: `kamino` prepared with a Postgres 18 + pgvector container on `127.0.0.1:5433`, the hive home, and the hive's own keyed router on `127.0.0.1:4546` whose three roles are served by the two minis → product action: `HOLO_HIVE_HOST=kamino holo hive start`, then one research topic with the archive door address dead → observed: `holo hive deliveries --json` shows one waiting delivery with `ARCHIVE_UNREACHABLE`, `"host": "kamino"`, and only the two minis in `served_by`, and it survives a stop, a release and a start. Needs Herdr reachable to the host, the host's own router, and the minis' model servers (`inference1:8003`, `inference2:8003`). Smallest prerequisite group: the survivor migration set and the prepared host with its router. Proof and repair: mastra-implementer for the hive and CLI, mcp-implementer for the delivery loop.

**Owner questions (answer before the sprint starts):** none — every question this sprint had was answered on 2026-11-04 (machine window: none needed, the host is a Herdr device; the leftover-stack retirement, a password-free `sudo` rule and a production-database copy: all withdrawn; delivery retry timing: decided).

## Human Test Deliverable

**Test Steps:** *(26 — each runnable by a stranger verbatim; step 26 is first contact)*

<!-- TESTING-GATE-START -->
- [ ] 1. On the operator's Mac, run `hc exec --on kamino -- sh -c '. ~/.config/fleet/router.env; curl -s -H "Authorization: Bearer $FLEET_ROUTER_MASTER_KEY" http://127.0.0.1:4546/model/info' | python3 -c 'import json,sys; print(sorted({(r["model_name"], r["litellm_params"]["api_base"]) for r in json.load(sys.stdin)["data"]}))'` — one line, exactly `[('convergent', 'http://inference1.tail011a51.ts.net:8003/v1'), ('convergent', 'http://inference2.tail011a51.ts.net:8003/v1'), ('divergent', 'http://inference1.tail011a51.ts.net:8003/v1'), ('divergent', 'http://inference2.tail011a51.ts.net:8003/v1'), ('embed', 'http://inference1.tail011a51.ts.net:8003/v1'), ('embed', 'http://inference2.tail011a51.ts.net:8003/v1')]`. The hive's own router on the host serves exactly its three roles, each from the two minis, never from the laptop, the archive device or a program on the host. The key is read by the host's own shell and never printed.   `exercises: HIVE-002, HIVE-010`
- [ ] 2. Run `hc exec --on kamino --timeout 600 -- sh -c '. ~/.config/fleet/router.env; curl -s -m 300 -D - -o /dev/null -H "Authorization: Bearer $FLEET_ROUTER_MASTER_KEY" -H "Content-Type: application/json" -d "{\"model\":\"divergent\",\"messages\":[{\"role\":\"user\",\"content\":\"Name the largest planet in one word.\"}],\"max_tokens\":32}" http://127.0.0.1:4546/v1/chat/completions' | grep -i -E '^HTTP/|^x-litellm-model-api-base'` — two lines: `HTTP/1.1 200 OK`, then either `x-litellm-model-api-base: http://inference1.tail011a51.ts.net:8003/v1` or `x-litellm-model-api-base: http://inference2.tail011a51.ts.net:8003/v1`.   `exercises: HIVE-002, HIVE-010`
- [ ] 3. Run `hc exec --on kamino -- docker exec fulcrum-hive-pg psql -U fulcrum -d fulcrum -Atc "select to_regclass('public.documents') is null and to_regclass('public.etl_stage') is null and to_regclass('public.convex_id_map') is null, (select count(*) from sources) > 0, (select count(*) from hive_survivor_copy) = 1, (select count(*) from passages where embedding is not null) > 0, (select count(*) from hive_delivery_outbox)"` — one line `t|t|t|t|0`.   `exercises: HIVE-001, HIVE-002, HIVE-009`
- [ ] 4. In one terminal define and run `hs() { HOLO_HIVE_HOST=kamino holo hive status --json | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["host"], d["state"], "pid=%s" % d["pid"], d["router"]["state"], sorted(k for k,v in d["router"]["roles"].items() if v))'; }; hs` — one line `kamino stopped pid=None ready ['convergent', 'divergent', 'embed']`.   `exercises: HIVE-007, HIVE-010, HIVE-002`
- [ ] 5. Run `HOLO_HIVE_HOST=kamino holo hive start` — one line `started hive on kamino (pid <N>, version <V>)`. Write the pid down as `<N>`.   `exercises: HIVE-008, HIVE-002`
- [ ] 6. Run `hs` — one line `kamino idle pid=<the N from step 5> ready ['convergent', 'divergent', 'embed']`.   `exercises: HIVE-007, HIVE-008`
- [ ] 7. Run `HOLO_HIVE_HOST=kamino holo hive run 'What limits does SQLite FTS5 place on bm25 ranking?' | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["host"], d["status"], len(d["localRunId"]), len(d["deliveryId"]))'` — first, on stderr, `holo hive: run <localRunId> started on kamino; waiting for it to finish (Ctrl-C stops the waiting, not the run)`; then, within 25 minutes, one line `kamino finished 36 36`.   `exercises: HIVE-006, HIVE-005, HIVE-007, HIVE-002`
- [ ] 8. Run `hd() { HOLO_HIVE_HOST=kamino holo hive deliveries --json | python3 -c 'import json,sys; d=json.load(sys.stdin); w=[x for x in d["deliveries"] if x["status"]=="waiting"]; print(d["host"], "waiting=%d" % d["waiting"], " ".join(sorted({x["reason"] for x in w})), "served_by_ok=%s" % all(x["served_by"] and set(x["served_by"]) <= {"inference1","inference2"} for x in w), " ".join(x["deliveryId"] for x in w))'; }; hd | tee /tmp/hive-gate-before.txt` — one line `kamino waiting=1 ARCHIVE_UNREACHABLE served_by_ok=True <a 36-character deliveryId>`. Write that deliveryId down as `<D>`.   `exercises: HIVE-006, HIVE-005, HIVE-007, DLV-001`
- [ ] 9. Run `hc exec --on kamino -- docker exec fulcrum-hive-pg psql -U fulcrum -d fulcrum -Atc "select count(*), min(status), min(reason), count(archive_document_id) from hive_delivery_outbox"` — one line `1|waiting|ARCHIVE_UNREACHABLE|0`.   `exercises: HIVE-001, HIVE-006, DLV-001`
- [ ] 10. Run `ha() { HOLO_HIVE_HOST=kamino holo hive deliveries --json | python3 -c 'import json,sys; x=json.load(sys.stdin)["deliveries"][0]; print(x["deliveryId"], x["reason"], x["attempts"])'; }; ha; sleep 180; ha` — two lines, each `<D> ARCHIVE_UNREACHABLE <a number>`, the second number larger.   `exercises: DLV-001, HIVE-007`
- [ ] 11. Run `hc exec --on kamino -- docker exec fulcrum-hive-pg psql -U fulcrum -d fulcrum -Atc "select attempts || '|' || (round(extract(epoch from (next_attempt_at - last_attempt_at)))::int)::text from hive_delivery_outbox"` — one line, and it is one of `1|30`, `2|60`, `3|120`, `4|300`, `5|900`, or `<n>|1800` for any `n` of 6 or more.   `exercises: DLV-001, HIVE-001`
- [ ] 12. Run `pid=$(HOLO_HIVE_HOST=kamino holo hive status --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["pid"])'); echo "pid=$pid"; hc exec --on kamino -- sh -c "lsof -nP -a -p $pid -iTCP -sTCP:LISTEN | wc -l | tr -d ' '"` — `pid=<the N from step 5>`, then `0`.   `exercises: HIVE-006, HIVE-008`
- [ ] 13. Run `for c in 'status --json' 'deliveries --json' start stop; do out=$(env -u HOLO_HIVE_HOST holo hive $c 2>&1); rc=$?; echo "$c rc=$rc host_not_set=$(grep -q host_not_set <<<"$out" && echo yes || echo no) names_setting=$(grep -q HOLO_HIVE_HOST <<<"$out" && echo yes || echo no) counts=$(grep -q -E '"(waiting|failed)"' <<<"$out" && echo yes || echo no)"; done` — four lines, in order `status --json rc=2 host_not_set=yes names_setting=yes counts=no`, `deliveries --json rc=2 host_not_set=yes names_setting=yes counts=no`, `start rc=2 host_not_set=yes names_setting=yes counts=no`, `stop rc=2 host_not_set=yes names_setting=yes counts=no`.   `exercises: HIVE-007`
- [ ] 14. Run `hs; echo "step12 pid=$pid"; hd | diff - /tmp/hive-gate-before.txt && echo same` — `kamino idle pid=<the N from step 5> ready ['convergent', 'divergent', 'embed']`, then `step12 pid=<the same N>`, then `same`.   `exercises: HIVE-007, HIVE-008, HIVE-005`
- [ ] 15. Run `HOLO_HIVE_HOST=kamino holo hive stop && hs` — one line `stopped hive on kamino; the unit is disabled until holo hive start`, then `kamino stopped pid=None ready ['convergent', 'divergent', 'embed']`.   `exercises: HIVE-008, HIVE-007`
- [ ] 16. Run `cd ~/Projects/holocron && HOLO_HIVE_HOST=kamino bash scripts/hive-release.sh --id "$(git rev-parse --short HEAD)-u1" && hs` — one line `released <short sha>-u1 to kamino`, then `kamino stopped pid=None ready ['convergent', 'divergent', 'embed']`.   `exercises: HIVE-002, HIVE-008`
- [ ] 17. Run `HOLO_HIVE_HOST=kamino holo hive start && HOLO_HIVE_HOST=kamino holo hive status --json | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["state"], d["version"])'` — one line `started hive on kamino (pid <N2>, version <short sha>-u1)`, then `idle <short sha>-u1`. Write the pid down as `<N2>`.   `exercises: HIVE-008, HIVE-002`
- [ ] 18. Run `hd | diff - /tmp/hive-gate-before.txt && echo same` — `same`.   `exercises: HIVE-006, HIVE-007, DLV-001, HIVE-005`
- [ ] 19. Run `pid2=$(HOLO_HIVE_HOST=kamino holo hive status --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["pid"])'); echo "pid2=$pid2"; hc exec --on kamino -- sh -c "lsof -nP -a -p $pid2 -iTCP -sTCP:LISTEN | wc -l | tr -d ' '"` — `pid2=<the N2 from step 17>`, then `0`.   `exercises: HIVE-006, HIVE-008`
- [ ] 20. Run `hc exec --on kamino -- sh -c "kill -9 <the N2 from step 17> && echo killed"` — one line `killed`.   `exercises: HIVE-008`
- [ ] 21. Run `for i in $(seq 12); do hs | grep -q ' idle ' && break; sleep 5; done; hs` — within 60 seconds, `kamino idle pid=<a number different from N2> ready ['convergent', 'divergent', 'embed']`; an interim `down` is fine and `stopped` is a failure.   `exercises: HIVE-008, HIVE-007`
- [ ] 22. Run `HOLO_HIVE_HOST=kamino holo hive stop` — one line `stopped hive on kamino; the unit is disabled until holo hive start`.   `exercises: HIVE-008`
- [ ] 23. Run `sleep 20; hs` — `kamino stopped pid=None ready ['convergent', 'divergent', 'embed']`, and the pid stays absent because the unit is disabled.   `exercises: HIVE-008, HIVE-007`
- [ ] 24. Run `HOLO_HIVE_HOST=kamino holo hive stop` — one line `hive already stopped on kamino; nothing changed`, exit 0.   `exercises: HIVE-008`
- [ ] 25. Run `HOLO_HIVE_HOST=kamino holo hive start` — one line `started hive on kamino (pid <N3>, version <short sha>-u1)`.   `exercises: HIVE-008, HIVE-002`
- [ ] 26. **First contact** — on this Mac as it is, open a new Terminal window (your own login shell, PATH and profile; nothing exported by the steps above) and run `HOLO_HIVE_HOST=kamino holo hive deliveries --json | python3 -m json.tool | grep -E '"(host|waiting|reason|served_by|deliveryId)"' -A2`, then `env -u HOLO_HIVE_HOST holo hive status --json; echo "exit=$?"`. Both commands only read; nothing on this Mac, on the host or on the minis changes. Promise (UC-HIVE-01): "Fulcrum is its own product: it finishes research with the archive unreachable, starts every exchange itself, and is started and stopped with `holo hive start` and `holo hive stop` without touching the archive. Finished research commits locally with its outbox entry. The hive, its database, and its model router run together on one host, `inference1` for now, and neither the laptop nor the holocron device is in its path. Which machine is the host, and which machines serve its models, is configuration. The rules are in [Planning defaults](./11-technical-requirements/00-planning-defaults.md). Covers FR-16." From the first command you see `"host": "kamino"`, `"waiting": 1`, a `"reason"` of `ARCHIVE_UNREACHABLE`, a `"served_by"` list holding only `inference1` and/or `inference2`, and the `"deliveryId"` you saved in step 8. From the second, because your profile does not set the host, you see the stderr line `holo hive: host_not_set: HOLO_HIVE_HOST is not set, so no machine was contacted. Set it to the name of the hive's host as hc machine ls lists it, or to local on the host itself.`, the stdout `{"error": "host_not_set", "setting": "HOLO_HIVE_HOST"}`, and `exit=2`. The host the promise names is now a setting; the value this sprint uses is `kamino`.   `exercises: HIVE-007, HIVE-006, HIVE-005, DLV-001`
<!-- TESTING-GATE-END -->

## Tasks

| ID | Title | Agent | Type | Points | Wave |
|----|-------|-------|------|--------|------|
| HIVE-001 | Build the hive's survivor-only database from its own migrations | mastra-implementer | INFRA | 5 | A |
| HIVE-002 | Prepare the hive's host — Postgres 18 + pgvector, its own router, and a release — driven over Herdr | mastra-implementer | INFRA | 8 | A |
| HIVE-004 | Give every hive test its own private hive world on the hive's host | mastra-implementer | INFRA | 5 | B |
| HIVE-010 | Read the hive's router from the host's fleet document and check its three roles with the key | mastra-implementer | INFRA | 3 | B |
| HIVE-005 | Every model call a hive run makes goes to its host's own router by role and names the pool machine that served it | mastra-implementer | FEATURE | 8 | C |
| HIVE-006 | A research run finishes on the host's survivor database with the archive unreachable and waits there, committed, for delivery | mastra-implementer | FEATURE | 8 | C |
| HIVE-007 | `holo hive` checks its host setting first, then reads the hive's state on that host through Herdr, and refuses by name with no counts when it cannot | mastra-implementer | FEATURE | 8 | C |
| HIVE-009 | The hive's host database holds the survivor tables, copied once from the host's own database with a recorded watermark | mastra-implementer | FEATURE | 5 | C |
| DLV-001 | Retry a waiting delivery at the archive door on the hive's own clock, and record every attempt no archive answers as ARCHIVE_UNREACHABLE | mcp-implementer | FEATURE | 5 | D |
| HIVE-008 | `holo hive start` and `holo hive stop` act on the hive's systemd user unit on its host, and a stop holds until the operator starts it | mastra-implementer | FEATURE | 8 | D |
| FIX-HIVE-008-1 | Grade corpus evidence honestly so a hive research run can finish and be admitted | mastra-implementer | FIX | 8 | D |
| FIX-HIVE-006-1 | Grade an archive passage on its own recorded attestation so a hive research run finishes on the real corpus | mastra-implementer | FIX | 5 | D |
| FIX-HIVE-005-1 | Refuse a second run of a topic an earlier run holds, and repair three fixtures the replay found stale | mastra-implementer | FIX | 5 | D |
| FIX-HIVE-005-2 | Name an unaskable unit instead of a stopped hive, and make the refusal's printed remedy wait on the run it means | mastra-implementer | FIX | 3 | D |
| FIX-GATE-7-1 | Keep a template's identity free of the release it was compiled in, and let a release id be claimed again when no hive runs from it | mastra-implementer | FIX | 5 | D |

**Waves:** A(2) → B(2) → C(4) → D(2) — 4 waves over 10 tasks (≈2.5 at once) · 63 pts

**Dark tasks:** HIVE-004 (5 pts) — A test harness has no behaviour a person can watch: it builds and removes the private hive world — home, database, seeded corpus, private systemd user unit — that every other hive flow test runs in, and its own test proves it on the real host, including that nothing of the world survives a SIGINT to the process group that opened it.

**Inherited obligations (removed from this sprint, each with a named inheritor; nothing is weakened or silently dropped):**

| Inherited item | From | Named inheritor | Why that sprint |
|---|---|---|---|
| HIVE-008 AC-2 — a stop holds through a reboot of the host | OBL-HIVE01-4/1 | **Sprint 15** | It already asks *"When may `inference1` be rebooted twice for the decommission journey, once after `holo hive stop` and once with the hive running?"*, and J-DECOMMISSION proves exactly this pair. A real reboot needs a password this sprint was refused. |
| HIVE-008 AC-3 — a reboot brings a running hive back by itself with its waiting delivery | OBL-HIVE01-4/1 | **Sprint 15** | Same two reboots as above. This sprint proves only the crash half (AC-1, AC-4) plus a stop whose unit is left disabled. |
| HIVE-008 AC-6 — an unreachable host is named, the commands fail, and no counts are shown | OBL-HIVE04-1/1 | **Sprint 12** | Sprint 12 owns J-HIVE-STATUS and its owner question already asks for the host cut off from the laptop for a short window, offering to reuse Sprint 03's arrangement. This sprint builds and reviews the naming and the failure table; the real cut is Sprint 12's. |
| HIVE-003 — retire the leftover Holocron stack on `inference1` | CAP-HOST-01 (host readiness) | **Sprint 15** (only if it returns to the hive's path) | Its one capability — nothing but the host's own router answers a hive call — holds by construction on `kamino`: zero `holocron-*` jobs and nothing listening on 4111, 5432, 5433, 4545 or 4546. Nothing is deleted anywhere. |
| FLEET-001, ROLE-001, ROLE-003, ROLE-004 (31 pts) | OBL-HIVE01-5/1, OBL-HIVE01-7/1 | **Sprint 18** | It owns add-a-machine-by-configuration and the host move, and its own owner question already asks for the fleet window these four need. Moved, not dropped. |

## Source Coverage

- `06-uc-hive.md` · `UC-HIVE-01` · `T-HIVE-001` · `T-HIVE-002` · `T-HIVE-003` · `T-HIVE-018` · `T-HIVE-021` (hive half) · `T-HIVE-023` (built and proven here) · `T-HIVE-022` (built here; its cut-host proof is Sprint 12's)
- `00-planning-defaults.md` · `01-architecture-posture.md` · `02-system-components.md` · `03-data-schema.md` · `06-external-dependencies.md` · `08-technical-risks.md` (risk 26, risk 32) · `11-e2e-testing.md` · `remediation-ledger.md` (CHG-007, CHG-014, CHG-017)
- Moved out of this sprint's coverage: `J-DECOMMISSION`'s two reboots and the leftover-stack retirement → Sprint 15; `J-HIVE-STATUS`'s cut-host leg → Sprint 12; the fleet-role live measurement and the router's start-at-boot job → Sprint 18.

**Deferred flows:** `FLOW-HIVE01-move-host` and `FLOW-HIVE01-add-fleet-machine` (UC-HIVE-01 AC-5, AC-6) are proved in Sprint 18. **Deferred journeys:** `J-DECOMMISSION` (completes once UC-RETR-01 and UC-RETR-03 exist).

## Capability Coverage

- **CAP-HOST-01** (run half): `HOLO_HIVE_HOST` over Herdr, the host's own keyed loopback router, the port from the host's fleet document, the role check on `/model/info`, a call into the pool, and the serving machine recorded from response headers; supervision through systemd user units; failure modes including host not set (T-HIVE-023) and host unreachable (T-HIVE-022). Moving the host and adding a machine belong to Sprint 18.
- **CAP-DELIV-01** (hive side, first hop and first failure mode): a finished run commits locally with its outbox entry; an unreachable archive leaves it waiting and retried under the same `deliveryId` on the owner's schedule; an HTTP redirect reads as `ARCHIVE_UNREACHABLE`, never as a delivery.
- **CAP-CUT-01**: the survivor proof that switching off the device database waits on — real offline research and restart recovery on the host's fresh database.
- Not claimed here: the fleet's live role measurement and the router's start-at-boot job (CAP-HOST-01 pool half) → Sprint 18.

## Blocks

Sprint 06, Sprint 11, Sprint 12, Sprint 15, Sprint 17, Sprint 18 · Dependent on: none

## Automated Functional Coverage

| Flow ID | Kind | Gate step(s) | Owner task/AC | Test file/function | Replay |
|---|---|---|---|---|---|
| FLOW-HIVE01-lifecycle-independent | core | 15, 16, 17, 18 | HIVE-008/AC-1 | packages/platform/tests/integration/hive/lifecycle.test.ts :: FLOW-HIVE01-lifecycle-independent | task |
| FLOW-HIVE01-models-from-pool-only | core | 1, 2, 5, 7, 8 | HIVE-005/AC-1 | packages/platform/tests/integration/hive/models-from-pool.test.ts :: FLOW-HIVE01-models-from-pool-only | task |
| FLOW-HIVE01-offline-run | core | 7, 8, 9, 18, 20, 21 | HIVE-006/AC-1 | packages/platform/tests/integration/hive/offline-run.test.ts :: FLOW-HIVE01-offline-run | task |
| FLOW-HIVE01-outbound-only | edge | 7, 10, 12, 19 | HIVE-006/AC-2 | packages/platform/tests/integration/hive/offline-run.test.ts :: FLOW-HIVE01-outbound-only | task |

## Holdouts

| Repository | Boundary | selection_id | Selection digest | Exposure |
|---|---|---|---|---|
| holocron | integrated | `sel-5f509a12b498fa8d` | `bf9e46c159eac5326028eb43902de6079e9943f09dac026cafdb1a9a2de4d72c` | cooperative_unexposed |
| holocron | task | `sel-862ff026d0d51f9e` | `e6ef8bf8590d78d24293227310a966f3e097ae5bfaff32670eac1af0f6305a02` | known_exposed |

Sprint slug: `sprint-03-fulcrum-runs-on-its-own`. Mode: shadow. Authored from this sprint's public promise map (ROADMAP.md, Sprint 03 "Holdout Promise Map"), the PRD's approved text, and this sprint's holdout scenarios. The integrated cases run against the integrated sprint; the task cases run at each bound task's candidate. Each selected obligation has one positive, targeted-negative, preserve and alternative-valid case: 20 integrated cases and 8 task cases.

Selected obligations, integrated boundary:

- `OBL-HIVE01-1/1`: A research run finishes on the owner's machines while the archive cannot be reached, and its result waits there for delivery.
  - Preserve: The finished result and its delivery entry survive hive restarts
  - Preserve: One delivery identity per finished run, kept across retries
- `OBL-HIVE01-2/1`: The hive dials out for everything; nothing on the host listens for the archive.
  - Preserve: Outbound delivery retries keep working
- `OBL-HIVE01-3/1`: Starting, stopping, and updating the hive needs no archive deploy, setting, or key change.
  - Preserve: Share links keep opening throughout
  - Preserve: Waiting deliveries stay waiting across the stop and start
- `OBL-HIVE01-4/1`: A stop lasts until the operator starts the hive again, even through a crash or a reboot of the host.
  - Preserve: Without a stop, a reboot still brings the router and the hive back with no person starting them
  - Preserve: The router comes back after a reboot whether or not the hive was stopped
- `OBL-HIVE01-5/1`: Every model call a run makes is served by a machine in the host router's pool, never by the laptop, the device, or another program on the host.
  - Preserve: The serving machine is still recorded for every call
  - Preserve: Failure wording names the role, never a router address

Selected obligations, task boundary:

- `OBL-HIVE04-1/1`: When the host cannot be reached, the command line says so, names the host, and fails instead of reporting counts.
  - Preserve: Once the host answers again, the same commands report the real waiting count
- `OBL-HIVE04-2/1`: With no host configured, every hive command refuses by name and acts on no machine.
  - Preserve: The explicit local setting still acts on this machine, for the host itself and for test lanes

Deferred obligations: none. The evaluator packs stay outside this repository.

## Task Detail Files

Generated by /kb-sprint-tasks-plan on 2026-11-05T04:10:23Z

- TASK-HIVE-001.md
- TASK-HIVE-002.md
- TASK-HIVE-004.md
- TASK-HIVE-010.md
- TASK-HIVE-005.md
- TASK-HIVE-006.md
- TASK-HIVE-007.md
- TASK-HIVE-009.md
- TASK-DLV-001.md
- TASK-HIVE-008.md
