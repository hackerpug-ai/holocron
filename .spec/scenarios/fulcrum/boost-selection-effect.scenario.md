---
flow_id: FLOW-FULCRUM-BOOST-SELECTION-EFFECT
feature: UC-GATE-03
covers_ucs: [UC-GATE-03]
type: happy_path
tier: visible
scope: journey
---
# Boost selection effect: a boost verdict raises the candidate's selection priority

Run `holo fulcrum verdict <runId> boost` for a candidate, then let the selector choose the
next work item: the boosted candidate is selected sooner than it would have been without
the boost, under an otherwise identical ledger state.
