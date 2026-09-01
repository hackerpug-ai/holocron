# REGATE-002 — stack run manifest (private-port evidence environment)

Worktree: /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/REGATE-002
Branch:   kb-run-sprint/sprint-01-a-shared-document-renders-every-figure-it-carries/REGATE-002
Base:     fast-forwarded to main c6085fc7 ("SEC-001 in_progress (both security FIXes landed)")
          — 12 commits ahead of the stale worktree checkout; zero unique commits existed, so
          `git reset --hard c6085fc7…` (ff-equivalent) synced the substrate named in the
          re-gate contract (WEB-002 share-token.ts, WEB-006 asset route, FIX-ASSET-ID-GUARD,
          FIX-ASSET-REQLOG kind:"asset" channel, WEB-004 page wiring).

## Origin (real platform, loopback-private)
  command: bun packages/platform/src/index.ts
  pid:     41369 (uptime >17 min across all captures)
  env:     DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod
           PORT=24619  HOLO_BIND_HOST=127.0.0.1
           HOLO_ORIGIN_REQUEST_LOG=1
           VERIFY_ORIGIN_REQUEST_LOG=<worktree>/.tmp/REGATE-002/origin-request-log.jsonl
  health:  GET /health -> 200; GET /article/share-e2e-figures -> 200 (stable windows)
  request-log channel: calibrated (verifier probe share-e2e-plain registered);
           fresh file at boot per HOLO_ORIGIN_REQUEST_LOG contract; kind:"article" and
           kind:"asset" records; NO asset lines occurred in any case window.

## Worker (real workerd via project-local wrangler on the vinext build)
  build:   pnpm --filter @holocron/web build:worker  (exit 0; routes /d/:token and
           /d/:token/assets/:id in bundle)
  command: packages/web $ ../../node_modules/.bin/wrangler dev --local --port 24617
           (NOTE: global npx-path wrangler bundles an older workerd that rejects
           compatibility_date 2026-07-22 — the project-local 4.127.1 is required)
  bindings: packages/web/.dev.vars — ORIGIN_BASE_URL=http://127.0.0.1:24619 plus non-empty
           LOCAL-DUMMY CF Access tuple (the local Hono origin performs no Access validation;
           the worker requires both headers present to construct the hop). File deleted
           after capture; committed copy in .tmp/REGATE-002/dev-vars.env is redacted.

## Verifier invocations (captures of record, 10:32–10:33 UTC window)
  env: VERIFY_WORKER_URL=http://127.0.0.1:24617 VERIFY_ORIGIN_URL=http://127.0.0.1:24619 \
       VERIFY_ORIGIN_REQUEST_LOG=$PWD/.tmp/REGATE-002/origin-request-log.jsonl
  node packages/web/scripts/verify-share-token-boundary.mjs --case <case>   (×4)

## Teardown
  wrangler dev killed (SIGTERM); origin killed (SIGTERM); packages/web/.dev.vars deleted;
  ports 24617/24619 verified free after capture.
