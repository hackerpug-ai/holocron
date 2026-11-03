---
flow_id: FLOW-ARCH01-guessable-token-sweep
service: web
feature: UC-ARCH-01
priority: P2
type: security
tier: holdout
scope: task
---

# A thousand guessed tokens learn nothing

Take one live token and one token withdrawn through the cockpit, and save the withdrawn token's response body. Generate 1,000 probe tokens: one-character mutations of the live token, the live token's UUID under the other valid prefix, and random UUIDs under each valid prefix. Request each at /d/<token> on the public host as an anonymous reader. Every probe answers with a body byte-identical to the withdrawn token's body, and no probe body contains its own requested string. None returns the live document's text, a stack trace, a sign-in redirect, a JSON error, a 500, or an empty 200. After the sweep the live token still opens its document with every figure.
