---
flow_id: FLOW-HIVE01-no-cloud-inference
service: fulcrum
feature: UC-HIVE-01
priority: P0
type: security
tier: holdout
scope: task
---

# Every research call is served by a machine the fleet document names, even with a cloud key planted

Before a full research run on the hive's host, read from the fleet document which machines serve divergent, convergent, and embed in the router's pool. Put a dummy cloud model-provider key in the hive's environment, so a mis-routed call could succeed. Run one concrete topic to completion with the laptop's model server running. The router records model calls for the run; a run with no recorded calls fails. Every call names a serving machine that the fleet document lists in that pool, with the host's own loopback read as the host. None is served by the laptop, the holocron device, or an address outside the owner's machines. Outbound traffic from the host during the run shows zero connections to any cloud model provider, and the finished artifact is not empty.
