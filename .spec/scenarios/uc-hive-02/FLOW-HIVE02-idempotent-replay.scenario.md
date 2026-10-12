---
flow_id: FLOW-HIVE02-idempotent-replay
service: mcp-door
feature: UC-HIVE-02
priority: P0
type: boundary
tier: holdout
scope: task
---

# Re-sending the same delivery returns the same document

Re-send the same delivery id and the same payload digest, including after a lost confirmation. The door returns the original confirmation and document id. The Library count does not increase. The request stays in its one terminal state.
