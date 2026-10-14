---
flow_id: FLOW-RETR03-mobile-key-refused-by-name
service: mcp-door
feature: UC-RETR-03
priority: P0
type: security
tier: visible
scope: task
---

# The mobile key is refused by name with the freeze date

After cutover, replaying the mobile key (HOLO_KEY_RN) at the door returns a refusal that names the mobile key and includes the freeze date, so a future reader of the log knows it was deliberate.
