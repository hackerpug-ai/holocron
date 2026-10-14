---
flow_id: FLOW-RETR02-full-catalog-sweep
service: mcp-door
feature: UC-RETR-02
priority: P1
type: boundary
tier: holdout
scope: task
---

# The whole pre-split catalog lands in exactly one bucket

Take the pre-split tool list, call each once post-split. Every tool lands in exactly one of works / moved (with destination) / retired (stated) — and the classification matches the owner's retirement decision list.
