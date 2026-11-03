---
flow_id: FLOW-CLIENT01-duplicate-name-refused
service: cli
feature: UC-CLIENT-01
priority: P2
type: error_handling
tier: holdout
scope: task
---

# A second client cannot take a name already in use

Issue a key for a new terminal agent under a fresh name, and confirm its key opens the door. Try to issue a second key with exactly that name and a different set of scopes. The second issue is refused with a plain reason naming the existing client, and no secret is printed. holo clients list shows exactly one client by that name, with its original scopes, and its key still opens the door. Control: issuing under a different fresh name succeeds and shows its secret once.
