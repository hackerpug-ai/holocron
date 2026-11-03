---
flow_id: FLOW-RSCH01-busy-answer
service: mcp-door
feature: UC-RSCH-01
priority: P1
type: edge_case
tier: holdout
scope: task
---

# A full hive still takes the request and says it is busy

Leave enough research requests to fill the hive to its capacity, and wait until its check-in reports it full. From the terminal, request research on a new, different topic. Within ten seconds the answer returns a session id and names the hive as busy; it does not hang, and it does not say a hive has accepted the request. Afterward, the requests already running are unchanged and still running, and the new request is listed as queued. When one running request finishes and the next check-in reports free capacity, Fulcrum collects the new request and it moves to claimed.
