---
sequence: 7
timeline: Phase 7
prd: ../..
planned_from_roadmap_sha: 8f3c1bd7a3d7f4ec0d07b4b1fa27af32bf49787b82c10f956e8d4e2becce63ee
planned_from_source_sha: fcf04b1901d329b83f1e4340e4d9e12939b7e72e
source_kind: git-head
planned_at: 2026-11-05T04:07:54Z
integration_schedule:
  version: "1"
---

# Sprint 7: Ship Updates Without Readers Noticing, And Hear About Trouble

**Proposed by:** `cloudflare-workers-planner` (7 tasks) · `mcp-planner` (2 tasks) · `mastra-planner` (1 tasks) · `nextjs-planner` (3 tasks) · `ghactions-planner` (consulted; no task: no CI lane changes)

**Plan approval:** owner-delegated on 2026-11-04. The owner answered the planning questions with "just do your job", so the planning session approved "Commit this sprint?" and "Write task files?" on the owner's behalf. The owner questions below were not answered by that delegation and stay open.

## Human Testing Gate

**Gate:** Done means the operator can change either product without a reader failing once and is told within five minutes when the pages or the door break, proven by one drill: a 10-second poll of a live share link shows zero failed opens through the hive update and the website promotions (steps 15–32 and 41), while steps 18–20 prove the promotion gate rejects a deliberately broken archive upload (previous version still serving), after which editing the production canary page to answer HTTP 200 without its marker raises exactly one `holocron: WRONG CONTENT` message and breaking only the archive door raises exactly one `holocron: DOOR` message, each in the alert channel within 5 minutes.
**Entrypoint:** Public reader `/d/<token>` poll (PRD surface 1), operator CLI `holo hive stop|start` (surface 4), agent door called by a real MCP client (surface 3), and the `holocron-monitor` alert the operator receives (surface 5).
**Before:** Observed 2026-11-04 at holocron fcf04b190 (the pack named 8d5ae5f56; main moved). `test -d packages/monitor` fails: there is no monitor. packages/archive/package.json has `"deploy": "wrangler deploy"` and no promote, versions-upload or rollback script; AGENTS.md § Archive Worker tells the operator to run `npx wrangler deploy --env preview` then `npx wrangler deploy`, with no check in between. `wrangler deployments status` shows production holocron-archive at (100%) 39f674f2-b523-4ade-8be3-00f7043ac442 and holocron-archive-preview at (100%) 3b458124-d1bc-4638-8a85-1ade6ccc5563 (the preview one moves as Sprint 02 deploys). packages/web deploys with `vinext build && wrangler deploy`. `./bin/holo hive status` prints `unknown command: hive`. .github/workflows holds archive-door.yml (on push and pull_request) and no workflow that deploys to production or watches production. `https://docs.holocrnlib.com/d/mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` answers 200 with the title `The Factory as One Harness Runtime — Wrapping the DeepSeek Harness into a Governed Software Factory`; `https://holocron-archive.justin-d51.workers.dev/mcp` answers 401 to an unkeyed call. `packages/web/scripts/poll-circulating-token.sh` sleeps a fixed 1 second and discards the body (`curl -s -o /dev/null`), so it records only the status and cannot honour a 10-second interval or catch a 200 with the wrong content. Nothing probes either address, so a break of either raises no message anywhere.
**Demonstrates:** UC-ARCH-05

**Owner questions (answer before START):** Where should the monitor send its alerts? Name the receiver (for example an ntfy topic, or another webhook) and say who keeps its secret address. Also say whether one channel is enough, or whether a second should be added in case the first is down. — needed by MON-003, MON-004, MON-005; May the drill, in one window of about 60 minutes, do all of these to production: (1) edit the canary page so it answers 200 without its marker for about 6 minutes, then restore it; (2) break the production archive door for about 6 minutes by deploying a version with a blank public address past the promotion check, then roll it back with one command; (3) promote one good archive version to full traffic in steps and roll it back; (4) upload a broken website version to the live site (it takes no readers and is removed) and then promote one good, rebuilt website version; (5) stop, update and start Fulcrum on kamino for about 3 minutes, which may cut off a research run in progress? If yes, when? — needed by SHIP-001, MON-003, MON-004, RDR-001, RDR-003, HUPD-001, DPRB-002; May the plan create one new public document titled `Holocron health canary` in your production library through today's agent door, share it at a link only the health watch uses, and let the drill edit it? It holds no private text. Note it adds one row to your library and one share link, so the counts `67` in the later migration sprints read `68` if this sprint runs first. — needed by RDR-001, MON-003; May the plan add two read-only clients to the production agent door? `monitor` is used by the health watch, with its secret stored only inside the monitor Worker. `promotion` is used by the check that runs on your laptop before an archive update goes live, with its secret kept in the repo's ignored `.env` as `HOLO_KEY_PROMOTION` (or in your password manager if you prefer). Both can only read, and each can be revoked alone with `holo clients revoke <name>`. — needed by DPRB-001, DPRB-002, MON-003, SHIP-001; Should an update to the website itself (the holocron-web Worker behind docs.holocrnlib.com) follow the same rule as an archive update: tried first on the canary page, and refused if it breaks it? If yes, this sprint uploads trial versions of the live website that take no readers, and switches the live site once to a rebuilt copy of today's code. — needed by RDR-003; Should the pages-down alert also be proven on production, by stopping the device's public origin for about 4 minutes so every share link fails for that time? The plan's default is NO: the pages-down alert is proven on a throwaway copy of the pages with a real monitor, a real cron and a real receiver, and production is only broken in the ways that harm no reader (the canary content and the door). — needed by MON-003; Apart from the one drill window in question 2, may two of this sprint's checks touch production each time they run while the work is built and reviewed (a few runs each)? The canary check changes the canary page so it answers without its marker for up to 2 minutes, then changes it back. The website check uploads a broken trial version of the live website (it takes no readers and is removed), then switches the live website to a rebuilt copy of the code under review. — needed by RDR-001, RDR-003

## Human Test Deliverable

**Test Steps:** *(43 — each runnable by a stranger verbatim; step 43 is first contact)*

<!-- TESTING-GATE-START -->
- [ ] 1. In one terminal on the operator Mac run `cd ~/Projects/holocron && set -a && . ./.env && set +a && export HIVE_HOST=kamino HOLO_HIVE_HOST="$HIVE_HOST" READER_TOKEN=mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328 && test -n "$HOLO_KEY_MCP" && test "$HIVE_HOST" = kamino && hs() { HOLO_HIVE_HOST="$HIVE_HOST" ./bin/holo hive status --json | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["host"], d["state"], "pid=%s" % d["pid"], d["router"]["state"], sorted(k for k,v in d["router"]["roles"].items() if v))'; }; dep() { for p in archive web; do (cd ~/Projects/holocron/packages/$p && npx wrangler deployments list --json 2>/dev/null | python3 -c "import json,sys; d=json.load(sys.stdin)[-1]; print('$p', d['id'], ' '.join(sorted(v['version_id'] for v in d['versions'])))"); done; }; hs` — `kamino idle pid=<N> ready ['convergent', 'divergent', 'embed']`. Every later step runs in this terminal. The research product runs on its host `$HIVE_HOST`, and the reader link is a real circulating share token. The same terminal loads the ignored `.env` without echoing it, so the archive key is exported as `HOLO_KEY_MCP` for the canary commands in steps 3, 33, 36 and 38.   `exercises: none`
- [ ] 2. Run `export ALERT_POLL_URL='<the read address of the alert channel the owner named, ending in ?poll=1; for ntfy: https://ntfy.sh/<topic>/json?poll=1>'; alerts() { curl -s "${ALERT_POLL_URL}&since=$1" | python3 -c 'import json,sys; [print(m["time"], m.get("title","")) for m in map(json.loads, filter(str.strip, sys.stdin)) if m.get("event")=="message"]'; }; alerts 15m | grep -c 'holocron: '` — `0`. The alert channel holds no `holocron: ` message from the last 15 minutes, so every count below starts from a quiet channel.   `exercises: none`
- [ ] 3. With `CANARY_TOKEN` exported (the value `node packages/web/scripts/canary-page.mjs create` printed once when RDR-001 landed, recorded in its `## Handoff`) run `export CANARY_TOKEN; node packages/web/scripts/canary-page.mjs status` — `canary https://docs.holocrnlib.com/d/<CANARY_TOKEN>: 200, marker holocron-canary-serving present`, exit 0. The dedicated canary page exists on the production reader, is not one of the circulating links, and carries its marker.   `exercises: RDR-001`
- [ ] 4. Open `https://docs.holocrnlib.com/d/$CANARY_TOKEN` in a private browser window and take a screenshot — the heading reads `Holocron health canary` and a paragraph reads exactly `holocron-canary-serving`.   `exercises: RDR-001`
- [ ] 5. Run `pnpm -C packages/monitor run deploy` — the deploy succeeds. The monitor ships from its own folder with its own database, and nothing in the output names `holocron-archive`.   `exercises: MON-001`
- [ ] 6. Run `sleep 90; pnpm -C packages/monitor run status; echo "exit=$?"` — a line `monitor UNCONFIGURED (missing: ALERT_WEBHOOK_URL, CANARY_URL, DOOR_PROBE_KEY)` and then `exit=1`. A monitor that has no secrets says so by name and does not look healthy.   `exercises: MON-004, MON-003`
- [ ] 7. Put the monitor's door key straight into its secret store without showing it: run `K=$(bin/holo clients issue monitor --scopes archive:read | sed -n 's/^secret: //p') && test -n "$K" && printf %s "$K" | pnpm -C packages/monitor exec wrangler secret put DOOR_PROBE_KEY; unset K` — wrangler prints `Success! Uploaded secret DOOR_PROBE_KEY`, and no line containing `holo_` appears on screen. This is the only place the `monitor` client is created.   `exercises: DPRB-001, MON-001`
- [ ] 8. Run `printf %s "https://docs.holocrnlib.com/d/$CANARY_TOKEN" | pnpm -C packages/monitor exec wrangler secret put CANARY_URL; pnpm -C packages/monitor exec wrangler secret put ALERT_WEBHOOK_URL` (paste the alert channel's publish address when asked), then `pnpm -C packages/monitor exec wrangler secret list | python3 -c 'import json,sys; print(sorted(s["name"] for s in json.load(sys.stdin)))'` — `['ALERT_WEBHOOK_URL', 'CANARY_URL', 'DOOR_PROBE_KEY']`. The three secrets are set by name and no value was printed.   `exercises: MON-001`
- [ ] 9. Run `sleep 150; pnpm -C packages/monitor run status; echo "exit=$?"` — the lines `pages ok` and `door ok`, a line `last probe <N>s ago` with N at most 120, a line `heartbeat none yet` or a heartbeat line, and `exit=0`. The monitor probes the canary page and the production door on its own cron.   `exercises: MON-003, MON-004, DPRB-001`
- [ ] 10. Run `bin/holo clients list | grep '^monitor '; sleep 120; bin/holo clients list | grep '^monitor '` — two lines, each reading `monitor`, MAY `read`, a LAST USED UTC time and no REVOKED date; the second LAST USED is at least 1 minute later than the first. The deployed monitor opens the production door with its own key every minute.   `exercises: DPRB-001`
- [ ] 11. Run `timeout 100 pnpm -C packages/monitor exec wrangler tail --format json | grep -m1 -o '"cron":"[^"]*"'` — `"cron":"* * * * *"`. A real scheduled invocation of the monitor was seen in production at its declared cadence, which closes the open question of what fires the cron.   `exercises: MON-003`
- [ ] 12. Run `rm -rf /tmp/s6-mon && pnpm -C packages/monitor exec wrangler deploy --dry-run --outdir /tmp/s6-mon >/dev/null 2>&1; grep -c -E 'inference1|inference2|kamino|tail011a51|HOLO_HIVE_HOST' /tmp/s6-mon/index.js` — `0`. The monitor bundle names no Fulcrum host, so it cannot probe the research product.   `exercises: MON-003`
- [ ] 13. Put the pre-promotion check's key into the ignored `.env` without showing it: run `K=$(bin/holo clients issue promotion --scopes archive:read | sed -n 's/^secret: //p') && test -n "$K" && printf 'HOLO_KEY_PROMOTION=%s\n' "$K" >> .env; unset K; grep -c '^HOLO_KEY_PROMOTION=holo_' .env` — `1`, no secret on screen. `bin/holo clients list | grep -E '^(monitor|promotion) '` prints two rows, both MAY `read`.   `exercises: DPRB-002`
- [ ] 14. Rehearse the whole drill on throwaway Workers first: run `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` — the run takes about 25 minutes and ends with `1 passed`; its log shows `poll: 0 failed of <N>`, `promotion: refused`, `hive: stopped then started`, one `holocron: WRONG CONTENT` and one `holocron: DOOR` message each inside 300 seconds. Nothing in production was touched.   `exercises: MON-005, MON-002, MON-003, SHIP-001, HUPD-001`
- [ ] 15. Run `mkdir -p .tmp/sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble && (POLL_INTERVAL_SECONDS=10 POLL_EXPECT='The Factory as One Harness Runtime' POLL_MAX_SECONDS=7200 bash packages/web/scripts/poll-circulating-token.sh "$READER_TOKEN" docs.holocrnlib.com > .tmp/sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble/drill-poll.log 2>&1 &); sleep 25; tail -2 .tmp/sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble/drill-poll.log` — two lines, each `<UTC time> 200`. A live share link is now opened every 10 seconds, and a sample that answers 200 without its expected text would end `content-mismatch` instead. It runs to the last-but-one step. RDR-002 supplies `POLL_INTERVAL_SECONDS` and `POLL_EXPECT`; without it today's script sleeps 1 second and records only the status.   `exercises: RDR-002, HUPD-001`
- [ ] 16. Run `dep | tee /tmp/s06-deploys-before.txt; PREV=$(awk '$1=="archive"{print $3}' /tmp/s06-deploys-before.txt); echo "PREV=$PREV"` — two lines `archive <deployment id> <version id>` and `web <deployment id> <version id>`, then `PREV=<the archive version id>`. These are the versions serving before the bad upload.   `exercises: SHIP-001`
- [ ] 17. Run `node packages/archive/scripts/check-forward-only-migrations.mjs; echo "exit=$?"; rm -rf /tmp/s6-mig && cp -R packages/archive/migrations /tmp/s6-mig && echo 'ALTER TABLE documents DROP COLUMN title;' > /tmp/s6-mig/0099_drop_title.sql && node packages/archive/scripts/check-forward-only-migrations.mjs --dir /tmp/s6-mig; echo "exit=$?"` — first `forward-only ok: <N> migrations` and `exit=0`, then `FORWARD-ONLY REFUSED 0099_drop_title.sql: DROP COLUMN` and `exit=1`. The real migrations only add, and a migration that drops a column is refused.   `exercises: SHIP-002`
- [ ] 18. Run `pnpm -C packages/archive run promote -- --var 'PUBLIC_DOCS_ORIGIN: '; echo "exit=$?"` — the output names the uploaded candidate version id and its Version Preview URL, then `default deny: FAIL expected HTTP 401 KEY_UNKNOWN, got HTTP 500`, `handshake: FAIL DOOR_HTTP HTTP 500`, `candidate door: FAIL`, `PROMOTION REFUSED: <candidate id> was not deployed`, and `exit=1`. A deliberately broken archive version (its public address variable is blank, so the door answers 500) was uploaded, judged on its own address and refused.   `exercises: SHIP-001, DPRB-002`
- [ ] 19. Run `dep | diff - /tmp/s06-deploys-before.txt && echo same` — `same`. The refused version took no traffic and created no deployment of the archive Worker or of the website Worker.   `exercises: SHIP-001`
- [ ] 20. Run `set -a; source .env; set +a; DOOR_TARGET_KEY=$HOLO_KEY_PROMOTION pnpm -C packages/archive run check:candidate-door https://holocron-archive.justin-d51.workers.dev/mcp | grep -E '^(default deny|handshake|stateless|admission):'` — four lines: `default deny: ok 401 KEY_UNKNOWN`, `handshake: ok holocron-archive`, `stateless: ok no mcp-session-id`, `admission: ok KEY_SCOPE_MISSING archive:write`. A real MCP client finds the previous version still serving at the production door. The `catalog` line is left out on purpose: it compares the door with this checkout's tool list, which the previous version may predate, and the promotion step is where that list is promoted.   `exercises: DPRB-002, SHIP-001`
- [ ] 21. Run `grep -cv ' 200$' .tmp/sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble/drill-poll.log` — `0`. The share link has not failed once since the poll began. (Today the share pages are served from the device, so this line is context for the refused upload, not its proof; the proof is the two steps above. The website Worker is protected in the next three steps.)   `exercises: RDR-002, SHIP-001`
- [ ] 22. Run `node packages/web/scripts/promote-web-version.mjs --var ORIGIN_BASE_URL:https://origin-docs.invalid; echo "exit=$?"` — the upload succeeds, then the last line reads `refused <candidate id>: canary answered 502, expected 200 with holocron-canary-serving; readers stay on <previous id>` and `exit=1`. A broken website version was tried on the canary page and refused before any reader reached it.   `exercises: RDR-003`
- [ ] 23. Run `pnpm -C packages/web exec wrangler deployments status` — the `Version(s):` block has exactly one line, `(100%) <previous id>` (the id the refusal named), and the refused `<candidate id>` is not listed.   `exercises: RDR-003`
- [ ] 24. Run `node packages/web/scripts/promote-web-version.mjs; echo "exit=$?"` — it prints `promoted <new id>: canary answered 200 with holocron-canary-serving`, then `rollback: pnpm -C packages/web exec wrangler rollback <previous id>`, and `exit=0`; `pnpm -C packages/web exec wrangler deployments status` then lists only `(100%) <new id>`. A good website version moved to readers only after it served the canary.   `exercises: RDR-003`
- [ ] 25. Run `set -a; source .env; set +a; pnpm -C packages/archive run promote; echo "exit=$?"` — `candidate door: PASS`, then `10%: candidate door: PASS`, `50%: candidate door: PASS`, `100%: candidate door: PASS`, a line `PROMOTED <new version id>`, and `exit=0`. A good candidate passes its own-address check and then moves to full traffic in steps, checked after each.   `exercises: SHIP-001, DPRB-002`
- [ ] 26. Run `pnpm -C packages/archive exec wrangler rollback "$PREV" --message 'sprint-06 drill: back to the previous version'; pnpm -C packages/archive exec wrangler deployments status 2>/dev/null | grep -c "(100%) $PREV"` — `1`. One command put the previous production archive version back at 100%.   `exercises: SHIP-001`
- [ ] 27. Run `pnpm -C packages/monitor run status -- --since 30m; echo "exit=$?"` — a line `probes since 30m: <N> (failed 0)` with N at least 25, `pages ok`, `door ok`, and `exit=0`. The monitor, deployed apart from the archive and the website, kept probing every minute through the refused upload, the promotions and the rollback.   `exercises: SHIP-001, MON-004`
- [ ] 28. Run `dep > /tmp/s06-deploys-hive.txt; HOLO_HIVE_HOST="$HIVE_HOST" ./bin/holo hive stop && hs` — `stopped hive on $HIVE_HOST; the unit is disabled until holo hive start`, then `$HIVE_HOST stopped pid=None ready ['convergent', 'divergent', 'embed']`.   `exercises: HUPD-001`
- [ ] 29. Run `HOLO_HIVE_HOST="$HIVE_HOST" bash scripts/hive-release.sh --id "$(git rev-parse --short HEAD)-s06"` — `released <short sha>-s06 to $HIVE_HOST`. A new version of Fulcrum reached its host and nothing started.   `exercises: HUPD-001`
- [ ] 30. Run `HOLO_HIVE_HOST="$HIVE_HOST" ./bin/holo hive start && hs` — `started hive on $HIVE_HOST (pid <N>, version <short sha>-s06)`, then `$HIVE_HOST idle pid=<N> ready ['convergent', 'divergent', 'embed']`.   `exercises: HUPD-001`
- [ ] 31. Run `dep | diff - /tmp/s06-deploys-hive.txt && echo same` — `same`. Stopping, updating and starting Fulcrum created no deployment of the archive Worker or of the public pages' Worker.   `exercises: HUPD-001`
- [ ] 32. Run `grep -cv ' 200$' .tmp/sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble/drill-poll.log` — `0`. Across the refused archive upload, both website and archive promotions, the rollback, and the Fulcrum stop, update and start, the share link failed zero times and never showed different content.   `exercises: HUPD-001, RDR-002, RDR-003, SHIP-001`
- [ ] 33. Run `export HOLO_KEY_MCP='<the MCP key in .env or your password manager>' CANARY_DOCUMENT_ID='<the document id canary-page.mjs create printed when RDR-001 landed>'; T_WC=$(date +%s); node packages/web/scripts/canary-page.mjs break` — `canary edited: marker removed`, then within 120 seconds `canary https://docs.holocrnlib.com/d/<CANARY_TOKEN>: 200, marker holocron-canary-serving absent`, exit 0. The production canary page now answers HTTP 200 without its marker. Where to get them: `HOLO_KEY_MCP` is in the ignored `.env` or your password manager; `CANARY_DOCUMENT_ID` is the value `canary-page.mjs create` printed once when RDR-001 landed.   `exercises: RDR-001, MON-003`
- [ ] 34. Reload the private window from the canary screenshot step and take a screenshot — the heading still reads `Holocron health canary`, the paragraph reads `Canary drill in progress: the health marker is removed on purpose.`, and `holocron-canary-serving` appears nowhere on the page.   `exercises: RDR-001`
- [ ] 35. Run `sleep 330; alerts $T_WC | awk -v t=$T_WC '/holocron: WRONG CONTENT/ {n++; if ($1-t<=300) ok++} END {print n+0, ok+0}'; alerts $T_WC | grep -c 'holocron: PAGES'` — `1 1` (exactly one `holocron: WRONG CONTENT` message, delivered within 300 seconds of the edit) and then `0` (no message that says the pages are down).   `exercises: MON-003`
- [ ] 36. Run `node packages/web/scripts/canary-page.mjs restore; sleep 210; alerts $T_WC | grep -c 'holocron: RECOVERED'` — `canary edited: marker restored`, then within 120 seconds `canary https://docs.holocrnlib.com/d/<CANARY_TOKEN>: 200, marker holocron-canary-serving present`, then `1`. Restoring the marker ends the incident with one recovery message.   `exercises: RDR-001, MON-003`
- [ ] 37. Run `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages` — about 6 minutes, ending `1 passed`; its log shows `target page stopped (503)`, one `holocron: PAGES` message received `<N>`s after the first failed probe with N at most 300, and `single failed probe: 0 messages`. Here the pages that stop are a throwaway target page on its own Worker, watched by a throwaway copy of the monitor on its real cron with a real receiver; the production reader is NOT stopped, because the only way to fail it for real is to take every reader's link down (see the owner's choice in the plan).   `exercises: MON-003, MON-002`
- [ ] 38. Run `T_DR=$(date +%s); BROKEN=$(pnpm -C packages/archive exec wrangler versions upload --var 'PUBLIC_DOCS_ORIGIN: ' 2>&1 | sed -n 's/^Worker Version ID: *//p'); pnpm -C packages/archive exec wrangler versions deploy "$BROKEN@100" -y >/dev/null 2>&1; set -a; source .env; set +a; DOOR_TARGET_KEY=$HOLO_KEY_PROMOTION pnpm -C packages/archive run check:candidate-door https://holocron-archive.justin-d51.workers.dev/mcp | grep -E '^(handshake|candidate door)'; node packages/web/scripts/canary-page.mjs status` — `handshake: FAIL DOOR_HTTP HTTP 500` and `candidate door: FAIL`, then `canary https://docs.holocrnlib.com/d/<CANARY_TOKEN>: 200, marker holocron-canary-serving present`. The production door alone is now broken, by hand and past the promotion gate on purpose, while the pages still answer 200.   `exercises: DPRB-002, SHIP-001, RDR-001`
- [ ] 39. Run `sleep 330; alerts $T_DR | awk -v t=$T_DR '/holocron: DOOR/ {n++; if ($1-t<=300) ok++} END {print n+0, ok+0}'; alerts $T_DR | grep -c -E 'holocron: (PAGES|WRONG CONTENT)'` — `1 1` (exactly one `holocron: DOOR` message within 300 seconds) and then `0` (the pages were not reported).   `exercises: MON-003, DPRB-001`
- [ ] 40. Run `pnpm -C packages/archive exec wrangler rollback "$PREV" --message 'sprint-06 drill: door restored'; sleep 150; alerts $T_DR | grep -c 'holocron: RECOVERED'; pnpm -C packages/monitor run status | grep '^door'` — `1` and then `door ok`. One command restored the door and the incident ended with one recovery message.   `exercises: SHIP-001, MON-003, DPRB-001`
- [ ] 41. Run `pkill -f poll-circulating-token.sh; grep -cv ' 200$' .tmp/sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble/drill-poll.log; grep -c . .tmp/sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble/drill-poll.log` — `0`, then a count of at least 150. The share link opened on every 10-second poll through the whole drill, with its expected content: a sample that answered anything but 200, or 200 without its heading, would have been counted.   `exercises: HUPD-001, SHIP-001, RDR-002, RDR-003, RDR-001, MON-003, DPRB-001`
- [ ] 42. Run `alerts 3h | awk '{ $1=""; print }' | grep '^ holocron: ' | sort | uniq -c` — `1  holocron: DOOR`, `2  holocron: RECOVERED`, `1  holocron: WRONG CONTENT`. The drill raised exactly one message per production break and one recovery per break, and nothing else.   `exercises: MON-003, DPRB-001`
- [ ] 43. First contact — on your own Mac as it is (your real home folder and your real Cloudflare login, nothing seeded), the day after the previous step and after 15:00 UTC, run `cd ~/Projects/holocron && pnpm -C packages/monitor run status` and then open the alert app you chose on your phone. Promise (UC-ARCH-05): "Each product updates on its own with the previous version kept serving, and a health watch probes from outside so trouble is minutes old, not days. Covers FR-30 and FR-31." You should see `monitor alive`, `pages ok`, `door ok`, a line `last probe <N>s ago` with N at most 120, and a line `heartbeat <UTC time> (<H> h ago)` with H below 26; the phone shows a message titled `holocron-monitor alive` from today. Stop here: run no `canary-page`, `promote`, `deploy` or `hive` command, because the point is to see that the watch has been running on its own, unattended, since the drill.   `exercises: MON-004`
<!-- TESTING-GATE-END -->

**NAMES:** Sprint 03's HIVE-004 harness (the private hive world) is the source of record for the host name; where Sprint 03's roadmap prose and HIVE-004 disagree, HIVE-004 wins and `HIVE_HOST` takes its value from it.

## Tasks

| ID | Title | Agent | Type | Points | Wave |
|----|-------|-------|------|--------|------|
| DPRB-002 | An archive candidate's door is judged on its own version URL by a real MCP client before it may take traffic | mcp-implementer | FEATURE | 5 | A — BLOCKED |
| HUPD-001 | Fulcrum updates on its host while a share link keeps opening with the same bytes | mastra-implementer | FEATURE | 3 | A — BLOCKED |
| MON-001 | holocron-monitor exists as its own deploy unit with its own database, cron schedules and deploy command | cloudflare-workers-implementer | INFRA | 3 | A |
| MON-005 | One scripted rehearsal proves a refused archive upload, a hive stop and start, a wrong-content page and a door-only break against real throwaway Workers | cloudflare-workers-implementer | FEATURE | 5 | A — BLOCKED |
| RDR-001 | The production canary page shows its content marker, and the operator can remove and restore it | nextjs-implementer | FEATURE | 3 | A — BLOCKED |
| RDR-002 | The share-link poller fails a sample that answers 200 without the expected text, at a chosen interval | nextjs-implementer | INFRA | 2 | A |
| SHIP-002 | A migration that drops, renames or retypes anything is refused before it can ship | cloudflare-workers-implementer | FEATURE | 2 | A |
| DPRB-001 | The monitor's door probe opens the archive door as a real MCP client with its own key and names every way the door can fail | mcp-implementer | FEATURE | 3 | B |
| MON-002 | A run-scoped monitor stack of real Workers (monitor, target, sink, own database) can be built, driven and torn down by a test | cloudflare-workers-implementer | INFRA | 5 | B |
| RDR-003 | A holocron-web update reaches readers only after its candidate serves the canary page | nextjs-implementer | FEATURE | 5 | B — BLOCKED |
| SHIP-001 | A broken archive version is refused at the promotion gate, the previous version keeps serving, and a good one moves to full traffic in steps | cloudflare-workers-implementer | FEATURE | 8 | B — BLOCKED |
| MON-003 | A page that stops serving, serves the wrong thing, or a door that stops answering reaches the operator as one named message within five minutes | cloudflare-workers-implementer | FEATURE | 8 | C — BLOCKED |
| MON-004 | The monitor sends its own daily sign of life, and a silent or unconfigured monitor says so | cloudflare-workers-implementer | FEATURE | 3 | D — BLOCKED |
| FIX-GATE-06-1 | The two gate steps' quoted drill lines exist, printed from what the runs observed, and the J-OPERATE poll carries the page's expected text | cloudflare-workers-implementer | FIX | 2 | D — REMEDIATION |

**Waves:** A(7) → B(4) → C(1) → D(1) — 4 waves over 13 tasks (≈3.2 at once). **Blocked by unanswered owner questions (do not dispatch until the owner answers):** DPRB-002, HUPD-001, MON-003, MON-004, MON-005, RDR-001, RDR-003, SHIP-001. **Can land without the answers:** SHIP-002, MON-001, RDR-002, DPRB-001; MON-002 has no owner question but needs MON-001's stack.

**Dark tasks:** none

## Source Coverage

`04-uc-arch.md` · `UC-ARCH-05` · `T-ARCH-019` · `T-ARCH-020` · `T-ARCH-021` · `T-ARCH-022` · `CAP-DEPL-01` · `00-planning-defaults.md` (Five-minute receipt bound) · `01-architecture-posture.md` (stance 9) · `02-system-components.md` (holocron-monitor row) · `08-technical-risks.md` (risk 20; scheduler identification) · `09-capability-chains.md` (CAP-DEPL-01) · `11-e2e-testing.md` (CI lanes) · `remediation-ledger.md` (CHG-008) · `J-OPERATE`

**Deferred journeys:** none.

## Capability Coverage

- **CAP-DEPL-01**: Whole chain: separate monitor Worker, per-minute probe, alert after two consecutive failures inside the five-minute receipt bound, daily heartbeat, door and wrong-content alerts; `wrangler versions upload` preview, door contract suite and monitor probe on the version URL, gradual promotion, `wrangler rollback`, forward-only schema.

## Blocks

Sprint 08 · Dependent on: Sprint 03 (`holo hive start|stop`, `scripts/hive-release.sh`, the private hive world on `kamino`)

## Automated Functional Coverage

| Flow ID | Kind | Gate step(s) | Owner task/AC | Test file/function | Replay |
|---|---|---|---|---|---|
| FLOW-ARCH05-broken-deploy-previous-serves | edge | 15, 16, 18, 19, 20, 21, 41 | SHIP-001/AC-1 | packages/archive/tests/sprint-06/promotion-gate.e2e.test.ts :: FLOW-ARCH05-broken-deploy-previous-serves | task |
| FLOW-ARCH05-fulcrum-update-link-live | core | 15, 31, 32, 41 | HUPD-001/AC-1 | packages/platform/tests/integration/hive/update-link-live.test.ts :: FLOW-ARCH05-fulcrum-update-link-live | task |
| FLOW-ARCH05-health-alert-pages | core | 37 | MON-003/AC-1 | packages/monitor/tests/integration/page-alerts.test.ts :: FLOW-ARCH05-health-alert-pages | task |
| FLOW-ARCH05-wrong-content-alert | edge | 33, 34, 35, 36 | MON-003/AC-2 | packages/monitor/tests/integration/page-alerts.test.ts :: FLOW-ARCH05-wrong-content-alert | task |
| J-OPERATE | core | 14-42 | MON-005 | packages/archive/tests/sprint-06/j-operate.e2e.test.ts :: J-OPERATE | post-integration |
| setup | setup | 1-13 | none | none | dark — operator setup steps |
| first-contact | manual | 43 | none | none | manual — first contact by a stranger |

**Note:** steps 28–30 are human-only production legs; HUPD-001/AC-1 runs against a private home.

## Holdouts

| Repository | Boundary | selection_id | Selection digest | Exposure |
|---|---|---|---|---|
| holocron | integrated | `sel-182f4fbaa88266c3` | `e98038baaae6a8b17d98fc86c636e759fe79a661c13e608186cc929fa1d350e8` | cooperative_unexposed |

Sprint slug: `sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble`. Mode: shadow. Authored from this sprint's public promise map (ROADMAP.md, Sprint 07 "Holdout Promise Map"), the PRD's approved text, and this sprint's holdout scenarios. The integrated cases run against the integrated sprint. Each selected obligation has one positive, targeted-negative, preserve and alternative-valid case: 20 integrated cases. Observed on run-scoped throwaway Workers, preview archive versions and a private hive world; production is written only inside the drill's declared window (owner question 2).

Selected obligations, integrated boundary:

- `OBL-ARCH-05-1/1`: Updating Fulcrum never interrupts or changes what a share link shows.
  - Preserve: The link keeps showing its own document and figures
  - Preserve: Withdrawn links stay withdrawn
  - Preserve: Finished research waiting on the host is not lost by the update
- `OBL-ARCH-05-2/1`: A failed or rejected archive update leaves the previous working version serving readers.
  - Preserve: A later good update can still be promoted
  - Preserve: The working share page stays working while the bad update is refused
  - Preserve: The monitor keeps watching through the bad update
- `OBL-ARCH-05-3/1`: When the public pages or the agent door stop serving correctly, the operator is told promptly, and the message says which one broke.
  - Preserve: A healthy system raises no message
  - Preserve: A single passing hiccup does not raise a message
  - Preserve: A door-only failure is reported as the door, not as the pages
- `OBL-ARCH-05-4/1`: A page that answers normally but shows the wrong content is caught and reported, and is distinguishable from a page that is down.
  - Preserve: A down page still produces its own, different message
  - Preserve: A page with the right content raises no message
- `OBL-ARCH-05-5/1`: A bad archive update cannot silence the watch that is meant to report it.
  - Preserve: The watch keeps probing through the update
  - Preserve: The watch has no access to anything the operator did not give it

Deferred: `OBL-ARCH-05-6/1` (the monitor's daily sign of life): it needs the monitor to have run for a day, which a single-sitting drill cannot show; the first-contact step checks it after a day. No cases.

## Task Detail Files

Generated by /kb-sprint-tasks-plan on 2026-11-05T04:27:57Z

- TASK-DPRB-002.md
- TASK-HUPD-001.md
- TASK-MON-001.md
- TASK-MON-005.md
- TASK-RDR-001.md
- TASK-RDR-002.md
- TASK-SHIP-002.md
- TASK-DPRB-001.md
- TASK-MON-002.md
- TASK-RDR-003.md
- TASK-SHIP-001.md
- TASK-MON-003.md
- TASK-MON-004.md
