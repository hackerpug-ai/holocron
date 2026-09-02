#!/usr/bin/env bash
# FIX-E2E-MUTEX — REQ-3 driver: two consecutive turnkey `pnpm e2e:web` runs
# from a cold boot (no servers started by hand), explicit private ports and
# the explicit nonprod DATABASE_URL. Outcome-keyed, no-clobber evidence.
set -u

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO"

EV=".tmp/FIX-E2E-MUTEX"
DATABASE_URL="postgres://127.0.0.1:5432/holocron_nonprod"
BASE_PORT="${BASE_PORT:-24591}"
ORIGIN_PORT="${ORIGIN_PORT:-14113}"
WIRE_PORT="$((ORIGIN_PORT + 1))"

port_busy() { lsof -nP -iTCP:"$1" -sTCP:LISTEN 2>/dev/null | grep -q LISTEN; }

echo "== REQ-3 pre-flight =="
echo "repo: $REPO"
echo "HEAD: $(git rev-parse HEAD)"
for p in "$BASE_PORT" "$ORIGIN_PORT" "$WIRE_PORT"; do
  if port_busy "$p"; then echo "PORT-BUSY $p — aborting (pick another)"; exit 2; fi
  echo "port free: $p"
done
if ! psql "$DATABASE_URL" --tuples-only --no-align --command "SELECT 1" >/dev/null 2>&1; then
  echo "DATABASE UNREACHABLE — aborting"; exit 2
fi
echo "database reachable: $DATABASE_URL"
echo "pre-run lock state: $(ls -d .tmp/e2e-web/locks 2>/dev/null || echo ABSENT)"

run_once() { # $1 = label (run-1 | run-2)
  local label="$1"
  local log="$EV/${label}.log" exit_file="$EV/${label}.exit"
  if [[ -e "$log" || -e "$exit_file" ]]; then
    echo "REFUSING to overwrite existing evidence: $log / $exit_file (outcome-keyed; allocate a new run id instead)" >&2
    exit 3
  fi
  echo "== $label: starting $(date -u +%Y-%m-%dT%H:%M:%SZ) =="
  set +e
  DATABASE_URL="$DATABASE_URL" \
  E2E_BLOB_ROOT="$REPO/.tmp/holocron-blobs" \
  E2E_BASE_URL="http://127.0.0.1:$BASE_PORT" \
  E2E_ORIGIN_URL="http://127.0.0.1:$ORIGIN_PORT" \
    pnpm e2e:web >"$log" 2>&1
  echo $? >"$exit_file"
  set -e
  echo "== $label: exit $(cat "$exit_file") at $(date -u +%Y-%m-%dT%H:%M:%SZ) =="
  grep -E "playwright summary|suite green|FAILED|exit [0-9]+ —" "$log" | tail -6
  # Lock-state proof AFTER the run: the leak fix means no lock state survives.
  {
    echo "post-$label locks dir listing (absent = leak fixed on this exit path):"
    ls -la "$REPO/.tmp/e2e-web/locks" 2>&1 || true
    echo "post-$label mutex-wait lines (must be well under the 30s per-test budget):"
    grep -E "\[blob-mutex\]" "$log" || echo "(none — every acquisition was immediate)"
    echo "post-$label playwright summary:"
    grep -E "playwright summary" "$log" || true
  } >"$EV/${label}-post-state.txt" 2>&1
}

mkdir -p "$EV"
run_once "run-1"
run_once "run-2"

echo "== REQ-3 verdict =="
for label in run-1 run-2; do
  echo "$label exit=$(cat "$EV/$label.exit")"
done
grep -h "playwright summary" "$EV/run-1.log" "$EV/run-2.log"
grep -h "suite green" "$EV/run-1.log" "$EV/run-2.log"
