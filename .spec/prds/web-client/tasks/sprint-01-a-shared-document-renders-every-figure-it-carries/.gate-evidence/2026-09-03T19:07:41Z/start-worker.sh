#!/usr/bin/env bash
set -euo pipefail
cd /Users/justinrich/Projects/holocron
LOG="/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-03T19:07:41Z/worker-service.log"
echo "building worker..." | tee -a "$LOG"
pnpm --filter @holocron/web build:worker 2>&1 | tee -a "$LOG"
echo "starting wrangler..." | tee -a "$LOG"
cd packages/web
export PORT="8788"
export HOLO_WORKER_PORT="8788"
exec pnpm exec wrangler dev --local --port 8788
