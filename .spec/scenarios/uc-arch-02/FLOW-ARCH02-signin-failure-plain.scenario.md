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

With a bad or expired browser session, the cockpit offers sign-in again before any archive call. It never shows a device-asleep or origin-unreachable message. An archive credential failure is a different screen.
