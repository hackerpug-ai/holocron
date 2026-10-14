---
flow_id: FLOW-RSCH01-busy-answer
service: mcp-door
feature: UC-RSCH-01
priority: P1
type: edge_case
tier: holdout
scope: task
---

# Request while the hive is busy names the busy run

Request research while another run is in progress. The immediate answer says the hive is busy and names the running request; the new one is queued or refused per the stated rule — decided in the answer, not by a timeout.
