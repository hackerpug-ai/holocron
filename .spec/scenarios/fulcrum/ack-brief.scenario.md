---
flow_id: FLOW-FULCRUM-ACK-BRIEF
feature: UC-GATE-04
covers_ucs: [UC-GATE-04]
type: happy_path
tier: visible
scope: journey
---
# Acknowledge the brief: exactly one brief_ack touch, repeated reads stay silent

Run `holo fulcrum ack-brief <runId> <briefId>`, then read the brief and its Postgres touch rows:
exactly one `brief_ack` touch exists for the acknowledgement while repeated file reads create
zero additional touches.
