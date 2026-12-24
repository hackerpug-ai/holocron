---
feature: writer-name-and-filter
entry_points:
  - src/door/tools/list.ts
  - src/door/tools/documents.ts
  - src/door/catalog.ts
use_cases:
  - UC-CLIENT-02
---

# See and filter by the writer

A reader can see which client saved each document, and list only the documents one client saved.

## Sub-features

- The writer's name on one document (`get_document`).
- The writer's name on every row of a list (`list_documents`).
- The names available to filter by, in the list's facets.
- A list limited to one writer, across several pages.
- The writer of a document that a different client later changed.
- The writer's name after that client's key is revoked.

## How to get to it

Issue at least two keys with write access and different names, and save documents with each. Then
call `get_document` and `list_documents` with a third, read-only key.

## Driving it

1. Save several documents with each writing key. Save enough with one of them to need a second page
   at the page size you will ask for.
2. Read one document from each writer with `get_document`.
3. Call `list_documents` with no filter. Capture the rows and the facets.
4. Call `list_documents` with `filters.writer` set to one name and a small `limit`. Follow
   `nextCursor` until it stops, and compare the ids collected with the ids from step 1.
5. Change one of the first client's documents using the second client's key. Read it back.
6. Revoke one writing key, then repeat steps 2 and 4 for that name.
7. Filter by a name that no client has.

## Gotchas

- A document's writer comes from the key that saved it. Writer names in the arguments are ignored.
- The filter takes the exact client name, including letter case.
- Documents that moved into the archive before writers were recorded carry a display label. That
  label is not a client name and cannot be used as a filter.
- An ordinary save cannot create such an older document, and the driver must not insert one. Record
  that case as not reached.
- Facets describe the whole archive, not the filtered list.
- `list_documents` rejects a filter key it does not know.
