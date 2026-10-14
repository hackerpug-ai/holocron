---
flow_id: FLOW-MIGR04-rollback-readable
service: migration
feature: UC-MIGR-04
priority: P0
type: happy_path
tier: visible
scope: task
---

# The way back is readable before switching

Before the switch, the operator reads the rollback document. It names the journal, the pause at every door, reconciliation, the checks for withdrawals, revocations, and terminal states, and the rule that serving authority changes only after reconciliation succeeds. Readers keep opening on the current side until then.
