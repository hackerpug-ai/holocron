---
flow_id: FLOW-HIVE03-five-waiting-order
service: fulcrum
feature: UC-HIVE-03
priority: P2
type: boundary
tier: holdout
scope: task
---

# Five waiting runs all deliver, each once

Let 5 runs finish offline. On reconnect, all 5 deliver; the Library gains exactly 5 documents and each confirmation names a distinct document id.
