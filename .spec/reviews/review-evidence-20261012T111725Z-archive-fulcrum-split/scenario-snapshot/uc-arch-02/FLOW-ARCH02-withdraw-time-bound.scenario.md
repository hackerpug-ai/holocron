---
flow_id: FLOW-ARCH02-withdraw-time-bound
service: web
feature: UC-ARCH-02
priority: P0
type: boundary
tier: holdout
scope: task
---

# Withdrawal lands inside the stated bound

Withdraw a live link, then poll its public URL every 30 seconds as a stranger. It stops opening within the stated bound (60 seconds), stays withdrawn on later polls, and the cockpit shows it withdrawn too.
