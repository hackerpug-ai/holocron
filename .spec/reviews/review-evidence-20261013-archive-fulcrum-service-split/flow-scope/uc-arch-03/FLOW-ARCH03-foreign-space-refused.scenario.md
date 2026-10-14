---
flow_id: FLOW-ARCH03-foreign-space-refused
service: mcp-door
feature: UC-ARCH-03
priority: P0
type: security
tier: holdout
scope: task
---

# Same-length foreign vectors are refused by name

Send a real vector from the old model into the new-provider index. The lengths match. search_vector keeps its name and returns EMBEDDING_SPACE_MISMATCH. A query that carries the live embeddingSpaceId returns the known document. A caller that changes only the address and key, and still omits the space id, gets that same named refusal.
