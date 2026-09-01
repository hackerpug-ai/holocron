#!/usr/bin/env bash
# FIX-VERIFIER-MARKER — REGATE-002-R2 runner v2.
#
# Boots the REAL origin once (private port 24919, holocron_nonprod, request
# log ON) and, PER CASE, boots a FRESH worker (private port 24917) with a
# PURGED route-cache dir. Rationale: /d/:token asserts `Cache-Control:
# public, max-age=60` by route contract (next.config.ts / 10-routing.md) and
# `wrangler dev --local` persists workerd's CacheObject across restarts, so a
# shared worker across cases serves cached renders (stale content, zero
# origin requests) — measuring the cache, not the boundary. One fresh worker
# per case reproduces cold-cache conditions for every case.
set -u
WT=/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/REGATE-002
EV="$WT/.tmp/FIX-VERIFIER-MARKER"
WPORT=24917
OPORT=24919
LOG="$EV/origin-request-log.jsonl"
CACHE_DIR="$WT/packages/web/.wrangler/state/v3/cache"
HEALTH_TOKEN="share-health-probe-x"   # outside every case's token set; 404s are no-store

echo "== FIX-VERIFIER-MARKER runner v2 $(date -u +%Y-%m-%dT%H:%M:%SZ) =="

kill_worker() {
  lsof -tiTCP:"$WPORT" -sTCP:LISTEN 2>/dev/null | xargs kill 2>/dev/null
  [ -f "$EV/worker.pid" ] && kill "$(cat "$EV/worker.pid")" 2>/dev/null
  pkill -f "wrangler dev --local --port $WPORT" 2>/dev/null
  for i in 1 2 3 4 5 6 7 8 9 10; do
    lsof -nP -iTCP:"$WPORT" -sTCP:LISTEN >/dev/null 2>&1 || return 0
    sleep 1
  done
  lsof -tiTCP:"$WPORT" -sTCP:LISTEN 2>/dev/null | xargs kill -9 2>/dev/null
  sleep 1
}

# 0. pre-flight
kill_worker
kill_worker
if lsof -nP -iTCP:"$OPORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "ABORT: port $OPORT busy"; exit 97
fi
if lsof -nP -iTCP:"$WPORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "ABORT: port $WPORT busy"; exit 97
fi
rm -f "$LOG"
: > "$EV/run-manifest.txt"

# 1. origin (real platform origin, real holocron_nonprod, request log ON)
cd "$WT" || exit 96
DATABASE_URL="postgres://127.0.0.1:5432/holocron_nonprod" \
HOLO_ORIGIN_REQUEST_LOG=1 \
VERIFY_ORIGIN_REQUEST_LOG="$LOG" \
PORT="$OPORT" \
nohup bun packages/platform/src/index.ts > "$EV/origin-$OPORT.log" 2>&1 &
ORIGIN_PID=$!
echo "origin pid: $ORIGIN_PID" > "$EV/origin.pid"
origin_ok=""
for i in $(seq 1 60); do
  c=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://127.0.0.1:$OPORT/article/share-e2e-figures" || true)
  [ "$c" = "200" ] && { origin_ok=1; break; }
  sleep 1
done
[ -n "$origin_ok" ] || { echo "ABORT: origin never became healthy"; kill "$ORIGIN_PID" 2>/dev/null; exit 98; }
LPID=$(lsof -nP -iTCP:"$OPORT" -sTCP:LISTEN -t | head -1)
[ "$LPID" = "$ORIGIN_PID" ] || { echo "ABORT: origin listener pid $LPID != $ORIGIN_PID"; kill "$ORIGIN_PID" 2>/dev/null; exit 99; }
echo "origin: pid $ORIGIN_PID port $OPORT db=holocron_nonprod — healthy, pid-verified" | tee -a "$EV/run-manifest.txt"

boot_worker() {
  rm -rf "$CACHE_DIR"          # purge the persisted workerd CacheObject
  ( cd "$WT/packages/web" && nohup pnpm exec wrangler dev --local --port "$WPORT" >> "$EV/worker-$WPORT.log" 2>&1 & echo $! > "$EV/worker.pid" )
  for i in $(seq 1 45); do
    # health via a token outside every case's set; its 404 is no-store (never cached)
    c=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://127.0.0.1:$WPORT/d/$HEALTH_TOKEN" || true)
    [ "$c" != "000" ] && return 0
    sleep 1
  done
  return 1
}

run_case() {
  local name="$1" file="$2"
  echo "-- case $name: fresh worker, cache purged $(date -u +%H:%M:%S)" | tee -a "$EV/run-manifest.txt"
  kill_worker || true
  boot_worker || { echo "case $name: worker boot failed"; echo 98 > "$EV/$file.exit"; return 0; }
  WPID=$(lsof -nP -iTCP:"$WPORT" -sTCP:LISTEN -t | head -1)
  echo "   worker pid $WPID ready" | tee -a "$EV/run-manifest.txt"
  VERIFY_WORKER_URL="http://127.0.0.1:$WPORT" \
  VERIFY_ORIGIN_URL="http://127.0.0.1:$OPORT" \
  VERIFY_ORIGIN_REQUEST_LOG="$LOG" \
  VERIFY_DEBUG_DUMP="$EV/debug-dump/$name" \
  node packages/web/scripts/verify-share-token-boundary.mjs --case "$name" > "$EV/$file" 2>&1
  local rc=$?
  echo "$rc" > "$EV/$file.exit"
  echo "   case $name: exit $rc" | tee -a "$EV/run-manifest.txt"
  return $rc
}

rc_total=0
run_case minted-tokens case-1-minted-tokens-output.txt || rc_total=1
run_case never-minted   case-2-never-minted-output.txt  || true
run_case traversal      case-3-traversal-output.txt     || rc_total=1
run_case grammar-matrix case-4-grammar-matrix-output.txt || rc_total=1

# teardown
kill "$ORIGIN_PID" 2>/dev/null
kill_worker
sleep 1
echo "== teardown =="
for p in "$WPORT" "$OPORT"; do
  if lsof -nP -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1; then echo "port $p STILL LISTENING"; else echo "port $p released"; fi
done
echo "runner exit: $rc_total"
exit $rc_total
