#!/bin/zsh
# E2E13-001 cycle-2: run the three AC verify commands and capture output.
# Usage: run-verifies.sh <red|green>
set -u
cd "$(dirname "$0")/../.."
PHASE="${1:-green}"
OUT=".tmp/E2E13-001/cycle-2/$PHASE"
mkdir -p "$OUT"
export DATABASE_URL="postgres://127.0.0.1:55413/holocron_test_s13_gate"
export E2E_SHARE_AUDIT_GATED=1
export E2E_BASE_URL=http://127.0.0.1:8788
export E2E_ORIGIN_URL=http://127.0.0.1:14112
export HOLO_DANGEROUS_ALLOW_PROD_DB=1
AC1="E2E13-001 AC-1 the reader returns the R5 world and the evidence writer reads back byte-identical"
AC2="E2E13-001 AC-2 the sprint-13 collection gate releases the lane only under E2E_SHARE_AUDIT_GATED=1"
AC3="E2E13-001 AC-3 the reader fails closed on a database that is not the R5 world"
for i in 1 2 3; do
  GREP_VAR="AC$i"
  GREP="${(P)GREP_VAR}"
  pnpm --filter @holocron/web exec playwright test \
    packages/web/e2e/sprint-13/share-audit-world.self-check.spec.ts \
    --project=chromium --grep "$GREP" \
    > "$OUT/ac$i.log" 2>&1
  echo "ac$i exit=$?"
done
