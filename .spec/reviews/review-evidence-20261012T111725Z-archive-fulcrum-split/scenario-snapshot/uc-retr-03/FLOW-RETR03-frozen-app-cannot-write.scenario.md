---
flow_id: FLOW-RETR03-frozen-app-cannot-write
service: mcp-door
feature: UC-RETR-03
priority: P1
type: security
tier: holdout
scope: task
---

# The frozen app cannot change anything

The frozen app attempts a write through the retired path. Nothing changes in the archive; the attempt gets a named refusal, not a hang and not a fake success.
