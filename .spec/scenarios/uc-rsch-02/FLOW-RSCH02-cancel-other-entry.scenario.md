---
flow_id: FLOW-RSCH02-cancel-other-entry
service: web
feature: UC-RSCH-02
priority: P2
type: boundary
tier: holdout
scope: task
---

# A cancel left in Chats waits for the hive to say it stopped

From the cockpit's Chats, leave a research request while the hive is running, and wait until the request is claimed. Cancel it from Chats. Chats shows cancel_requested, not cancelled, until the hive's next check-in picks up the cancel and the hive acknowledges stopping. Then Chats shows cancelled. No document is delivered for that request, and the Library count is unchanged.
