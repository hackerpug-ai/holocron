#!/usr/bin/env bash
# FIX-EDGE-004-1 — AC-2 concurrent-pair capture (cold edge, two tokens).
# Same cold-edge arrangement as capture.sh (purge worktree wrangler dev
# cache, restart worker), then ONE concurrent pair of GETs for two DIFFERENT
# tokens; the byte-marked window must hold exactly two /article lines, one per
# token, and the two bodies must be each their own document (no bleed).
set -euo pipefail
WT="/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/FIX-EDGE-004-1"
T1="share-e2e-long"
T2="share-e2e-plain"
LOG="$WT/packages/platform/.origin-request-log.jsonl"
OUT="$WT/.tmp/FIX-EDGE-004-1/cycle-1/green"
WORKER_LOG="$WT/.tmp/FIX-EDGE-004-1/worker.stdout.log"

echo "== green-c concurrent pair (different tokens, cold edge) ==" | tee -a "$OUT/captures.log"

PORT_PID="$(lsof -nP -iTCP:8788 -sTCP:LISTEN -t 2>/dev/null || true)"
[ -n "$PORT_PID" ] && kill $PORT_PID 2>/dev/null || true
sleep 2
rm -rf "$WT/packages/web/.wrangler/state"
echo "edge state purged (cold)" | tee -a "$OUT/captures.log"
( cd "$WT/packages/web" && nohup env PORT=8788 pnpm dev:worker >> "$WORKER_LOG" 2>&1 & echo $! > "$WT/.tmp/FIX-EDGE-004-1/worker.pid" )
for _ in $(seq 1 60); do
  grep -q "Ready on http://localhost:8788" "$WORKER_LOG" 2>/dev/null && curl -s -o /dev/null http://127.0.0.1:8788/ && break
  sleep 1
done
echo "worker ready" | tee -a "$OUT/captures.log"

MARK="$(stat -f %z "$LOG")"
curl -s -D "$OUT/green-c-long.headers" -o "$OUT/green-c-long.body.html" "http://127.0.0.1:8788/d/$T1" &
P1=$!
curl -s -D "$OUT/green-c-plain.headers" -o "$OUT/green-c-plain.body.html" "http://127.0.0.1:8788/d/$T2" &
P2=$!
wait $P1 $P2
sleep 2

tail -c "+$((MARK + 1))" "$LOG" > "$OUT/green-c-concurrent.window.jsonl"
echo "--- window lines: $(grep -c "/article/" "$OUT/green-c-concurrent.window.jsonl" || true) ---" | tee -a "$OUT/captures.log"
cat "$OUT/green-c-concurrent.window.jsonl" | tee -a "$OUT/captures.log"
echo "long:  $(grep -Ei '^(HTTP|x-holocron-cache)' "$OUT/green-c-long.headers" | tr -d '\r' | tr '\n' ' ')" | tee -a "$OUT/captures.log"
echo "plain: $(grep -Ei '^(HTTP|x-holocron-cache)' "$OUT/green-c-plain.headers" | tr -d '\r' | tr '\n' ' ')" | tee -a "$OUT/captures.log"
grep -o "<h1[^>]*>[^<]*</h1>" "$OUT/green-c-long.body.html" | head -1 > "$OUT/green-c-long.h1.txt"
grep -o "<h1[^>]*>[^<]*</h1>" "$OUT/green-c-plain.body.html" | head -1 > "$OUT/green-c-plain.h1.txt"
echo "long h1:  $(cat "$OUT/green-c-long.h1.txt")"  | tee -a "$OUT/captures.log"
echo "plain h1: $(cat "$OUT/green-c-plain.h1.txt")" | tee -a "$OUT/captures.log"
