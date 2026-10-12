---
flow_id: FLOW-ARCH03-save-failure-named
service: mcp-door
feature: UC-ARCH-03
priority: P1
type: error_handling
tier: visible
scope: task
---

# Failed save returns a named reason

Force a save failure (revoked key or invalid payload). The tool result names the reason in plain words; the document count is unchanged, so nothing was lost silently.
