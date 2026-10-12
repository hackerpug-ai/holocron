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

The external health watch probes the public pages. Stop the pages from serving correctly; the operator receives an alert within the stated minutes (5) naming the public pages.
