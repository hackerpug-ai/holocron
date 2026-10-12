---
flow_id: FLOW-ARCH03-direct-route-denied
service: archive-worker
feature: UC-ARCH-03
priority: P1
type: security
tier: holdout
scope: task
---

# Direct private routes are denied

Call a private asset path and a Mastra path on the public host with no browser session and no allowed credential. Both are refused. Neither request reads archive content. A signed-out private asset request makes zero archive hops.
