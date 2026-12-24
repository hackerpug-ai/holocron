---
feature: share-and-withdraw
entry_points:
  - src/index.ts
  - src/door/public-reader.ts
  - src/door/tools/share.ts
use_cases:
  - UC-SHARE-01
  - UC-SHARE-03
  - UC-ARCH-01
---

# Share a document and withdraw it

An agent makes one document public, and anyone with the link can read it until the agent takes the
link back.

## Sub-features

- Share a document and receive its link (`share_document`).
- Share a document that is already shared.
- Read the shared document through the `PublicReader` binding.
- Withdraw the link (`unshare_document`) and read the same link again.
- Share the document again after a withdrawal and compare the two links.

## How to get to it

Connect an MCP client with a key that holds `archive:read`, `archive:write` and `share:manage`, and
save a document first. The share reply carries a token and a link.

`PublicReader` has no public address. It is a named entrypoint that only another Worker can call,
through a service binding. The driver's caller Worker forwards `GET /article/<token>` to that
binding.

## Driving it

1. Save a document, then call `get_document` and capture its share state.
2. Call `share_document` with the id. Read `/article/<token>` through the caller Worker and capture
   the status, headers and body.
3. Call `share_document` again and capture the token.
4. Call `unshare_document`. Read the first token's address again through the binding, and call
   `get_document` again for the document's own share state.
5. Call `share_document` once more. Read both the old and the new token's addresses.
6. Read an address with a well-formed token that was never issued, for comparison with step 4.

## Gotchas

- The link in the share reply is built from `PUBLIC_DOCS_ORIGIN`, which names the production site in
  the package's configuration. Set it to loopback at launch, and never open the link. Use only its
  token.
- `share_document` refuses `isPublic: false`. Withdrawing is a separate tool.
- This feature covers what the archive answers. The web reader has its own cache in front of it;
  that belongs to the web system.
- A path on the door's own HTTP address is not a way in to `PublicReader`. Only the binding is.
- Figures of a shared document are served at `/article/<token>/assets/<id>`. No door tool returns
  that id, so a figure cannot be reached through the door alone. The web system's shared-document
  feature explains how a figure is prepared.
