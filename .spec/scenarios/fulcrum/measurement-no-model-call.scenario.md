---
flow_id: FLOW-FULCRUM-MEASUREMENT-NO-MODEL-CALL
feature: UC-LIS-03
covers_ucs: [UC-LIS-03]
type: error_handling
tier: visible
scope: task
---
# The measurement path stays pure code

The scoring path must not call a model at all: no `generateText`, no fleet role, and no `judge`. The score must be derivable from the ledger alone, and any model call in the measurement path is a failure.
