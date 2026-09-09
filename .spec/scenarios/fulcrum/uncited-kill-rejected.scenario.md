---
flow_id: FLOW-FULCRUM-UNCITED-KILL-REJECTED
feature: UC-GATE-03
covers_ucs: [UC-GATE-03]
type: error_handling
tier: visible
scope: task
---
# Uncited kill rejected: killing without a cited ledger claim changes nothing

Run `holo fulcrum verdict <runId> kill` against a candidate with no cited ledger claim:
the command returns the literal rejection status for an uncited kill, the candidate's stage
is unchanged, and no `mission_verdicts` row is written. A kill that DOES cite a ledger claim
is accepted.
