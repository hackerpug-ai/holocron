---
flow_id: FLOW-ARCH05-slow-degrade-named
service: archive-worker
feature: UC-ARCH-05
priority: P2
type: boundary
tier: holdout
scope: task
---

# Slow answering is not silence

Pages answering correctly but slower than the stated threshold for consecutive probes raise a named degradation alert — the 6-day quiet outage class is covered.
