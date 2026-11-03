---
flow_id: FLOW-HIVE03-revoked-key-run-kept
service: fulcrum
feature: UC-HIVE-03
priority: P1
type: security
tier: holdout
scope: task
---

# Revocation refuses the delivery but keeps the finished run

Let two research runs finish while the archive is unreachable, so both deliveries wait. Revoke the fulcrum client from the operator CLI, then restore the archive. Each delivery attempt is refused with KEY_REVOKED, naming the key and the revocation date. The Library gains no document written by Fulcrum. holo hive deliveries --json lists both runs with that reason in plain words; neither is counted as delivered, and neither has disappeared. Control: a terminal agent's save made in the same minute lands.
