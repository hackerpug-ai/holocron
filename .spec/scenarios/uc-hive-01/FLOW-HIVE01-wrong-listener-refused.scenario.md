---
flow_id: FLOW-HIVE01-wrong-listener-refused
service: fulcrum
feature: UC-HIVE-01
priority: P0
type: edge_case
tier: holdout
scope: task
---

# A different program on a familiar port does not get the research

On the host, a separate proxy listens on `127.0.0.1:4545` and lists model names that look right. The fleet router listens on a different port. Starting the hive reaches the fleet router, and no research call ever lands on the proxy. If the fleet router is stopped, the hive names the missing router and refuses to run. It does not fall through to the proxy.
