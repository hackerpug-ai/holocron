#!/bin/zsh
# E2E13-001: acquire the exclusive nonprod lock and hold the R5 world.
# Serializes against transient concurrent gate-runner holders by retrying.
cd "$(dirname "$0")/../.."
LOG=".tmp/E2E13-001/cycle-2-hold4.log"
: > "$LOG"
for attempt in 1 2 3 4 5 6 7 8 9 10 11 12; do
  DATABASE_URL="postgres://127.0.0.1:55413/holocron_test_s13_gate" \
  HOLO_DANGEROUS_ALLOW_PROD_DB=1 \
  E2E_SEED_MODE=search \
  E2E_ORIGIN_URL=http://127.0.0.1:14112 \
  pnpm e2e:web --no-seed --no-playwright --hold >> "$LOG" 2>&1 &
  HPID=$!
  # Wait up to 8 minutes for this attempt to either hold or die.
  for i in $(seq 1 48); do
    sleep 10
    if ! kill -0 $HPID 2>/dev/null; then break; fi
    if grep -q "e2e-web: holding" "$LOG" 2>/dev/null; then
      echo "HOLDING after attempt $attempt (pid $HPID)"
      wait $HPID
      echo "hold exited"
      exit 0
    fi
  done
  if kill -0 $HPID 2>/dev/null; then
    kill $HPID 2>/dev/null
    wait $HPID 2>/dev/null
  fi
  echo "attempt $attempt failed (log tail below)"
  tail -3 "$LOG"
  sleep 20
done
echo "GAVE UP after 12 attempts"
exit 1
