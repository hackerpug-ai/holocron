#!/bin/bash
# PLAT13-001 lane runner — worktree-scoped so every invocation is anchored.
# Usage: run-lane.sh <log-file-relative-to-.tmp/PLAT13-001> [extra vitest args...]
set -u
WT="/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-13-what-is-public-under-his-name-is-answerable-by-scanning/PLAT13-001"
cd "$WT" || exit 1
LOG=".tmp/PLAT13-001/$1"
shift
mkdir -p "$(dirname "$LOG")"
env PLATFORM_IT=1 \
  HOLO_DANGEROUS_ALLOW_PROD_DB=1 \
  FLEET_URL=http://127.0.0.1:4545 \
  DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list \
  VITE_CONFIG_NATIVE_IGNORE_WARNING=true \
  ./node_modules/.bin/vitest run --project integration \
  packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts "$@" \
  > "$LOG" 2>&1
echo "EXIT=$? LOG=$LOG"
