---
flow_id: FLOW-ARCH02-archive-credential-failure
service: web
feature: UC-ARCH-02
priority: P0
type: error_handling
tier: holdout
scope: task
---

# A bad archive credential is not a sign-in failure

Sign in with a valid browser session, then revoke the web-to-archive key or remove its binding. The cockpit shows archive failure and Retry. It does not offer sign-in, and the browser session remains.
