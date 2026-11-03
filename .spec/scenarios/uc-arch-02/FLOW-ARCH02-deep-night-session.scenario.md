---
flow_id: FLOW-ARCH02-deep-night-session
service: web
feature: UC-ARCH-02
priority: P1
type: happy_path
tier: holdout
scope: task
---

# A tailnet-down cockpit session touches only the cloud

Disable the tailnet itself, not only the home machines. Sign in to the cockpit and search for a sentence that appears in exactly one seeded document; that document is among the results. Open it and confirm its title. Share it, then fetch the returned /d/ address as a stranger; the body text matches the seeded document. Record every network request the browser made during the session. Every one is answered by the cloud edge; none goes to a tunnel hostname, a tailnet address, or a loopback or private address.
