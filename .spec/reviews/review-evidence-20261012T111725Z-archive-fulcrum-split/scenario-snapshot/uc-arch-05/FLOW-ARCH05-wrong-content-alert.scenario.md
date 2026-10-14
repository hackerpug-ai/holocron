---
flow_id: FLOW-ARCH05-wrong-content-alert
service: archive-worker
feature: UC-ARCH-05
priority: P0
type: security
tier: visible
scope: task
---

# Wrong content with 200 detected

Serve a wrong-content page (e.g. a placeholder) with HTTP 200 on the public hostname. The watch detects the content mismatch and alerts within minutes, because it checks content, not just status.
