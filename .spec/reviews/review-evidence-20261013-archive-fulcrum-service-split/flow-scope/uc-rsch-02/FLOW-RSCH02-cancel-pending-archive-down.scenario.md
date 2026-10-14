---
flow_id: FLOW-RSCH02-cancel-pending-archive-down
service: fulcrum
feature: UC-RSCH-02
priority: P0
type: error_handling
tier: holdout
scope: task
---

# Pending cancellation while the archive is down

Set a local cancel latch, then make the test archive endpoint unavailable. The hive keeps the latch and reports pending cancellation. It does not claim the request is cancelled until contact returns and the archive accepts the stopped acknowledgement.
