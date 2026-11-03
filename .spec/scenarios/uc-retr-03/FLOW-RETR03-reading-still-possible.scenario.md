---
flow_id: FLOW-RETR03-reading-still-possible
service: web
feature: UC-RETR-03
priority: P1
type: happy_path
tier: holdout
scope: task
---

# A document from before cutover reads identically with no sync service

Pick three documents created before cutover, one of them with figures, and record each one's title and a hash of its text from the pre-cutover archive. With the mobile sync service shut down, open each in a phone-width browser. The titles and text hashes equal the recorded ones, and every figure loads. No request in the session goes to the sync service.
