#!/usr/bin/env bash
# FIX-EDGE-004-1 — cold-first replay of the EDGE-004 edge-cache lane.
# The spec never arranges coldness (contract); this script does it shell-side:
# purge the worktree wrangler dev cache, boot the Worker with NO warming GET,
# byte-mark the origin JSONL, run the LOCKED spec run_cmd inside the window,
# then slice and count /article/share-e2e-revoked lines for the whole spec run.
set -euo pipefail
WT="/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/FIX-EDGE-004-1"
TOKEN="share-e2e-revoked"
LOG="$WT/packages/platform/.origin-request-log.jsonl"
OUT="$WT/.tmp/FIX-EDGE-004-1/cycle-1/green"
WORKER_LOG="$WT/.tmp/FIX-EDGE-004-1/worker.stdout.log"

echo "== green-d edge-cache lane, cold-first journey ==" | tee -a "$OUT/captures.log"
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
echo "worker ready (no warming GET)" | tee -a "$OUT/captures.log"

MARK="$(stat -f %z "$LOG")"
echo "byte-mark: $MARK" | tee -a "$OUT/captures.log"
set +e
( cd "$WT" && pnpm --filter @holocron/web exec playwright test \
    packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium \
    --grep "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach" ) \
  > "$OUT/green-d-edge-cache-cold-first.run.log" 2>&1
SPEC_EXIT=$?
set -e
echo "spec exit: $SPEC_EXIT" | tee -a "$OUT/captures.log"
tail -4 "$OUT/green-d-edge-cache-cold-first.run.log" | tee -a "$OUT/captures.log"
sleep 2
tail -c "+$((MARK + 1))" "$LOG" > "$OUT/green-d-edge-cache-cold-first.window.jsonl"
echo "--- /article/$TOKEN lines during spec run: $(grep -c "/article/$TOKEN" "$OUT/green-d-edge-cache-cold-first.window.jsonl" || true) ---" | tee -a "$OUT/captures.log"
cat "$OUT/green-d-edge-cache-cold-first.window.jsonl" | tee -a "$OUT/captures.log"
exit $SPEC_EXIT
