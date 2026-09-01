#!/usr/bin/env bash
# FIX-VERIFIER-MARKER — single-case isolated runner (harvest-compatible).
#
# Usage: run-one-case.sh <minted-tokens|never-minted|traversal|grammar-matrix>
#
# Boots the REAL stack on private ports (origin 24919 + fresh worker 24917 with
# a PURGED route-cache dir), pid-verifies both listeners, runs exactly ONE
# verifier case, tears everything down, and exits with the case's exit code.
#
# Why one fresh worker per case: /d/:token asserts `Cache-Control: public,
# max-age=60` by route contract (next.config.ts / 10-routing.md) and
# `wrangler dev --local` persists workerd's CacheObject across restarts, so a
# shared worker across sequential cases serves cached renders (stale content,
# zero origin requests) — measuring the route cache, not the boundary.
set -u
WT=/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/REGATE-002
EV="$WT/.tmp/FIX-VERIFIER-MARKER"
WPORT=24917
OPORT=24919
LOG="$EV/origin-request-log.jsonl"
CACHE_DIR="$WT/packages/web/.wrangler/state/v3/cache"
HEALTH_TOKEN="share-health-probe-x"

CASE="${1:-}"
case "$CASE" in
  minted-tokens|never-minted|traversal|grammar-matrix) ;;
  *) echo "usage: run-one-case.sh <minted-tokens|never-minted|traversal|grammar-matrix>" >&2; exit 96 ;;
esac

kill_worker() {
  lsof -tiTCP:"$WPORT" -sTCP:LISTEN 2>/dev/null | xargs kill 2>/dev/null
  [ -f "$EV/worker.pid" ] && kill "$(cat "$EV/worker.pid")" 2>/dev/null
  pkill -f "wrangler dev --local --port $WPORT" 2>/dev/null
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    lsof -nP -iTCP:"$WPORT" -sTCP:LISTEN >/dev/null 2>&1 || return 0
    sleep 1
  done
  lsof -tiTCP:"$WPORT" -sTCP:LISTEN 2>/dev/null | xargs kill -9 2>/dev/null
  sleep 1
}

# 0. pre-flight: ports must be free (never hijack a foreign listener)
kill_worker
kill_worker
for p in "$WPORT" "$OPORT"; do
  if lsof -nP -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "ABORT: port $p busy (foreign or leftover listener)" >&2; exit 97
  fi
done

# 1. origin (real platform origin, real holocron_nonprod, request log ON)
cd "$WT" || exit 96
DATABASE_URL="postgres://127.0.0.1:5432/holocron_nonprod" \
HOLO_ORIGIN_REQUEST_LOG=1 \
VERIFY_ORIGIN_REQUEST_LOG="$LOG" \
PORT="$OPORT" \
nohup bun packages/platform/src/index.ts >> "$EV/origin-$OPORT.log" 2>&1 &
ORIGIN_PID=$!
echo "origin pid: $ORIGIN_PID" > "$EV/origin.pid"

origin_ok=""
for i in $(seq 1 60); do
  c=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://127.0.0.1:$OPORT/article/share-e2e-figures" || true)
  [ "$c" = "200" ] && { origin_ok=1; break; }
  sleep 1
done
[ -n "$origin_ok" ] || { echo "ABORT: origin never became healthy" >&2; kill "$ORIGIN_PID" 2>/dev/null; exit 98; }
LPID=$(lsof -nP -iTCP:"$OPORT" -sTCP:LISTEN -t | head -1)
[ "$LPID" = "$ORIGIN_PID" ] || { echo "ABORT: origin listener $LPID != launched $ORIGIN_PID" >&2; kill "$ORIGIN_PID" 2>/dev/null; exit 99; }

# 2. worker (vinext build of THIS worktree under wrangler dev --local), cold cache
rm -rf "$CACHE_DIR"
( cd "$WT/packages/web" && nohup pnpm exec wrangler dev --local --port "$WPORT" >> "$EV/worker-$WPORT.log" 2>&1 & echo $! > "$EV/worker.pid" )
worker_ok=""
for i in $(seq 1 45); do
  c=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://127.0.0.1:$WPORT/d/$HEALTH_TOKEN" || true)
  [ "$c" != "000" ] && { worker_ok=1; break; }
  sleep 1
done
[ -n "$worker_ok" ] || { echo "ABORT: worker never became ready" >&2; kill "$ORIGIN_PID" 2>/dev/null; exit 98; }
WPID=$(lsof -nP -iTCP:"$WPORT" -sTCP:LISTEN -t | head -1)

echo "stack: origin=$ORIGIN_PID:$OPORT worker=$WPID:$WPORT cache=purged $(date -u +%H:%M:%SZ)"

# 3. run the one case
RC=0
VERIFY_WORKER_URL="http://127.0.0.1:$WPORT" \
VERIFY_ORIGIN_URL="http://127.0.0.1:$OPORT" \
VERIFY_ORIGIN_REQUEST_LOG="$LOG" \
VERIFY_DEBUG_DUMP="$EV/debug-dump/$CASE" \
node packages/web/scripts/verify-share-token-boundary.mjs --case "$CASE"
RC=$?

# 4. teardown
kill "$ORIGIN_PID" 2>/dev/null
kill_worker
sleep 1
lsof -tiTCP:"$OPORT" -sTCP:LISTEN 2>/dev/null | xargs kill -9 2>/dev/null
exit "$RC"
