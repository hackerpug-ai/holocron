---
flow_id: FLOW-RETR02-no-silent-rename
service: mcp-door
feature: UC-RETR-02
priority: P1
type: security
tier: holdout
scope: task
---

# No surviving tool was silently renamed or reshaped

Diff each surviving tool's name and result shape against a pre-split capture. A same-name tool returning a different shape fails this check — existing skills depend on the shapes.
