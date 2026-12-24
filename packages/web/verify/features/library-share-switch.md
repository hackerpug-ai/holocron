---
feature: library-share-switch
entry_points:
  - app/(app)/library/[documentId]/page.tsx
  - components/library/DocumentShareBar.tsx
  - components/library/useShareMutation.ts
  - components/molecules/ShareControl.tsx
  - server/trpc/routers/documents.ts
use_cases:
  - UC-SHARE-01
  - UC-SHARE-02
  - UC-SHARE-03
---

# Share and unshare from the Library

The signed-in operator turns a document's public link on or off while reading it.

## Sub-features

- Turning the public link on, and the address it shows.
- Turning it off.
- The switch after a reload.
- The share state on the document's row in the list, and the share filter.
- Two documents with different share states.

## How to get to it

Sign in, open `/library`, and open a row, or go straight to `/library/<document id>`. The control is
in `[data-share-surface="document-view"]`. Its switch is labelled Public link and carries
`data-share-affordance="toggle"`; the copy and open buttons carry `copy` and `open` in the same
attribute.

## Driving it

1. Save two documents at the archive's door. Open the first in the Library.
2. Turn the switch on. Wait until the control is no longer busy. Capture the control and the address
   it shows.
3. Reload the page and capture the control again.
4. Read the document's share state with `get_document` at the door. This is the separate read-back.
5. Open the shown address in a browser context with no session.
6. Open `/library?share=shared` and capture the rows.
7. Return to the document and turn the switch off. Repeat steps 3, 4 and 6.
8. Read the second document at the door, to show whether it changed.

## Gotchas

- The key given to the web Worker needs `share:manage` as well as `archive:read`. With a read-only
  key the switch cannot work.
- What the switch shows straight after a press is not proof of what was stored. Use the reload and the
  door.
- The shown address is built by the archive, from the archive Worker's own `PUBLIC_DOCS_ORIGIN`. At
  launch, set it to the web Worker's address. Check that the shown address is on loopback before
  opening it, because the checked-in value is the production site.
- After turning the link off, the stranger's page may still come from the cache for a time. The
  [withdrawn link](withdrawn-link.md) feature covers that.
- Copying uses the browser's clipboard, which needs a permission in an automated browser.
