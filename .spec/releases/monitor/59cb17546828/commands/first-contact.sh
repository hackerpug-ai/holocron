(
  set -eu
  umask 077
  export TZ=UTC
  GATE="$GATE_REFS/verify-gate-evidence.sh"
  PIN="$REV"
  TREE="$(jq -er .candidate.tree "$RUN_DIR/acceptance-identity.json")"
  PLAN="$SPRINT_DIR/gate-plan.json"
  JUDGE_PLAN="$RUN_DIR/plan.json"
  SPRINT_ID=$(basename "$SPRINT_DIR")

  cd "$MAC_WT"
  test "$(uname -s)" = Darwin
  test "$(git rev-parse HEAD)" = "$PIN"
  test "$(git rev-parse 'HEAD^{tree}')" = "$TREE"
  test -z "$(git status --porcelain)"
  bash "$GATE" --check-plan "$JUDGE_PLAN" "$SPRINT_DIR/SPRINT.md"
  mkdir -p "$EVIDENCE_DIR"
  BEFORE="$EVIDENCE_DIR/step11.acceptance.before.json"
  AFTER="$EVIDENCE_DIR/step11.acceptance.after.json"
  LOG="$EVIDENCE_DIR/S11.log"
  test ! -e "$BEFORE"
  test ! -e "$AFTER"
  test ! -e "$LOG"
  PLAN_HASHES=$(shasum -a 256 "$PLAN" "$JUDGE_PLAN")
  bash "$GATE" --capture-identity "$MAC_WT" "$SPRINT_ID" 11 before > "$BEFORE"
  jq '.identity' "$BEFORE" > "$EVIDENCE_DIR/S11.bound-identity.json"
  bash "$GATE" --check-identity "$PLAN" "$EVIDENCE_DIR/S11.bound-identity.json"
  bash "$GATE" --check-identity "$JUDGE_PLAN" "$EVIDENCE_DIR/S11.bound-identity.json"
  python3 - "$PLAN" "$JUDGE_PLAN" "$BEFORE" <<'PY'
import datetime
import json
import sys

def utc(value):
    return datetime.datetime.fromisoformat(value.replace("Z", "+00:00"))

with open(sys.argv[3]) as receipt:
    observed = utc(json.load(receipt)["capture"]["captured_at"])
for path in sys.argv[1:3]:
    with open(path) as plan:
        if utc(json.load(plan)["planned_at"]) >= observed:
            sys.exit("S11 receipt must be later than both plan freeze times")
PY

  status_exit=0
  {
    printf 'host %s\n' "$(hostname)"
    uname -sm
    printf 'revision %s\ntree %s\n' "$(git rev-parse HEAD)" "$(git rev-parse 'HEAD^{tree}')"
    printf 'status started %s\n' "$(date -u +%FT%TZ)"
    printf 'command pnpm -C packages/monitor run status --since 30m\n'
    doppler run -p holocron -c dev -- pnpm -C packages/monitor run status --since 30m || status_exit=$?
    printf 'status exit %s\nstatus finished %s\n' "$status_exit" "$(date -u +%FT%TZ)"
  } > "$LOG" 2>&1
  bash "$GATE" --capture-identity "$MAC_WT" "$SPRINT_ID" 11 after > "$AFTER"
  jq -es '
    .[0].identity == .[1].identity and
    .[0].identity.candidate.dirty_paths == [] and
    .[0].capture.step == 11 and .[0].capture.phase == "before" and
    .[1].capture.step == 11 and .[1].capture.phase == "after" and
    .[0].capture.capture_id != .[1].capture.capture_id
  ' "$BEFORE" "$AFTER" >/dev/null
  test "$(shasum -a 256 "$PLAN" "$JUDGE_PLAN")" = "$PLAN_HASHES"
  test -z "$(git status --porcelain)"
  shasum -a 256 "$LOG" "$BEFORE" "$AFTER"
  exit "$status_exit"
)
