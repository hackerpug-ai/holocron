---
flow_id: FLOW-ARCH05-no-false-positives
service: archive-worker
feature: UC-ARCH-05
priority: P2
type: edge_case
tier: holdout
scope: task
---

# One failed probe is not an alert, and the watch proves it was listening

Right after a successful scheduled probe, break the public share page for exactly one probe interval and restore it before the next probe. Later, do the same once for the agent door. Over the following ten minutes, no down, wrong-content, or door alert reaches the operator. Control, proving the watch was probing the whole time: break the page for two consecutive probes, and exactly one alert arrives inside the five-minute receipt bound. A run in which that control alert never arrives fails, because silence from a dead watch is not a pass.
