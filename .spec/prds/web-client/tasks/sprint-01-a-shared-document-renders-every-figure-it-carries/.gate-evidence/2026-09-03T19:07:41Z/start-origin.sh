#!/usr/bin/env bash
set -euo pipefail
cd /Users/justinrich/Projects/holocron
export DATABASE_URL="postgres://127.0.0.1:5432/holocron_nonprod"
export PORT="63284"
export HOLO_PORT="63284"
export HOLO_BLOB_ROOT="/Users/justinrich/Projects/holocron/.tmp/holocron-blobs"
export HOLO_ORIGIN_REQUEST_LOG="1"
export HOLO_ORIGIN_REQUEST_LOG_PATH="/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-03T19:07:41Z/origin-requests.jsonl"
exec bun packages/platform/src/index.ts
