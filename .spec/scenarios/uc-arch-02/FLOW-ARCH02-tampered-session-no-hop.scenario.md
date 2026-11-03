---
flow_id: FLOW-ARCH02-tampered-session-no-hop
service: web
feature: UC-ARCH-02
priority: P0
type: security
tier: holdout
scope: task
---

# A tampered session cookie reaches nothing

Sign in on desktop, then change one character of the browser's session cookie. Open a deep link to one specific private document, and run a Library search for that document's exact title. Each response offers sign-in. Neither page's HTML contains the document's title or any of its text. The archive's own request records show zero requests for those page loads. Control: sign in again, and the same deep link opens the document.
