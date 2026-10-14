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

Immediately after a successful scheduled probe, serve wrong content with HTTP 200. The watch checks a content marker. After two consecutive failures it alerts within the five-minute receipt bound. A 200 by itself is not healthy.
