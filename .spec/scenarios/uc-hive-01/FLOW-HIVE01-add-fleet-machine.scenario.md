---
flow_id: FLOW-HIVE01-add-fleet-machine
service: fulcrum
feature: UC-HIVE-01
priority: P1
type: happy_path
tier: visible
scope: task
---

# Add a machine to the fleet with one configuration change

Start with a router pool that names only `inference1`. Add `inference2` to the pool in the fleet document and restart the router. The router's `/model/info` lists `inference2` for the roles it serves, and a real embedding call is served by it. No holocron file changed.
