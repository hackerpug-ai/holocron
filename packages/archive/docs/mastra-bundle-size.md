# Mastra on Workers — measured bundle size and startup

Measured **2026-11-02** with the archive package's own pinned wrangler.

This closes the bundle half of the PRD's open size-limit prerequisite (risk 4,
`.spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md`)
before any Mastra code is planned into the archive Worker. It is a one-time
measurement: `packages/archive/scripts/measure-mastra-bundle.mjs` re-runs it, and
`packages/archive/tests/sprint-01/door024-mastra-bundle.e2e.test.ts` asserts it.

## Versions measured

| Package | Version | Why this version |
|---|---|---|
| `@mastra/core` | 1.50.1 | the platform's pin (`packages/platform/package.json`) |
| `@mastra/deployer-cloudflare` | 1.2.6 | published alongside core 1.50.1 (2026-07-07); its `@mastra/deployer` dependency is `^1.50.1` |
| `@mastra/cloudflare-d1` (D1Store) | 1.1.1 | newest D1 store whose imports resolve against core 1.50.1 (1.2.0+ import `validateStorageMetadataFilter`, which core 1.50.1 does not export) |
| `zod` | 4.4.3 | the workspace's zod |
| `wrangler` | 4.127.1 | the archive package's exact pin (DOOR-002) |
| node | v24.14.0 | the machine that ran the measurement |

Installed from the npm registry into an `os.tmpdir()` scratch directory with
`npm install --no-audit --no-fund --ignore-scripts --legacy-peer-deps`. Nothing
was installed into the repository: `packages/archive/package.json` and
`pnpm-lock.yaml` are untouched. (`--legacy-peer-deps` is needed because the
deployer's optional `wrangler` peer pulls a `@cloudflare/workers-types` major
that conflicts with its own transitive copy; the four measured packages are
pinned exactly.)

## What was measured

The smallest Worker that boots Mastra: one `Agent` registered on one `Mastra`
instance constructed at module scope, plus `D1Store` from
`@mastra/cloudflare-d1` constructed per request from the `DB` binding. Compiled
with `compatibility_date` 2026-07-22 and `nodejs_compat`, the same settings the
archive Worker uses.

## Size

`wrangler deploy --dry-run --outdir`, then gzip of the files wrangler uploads:

| Figure | Bytes | Human |
|---|---|---|
| wrangler's own gzip figure | 1,634,816 | 1596.50 KiB |
| gzip of the uploaded files | 1,618,530 | 1.54 MiB |
| uncompressed upload | 10,041,139 | 9.58 MiB |
| Paid-plan compressed cap | 10,485,760 | 10 MiB |

The Worker is 1.54 MiB compressed against a 10 MiB cap — about 15% of the
budget, leaving roughly 8.8 MiB for the door's own code, the MCP SDK and any
further Mastra surface. A standalone repeat of the same script measured
1,618,541 bytes gzipped and 10,041,174 bytes uncompressed: the bundle is stable
run to run.

## Startup

One real deploy per run under a throwaway name
(`holocron-mastra-measure-<timestamp>`) to the operator's account, then
`wrangler delete`:

- deploy exit code 0 on every run; `wrangler deployments list --name <throwaway>`
  then exits 1 with `This Worker does not exist on your account. [code: 10007]` —
  the throwaway is gone
- Cloudflare's own `Worker Startup Time` across the runs: **253 ms** (test-lane
  run, worker `holocron-mastra-measure-1793618429384`), **340 ms** and **480 ms**
  (standalone repeats), against a 1000 ms limit

The figure varies with the isolate that boots the bundle, so the range is the
measurement: the worst observed startup is 480 ms, under half the one second
global-scope budget.

## Verdict

Both limits hold: 1.54 MiB compressed (cap 10 MiB) and startup between 253 ms
and 480 ms across the runs (limit 1 s). Mastra fits beside the door at the
pinned versions, so the archive Worker does not need a separate
`holocron-mastra` Worker for bundle-size or startup reasons.

fits beside the door
