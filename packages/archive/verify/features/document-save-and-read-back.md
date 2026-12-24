---
feature: document-save-and-read-back
entry_points:
  - src/index.ts
  - src/door/endpoint.ts
  - src/door/catalog.ts
  - src/door/tools/documents.ts
use_cases:
  - UC-ARCH-03
---

# Save a document and read it back

An agent saves a document at the door, reads it back later by its id, and changes it.

## Sub-features

- Save a new document with a title and content (`store_document`).
- Read one document by id (`get_document`).
- Change the title, the content, or both (`update_document`).
- Ask for an id that was never saved.

## How to get to it

Connect an MCP client to `/mcp` with a key that holds `archive:read` and `archive:write`. The three
tools appear in the door's tool list. Take the document id from the reply to the save; no other
handle is needed.

## Driving it

1. Call `store_document` with a title and content that are unique to this run. Give the content
   several paragraphs and some text outside ASCII, so that lost or altered text can be seen.
2. Open a second MCP connection and call `get_document` with the returned id. Capture the whole
   reply next to what was sent.
3. Call `update_document` with new content, then read it again on the second connection.
4. Call `update_document` with only a new title, then read again and capture both fields.
5. Call `get_document` with a fresh random id and capture the reply.

The write replies carry no content, so only the separate read shows what was stored.

## Gotchas

- The Worker's configuration starts the door read-only. A local launch must set `DOOR_MODE` to
  `live`, or every write is refused.
- `store_document` accepts `metadata` but does not store it. The writer always comes from the key,
  never from the arguments.
- Saving also queues an embedding job. Its bindings do not exist in a local run, so embedding
  counters in a reply say nothing about whether the text was saved.
- The door has no delete tool. Documents from a run disappear only when its private state folder is
  removed.
- Content has a size limit, set in `src/door/limits.ts`.
