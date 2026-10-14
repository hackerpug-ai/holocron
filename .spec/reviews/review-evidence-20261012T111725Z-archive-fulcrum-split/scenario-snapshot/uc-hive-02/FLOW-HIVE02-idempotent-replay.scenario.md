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

Re-send the identical delivery with the same idempotency key. The door returns the original confirmation and document id; the Library count does not increase.
