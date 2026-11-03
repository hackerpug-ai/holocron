---
flow_id: FLOW-MIGR02-exact-token-match
service: migration
feature: UC-MIGR-02
priority: P2
type: boundary
tier: holdout
scope: task
---

# A near-miss token never opens a neighbour

Take a live mcp-prefixed token whose document has figures. Request three near misses: its last hex digit changed, its first hex digit changed, and the token with one dash removed. None opens the live document or any other document. Each answers with a body byte-identical to the body served for a token withdrawn through the cockpit, with no document text and no figure reachable. The original token still opens its document with every figure.
