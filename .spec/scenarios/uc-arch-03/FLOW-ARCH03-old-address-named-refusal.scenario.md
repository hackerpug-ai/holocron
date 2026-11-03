---
flow_id: FLOW-ARCH03-old-address-named-refusal
service: mcp-door
feature: UC-ARCH-03
priority: P1
type: security
tier: holdout
scope: task
---

# An agent that kept the old shared key is told why, by name

After the cutover checklist has revoked the legacy shared key, point an agent at the new door address but leave it on the old shared key. Call hybrid_search for a known title, store_document with a new uniquely titled note, and share_document on an existing document. Each answers, rather than hanging, with KEY_REVOKED, naming the key, the revocation date, and the re-issue action. None returns a document, a tool result, a share URL, or an empty success. The document count is unchanged and the new title is not findable. Given its own newly issued key, the same agent then completes the search and gets the known title back.
