---
flow_id: FLOW-FULCRUM-WIP-ONE-ENFORCED
feature: UC-GATE-03
covers_ucs: [UC-GATE-03]
type: boundary
tier: visible
scope: task
---
# WIP=1 enforced: a second candidate cannot enter active build

With one candidate already occupying active build, run
`holo fulcrum verdict <runId> advance` for a second candidate: the command returns the
literal rejection status for a WIP violation, the second candidate's stage is unchanged,
and WIP stays at exactly 1 active build.
