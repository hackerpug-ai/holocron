---
flow_id: FLOW-MIGR02-unknown-token-plain
service: migration
feature: UC-MIGR-02
priority: P2
type: security
tier: holdout
scope: task
---

# A token that never existed looks exactly like a withdrawn one

On the new archive, withdraw one live document's link through the cockpit and save the public response body for that withdrawn link. Then, each in a fresh private browser window with no cookies, open three tokens that were never minted: a fresh mcp-prefixed UUID, a fresh share-prefixed UUID, and a share-word-word token. Each answers with the same status as the withdrawn link and a body byte-identical to the withdrawn link's body. None of the three requested strings appears anywhere in its body. The page says the document is no longer shared and offers no sign-in. No response is a stack trace, a listing, a sign-in redirect, a JSON error, or an empty page. Control: a live token opened in the same session shows its document, so the reader is not simply answering 'withdrawn' to everything.
