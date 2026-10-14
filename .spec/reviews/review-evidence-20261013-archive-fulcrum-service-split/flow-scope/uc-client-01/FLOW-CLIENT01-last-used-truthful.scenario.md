---
flow_id: FLOW-CLIENT01-last-used-truthful
service: cli
feature: UC-CLIENT-01
priority: P2
type: happy_path
tier: holdout
scope: task
---

# Last-used reflects real use, not issue time

Issue a key, wait an hour, use it once, then list. The last-used time matches the clock time of that call, not the issue time, and not never.
