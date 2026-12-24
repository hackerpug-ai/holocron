---
feature: library-writer-filter
entry_points:
  - app/(app)/library/(list)/page.tsx
  - components/library/LibraryData.tsx
  - components/screens/LibraryScreen.tsx
  - components/molecules/FilterBar.tsx
  - components/organisms/LibraryRow.tsx
  - server/trpc/routers/documents.ts
  - server/device/mcp.ts
use_cases:
  - UC-CLIENT-02
  - UC-LIB-02
---

# Narrow the Library to one writer

The signed-in operator sees which agent wrote each document and narrows the Library to one of them.

## Sub-features

- The writer's name on each row and on an opened document.
- Choosing a writer from the filter.
- A chosen writer together with another filter.
- More results than fit on the first page.
- Reloading the filtered page, and opening its address in a new tab.
- Clearing the writer alone, and clearing every filter.
- A writer name in the address that no agent has.

## How to get to it

Sign in at `/sign-in`, using the form with the test id `sign-in-form` and its Email and Password
fields. Then open `/library`.

- The filter is the combobox labelled Writer (test id `library-filter-writer`). Its choices are
  options with the writers' names.
- The chosen name is kept in the address as `writer`.
- A row has the test id `library-row` and carries its document id in `data-document-id`.
- `library-result-count`, `library-show-more` and `library-clear-filters` are the other test ids.

## Driving it

1. At the archive's door, save documents with two differently named keys. Save enough with one of
   them to fill more than the Library's first page.
2. Open the Library and capture the rows, their writers and the count.
3. Choose one writer. Capture the address, the control, the rows and the count.
4. Press the show-more button until it is gone. Capture every document id shown.
5. Call `list_documents` at the door with the same writer, following every page. Capture those ids
   next to the ids from step 4.
6. Reload, then open the same address in a new tab. Capture both.
7. Add the share filter, then clear only the writer, then clear everything. Capture the address and
   rows after each.
8. Open `/library?writer=` followed by a name no agent has.
9. Open one row and capture the writer shown on the document.

## Gotchas

- The writer filter appears only when the archive offers writer names. With no documents saved by a
  named key there is nothing to choose.
- Searching and the writer filter do not combine. A search drops the writer from the address.
- Search results need Workers AI and Vectorize, which a local run does not have. Do not use the
  search box here.
- The first page of rows is rendered on the server and may be asked for again by the browser. Wait
  for the row ids to settle before capturing them.
- No door tool sets a category or research type, so those two filters have no real values in a local
  run. Record them as not reached; do not write to the database to create them.
- The rows and the door read the same archive. A row missing from both will not show up in step 5, so
  compare with the ids saved in step 1 too.
