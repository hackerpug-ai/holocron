# `@holocron/archive`

The archive door: a Cloudflare Worker that serves the MCP surface at `/mcp`, writes document
metadata to D1 (`DB`) and file bytes to R2 (`FILES`). Every other path answers 404 on purpose.

Two stacks are deployed from this package and they share nothing — not a database id, not a
bucket name, not a Worker name.

| Stack | Worker | D1 database | R2 bucket | Command |
|---|---|---|---|---|
| Production | `holocron-archive` | `holocron-archive` | `holocron-files` | `wrangler deploy` |
| Preview | `holocron-archive-preview` | `holocron-archive-preview` | `holocron-files-preview` | `wrangler deploy --env preview` |

## Reading shared documents

Only a Worker with a service binding that selects the named entrypoint
`PublicReader` can fetch articles. The archive's public address still serves only
`/mcp`. The caller needs no D1 or R2 bindings.

| Request through the binding | Response for a live link |
|---|---|
| `GET /article/<token>` | Article JSON with `title`, `content`, `category` and `createdAt` in epoch milliseconds. When present, it includes `date`, `researchType` and ISO timestamps `publishedAt` and `updatedAt`. |
| `GET /article/<token>/assets/<fileObjectId>` | The attached figure streamed from R2 with its stored media type (default `application/octet-stream`) and object length. |

Each request checks the exact share token and `is_public = 1` in D1. Reads work
in read-only mode and send `Cache-Control: no-store`. Withdrawn, cleared, unknown
and malformed tokens give the same 404 for each route. An unattached figure also
returns 404. A listed figure without bytes returns `500 figure_bytes_missing`.
Storage errors return `503 archive_unavailable`. Callers must treat both as
failures and reserve the withdrawn page for a 404.

## Which command targets which environment

Run both from this directory (`packages/archive`).

```bash
# Production. Deploys the top-level config in wrangler.jsonc.
npx wrangler deploy

# Preview. Deploys the `env.preview` block in wrangler.jsonc.
npx wrangler deploy --env preview
```

The production command never reads the `env.preview` block, and the preview command never reads the
top-level bindings: an environment in Wrangler inherits neither `d1_databases`, `r2_buckets`, `vars`
nor `workers_dev`, so `env.preview` restates every one of them.

## Why preview exists

The door has no delete tool. Any step that writes a document — a rehearsal, a migration import, an
end-to-end gate — uses the preview stack, because production must never be touched by a rehearsal
(CAP-MIGR-01). The distinct resource names mean a mistaken connection string or binding fails loudly
instead of quietly writing to production.

## Rollback journal and write pause

Migration `0004_way_back_journal.sql` adds two empty tables to D1. Existing
documents, figures, links and keys are left in place. The archive's triggers
append to `mutation_journal` in the same transaction as each change. Read in
`seq` order. A failed batch leaves no entry and consumes no sequence number.
`recorded_at` is D1's UTC time in milliseconds. Several changes can share it.

| Class and operation | Subject | JSON payload |
|---|---|---|
| `content/save`, `content/update` | Document ID | Resulting `revision`. A title-only edit keeps the revision. |
| `asset/file` | Document ID | `fileObjectId`, `sha256` and `byteSize` for each new attachment, including reused files. |
| `share/share`, `share/withdraw` | Document ID | `shareToken` from the live link or, on withdrawal, the previous token or null. |
| `client-key/revoke` | Client ID | `name`, `keyHash` and `revokedAt` survive a later reissue of the name. |

Keep the payloads private. Never log key hashes or full tokens. Read current
text from `documents` and figure bytes from R2 through `file_objects`. The
journal keeps neither body. Key issuance, last-use stamps, unchanged writes
and background jobs add no entries.

With no `archive_control` row, writes are live and no window has started.
The single allowed row (`id = 1`) holds `window_id`, `window_started_at`,
`window_start_seq` and `paused_at`. Recording includes snapshot loads.
Start the window after the load and read entries with `seq > window_start_seq`.
Keep the journal throughout the rollback window.

A non-null `paused_at` makes D1 abort every journaled change with
`ARCHIVE_PAUSED`, including batches prepared before the pause and revocations
through `holo clients revoke`. Reads and last-use stamps continue. Clearing
`paused_at` resumes writes without a Worker deployment. This database control
is separate from the Worker's `DOOR_MODE` setting.

`holo archive pause` and `holo archive resume` set and clear it. The door reads
it on every write call, so the next call follows it with no restart. While it is
set, each tool whose catalog row has `readOnlyHint: false` answers:

```json
{
  "code": "ARCHIVE_READ_ONLY",
  "message": "The archive is moving. Writes are paused and this change was not saved; reading still works. Try again later.",
  "action": "Keep reading as usual, and retry this change later."
}
```

A save, update, share, withdrawal or delivery that was admitted just before the
pause and stopped by D1 gets the same answer, and a delivery's staged bytes are
collected. Read tools, `tools/list`, key checks and shared links never read the
pause. If the door cannot read it, writes are refused with the same code and a
message that says so. A missing scope and `delete_document` keep their own
answers. An archive that is also in `DOOR_MODE=read-only` gives the moving
message.

`holo clients revoke` exits 1 while the archive is paused, prints the same
message and says `<name> still works: nothing was revoked.` Run it again after
the resume.

## Local development

```bash
npx wrangler dev           # fixed dev port 8791, declared under `dev` in wrangler.jsonc
```

## Tests

```bash
npx vitest run tests/sprint-01/door021-preview.e2e.test.ts
```

The preview proof drives the real pinned Wrangler CLI against the operator's Cloudflare account and
`curl`s the deployed preview Worker. With no Cloudflare login it fails closed; it never skips.
