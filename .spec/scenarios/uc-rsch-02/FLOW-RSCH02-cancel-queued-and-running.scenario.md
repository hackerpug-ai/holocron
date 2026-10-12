---
flow_id: FLOW-RSCH02-cancel-queued-and-running
service: mcp-door
feature: UC-RSCH-02
priority: P0
type: happy_path
tier: visible
scope: task
---

# Cancel a queued and a running request

Cancel one queued request and one running request through the original door. The queued request becomes cancelled immediately. The running request stays cancel_requested until the hive acknowledges stopping, and only then reads cancelled. The running work does stop.
