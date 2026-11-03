---
flow_id: FLOW-RSCH01-no-silent-drop
service: mcp-door
feature: UC-RSCH-01
priority: P2
type: boundary
tier: holdout
scope: task
---

# A request whose hive died mid-claim goes back to waiting

Leave a research request while the hive is up and let Fulcrum claim it. Then power off the hive's host before it reports any progress. Once the claim lease has run out, the request reads queued again, not claimed, failed, or gone, with the time the hive was last heard from. Restart the host. The hive collects the request under a new claim, and any report naming the old claim is rejected. The run delivers exactly one document. Outbound traffic from the host shows no call to any cloud model provider for it.
