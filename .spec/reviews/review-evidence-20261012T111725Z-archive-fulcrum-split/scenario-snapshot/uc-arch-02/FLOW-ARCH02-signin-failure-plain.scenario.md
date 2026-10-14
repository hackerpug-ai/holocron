---
flow_id: FLOW-ARCH02-signin-failure-plain
service: web
feature: UC-ARCH-02
priority: P1
type: error_handling
tier: visible
scope: task
---

# Sign-in trouble is called sign-in trouble

With a bad or expired session, the cockpit says sign-in failed and offers sign-in again. It never shows a device-asleep or origin-unreachable message.
