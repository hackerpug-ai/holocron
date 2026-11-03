---
flow_id: FLOW-HIVE02-concurrent-clients
service: mcp-door
feature: UC-HIVE-02
priority: P2
type: security
tier: holdout
scope: task
---

# An overlapping Fulcrum delivery and agent save land as two intact documents

Start a Fulcrum delivery of a document with three figures, and while its figures are still uploading, save a different document from a terminal agent's key. Both calls succeed. The Library count rises by exactly two. The Fulcrum document's writer is Fulcrum, and the agent document's writer is the agent's client name. Each document's text and figure bytes equal what its sender sent, and no figure of one appears in the other.
