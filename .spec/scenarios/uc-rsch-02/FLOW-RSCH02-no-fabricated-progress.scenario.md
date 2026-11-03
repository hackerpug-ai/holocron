---
flow_id: FLOW-RSCH02-no-fabricated-progress
service: mcp-door
feature: UC-RSCH-02
priority: P0
type: security
tier: holdout
scope: task
---

# A silent hive's progress is only what it last said, then the request waits again

Leave a research request, let the hive claim it and report progress, and note the exact progress text of that last report and the time the archive received it. Power off the hive's host. Ask for the request's progress at the same door twice within the claim lease. Both answers carry the noted progress text unchanged, and neither shows a step, count, or percentage the hive never reported. Ask again after the claim lease has run out. The request reads queued, with a last-heard-from time equal to the archive's receipt time of the hive's final check-in, and still shows no progress the hive never reported. Control: power the host back on; once the hive collects the request again and reports new progress, the answer shows that new progress.
