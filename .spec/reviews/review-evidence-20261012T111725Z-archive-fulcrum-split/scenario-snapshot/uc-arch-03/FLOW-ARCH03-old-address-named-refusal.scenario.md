---
flow_id: FLOW-ARCH03-old-address-named-refusal
service: mcp-door
feature: UC-ARCH-03
priority: P1
type: security
tier: holdout
scope: task
---

# Old origin door refuses by name

After cutover, calling the old origin /mcp address with the old shared key returns a fast, named refusal saying the door moved and where. It never hangs, never 200s, and never serves data.
