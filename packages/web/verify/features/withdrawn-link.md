---
feature: withdrawn-link
entry_points:
  - worker/document-response.ts
  - proxy.ts
  - app/(public)/d/[token]/page.tsx
  - app/(public)/d/[token]/not-found.tsx
  - lib/public-reader/origin.ts
use_cases:
  - UC-READ-05
  - UC-SHARE-03
---

# Open a withdrawn link

A stranger who opens a link that has been taken back gets a calm explanation instead of the document
or an error.

## Sub-features

- A link withdrawn before anyone opened it.
- A link withdrawn after it was opened.
- The figure's address after the document was withdrawn.
- A link that never existed.
- The link's preview tags after withdrawal.

## How to get to it

Share a document at the archive's door, keep its token, and withdraw it with `unshare_document`. Then
open `/d/<token>` in a browser context with no session.

## Driving it

1. Share two documents. Open only the first one's link, and capture the page.
2. Withdraw both at the door. Read both documents with `get_document` to capture their share state.
3. Open the second link. Capture the status, the headers, a screenshot and the page's HTML.
4. Open the first link again. Capture the same, with the time of each request.
5. Keep asking for the first link until its answer stops coming from the cache. Decide by the
   `x-holocron-cache` header, not by waiting a fixed time. Capture the final page.
6. Ask for the first document's figure address and capture the reply.
7. Open a link with a well-formed token that was never issued. Compare its HTML with step 3, byte for
   byte.
8. Search every HTML capture for the withdrawn title, its text and the token.

## Gotchas

- A page that was open to readers can still be served from a cache for up to the cache period after
  withdrawal. Record when the link was withdrawn and when each request was made.
- The figure route sets its own cache headers. A browser may keep a figure longer than the page, so
  use a new browser context for step 6.
- An archive that is down gives a different page from a withdrawn link. If the two look alike, run
  `doctor` before drawing any conclusion.
- Cloudflare's edge cache does not exist in a local run. Record that path as not reached.
