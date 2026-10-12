---
flow_id: FLOW-HIVE04-clock-skew
service: web
feature: UC-HIVE-04
priority: P2
type: boundary
tier: holdout
scope: task
---

# A fast machine clock renders sane times

Set the machine clock 10 minutes fast and let it check in. Last-heard-from renders a clamped, non-future time with no negative duration. The cockpit never shows a future timestamp or a minus-sign duration.
