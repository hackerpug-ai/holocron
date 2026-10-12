---
flow_id: FLOW-CLIENT01-revoked-mid-write
service: mcp-door
feature: UC-CLIENT-01
priority: P1
type: security
tier: holdout
scope: task
---

# Revoked replay leaves no partial write

Pause a delivery after it has authenticated. Revoke the key. Let that admitted call finish under the next-request rule. Snapshot the document count and the R2 objects. Replay the key. The replay is refused and the snapshot is unchanged. This scenario does not cancel the admitted call. A separate failed commit leaves orphan figures invisible, and cleanup finishes within 24 hours.
