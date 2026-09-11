#!/usr/bin/env bash
# FIX-EDGE-004-1 — cold-edge origin-window capture harness (shell-side only).
#
# The spec files never arrange coldness (EDGE-004 contract); this harness is
# the FIX task's own shell-side instrument. Identical procedure for RED and
# GREEN so the only variable between the two captures is the page/origin fix.
#
# Usage: capture.sh <phase-dir> <round-name> <token> [--live|keep-state]
#   - purges packages/web/.wrangler/state (COLD edge) unless --keep-state,
#     restarts the worker, waits Ready
#   - byte-marks packages/platform/.origin-request-log.jsonl
#   - issues ONE GET http://127.0.0.1:8788/d/<token>
#   - prints status, x-holocron-cache, and every /article/<token> log line
#     inside the byte-marked window with its count
set -euo pipefail
WT="/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/FIX-EDGE-004-1"
PHASE_DIR="$1"; ROUND="$2"; TOKEN="$3"; KEEP="${4:-}"
LOG="$WT/packages/platform/.origin-request-log.jsonl"
WORKER_LOG="$WT/.tmp/FIX-EDGE-004-1/worker.stdout.log"
WORKER_PIDFILE="$WT/.tmp/FIX-EDGE-004-1/worker.pid"
OUT="$WT/.tmp/FIX-EDGE-004-1/$PHASE_DIR"

worker_running() { kill -0 "$(cat "$WORKER_PIDFILE" 2>/dev/null)" 2>/dev/null; }

stop_worker() {
  # Kill whatever LISTENS on 8788 — the pnpm/wrangler wrapper does not die
  # with its pidfile alone; the workerd child holds the port.
  local port_pid=""
  port_pid="$(lsof -nP -iTCP:8788 -sTCP:LISTEN -t 2>/dev/null || true)"
  if [ -n "$port_pid" ]; then kill $port_pid 2>/dev/null || true; sleep 2; fi
  if [ -f "$WORKER_PIDFILE" ]; then
    # Never kill the pid's process GROUP — background jobs share this
    # script's own pgid, so a group kill would terminate this harness.
    kill "$(cat "$WORKER_PIDFILE")" 2>/dev/null || true
  fi
  rm -f "$WORKER_PIDFILE"
  # Wait until the port is genuinely free before the next boot.
  for _ in $(seq 1 15); do
    lsof -nP -iTCP:8788 -sTCP:LISTEN >/dev/null 2>&1 || return 0
    sleep 1
  done
  echo "WARNING: port 8788 still bound after stop_worker" >&2
}

start_worker() {
  ( cd "$WT/packages/web" && nohup env PORT=8788 pnpm dev:worker >> "$WORKER_LOG" 2>&1 &
    echo $! > "$WORKER_PIDFILE" )
  for _ in $(seq 1 60); do
    if grep -q "Ready on http://localhost:8788" "$WORKER_LOG" 2>/dev/null \
      && curl -s -o /dev/null http://127.0.0.1:8788/; then break; fi
    sleep 1
  done
}

echo "== $ROUND : token=$TOKEN keep_state=${KEEP:-cold} ==" | tee -a "$OUT/captures.log"

if [ "$KEEP" != "--keep-state" ]; then
  stop_worker
  rm -rf "$WT/packages/web/.wrangler/state"
  echo "edge state purged: $WT/packages/web/.wrangler/state" | tee -a "$OUT/captures.log"
  start_worker
  echo "worker restarted cold (pid $(cat "$WORKER_PIDFILE"))" | tee -a "$OUT/captures.log"
else
  if ! lsof -nP -iTCP:8788 -sTCP:LISTEN >/dev/null 2>&1; then
    start_worker
    echo "worker started (pid $(cat "$WORKER_PIDFILE"))" | tee -a "$OUT/captures.log"
  fi
fi

MARK="$(stat -f %z "$LOG")"
echo "byte-mark: $MARK" | tee -a "$OUT/captures.log"

HEADERS_FILE="$OUT/$ROUND.headers"
curl -s -D "$HEADERS_FILE" -o "$OUT/$ROUND.body.html" "http://127.0.0.1:8788/d/$TOKEN"
STATUS="$(head -1 "$HEADERS_FILE" | tr -d '\r')"
STAMP="$(grep -i '^x-holocron-cache:' "$HEADERS_FILE" | tr -d '\r' || true)"
echo "GET /d/$TOKEN -> $STATUS | ${STAMP:--}" | tee -a "$OUT/captures.log"

sleep 2   # let both in-flight hop lines flush to the JSONL

tail -c "+$((MARK + 1))" "$LOG" > "$OUT/$ROUND.window.jsonl"
COUNT="$(grep -c "/article/$TOKEN" "$OUT/$ROUND.window.jsonl" || true)"
echo "--- /article lines in window: $COUNT ---" | tee -a "$OUT/captures.log"
cat "$OUT/$ROUND.window.jsonl" | tee -a "$OUT/captures.log"
