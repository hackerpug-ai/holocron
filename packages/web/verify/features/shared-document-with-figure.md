---
feature: shared-document-with-figure
entry_points:
  - worker/index.ts
  - proxy.ts
  - app/(public)/d/[token]/page.tsx
  - app/(public)/d/[token]/assets/[id]/route.ts
  - lib/public-reader/origin.ts
  - components/organisms/DocumentBody.tsx
  - components/molecules/Figure.tsx
use_cases:
  - UC-READ-01
  - UC-READ-02
---

# Read a shared document with a figure

A stranger opens a link and reads the whole document, pictures included, without signing in.

## Sub-features

- The title, the details under it, and the body text.
- A figure inside the text, loaded from the archive.
- Enlarging the figure and closing it again.
- The same page at phone width.
- The page with JavaScript turned off.

## How to get to it

Open `/d/<token>` in a browser context with no session. The title is `h1.reading-title`, the details
are in `[data-provenance-band]`, the body is in `.typeset`, and a figure is an image inside
`figure`. The figure's own address is `/d/<token>/assets/<id>`.

## Driving it

Prepare the document as an agent would, at the archive's door:

1. Call `research_deliver` with a title, some text and one real PNG. This needs a key with the
   `research:operate` scope.
2. Find the stored figure's id. No door tool returns it, so read it from the local database with a
   `SELECT` on `document_assets` for the returned document id. Only read; never insert.
3. Call `update_document` to put `![description](<id>)` in the text, then call `share_document` and
   keep the token.

Then act as the stranger:

4. Open the page. Wait until the figure has loaded, using the image's own `complete` and
   `naturalWidth`. Take a screenshot and save the page's text.
5. Fetch the figure's address and hash the bytes. Capture that hash next to the hash of the file
   that was delivered.
6. Press the figure, take a screenshot, then press Escape and take another.
7. Reload at phone width, and again with JavaScript off.

## Gotchas

- An agent using only the door cannot place a delivered figure, because it never learns the id. Step
  2 works around this with a read. Record it with the evidence each time, until the door returns the
  ids.
- Later figures load only when they come near the screen. Scroll to a figure before waiting for it.
- The public page uses the archive only when the `ARCHIVE` binding is present. Without it, the page
  goes to the address in `ORIGIN_BASE_URL`, which is a production host in the checked-in
  configuration.
- The page renders itself through the `SELF` binding, using the address in `PUBLIC_DOCS_ORIGIN`. If
  `SELF` is missing and that address is not on loopback, opening a page contacts production.
- A page can be answered from a cache for a short time. The `x-holocron-cache` header says whether it
  was. Use a new token when you need a fresh render.
