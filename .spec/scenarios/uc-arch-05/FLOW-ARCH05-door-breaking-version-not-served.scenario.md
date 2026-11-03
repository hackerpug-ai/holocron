---
flow_id: FLOW-ARCH05-door-breaking-version-not-served
service: archive-worker
feature: UC-ARCH-05
priority: P1
type: error_handling
tier: holdout
scope: task
---

# A version that breaks only the agent door never serves agents

Run a terminal agent that calls hybrid_search for a known title every ten seconds, and a reader that opens a live share link every ten seconds. While both run, push an archive version whose agent door fails its tool listing while its pages work. Every agent call, before, during, and after the attempt, returns the known title, and every reader open shows the document. The deploy run ends failed or rejected, and the version answering the door afterward is the previous one.
