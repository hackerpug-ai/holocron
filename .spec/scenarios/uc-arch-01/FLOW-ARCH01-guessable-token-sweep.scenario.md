---
flow_id: FLOW-ARCH01-guessable-token-sweep
service: web
feature: UC-ARCH-01
priority: P2
type: security
tier: holdout
scope: task
---

# Mutated tokens leak nothing

A sweep of 1,000 mutated or random tokens against /d/ returns the plain not-found page for every one. No document content, no stack trace, and no distinction that reveals which tokens are real but withdrawn.
