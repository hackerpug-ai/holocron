---
flow_id: FLOW-ARCH03-unscoped-write-refused
service: mcp-door
feature: UC-ARCH-03
priority: P0
type: security
tier: holdout
scope: task
---

# A read-only key changes nothing and keeps reading

Issue a key scoped to archive:read only. With it, call store_document with a new uniquely titled document, update_document on an existing document, and share_document on that same document. Each is refused in plain words with KEY_SCOPE_MISSING, naming archive:write for the save and the edit and share:manage for the share. The document count, the existing document's text, and its share state are all unchanged, and the new title is not findable by search. Control: a hybrid_search with the same key still returns results afterward.
