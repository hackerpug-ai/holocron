---
flow_id: FLOW-ARCH03-semantic-find
service: archive-worker
feature: UC-ARCH-03
priority: P0
type: happy_path
tier: visible
scope: task
---

# Saved doc found by meaning via remote embedding

Agent saves a new document, waits for the stated freshness bound, then searches by meaning (paraphrase, not keywords) with home machines off. The saved document is in the results because its vector came from the remote embedding service.
