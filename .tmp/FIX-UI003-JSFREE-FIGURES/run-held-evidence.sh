#!/usr/bin/env bash
# FIX-UI003-JSFREE-FIGURES — held-stack evidence runs (A2/B/C).
# Boots the real stack once through the e2e harness (--hold), then runs the
# server-only spec alone (both projects) against three spec variants:
#   A2 zero-figure body  -> negative control: AC-1 AND AC-4 must go RED
#   B  old origin-shape  -> regression RED: AC-1 fails at 3/5 (no wheel crash)
#   C  fixed fixture     -> GREEN: AC-1 5/5 loaded, AC-4 five server anchors
# Every stdout+exit lands in an outcome-keyed file under
# .tmp/FIX-UI003-JSFREE-FIGURES/ (never /dev/null-only).
set -u
cd "$(dirname "$0")/../.."
EV=.tmp/FIX-UI003-JSFREE-FIGURES
FIFO="$EV/hold-stdin.fifo"
rm -f "$FIFO"
mkfifo "$FIFO"

export PORT=4112
export E2E_ORIGIN_URL=http://127.0.0.1:4112
export DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod

( pnpm e2e:web -- --hold < "$FIFO" > "$EV/hold-stack.log" 2>&1; echo "HARNESS_EXIT=$?" >> "$EV/hold-stack.log" ) &
sleep 1
exec 3>"$FIFO"

ok=""
for i in $(seq 1 120); do
  if grep -q "worker ready" "$EV/hold-stack.log" 2>/dev/null; then ok=1; break; fi
  if grep -q "FAILED" "$EV/hold-stack.log" 2>/dev/null; then break; fi
  sleep 4
done
if [[ -z "$ok" ]]; then
  echo "BOOT FAILED — tail:"
  tail -20 "$EV/hold-stack.log"
  exec 3>&- || true
  exit 1
fi
grep -E "seeding real|seed verified|origin ready|worker ready|holding" "$EV/hold-stack.log"

run_scoped () { # $1 spec-source  $2 artifact-dir  $3 outcome-keyed log
  cp "$1" packages/web/e2e/public-reader-server-only.spec.ts
  E2E_ARTIFACT_DIR="../../$2" pnpm --filter @holocron/web exec playwright test \
    e2e/public-reader-server-only.spec.ts > "$3" 2>&1
  echo "$3 exit=$?"
}

echo "=== A2 zero-figure (negative control; expect AC-1+AC-4 RED) ==="
run_scoped "$EV/variant-zero-figure.ts" ".tmp/FIX-UI003-JSFREE-FIGURES/run-a2-artifacts" "$EV/ac-red-against-start-raw.log"

echo "=== B old origin-shape (regression RED; expect AC-1 3/5, webkit no crash) ==="
run_scoped "$EV/variant-old-shape.ts" ".tmp/FIX-UI003-JSFREE-FIGURES/run-b-artifacts" "$EV/red-regression-origin-routed-raw.log"

echo "=== C fixed fixture (GREEN; expect AC-1 5/5 + AC-4 5) ==="
run_scoped "$EV/spec-fixed-pristine.ts" ".tmp/FIX-UI003-JSFREE-FIGURES/run-c-artifacts" "$EV/green-raw.log"

exec 3>&-
wait
echo "=== harness tail ==="
tail -3 "$EV/hold-stack.log"
echo "=== working-tree spec must equal pristine ==="
diff -q "$EV/spec-fixed-pristine.ts" packages/web/e2e/public-reader-server-only.spec.ts && echo "spec restored to fixed version"
