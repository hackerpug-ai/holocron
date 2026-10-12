---
flow_id: FLOW-MIGR04-rollback-with-real-writes
service: migration
feature: UC-MIGR-04
priority: P1
type: boundary
tier: holdout
scope: task
---

# Rollback after the new archive took real writes

After promotion, save and update content, add a file, withdraw a link, revoke a key, and finish local research. Roll back. Writes pause at every door. The journal and file bytes reconcile. Withdrawals, revocations, and terminal states match the current side. Serving authority changes only after that reconciliation. The withdrawn page stays withdrawn. The revoked key stays refused. The local research remains. The previous serving side keeps serving if reconciliation fails.
