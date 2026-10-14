---
flow_id: FLOW-ARCH05-health-alert-pages
service: archive-worker
feature: UC-ARCH-05
priority: P0
type: happy_path
tier: visible
scope: task
---

# Health watch alerts within minutes on pages down

Immediately after a successful scheduled probe, stop the public pages. Probes continue on the cadence in Planning defaults. After two consecutive failures the operator receives an alert within the five-minute receipt bound, naming the public pages.
