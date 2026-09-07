#!/usr/bin/env bash
# T-GATE-003 — sprint-03 second-mission human gate (FUL-INFRA-010 AC-5).
#
# Applies both fixture missions (sleep-discipline, zone2-training) through the
# real `holo fulcrum:mission-apply` CLI, runs the real `holo fulcrum '<goal>'`
# engine cycle under each, and proves the SAME engine code
# (packages/platform/src/fulcrum/, packages/platform/src/mission/,
# packages/platform/src/cli/holo.ts) handled two different mission contracts
# with ZERO tracked-source changes between the two instantiations.
#
# Local CLI + git only. No ssh, no networksetup, no ifconfig, no launchctl, no
# service degradation of any kind.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# Critical constraint: DATABASE_URL from .env when present (`set -a; source
# .env; set +a`); otherwise the real holocron_nonprod default — never an
# inherited shell DATABASE_URL pointed at an unrelated database (this gate
# only ever targets holocron_nonprod).
DATABASE_URL="postgres://127.0.0.1:5432/holocron_nonprod"
if [[ -f "$ROOT/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT/.env"
  set +a
fi
export DATABASE_URL

HOLO="$ROOT/bin/holo"
CLAIMS_FIXTURE="$ROOT/packages/platform/tests/fixtures/research/claims.json"
SLEEP_DISCIPLINE_V1="$ROOT/packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1"
ZONE2_TRAINING_V1="$ROOT/packages/platform/tests/integration/sprint-03/fixtures/zone2-training/v1"
ENGINE_SCOPE=(
  "packages/platform/src/fulcrum/"
  "packages/platform/src/mission/"
  "packages/platform/src/cli/holo.ts"
)

engine_snapshot() {
  git status --porcelain -- "${ENGINE_SCOPE[@]}"
}

run_fulcrum_mission() {
  # Runs the real engine cycle for one goal; echoes its JSON stdout on its own
  # line regardless of exit code, so the caller can inspect status honestly
  # instead of the script aborting on a real failure.
  local goal="$1"
  "$HOLO" fulcrum "$goal" --components 2 --claims "$CLAIMS_FIXTURE" --json --fresh
}

status_of() {
  python3 -c 'import json,sys
try:
    print(json.load(sys.stdin).get("status",""))
except Exception:
    print("")' 2>/dev/null
}

BEFORE_SNAPSHOT="$(engine_snapshot)"

echo "== applying sleep-discipline v1 ==" >&2
"$HOLO" fulcrum:mission-apply "$SLEEP_DISCIPLINE_V1"
APPLY1_EXIT=$?

echo "== applying zone2-training v1 ==" >&2
"$HOLO" fulcrum:mission-apply "$ZONE2_TRAINING_V1"
APPLY2_EXIT=$?

STAMP="$(date +%s)"

echo "== running holo fulcrum for sleep-discipline ==" >&2
RUN1_JSON="$(run_fulcrum_mission "T-GATE-003 sleep-discipline goal ${STAMP}")"
RUN1_STATUS="$(printf '%s' "$RUN1_JSON" | status_of)"

echo "== running holo fulcrum for zone2-training ==" >&2
RUN2_JSON="$(run_fulcrum_mission "T-GATE-003 zone2-training goal ${STAMP}")"
RUN2_STATUS="$(printf '%s' "$RUN2_JSON" | status_of)"

AFTER_SNAPSHOT="$(engine_snapshot)"

ENGINE_DIFF_FILES="$(diff <(printf '%s\n' "$BEFORE_SNAPSHOT") <(printf '%s\n' "$AFTER_SNAPSHOT") | grep -c '^[<>]' || true)"

MISSIONS_COMMITTED=0
[[ "$RUN1_STATUS" == "completed" ]] && MISSIONS_COMMITTED=$((MISSIONS_COMMITTED + 1))
[[ "$RUN2_STATUS" == "completed" ]] && MISSIONS_COMMITTED=$((MISSIONS_COMMITTED + 1))

echo "-- run1: ${RUN1_JSON}" >&2
echo "-- run2: ${RUN2_JSON}" >&2

if [[ "$APPLY1_EXIT" -eq 0 && "$APPLY2_EXIT" -eq 0 && "$ENGINE_DIFF_FILES" -eq 0 && "$MISSIONS_COMMITTED" -eq 2 ]]; then
  echo "T-GATE-003: PASS engine_diff_files=${ENGINE_DIFF_FILES} missions_committed=${MISSIONS_COMMITTED}"
  exit 0
else
  echo "T-GATE-003: FAIL engine_diff_files=${ENGINE_DIFF_FILES} missions_committed=${MISSIONS_COMMITTED} (run1_status=${RUN1_STATUS} run2_status=${RUN2_STATUS} apply1_exit=${APPLY1_EXIT} apply2_exit=${APPLY2_EXIT})" >&2
  exit 1
fi
