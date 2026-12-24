---
feature: client-keys
entry_points:
  - src/door/auth.ts
  - src/door/admission.ts
  - src/door/errors.ts
use_cases:
  - UC-CLIENT-01
---

# Issue and revoke client keys

The operator gives each agent its own named key with chosen scopes, and can cut off one agent
without touching the others.

## Sub-features

- Issue a named key with chosen scopes.
- List the known clients.
- Use a key at the door.
- Use a key for a tool outside its scopes.
- Revoke one key while another stays in use.
- Connect with a key that was never issued, and with no key.

## How to get to it

The operator command is `bin/holo clients` at the repository root, with the verbs `issue`, `list`
and `revoke`. Point it at the run's private state folder with `--local` and the
`HOLO_ARCHIVE_PERSIST_TO` variable. The effect is seen at the door, from an MCP client that presents
the key.

## Driving it

1. Issue two keys with different names. Give one read access only.
2. Run the `list` verb and capture it.
3. Connect an MCP client with each key and call `list_documents`.
4. With the read-only key, call `store_document`. Then use the other key to list documents, to show
   whether anything was saved.
5. Keep both clients connected and revoke one key. Call `list_documents` again from both clients
   without reconnecting.
6. Run the `list` verb again and compare it with step 2.
7. Try to connect with a random key, and with no key. Capture both replies.

## Gotchas

- Without `--local` or `--env`, `bin/holo clients` acts on the **production** archive. The driver
  must always pass `--local`, and must stop if `HOLO_ARCHIVE_PERSIST_TO` is not set.
- A key is printed once, when it is issued. Keep it out of the evidence, the logs and process
  arguments.
- The command's code is `packages/platform/src/cli/commands/clients.ts`. That is outside this
  system's launch folder, so it cannot be an entry point here. A change to it affects this feature.
- The command needs `bun` on the path.
- The door looks a key up on every request and keeps no session, so a revocation is tested by
  calling again, not by reconnecting.
