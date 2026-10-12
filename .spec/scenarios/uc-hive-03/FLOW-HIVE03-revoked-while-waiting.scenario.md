---
flow_id: FLOW-HIVE03-revoked-while-waiting
service: fulcrum
feature: UC-HIVE-03
priority: P1
type: security
tier: visible
scope: task
---

# Revoked Fulcrum key refuses; other clients unaffected

Revoke Fulcrum's key while a delivery waits. The retry is refused with a named reason; a terminal agent's save continues to work in the same minute.
