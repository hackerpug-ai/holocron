---
flow_id: FLOW-ARCH04-cockpit-signin-phone
service: web
feature: UC-ARCH-04
priority: P2
type: edge_case
tier: holdout
scope: task
---

# Phone sign-in, then a dead session sends the operator back to sign-in

In a phone-width browser with the home machines off, sign in to the cockpit. The Library lists the seeded documents, and a chosen document's title and first paragraph are identical to what a desktop session shows for it. Then invalidate the browser session and tap a document. The page offers sign-in again and shows no device-asleep or origin message. After signing in again, the same document opens.
