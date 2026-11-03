---
flow_id: FLOW-ARCH02-stale-tab-across-deploy
service: web
feature: UC-ARCH-02
priority: P2
type: edge_case
tier: holdout
scope: task
---

# An old cockpit tab after a deploy finds a known document or shows the one failure state

Seed a document containing a unique sentence. Open the cockpit in a tab and load the Library. Deploy a new archive version while the tab stays open and untouched. Then, in that same tab, search for the unique sentence. The screen ends in one of two states: either the seeded document is listed, or the single plain archive-failure state is shown with a Retry button, and pressing Retry then lists the document. The page never shows a device name, sleep or asleep wording, a tunnel error, or a stack trace. A blank panel, or a spinner that never resolves, fails.
