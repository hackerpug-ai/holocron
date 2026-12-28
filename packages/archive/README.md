# `@holocron/archive`

The archive door: a Cloudflare Worker that serves the MCP surface at `/mcp`, writes document
metadata to D1 (`DB`) and file bytes to R2 (`FILES`). Every other path answers 404 on purpose.

Preview and production use separate Workers, databases and buckets. The `release-archive`
workflow runs these commands in `packages/archive`, promoting production only after preview passes.

| Stack | Worker | D1 database | R2 bucket | Update command |
|---|---|---|---|---|
| Preview | `holocron-archive-preview` | `holocron-archive-preview` | `holocron-files-preview` | `pnpm run promote -- --env preview` |
| Production | `holocron-archive` | `holocron-archive` | `holocron-files` | `pnpm run promote` |

## Updating an existing stack

Use promotion for every update. `pnpm run deploy` runs the same gate as `pnpm run promote`
with the same arguments and exit codes. The gate records the serving version, checks migrations
and tests the candidate on its own URL. Only a passing candidate receives traffic. The gate checks
again at 10%, 50% and 100% and rolls back if a check fails during rollout.

The gate reads the first nonblank key from the environment, trying `PROMOTE_KEY` before
`HOLO_KEY_PROMOTION`. Each GitHub environment supplies its own `PROMOTE_KEY` with
`archive:read` access. Once the production key is in Doppler project `holocron`, config `dev`,
an approved local production run can use `doppler run -p holocron -c dev -- pnpm run promote`.
For preview, supply the preview stack's own `PROMOTE_KEY`. Never put keys in arguments or files.
If both keys are missing or blank, the gate exits 2 before contacting Cloudflare.

### Creating the first version

Only for a new stack with **no version yet**, run `npx wrangler deploy --env preview` for
preview or `npx wrangler deploy` for production. Promotion needs a serving version to roll back to.
Preview uses the `env.preview` block in `wrangler.jsonc`, which restates its bindings and variables.
Production uses the top-level configuration.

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

Apply migration `0004` before running this Worker. The door checks the control
row once per write, including research requests and delivery retries. Reads,
key checks and shared links work as usual. After `holo archive pause`, both
new writes and writes caught by the journal fence return `ARCHIVE_READ_ONLY`
with this message, even when `DOOR_MODE` is also read-only.

> The archive is moving. Writes are paused and this change was not saved; reading still works. Try again later.

If the door cannot read the control table, writes return the same code with
this message.

> The archive could not tell whether writes are paused, so this change was not saved; reading still works. Try again later.

Both refusals give the same action, “Keep reading as usual, and retry this
change later.” A fenced `holo clients revoke <name>` exits 1 and prints the
moving message and `<name> still works: nothing was revoked.` to stderr.
Run the revoke again after `holo archive resume`. The next write checks the
row immediately. The separate `DOOR_MODE` lock still applies.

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
