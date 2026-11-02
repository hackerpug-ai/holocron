# Pre-split door contract

What the **device** gateway answers today, captured by DOOR-001 before any
cloud-door code existed. DOOR-010, DOOR-011 and DOOR-019 compare the cloud door
against these files, so treat them as an oracle: **never hand-edit them.**

Both files are produced by `packages/archive/scripts/capture-pre-split-door.ts`
against the held device stack BFF-001 publishes
(`node packages/web/e2e/contracts/hold-device-stack.mjs`, whose first stdout
line is one JSON object with `mcpUrl`, `key` and `seed`).

## `tools.json`

All 49 tools the gateway lists, sorted by name, each with `name`,
`description`, `inputSchema` and `outputSchema`.

- **Schemas are the contract** — compare them for **equality**. A schema that
  drifts on the cloud door breaks the tool contract even when the name matches.
- `outputSchema: null` records a tool whose output the gateway legitimately does
  not advertise. Nine tools answer a nullable record and land here, `get_document`
  among them; the key is always present so a consumer never has to guess.

The 49 names are cross-checked against the frozen manifest
(`.spec/prds/mk6-migration/10-technical-requirements/14-mcp-compatibility-manifest.yaml`);
a name present on only one side fails the run and is printed on its own line.

## `samples/`

One raw `CallToolResult` per surviving stored-data tool — nine in total:

| File | Tool call |
|---|---|
| `store_document.json` | `store_document` |
| `update_document.json` | `update_document` |
| `share_document.json` | `share_document` |
| `get_document.hit.json` | `get_document` on a shared document |
| `list_documents.json` | `list_documents` |
| `search_fts.json` | `search_fts` on the run-scoped marker |
| `hybrid_search.json` | `hybrid_search` on the same marker |
| `get_document.miss.json` | `get_document` on an id that does not exist |
| `unshare_document.json` | `unshare_document` |

Two shapes matter and are easy to get wrong:

- The **miss** is the bare `null` text (`content[0].text` is the string `"null"`,
  the gateway's `JSON.stringify(null)`) with **no** `structuredContent` key.
  Never record it as an empty object.
- The **hit** carries the 15-key pre-split record, `shareToken` and `shareUrl`
  included, because it is captured while the share link is live. `shareUrl` ends
  in `/d/` plus that `shareToken`.

Samples are compared by **key set and value type**, never by value: ids, share
tokens and timestamps differ on every run. `hybrid_search` embeds its query on
the local fleet, which is why the capture needs the fleet up — when the fleet is
down the capture and the check fail closed rather than skip.

`deep_research`, `quick_research`, `deep_research_result`,
`deep_research_control` and `search_vector` are pinned by schema only: they are
in `tools.json` and have no sample.

## Re-capture

```bash
# Terminal 1 — hold the device stack; it prints one JSON line, then holds.
node packages/web/e2e/contracts/hold-device-stack.mjs

# Terminal 2 — write the capture, or verify it (exit 0 prints the tool count).
bun packages/archive/scripts/capture-pre-split-door.ts \
  --url <mcpUrl> --key <key> --out packages/archive/tests/harness/pre-split
bun packages/archive/scripts/capture-pre-split-door.ts \
  --url <mcpUrl> --key <key> --check
```

`--check` re-reads the live gateway and compares in memory; it writes nothing.
It exits 0 only when the gateway answered *and* every comparison held, so a
green check is proof a gateway was read — never that the committed files agree
with themselves. Extra data a sample needs is created through the door
(`store_document`), so the seeded world is never widened. The run-scoped key is
read from the command line only and is never written to a file or a log.

The full proof is `bun test packages/archive/tests/sprint-01/pre-split-capture.test.mjs`.
