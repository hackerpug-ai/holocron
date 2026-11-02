# `@holocron/archive`

The archive door: a Cloudflare Worker that serves the MCP surface at `/mcp`, writes document
metadata to D1 (`DB`) and file bytes to R2 (`FILES`). Every other path answers 404 on purpose.

Two stacks are deployed from this package and they share nothing — not a database id, not a
bucket name, not a Worker name.

| Stack | Worker | D1 database | R2 bucket | Command |
|---|---|---|---|---|
| Production | `holocron-archive` | `holocron-archive` | `holocron-files` | `wrangler deploy` |
| Preview | `holocron-archive-preview` | `holocron-archive-preview` | `holocron-files-preview` | `wrangler deploy --env preview` |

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
