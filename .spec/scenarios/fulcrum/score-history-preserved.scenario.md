---
flow_id: FLOW-FULCRUM-SCORE-HISTORY-PRESERVED
feature: UC-LED-06
covers_ucs: [UC-LED-06, UC-LED-01]
type: edge_case
tier: visible
scope: task
---
# Score history preserved across migration, re-assay, rescore, and service restart

After migration 0045 and the full sprint-03 sequence, load holocron_nonprod credentials (`set -a; source .env; set +a`) and run `psql "$DATABASE_URL" -tAc 'select (select count(*) from belief_scores) = (select count(*) from belief_scores where contract_version is not null);'` — it prints `t`: every historical row is stamped and none were dropped. Then `launchctl kickstart -k gui/$(id -u)/holocron-mastra` (local restart only, exit code 0) and `./bin/holo fulcrum:brief sleep-discipline` still regenerates a brief containing `Movers` — history and the cycle substrate survived.
