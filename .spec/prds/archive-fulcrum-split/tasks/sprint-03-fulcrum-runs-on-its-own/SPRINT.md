---
sequence: 3
timeline: Phase 3
prd: ../..
planned_from_roadmap_sha: 479a3a2e224fa9397a8ac408def08731d222213f0d715986757b28e441b6e5a2
planned_from_source_sha: a23eba906e9450dfdb40f42f5abf93157ff4a6ea
source_kind: git-head
planned_at: 2026-11-04T21:46:38Z
integration_schedule:
  version: "1"
repos:
  - repo: holocron
    path: /Users/justinrich/Projects/holocron
    remote: git@github.com:hackerpug-ai/holocron.git
    home: true
    gate: true
  - repo: models
    path: /Users/justinrich/models
---

# Sprint 3: Fulcrum runs on its own

**Proposed by:** `mastra-planner` (10 tasks) · `mcp-planner` (1 tasks) · `local-first-daemon-planner` (1 tasks) · `python-planner` (3 tasks) · `frontend-designer` (consulted; no task)

## Human Testing Gate

**Gate:** With `HOLO_HIVE_HOST=inference1`, the laptop's model server and router stopped and the archive door address dead, one Fulcrum run on the host's survivor-only database shows in `holo hive deliveries --json` on the operator's machine as `"waiting": 1` with reason `ARCHIVE_UNREACHABLE`, `"host": "inference1"` and a `served_by` list naming only `inference1` or `inference2`, before and after a `holo hive stop` / `holo hive start` restart and a reboot of the host that nobody touches afterward.
**Entrypoint:** operator CLI `holo` on the operator's machine: `holo hive start`, `holo hive stop`, `holo hive status --json`, `holo hive deliveries --json` (PRD product surface 4). The commands read `HOLO_HIVE_HOST` and act on the host over SSH. On the host itself, or in a test lane, `HOLO_HIVE_HOST=local` acts locally. Unset, the commands answer `host_not_set`.
**Before:** Observed 2026-11-04 at holocron `a64904388` (the pack named `41ae5ba9f`; main has moved two commits) and models `cb096c2`. `./bin/holo hive status --json` prints `unknown command: hive` plus the usage listing and exits 2. Unlike the roadmap's `before`, `holo` IS on PATH: `~/.local/bin/holo` links to `/Users/justinrich/Projects/holocron/bin/holo`, and `holo hive status --json` gives the same `unknown command: hive`, exit 2. No file under `packages/`, `scripts/` or `bin/` reads `HOLO_HIVE_HOST`. On `inference1` (up 86 days): the keyed router on `:4546` answers `401` without its key, and with it `/model/info` lists only `implementer`, `implementer-mlx`, `orchestrator` and `qwen3-embedding`, each served from `127.0.0.1:8003` and `inference2.tail011a51.ts.net:8003`; `127.0.0.1:4545` answers `200` from `rogueone.local-loop-fleet-proxy` listing `implementer`, `qwen3-embedding`, `qwen3-reranker`, `reviewer`. Eight `holocron-*` launch jobs are loaded and `:4111/health` answers `{"status":"ok"…"fleet":{"endpoint":"http://127.0.0.1:4545"…}` from the clone `~/Projects/holocron` at `1fdea17b`. No launch job runs the fleet router (only `com.justnr.omlx` and the rogueone proxy). Nothing listens on `127.0.0.1:5433` and there is no `~/fulcrum`; 48 GB of disk is free (54 GB on 2026-11-02); `sudo` asks for a password; `inference1` logs in automatically at boot, `inference2` does not. The non-interactive SSH PATH on `inference1` has no `/opt/homebrew/bin`, so `bun`, `psql` and `pnpm` resolve only by absolute path. On the laptop, `~/models/fleet/bin/fleet status` reports `main`, `omlx-research` and `router` all `state=not-listening`. `https://mcp.holocrnlib.com/mcp` answers `302` to the Cloudflare Access login, and the share link `https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` answers `200`. Fulcrum's only finished-document path, `publishDocumentForRun`, writes straight into the archive's `documents` table, and no hive run, artifact or outbox table exists anywhere, so with the archive unreachable there is no waiting delivery to see.
**Demonstrates:** UC-HIVE-01

**Owner questions (answer before START):** When may the machines be interrupted for this sprint's proofs? Every interruption, in one window you choose: (a) `inference1` restarts 4 times: two automated proofs (the hive comes back by itself; a stopped hive stays stopped), the same two again in the human gate; the router's own restart check reads one of them. (b) `inference1` is cut off from your Mac twice, about 3 minutes each: one automated proof and one gate step showing a silent host is named, fails, and prints no counts. (c) the router on `inference1` stops for about a minute 3 times: once when it is handed to its new start-at-boot job, once when a test kills it on purpose, once when a gate step kills it. (d) the model server and the router on both minis restart once, about 2 minutes each, when the new fleet document that moves every role off your Mac is installed; from then on `reviewer`, `qwen-coder` and `verifier` are answered by `inference2` only. (e) a load test of about 30 minutes keeps `implementer` busy on both minis while the research models load. (f) about 43 GB of reviewer and verifier weights download to `inference2` (no interruption, but its network and disk are busy meanwhile). (g) for about 30 minutes your Mac runs a temporary model server and router, from the parked weights in `~/llm-weights-parking`, on its tailnet address with a one-time key, only during the test that checks no hive call is served by the laptop; both stop when that test ends. While (a), (b), (c) or (d) happen, other agent loops lose `implementer` on the minis. — needed by HIVE-005, HIVE-008, FLEET-001, ROLE-001, ROLE-004; Which leftover Holocron items on `inference1` may be removed? Read on 2026-11-04: eight `holocron-*` launch jobs (backup-alert-sweep, mastra, docker-disk-guard, base-backup, wal-archive, zerocache, postgres, scheduler), the 50 GB Postgres data directory with `archive_mode=always` and its leftover test databases, and the 19 GB clone `~/Projects/holocron` at `1fdea17b` that serves `:4111`. A task first writes a full inventory for you and removes nothing until you answer. Only `holocron-*` items are ever touched: the rogueone proxy, the model server, and the fleet router's job `com.justinrich.fleet-router` are not. — needed by HIVE-003; May the `inference1` user get one sudo rule that lets it run exactly `/sbin/shutdown -r now` without a password? With it, the two automated restart proofs restart the host themselves inside your window. Without it, those two proofs cannot run by machine: the restart is seen only in the human gate, where you type the password, and the two proofs are reported as not yet proven. — needed by HIVE-008; How may a test cut `inference1` off from your Mac for about three minutes? Option one: the test switches Tailscale off on `inference1` with a timer that switches it back on, and `ssh inference1.lan` is the repair path if it does not come back. Option two: you do it by hand (for example Disconnect in inference1's Tailscale menu) when the test pauses and asks, which makes that proof observed by you rather than by machine. The alias `inference1` reaches the host only over Tailscale. — needed by HIVE-008; May the survivor copy read the live production database on the holocron device once? It runs `pg_dump` of the survivor tables only (sources, passages with their vectors, claims, citations, the research trail, the Fulcrum ledger) inside the `holocron-production-postgres-1` container, in one read-only snapshot of a few gigabytes at most, and writes nothing on the device. — needed by HIVE-009; The PRD's Planning defaults give no retry timing for a finished research result waiting to be delivered. The plan proposes this: retry 5 seconds after a failed attempt, double the wait after each further failure, never wait more than 2 minutes between tries, and keep trying for as long as the result waits on the host. Keep those numbers, or give different ones? — needed by DLV-001; Read on 2026-11-04: after a restart, `inference1` logs itself in to the `inference1` account with nobody at the keyboard (automatic login is set for `inference1`, and FileVault is Off). Will you keep both exactly so until this sprint's gate has passed? If you plan to turn FileVault on, say when, because the restart proofs would then need you at its unlock screen. — needed by FLEET-001, HIVE-008

**Answered in planning (2026-11-04):** Who makes the ~/models changes (research models on the minis, router restart at boot)? — answered: A Sprint 3 task does it (Recommended); How should ~/models run its tests? — answered: install 3.15 for me; How should Sprint 3 get past the plan-checker gap? — answered: Fix the checker first (Recommended); Your Mac is missing the six model folders fleet.json says it serves; what should happen? — answered: these models should be served on inference1 and inference2 ... they can be accessed via herdr https://herdr.dev/tui/docs/cli-reference/; Commit Sprint 3 (15 tasks, 92 pts, 40 steps)? — answered: Approve

## Human Test Deliverable

**Test Steps:** *(40 — each runnable by a stranger verbatim; step 40 is first contact)*

<!-- TESTING-GATE-START -->
- [ ] 1. On the operator Mac, run `ssh inference1 'launchctl list | grep -c "holocron-"; launchctl list | grep -c "rogueone.local-loop-fleet-proxy"; curl -s -o /dev/null -m 5 -w "%{http_code}\n" http://127.0.0.1:4111/health'` — three lines: `0`, `1`, `000`. No leftover Holocron launch job is loaded on the host, the other system's proxy still is, and nothing answers on `:4111`. (If the owner chose to keep some leftover jobs, the first line is that kept count.)   `exercises: HIVE-003`
- [ ] 2. On the operator's Mac run `cd ~/models && python3 fleet/bin/fleet validate --config fleet/fleet.json --node laptop; echo "exit=$?"` — the last two lines are `OK: 9 roles resolved, node laptop class=laptop; 0 blocking, 9 warnings, 0 roles unreachable` and `exit=0`: the fleet document asks the Mac to hold and serve no model, and every role resolves to a reachable mini (before this sprint they are `9 roles resolved against /Users/justinrich/models, 3 classes, 2 servers; 17 blocking, 0 warnings, 6 roles unreachable` and `exit=2`).   `exercises: ROLE-003`
- [ ] 3. On the operator Mac, run `~/models/fleet/bin/fleet stop >/dev/null 2>&1; for u in 127.0.0.1:8003 127.0.0.1:8004 127.0.0.1:4545 laptop.tail011a51.ts.net:8003; do printf '%s ' $u; curl -s -o /dev/null -m 3 -w '%{http_code}\n' http://$u/v1/models; done` — four lines, each ending ` 000`: `127.0.0.1:8003 000`, `127.0.0.1:8004 000`, `127.0.0.1:4545 000`, `laptop.tail011a51.ts.net:8003 000`. No model server or router answers on the laptop, on its loopback or its tailnet address.   `exercises: HIVE-005`
- [ ] 4. Run `ssh inference1 'launchctl print gui/$(id -u)/com.justinrich.fleet-router | grep -E "^[[:space:]]+(state|pid) = "'` — a line `state = running` and a line `pid = ` followed by a number; write that number down. inference1's router runs under its own start-at-boot job.   `exercises: FLEET-001`
- [ ] 5. Run `ssh inference1 'python3 ~/models/fleet/bin/fleet status | grep "^router "'` — one line that starts `router listen=true`, ends `state=listen-alive-and-matching`, and whose `advertised=[…]` list includes `convergent`, `divergent` and `embed`.   `exercises: FLEET-001, ROLE-001`
- [ ] 6. Run `ssh inference1 'kill -9 <the number from step 4>'`, wait 60 seconds, then run step 4's command again — `state = running` again, with a `pid = ` number different from the one you killed. The router came back by itself after a crash.   `exercises: FLEET-001`
- [ ] 7. Run `ssh inference1 '. ~/.config/fleet/router.env; curl -s -H "Authorization: Bearer $FLEET_ROUTER_MASTER_KEY" http://127.0.0.1:4546/v1/models' | python3 -c 'import json,sys; print(sorted(m["id"] for m in json.load(sys.stdin)["data"]))'` — exactly `['compat-spike', 'convergent', 'divergent', 'embed', 'implementer', 'implementer-mlx', 'orchestrator', 'qwen-coder', 'qwen3-embedding', 'research', 'reviewer', 'reviewer-mlx', 'verifier']` (before this sprint: `['implementer', 'implementer-mlx', 'orchestrator', 'qwen3-embedding']`). Every fleet role is now served from the minis. The key is read on inference1 by its own shell and is never printed.   `exercises: ROLE-001, ROLE-003`
- [ ] 8. Run `ssh inference1 '. ~/.config/fleet/router.env; curl -s -H "Authorization: Bearer $FLEET_ROUTER_MASTER_KEY" http://127.0.0.1:4546/model/info' | python3 -c 'import json,sys; print(sorted({(r["model_name"], r["litellm_params"]["api_base"]) for r in json.load(sys.stdin)["data"] if r["model_name"] in ("divergent","convergent","embed")}))'` — exactly `[('convergent', 'http://127.0.0.1:8003/v1'), ('convergent', 'http://inference2.tail011a51.ts.net:8003/v1'), ('divergent', 'http://127.0.0.1:8003/v1'), ('divergent', 'http://inference2.tail011a51.ts.net:8003/v1'), ('embed', 'http://127.0.0.1:8003/v1'), ('embed', 'http://inference2.tail011a51.ts.net:8003/v1')]`: the three hive roles come only from inference1 (`127.0.0.1` on its own router) and inference2, with no `laptop`, `holocron` or `:4545` (before this sprint: `[]`).   `exercises: ROLE-001`
- [ ] 9. Run `ssh inference1 '. ~/.config/fleet/router.env; curl -s -m 600 -D - -o /dev/null -H "Authorization: Bearer $FLEET_ROUTER_MASTER_KEY" -H "Content-Type: application/json" -d "{\"model\":\"divergent\",\"messages\":[{\"role\":\"user\",\"content\":\"Name the largest planet in one word.\"}],\"max_tokens\":32}" http://127.0.0.1:4546/v1/chat/completions' | grep -i -E '^HTTP/|^x-litellm-model-api-base'` — `HTTP/1.1 200 OK`, then either `x-litellm-model-api-base: http://127.0.0.1:8003/v1` or `x-litellm-model-api-base: http://inference2.tail011a51.ts.net:8003/v1` (before this sprint: only `HTTP/1.1 400 Bad Request`).   `exercises: ROLE-001`
- [ ] 10. Run `ssh inference1 '. ~/.config/fleet/router.env; curl -s -m 120 -H "Authorization: Bearer $FLEET_ROUTER_MASTER_KEY" -H "Content-Type: application/json" -d "{\"model\":\"embed\",\"input\":\"passage: Fulcrum runs on its own\"}" http://127.0.0.1:4546/v1/embeddings' | python3 -c 'import json,sys; d=json.load(sys.stdin); print(len(d["data"][0]["embedding"]) if "data" in d else d["error"]["message"][:120])'` — `1024` (before this sprint: `/embeddings: Invalid model name passed in model=embed. …`).   `exercises: ROLE-001`
- [ ] 11. Run `ssh inference1 '. ~/.config/fleet/router.env; curl -s -m 900 -D - -o /dev/null -H "Authorization: Bearer $FLEET_ROUTER_MASTER_KEY" -H "Content-Type: application/json" -d "{\"model\":\"reviewer\",\"messages\":[{\"role\":\"user\",\"content\":\"Reply with the word ready.\"}],\"max_tokens\":16}" http://127.0.0.1:4546/v1/chat/completions' | grep -i -E '^HTTP/|^x-litellm-model-api-base'` — `HTTP/1.1 200 OK` and `x-litellm-model-api-base: http://inference2.tail011a51.ts.net:8003/v1`: the reviewer the Mac used to serve is now answered by inference2, never by inference1 (before this sprint: only `HTTP/1.1 400 Bad Request`).   `exercises: ROLE-001, ROLE-004, ROLE-003`
- [ ] 12. Run `ssh inference1 '/opt/homebrew/bin/psql -h 127.0.0.1 -p 5433 -d fulcrum -Atc "select to_regclass(\$\$public.documents\$\$) is null, to_regclass(\$\$public.etl_stage\$\$) is null, to_regclass(\$\$public.convex_id_map\$\$) is null, (select count(*) from passages where embedding is not null) > 11000, (select count(*) from hive_survivor_copy), (select count(*) from hive_delivery_outbox)"'` — one line `t|t|t|t|1|0`. The hive's database on its host has no `documents`, ETL or Convex-map table, holds the device's embedded passages from one recorded copy, and has no delivery yet.   `exercises: HIVE-001, HIVE-002, HIVE-009`
- [ ] 13. In the same terminal, run `hs() { HOLO_HIVE_HOST=inference1 holo hive status --json | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["host"], d["state"], "pid=%s" % d["pid"], d["router"]["state"], sorted(k for k,v in d["router"]["roles"].items() if v))'; }; hs` — one line `inference1 stopped pid=None ready ['convergent', 'divergent', 'embed']`. The CLI on this Mac reached `inference1`, found no hive running yet, and the host's own router answers all three roles the hive calls.   `exercises: HIVE-007, HIVE-010, HIVE-005, FLEET-001, ROLE-001`
- [ ] 14. Run `HOLO_HIVE_HOST=inference1 holo hive start && hs` — `started hive on inference1 (pid <N>, version <V>)`, then `inference1 idle pid=<N> ready ['convergent', 'divergent', 'embed']`.   `exercises: HIVE-008, HIVE-007, HIVE-010`
- [ ] 15. Run `HOLO_HIVE_HOST=inference1 holo hive run 'What limits does SQLite FTS5 place on bm25 ranking?' | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["host"], d["status"], len(d["localRunId"]), len(d["deliveryId"]))'` — first, on stderr, `holo hive: run <localRunId> started on inference1; waiting for it to finish (Ctrl-C stops the waiting, not the run)`; then, within 20 minutes, one line `inference1 finished 36 36`. One Fulcrum run finished on the host with the laptop stopped and the archive door address dead.   `exercises: HIVE-006, HIVE-005, HIVE-007, HIVE-008, ROLE-001`
- [ ] 16. Within 2 minutes of step 15, run `hd() { HOLO_HIVE_HOST=inference1 holo hive deliveries --json | python3 -c 'import json,sys; d=json.load(sys.stdin); w=[x for x in d["deliveries"] if x["status"]=="waiting"]; print(d["host"], "waiting=%d" % d["waiting"], " ".join(sorted({x["reason"] for x in w})), "served_by_ok=%s" % all(x["served_by"] and set(x["served_by"]) <= {"inference1","inference2"} for x in w), " ".join(x["deliveryId"] for x in w))'; }; hd | tee /tmp/hive-gate-before.txt` — one line `inference1 waiting=1 ARCHIVE_UNREACHABLE served_by_ok=True <a 36-character deliveryId>`. The finished run waits on the host for the archive, and every machine that served its model calls is `inference1` or `inference2`.   `exercises: HIVE-006, HIVE-005, HIVE-007, DLV-001, ROLE-001`
- [ ] 17. Run `ssh inference1 '. ~/.config/fleet/router.env; for m in divergent implementer convergent implementer; do curl -s -m 900 -o /dev/null -w "$m %{http_code}\n" -H "Authorization: Bearer $FLEET_ROUTER_MASTER_KEY" -H "Content-Type: application/json" -d "{\"model\":\"$m\",\"messages\":[{\"role\":\"user\",\"content\":\"Write one sentence about Jupiter.\"}],\"max_tokens\":64}" http://127.0.0.1:4546/v1/chat/completions; done'` — four lines, in order `divergent 200`, `implementer 200`, `convergent 200`, `implementer 200`: coding calls and research calls share the minis' memory and both still answer after a full run. No line ends in `000`, `408`, `504` or `507`. Then `ssh -o ConnectTimeout=10 inference1 true` returns within 10 seconds.   `exercises: ROLE-001`
- [ ] 18. Run `ha() { HOLO_HIVE_HOST=inference1 holo hive deliveries --json | python3 -c 'import json,sys; x=json.load(sys.stdin)["deliveries"][0]; print(x["deliveryId"], x["reason"], x["attempts"])'; }; ha; sleep 180; ha` — two lines, each `<the deliveryId from step 16> ARCHIVE_UNREACHABLE <a number>`, the second number larger. The hive retried the waiting delivery on its own clock under one delivery id, and nobody touched it.   `exercises: DLV-001, HIVE-007`
- [ ] 19. Run `pid=$(HOLO_HIVE_HOST=inference1 holo hive status --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["pid"])'); echo "pid=$pid"; ssh inference1 "lsof -nP -a -p $pid -iTCP -sTCP:LISTEN | wc -l | tr -d ' '"` — `pid=<the N from step 14>` then `0`. The hive has run research and made its delivery attempts, and it owns no listening socket, so nothing can open a connection into it.   `exercises: HIVE-006, HIVE-007, HIVE-008, DLV-001`
- [ ] 20. Run `for c in 'status --json' 'deliveries --json' start stop; do out=$(env -u HOLO_HIVE_HOST holo hive $c 2>&1); rc=$?; echo "$c rc=$rc host_not_set=$(grep -q host_not_set <<<"$out" && echo yes || echo no) names_setting=$(grep -q HOLO_HIVE_HOST <<<"$out" && echo yes || echo no) counts=$(grep -q -E '"(waiting|failed)"' <<<"$out" && echo yes || echo no)"; done` — four lines: `status --json rc=2 host_not_set=yes names_setting=yes counts=no`, `deliveries --json rc=2 host_not_set=yes names_setting=yes counts=no`, `start rc=2 host_not_set=yes names_setting=yes counts=no`, `stop rc=2 host_not_set=yes names_setting=yes counts=no`.   `exercises: HIVE-007`
- [ ] 21. Run `hs; echo "step19 pid=$pid"; hd | diff - /tmp/hive-gate-before.txt && echo same` — `inference1 idle pid=<N> ready ['convergent', 'divergent', 'embed']`, then `step19 pid=<the same N>`, then `same`. None of the four refused commands in step 20 started, stopped or changed the hive.   `exercises: HIVE-007, HIVE-008, ROLE-001`
- [ ] 22. Run `(while sleep 1; do curl -s -o /dev/null -m 5 -w '%{http_code}\n' https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328; done) > /tmp/share-poll.txt 2>&1 & echo $! > /tmp/share-poll.pid; sleep 3; tail -1 /tmp/share-poll.txt` — `200`. A share link is now polled once a second in the background.   `exercises: HIVE-008`
- [ ] 23. Run `HOLO_HIVE_HOST=inference1 holo hive stop && hs` — `stopped hive on inference1; it stays stopped through a reboot until holo hive start`, then `inference1 stopped pid=None ready ['convergent', 'divergent', 'embed']`. The hive stopped; the router did not.   `exercises: HIVE-008, HIVE-007`
- [ ] 24. Run `ssh inference1 'python3 ~/models/fleet/bin/fleet status | grep "^router "'` again — the same line, ending `state=listen-alive-and-matching`: stopping the hive left the router running.   `exercises: FLEET-001`
- [ ] 25. Run `hd | diff - /tmp/hive-gate-before.txt && echo same` — `same`. The waiting delivery is readable, unchanged, while the hive is stopped.   `exercises: HIVE-007, HIVE-006, DLV-001, ROLE-001`
- [ ] 26. Run `cd ~/Projects/holocron && HOLO_HIVE_HOST=inference1 bash scripts/hive-release.sh --id "$(git rev-parse --short HEAD)-u1" && hs` — `released <short sha>-u1 to inference1`, then `inference1 stopped pid=None ready ['convergent', 'divergent', 'embed']`. A new version reached the host and nothing started.   `exercises: HIVE-002, HIVE-008`
- [ ] 27. Run `HOLO_HIVE_HOST=inference1 holo hive start && HOLO_HIVE_HOST=inference1 holo hive status --json | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["state"], d["version"])'` — `started hive on inference1 (pid <N>, version <short sha>-u1)`, then `idle <short sha>-u1`.   `exercises: HIVE-008`
- [ ] 28. Run `hd | diff - /tmp/hive-gate-before.txt && echo same` — `same`. After the stop, update and start, the same run still waits with `ARCHIVE_UNREACHABLE` and only the two minis in `served_by`.   `exercises: HIVE-006, HIVE-007, DLV-001, ROLE-001`
- [ ] 29. Run `kill "$(cat /tmp/share-poll.pid)"; sort /tmp/share-poll.txt | uniq -c` — exactly one line, `<N> 200` with N of at least 30. The share link answered `200` through the whole stop, update and start, and nothing in the archive was deployed, reconfigured or re-keyed.   `exercises: HIVE-008`
- [ ] 30. Reboot the host and touch nothing after: run `date -u +%s > /tmp/reboot1.t; ssh -t inference1 'sudo shutdown -r now'` (type inference1's password; the connection closes), then `until ssh -o ConnectTimeout=5 -o BatchMode=yes inference1 true 2>/dev/null; do sleep 10; done; b=$(ssh inference1 'sysctl -n kern.boottime' | sed -E 's/.*sec = ([0-9]+).*/\1/'); [ "$b" -gt "$(cat /tmp/reboot1.t)" ] && echo rebooted` — within 10 minutes, `rebooted`. From here until step 33, run only the read commands the steps give; start nothing on inference1 and do not log in to it.   `exercises: HIVE-008, FLEET-001`
- [ ] 31. Run `ssh inference1 'launchctl print gui/$(id -u)/com.justinrich.fleet-router | grep -E "^[[:space:]]+(state|pid) = "'` — `state = running` and a `pid = ` number: the router's job brought it back by itself.   `exercises: FLEET-001`
- [ ] 32. Run `ssh inference1 'python3 ~/models/fleet/bin/fleet status | grep "^router "'` — the line ends `state=listen-alive-and-matching`, with `convergent`, `divergent` and `embed` in `advertised=[…]`.   `exercises: FLEET-001, ROLE-001`
- [ ] 33. Run `for i in $(seq 60); do hs | grep -q ' idle ' && break; sleep 5; done; hs` — within 5 minutes, `inference1 idle pid=<a number different from the one step 27 printed> ready ['convergent', 'divergent', 'embed']`. The hive came back by itself (an interim `down` is fine; `stopped` is a failure).   `exercises: HIVE-008, HIVE-007, HIVE-010, FLEET-001`
- [ ] 34. Run `hd | diff - /tmp/hive-gate-before.txt && echo same` — `same`. The waiting delivery survived the reboot.   `exercises: HIVE-006, HIVE-007, DLV-001, ROLE-001`
- [ ] 35. Run `HOLO_HIVE_HOST=inference1 holo hive stop && date -u +%s > /tmp/reboot2.t && ssh -t inference1 'sudo shutdown -r now'` (type the password), then `until ssh -o ConnectTimeout=5 -o BatchMode=yes inference1 true 2>/dev/null; do sleep 10; done; b=$(ssh inference1 'sysctl -n kern.boottime' | sed -E 's/.*sec = ([0-9]+).*/\1/'); [ "$b" -gt "$(cat /tmp/reboot2.t)" ] && echo rebooted` — `stopped hive on inference1; it stays stopped through a reboot until holo hive start`, then, within 10 minutes, `rebooted`.   `exercises: HIVE-008, FLEET-001`
- [ ] 36. Run `hs` — `inference1 stopped pid=None ready ['convergent', 'divergent', 'embed']`. After the reboot the router answers every role and no hive runs, because it was stopped.   `exercises: HIVE-008, HIVE-007, HIVE-010, FLEET-001`
- [ ] 37. Run `HOLO_HIVE_HOST=inference1 holo hive start && hs && hd | diff - /tmp/hive-gate-before.txt && echo same` — `started hive on inference1 (pid <N>, version <short sha>-u1)`, `inference1 idle pid=<N> ready ['convergent', 'divergent', 'embed']`, then `same`. `holo hive start` alone brought the hive back with its waiting delivery.   `exercises: HIVE-008, HIVE-006, HIVE-007, ROLE-001`
- [ ] 38. Cut inference1 off from this Mac by the method the owner chose (for example, Disconnect in inference1's Tailscale menu), then run `for c in 'status --json' 'deliveries --json'; do out=$(HOLO_HIVE_HOST=inference1 holo hive $c 2>&1); rc=$?; echo "$c rc=$rc host_unreachable=$(grep -q host_unreachable <<<"$out" && echo yes || echo no) names_host=$(grep -q inference1 <<<"$out" && echo yes || echo no) counts=$(grep -q -E '"(waiting|failed)"' <<<"$out" && echo yes || echo no)"; done` — within 60 seconds, two lines: `status --json rc=3 host_unreachable=yes names_host=yes counts=no` and `deliveries --json rc=3 host_unreachable=yes names_host=yes counts=no`.   `exercises: HIVE-007, HIVE-008`
- [ ] 39. Reconnect inference1, wait until `ssh -o ConnectTimeout=5 inference1 true` succeeds, then run `hd | diff - /tmp/hive-gate-before.txt && echo same` — `same`. With the host back, the real waiting count returns.   `exercises: HIVE-007, HIVE-008, DLV-001, ROLE-001`
- [ ] 40. First contact — on this Mac as it is, open a new Terminal window (your own login shell, PATH and profile; nothing exported by the steps above) and run `holo hive status --json; echo "exit=$?"`, then `HOLO_HIVE_HOST=inference1 holo hive deliveries --json | python3 -m json.tool | grep -E '"(host|waiting|reason|served_by|deliveryId)"' -A2`. Both commands only read; nothing on this Mac or on inference1 changes. Promise (UC-HIVE-01): "Fulcrum is its own product: it finishes research with the archive unreachable, starts every exchange itself, and is started and stopped with `holo hive start` and `holo hive stop` without touching the archive. Finished research commits locally with its outbox entry. The hive, its database, and its model router run together on one host, `inference1` for now, and neither the laptop nor the holocron device is in its path. Which machine is the host, and which machines serve its models, is configuration. The rules are in [Planning defaults](./11-technical-requirements/00-planning-defaults.md). Covers FR-16." From the first command you see either, if your profile does not set the host, the stderr line `holo hive: host_not_set: HOLO_HIVE_HOST is not set, so no machine was contacted. Set it to the SSH alias of the hive's host, or to local on the host itself.`, the stdout `{"error": "host_not_set", "setting": "HOLO_HIVE_HOST"}` and `exit=2` (the command names the one setting it needs and touches no machine), or your configured host's hive state; from the second, `"host": "inference1"`, `"waiting": 1`, reason `ARCHIVE_UNREACHABLE`, a `served_by` list holding only `inference1` and/or `inference2`, and the deliveryId saved in step 16: the research finished on inference1, its models were served only by the two minis, and it waits there for the archive.   `exercises: HIVE-007`
<!-- TESTING-GATE-END -->

## Tasks

| ID | Title | Agent | Repo | Type | Points | Wave |
|----|-------|-------|------|------|--------|------|
| HIVE-001 | Build the hive's survivor-only database from its own migrations | mastra-implementer | holocron | INFRA | 5 | A |
| HIVE-002 | Prepare inference1 as the hive's host and ship a release to it | mastra-implementer | holocron | INFRA | 5 | A |
| HIVE-003 | Retire the leftover Holocron stack on inference1 after the owner's answer | mastra-implementer | holocron | INFRA | 3 | A |
| ROLE-003 | Every fleet role moves to the two minis and none stays on the Mac | python-implementer | models | FEATURE | 13 | A |
| ROLE-004 | Put the reviewer and verifier weights on inference2 | python-implementer | models | INFRA | 2 | A |
| FLEET-001 | Start inference1's model router at boot and bring it back after a crash, under its own launch job | local-first-daemon-implementer | models | FEATURE | 8 | B |
| HIVE-004 | Give every hive test its own private hive world on inference1 | mastra-implementer | holocron | INFRA | 5 | B |
| HIVE-009 | The host's fresh database holds the device's survivor tables, copied once with a recorded watermark | mastra-implementer | holocron | FEATURE | 5 | B |
| HIVE-010 | Read the hive's router from the fleet document and check its three roles with the key | mastra-implementer | holocron | INFRA | 3 | B |
| ROLE-001 | The minis serve the fleet's roles live: inference1's router answers the hive's three roles from both minis, measured beside implementer | python-implementer | models | FEATURE | 8 | B |
| HIVE-005 | Every model call a hive run makes goes to its host's own router by role and names the pool machine that served it | mastra-implementer | holocron | FEATURE | 8 | C |
| HIVE-006 | A research run finishes on the host's survivor database with the archive unreachable and waits there, committed, for delivery | mastra-implementer | holocron | FEATURE | 8 | C |
| HIVE-007 | `holo hive` checks its host setting first, then reads the hive's state on that host, and refuses by name with no counts when it cannot | mastra-implementer | holocron | FEATURE | 8 | C |
| DLV-001 | Retry a waiting delivery at the archive door on the hive's own clock, and record every attempt no archive answers as ARCHIVE_UNREACHABLE | mcp-implementer | holocron | FEATURE | 3 | D |
| HIVE-008 | `holo hive start` and `holo hive stop` act on the hive's launch job on its host, and a stop holds through a reboot | mastra-implementer | holocron | FEATURE | 8 | D |

**Waves:** A(5) → B(5) → C(3) → D(2) — 4 waves over 15 tasks (≈3.8 at once)

**Dark tasks:** HIVE-004 (A test harness has no behaviour a person can watch: it builds and removes the private hive world that every hive flow test runs in, and its own test proves it on the real host.)

## Source Coverage

`06-uc-hive.md` · `UC-HIVE-01` · `T-HIVE-001` · `T-HIVE-002` · `T-HIVE-003` · `T-HIVE-018` · `T-HIVE-021` (hive half) · `T-HIVE-022` · `T-HIVE-023` · `CAP-HOST-01` · `CAP-DELIV-01` · `CAP-CUT-01` · `00-planning-defaults.md` · `01-architecture-posture.md` · `02-system-components.md` · `03-data-schema.md` · `06-external-dependencies.md` · `08-technical-risks.md` · `11-e2e-testing.md` · `remediation-ledger.md` (CHG-007, CHG-014, CHG-017) · `J-DECOMMISSION` (hive legs) · `J-HIVE-STATUS` (CLI legs)

**Deferred flows:** `FLOW-HIVE01-move-host` and `FLOW-HIVE01-add-fleet-machine` (UC-HIVE-01 AC-5, AC-6) are proved in Sprint 18. **Deferred journeys:** `J-DECOMMISSION` (completes once UC-RETR-01 and UC-RETR-03 exist).

## Capability Coverage

- **CAP-HOST-01**: the run half: boot or `holo hive start`, `HOLO_HIVE_HOST` over SSH, launch jobs, loopback keyed router, port from the fleet document, role check on `/model/info`, a call into the pool, and the serving machine recorded from response headers; supervision; failure modes incl. host unreachable (T-HIVE-022) and host not set (T-HIVE-023). Moving the host and adding a machine belong to Sprint 18.
- **CAP-DELIV-01**: hive side, first hop and first failure mode: a finished run commits locally with its outbox entry; archive unreachable leaves it waiting and retried with backoff under the same deliveryId; an HTTP redirect also reads as `ARCHIVE_UNREACHABLE`, never as a delivery.
- **CAP-CUT-01**: the survivor proof that switching off the device database waits on: real offline research and restart recovery on the fresh host database.

## Blocks

Sprint 06, Sprint 11, Sprint 12, Sprint 15, Sprint 17, Sprint 18 · Dependent on: none

## Cross-Repo Dependencies

| Task | Repo | Depends on | Repo | Boundary contract |
|---|---|---|---|---|
| HIVE-008 | holocron | FLEET-001 | models | fleet-router-launch-job |

## Automated Functional Coverage

| Flow ID | Kind | Gate step(s) | Owner task/AC | Test file/function | Replay |
|---|---|---|---|---|---|
| FLOW-HIVE01-lifecycle-independent | core | 23, 26, 27 | HIVE-008/AC-1 | packages/platform/tests/integration/hive/lifecycle.test.ts :: FLOW-HIVE01-lifecycle-independent | task |
| FLOW-HIVE01-models-from-pool-only | core | 3, 15, 16 | HIVE-005/AC-1 | packages/platform/tests/integration/hive/models-from-pool.test.ts :: FLOW-HIVE01-models-from-pool-only | task |
| FLOW-HIVE01-offline-run | core | 15, 16, 28 | HIVE-006/AC-1 | packages/platform/tests/integration/hive/offline-run.test.ts :: FLOW-HIVE01-offline-run | task |
| FLOW-HIVE01-outbound-only | edge | 19 | HIVE-006/AC-2 | packages/platform/tests/integration/hive/offline-run.test.ts :: FLOW-HIVE01-outbound-only | task |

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

Generated by /kb-sprint-tasks-plan on 2026-11-04T23:02:07Z

- TASK-HIVE-001.md
- TASK-HIVE-002.md
- TASK-HIVE-003.md
- TASK-ROLE-003.md
- TASK-ROLE-004.md
- TASK-FLEET-001.md
- TASK-HIVE-004.md
- TASK-HIVE-009.md
- TASK-HIVE-010.md
- TASK-ROLE-001.md
- TASK-HIVE-005.md
- TASK-HIVE-006.md
- TASK-HIVE-007.md
- TASK-DLV-001.md
- TASK-HIVE-008.md
