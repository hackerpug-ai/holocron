---
flow_id: FLOW-RETR01-no-orphan-schedules
service: cli
feature: UC-RETR-01
priority: P1
type: edge_case
tier: holdout
scope: task
---

# The sweep reads every registry and finds none of the nine retired names

List every scheduler, cron, and queue registry in the archive and in Fulcrum, with each registry's entry count; a registry that cannot be read fails the sweep. Search every entry for the nine retired workloads: subscriptions, feeds, what's-new, morning digest, shop, toolbelt, assimilation, business-report, and audio transcripts. There are zero matches. The sweep also lists the surviving entries, and that list is not empty. Negative control: plant one entry with a retired name in a throwaway registry and re-run; the sweep flags it.
