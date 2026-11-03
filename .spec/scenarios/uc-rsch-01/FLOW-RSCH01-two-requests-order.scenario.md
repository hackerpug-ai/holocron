---
flow_id: FLOW-RSCH01-two-requests-order
service: fulcrum
feature: UC-RSCH-01
priority: P2
type: boundary
tier: holdout
scope: task
---

# Two waiting requests become two documents

With the hive stopped, leave two research requests on clearly different topics, one from the terminal and one from the cockpit's Chats. Start the hive. Both requests are collected and both finish on the owner's machines. The Library gains exactly two new documents with writer Fulcrum, and each request's result names its own document id. The two ids differ, and neither request is left queued or failed. The case does not check which request ran first.
