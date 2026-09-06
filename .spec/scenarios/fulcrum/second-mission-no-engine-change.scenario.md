---
flow_id: FLOW-FULCRUM-SECOND-MISSION
feature: UC-GATE-01
covers_ucs: [UC-GATE-01]
type: boundary
tier: visible
scope: journey
---
# Second mission instantiates with zero engine code changes

Run `./bin/fulcrum-second-mission-gate.sh`: it applies the sleep-discipline and zone2-training mission folders, runs `holo fulcrum '<goal>'` under each, and asserts both commit. It prints `T-GATE-003: PASS engine_diff_files=0 missions_committed=2` — the git diff over packages/platform/src/fulcrum/, packages/platform/src/mission/, and packages/platform/src/cli/holo.ts between the two instantiations is empty, proving mission #2 was created purely from mission-folder data.
