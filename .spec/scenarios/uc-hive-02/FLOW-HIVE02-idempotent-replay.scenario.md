---
flow_id: FLOW-HIVE02-idempotent-replay
service: mcp-door
feature: UC-HIVE-02
priority: P0
type: boundary
tier: holdout
scope: task
---

# A late replay after an edit still returns the original confirmation and no second copy

Deliver a document, then edit its body through the cockpit. Later, re-send the original delivery with the same delivery id and the same payload digest. The door returns the original confirmation with the original document id. The Library count has not increased, the request still has its one terminal state, the creation writer is still Fulcrum, and the figure bytes are unchanged.
