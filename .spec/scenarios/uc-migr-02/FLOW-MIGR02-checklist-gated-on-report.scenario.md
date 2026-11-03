---
flow_id: FLOW-MIGR02-checklist-gated-on-report
service: migration
feature: UC-MIGR-02
priority: P1
type: happy_path
tier: holdout
scope: task
---

# The switch does not start without an all-green link check

On the staged cutover stack, attempt the switch with no link-check report at all. Then attempt it with a report that has one failing entry among the 67 links. In both cases the switch does not start: no write pause begins, and serving authority does not change. Control: with an all-green report covering all 67 links, live and withdrawn, the switch proceeds on that staged stack.
