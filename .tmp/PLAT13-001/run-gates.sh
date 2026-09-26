#!/bin/bash
# PLAT13-001 gate batch — sequential, worktree-anchored, per-gate logs.
set -u
WT="/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-13-what-is-public-under-his-name-is-answerable-by-scanning/PLAT13-001"
EV="$WT/.tmp/PLAT13-001/cycle-2/green"
cd "$WT" || exit 1
mkdir -p "$EV"

report() { echo "GATE[$1] EXIT=$2 LOG=$3"; }

# ── per-AC GREEN verifies (each re-seeds the lane world via beforeAll) ──
for n in 1 2 3 4; do
  LOG="$EV/vitest-AC-$n.log"
  env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 \
    DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list \
    VITE_CONFIG_NATIVE_IGNORE_WARNING=true \
    ./node_modules/.bin/vitest run --project integration \
    packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts \
    -t "PLAT13-001 AC-$n" > "$LOG" 2>&1
  rc=$?
  report "AC-$n" "$rc" "$LOG"
  if [ "$rc" -ne 0 ]; then echo "AC-$n FAILED — halting batch"; tail -30 "$LOG"; exit "$rc"; fi
done

# ── unit lane (runs anywhere; executor change must not break it) ──
LOG="$EV/unit-lane.log"
./node_modules/.bin/vitest run --project unit > "$LOG" 2>&1
rc=$?
report "unit" "$rc" "$LOG"
if [ "$rc" -ne 0 ]; then echo "UNIT FAILED"; tail -40 "$LOG"; fi

# ── typecheck ──
LOG="$EV/typecheck.log"
pnpm typecheck > "$LOG" 2>&1
rc=$?
report "typecheck" "$rc" "$LOG"
if [ "$rc" -ne 0 ]; then echo "TYPECHECK FAILED"; tail -40 "$LOG"; fi

# ── fallow boundaries ──
LOG="$EV/fallow-boundaries.log"
pnpm fallow:boundaries > "$LOG" 2>&1
rc=$?
report "fallow:boundaries" "$rc" "$LOG"
if [ "$rc" -ne 0 ]; then echo "FALLOW FAILED"; tail -40 "$LOG"; fi

# ── sprint-10 regression (gate step 11) ──
LOG="$EV/sprint-10-regression.log"
env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 \
  DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list \
  VITE_CONFIG_NATIVE_IGNORE_WARNING=true \
  ./node_modules/.bin/vitest run --project integration \
  packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts > "$LOG" 2>&1
rc=$?
report "sprint-10-regression" "$rc" "$LOG"
if [ "$rc" -ne 0 ]; then echo "SPRINT-10 REGRESSION FAILED"; tail -40 "$LOG"; fi

echo "BATCH DONE"
