---
flow_id: FLOW-ARCH03-semantic-find
service: archive-worker
feature: UC-ARCH-03
priority: P0
type: happy_path
tier: visible
scope: task
---

# Saved doc found by meaning via remote embedding

Agent saves a new document whose text shares no words with the query. With healthy dependencies the vector branch returns that document within the semantic-search readiness bound, and the lexical branch has zero hits. The indexed passage ids equal the expected ids. The embedding provider is the remote service.
