#!/usr/bin/env bash
# Drive sprint-01 human gate: exec-step for terminal/api, run-ui-step for UI.
set -euo pipefail

ROOT="/Users/justinrich/Projects/holocron"
SPRINT="$ROOT/.spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries"
PLAN="$SPRINT/gate-plan.json"
RUN_ID="2026-09-03T19:07:41Z"
EVIDENCE="$SPRINT/.gate-evidence/$RUN_ID"
VIDEO="$ROOT/.gate-videos/sprint-01-a-shared-document-renders-every-figure-it-carries"
EXEC_STEP="/Users/justinrich/.grok/skills/kb-run-human-tests/references/exec-step.sh"
UI_STEP="/Users/justinrich/.grok/skills/kb-run-human-tests/references/run-ui-step.mjs"
EXEC_UUID="$(cat "$EVIDENCE/exec.uuid")"
ORIGIN_UUID="$(cat "$EVIDENCE/origin.uuid")"
WORKER_UUID="$(cat "$EVIDENCE/worker.uuid")"
RAW="$EVIDENCE/exec-raw.jsonl"
: > "$RAW"

chmod +x "$EVIDENCE/start-origin.sh" "$EVIDENCE/start-worker.sh"

run_term() {
  local n="$1"
  local timeout="${2:-300}"
  local cmd assertion
  cmd="$(python3 -c "import json,sys; p=json.load(open(sys.argv[1])); s=next(x for x in p['steps'] if x['n']==int(sys.argv[2])); print(s.get('literal_cmd') or '')" "$PLAN" "$n")"
  if [ -z "$cmd" ]; then
    echo "skip-null-cmd step$n"
    return 0
  fi
  assertion="$(python3 -c "import json,sys; p=json.load(open(sys.argv[1])); s=next(x for x in p['steps'] if x['n']==int(sys.argv[2])); print(json.dumps(s['assertion']))" "$PLAN" "$n")"
  echo "=== STEP $n timeout=${timeout}s ==="
  bash "$EXEC_STEP" "$EXEC_UUID" "$ROOT" "step$n" "$cmd" \
    --timeout "$timeout" --evidence-dir "$EVIDENCE" --assertion "$assertion" \
    | tee -a "$RAW"
}

wait_http() {
  local url="$1" tries="$2"
  local i
  for i in $(seq 1 "$tries"); do
    if curl -sf -o /dev/null --max-time 2 "$url"; then
      echo "ready $url after ${i}s"
      return 0
    fi
    sleep 1
  done
  echo "NOT ready $url after ${tries}s"
  return 1
}

echo "=== steps 1-6 (install/seed/psql) ==="
run_term 1 600
run_term 2 180
run_term 3 60
run_term 4 60
run_term 5 60
run_term 6 60

echo "=== start origin on :63284 ==="
# send start script; do not wait for exit
cmux send --surface "$ORIGIN_UUID" "bash $EVIDENCE/start-origin.sh 2>&1 | tee $EVIDENCE/origin-service.log"$'\n' >/dev/null
wait_http "http://127.0.0.1:63284/health" 60 || {
  echo "origin failed to become healthy" | tee "$EVIDENCE/origin-boot.fail"
  tail -n 80 "$EVIDENCE/origin-service.log" || true
}

run_term 7 60
run_term 8 60
run_term 10 180

echo "=== start worker (build + wrangler :8788) ==="
cmux send --surface "$WORKER_UUID" "bash $EVIDENCE/start-worker.sh 2>&1 | tee $EVIDENCE/worker-service.log"$'\n' >/dev/null
# build can take several minutes
wait_http "http://127.0.0.1:8788/d/share-e2e-figures" 240 || {
  echo "worker failed to become ready" | tee "$EVIDENCE/worker-boot.fail"
  tail -n 120 "$EVIDENCE/worker-service.log" || true
}

run_term 11 60

echo "=== UI phase (Playwright driver + video) ==="
cd "$ROOT"
# Headless on this host (DISPLAY unset). Video still records.
node "$UI_STEP" \
  --sprint sprint-01-a-shared-document-renders-every-figure-it-carries \
  --driver chromium \
  --base-url http://127.0.0.1:8788 \
  --plan "$PLAN" \
  --evidence-dir "$EVIDENCE" \
  --video-dir "$VIDEO" \
  --step-timeout 60 \
  | tee "$EVIDENCE/ui-runner.json"

echo "=== remaining terminal/api ==="
run_term 18 60
run_term 19 60
run_term 21 60
run_term 22 60
run_term 23 60
run_term 24 60
run_term 25 120
run_term 27 120
run_term 28 60
run_term 29 60
run_term 30 60
run_term 31 60

echo "=== GATE DRIVE COMPLETE ==="
ls -la "$EVIDENCE" | head -80
ls -la "$VIDEO" || true
