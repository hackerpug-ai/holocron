---
flow_id: FLOW-FULCRUM-PROBE-GATED-VALIDATION
feature: UC-GATE-03
covers_ucs: [UC-GATE-03]
type: error_handling
tier: visible
scope: task
---
# Probe-gated validation: advance to validated requires a recorded probe

Run `holo fulcrum verdict <runId> advance` toward validated for a candidate with no
recorded reality-probe result: the command returns the literal rejection status requiring
a probe. After `holo fulcrum probe <candidateId>` records a `probes` row for that
candidate, the same advance is accepted.
