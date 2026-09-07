---
flow_id: FLOW-FULCRUM-ROLE-SWAP-MEASURED-BINDING
feature: UC-LIS-03
covers_ucs: [UC-LIS-03]
type: happy_path
tier: visible
scope: task
---
# Swap the role binding through fleet config only

Edit the fleet binding for `divergent` or `convergent`, then run the next cycle: Fulcrum picks up the new served model, while Fulcrum source code stays unchanged and no redeploy is needed.
