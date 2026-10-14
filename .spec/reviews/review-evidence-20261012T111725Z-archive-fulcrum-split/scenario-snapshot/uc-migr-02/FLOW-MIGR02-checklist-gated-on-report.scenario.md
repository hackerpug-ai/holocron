---
flow_id: FLOW-MIGR02-checklist-gated-on-report
service: migration
feature: UC-MIGR-02
priority: P1
type: happy_path
tier: holdout
scope: task
---

# The switch refuses to run without the dated link-check report

The cutover checklist requires the dated, all-green link-check artifact. Attempting the switch without it (or with a red entry) is refused by the gate.
