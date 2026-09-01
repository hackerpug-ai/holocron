#!/usr/bin/env bash
# Watch the shared nonprod DB until the three Sprint-01 reader fixtures return
# to their canonical seed content (peers churn them for their own tests), hold
# stability for two consecutive polls, then immediately run the harvest.
# Canonical signatures are read-side observations only — this script NEVER
# writes to the database.
set -u
cd /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/REGATE-002 || exit 96
EV=".tmp/FIX-VERIFIER-MARKER"
DB="postgres://127.0.0.1:5432/holocron_nonprod"
MAX_POLLS=80          # 80 * 15s = 20 min ceiling per attempt
STABLE_NEEDED=2

canonical() {
  local out
  out=$(psql "$DB" -t -A -F'|' -c "
    SELECT share_token, length(content),
           (content = 'Seeded e2e document #10 in category libraries for Maestro Zero reads.') AS doc10_ok,
           (content = 'Seeded e2e document #11 in category competitive-analysis for Maestro Zero reads.') AS doc11_ok,
           (content LIKE '# E2E Markdown Reading Fixture%' AND position('## Figure evidence' in content) > 0) AS doc12_ok
    FROM documents
    WHERE share_token IN ('mcp-00000000-0000-4000-8000-b0000000000a','share-e2e-plain','share-e2e-figures')
      AND is_public = true
    ORDER BY share_token;" 2>/dev/null)
  # expect exactly 3 rows; every *_ok flag must be t and lengths canonical (69/80/2635)
  [ "$(printf '%s\n' "$out" | grep -c '|')" -eq 3 ] || return 1
  printf '%s\n' "$out" | grep -q '^mcp-00000000-0000-4000-8000-b0000000000a|69|t|' || return 1
  printf '%s\n' "$out" | grep -q '^share-e2e-figures|2635|' || return 1
  printf '%s\n' "$out" | grep -q '^share-e2e-plain|80||t|' || return 1
  return 0
}

stable=0
for i in $(seq 1 $MAX_POLLS); do
  ts=$(date -u +%H:%M:%S)
  if canonical; then
    stable=$((stable + 1))
    echo "[$ts] poll $i: CANONICAL (stable=$stable/$STABLE_NEEDED)"
    if [ "$stable" -ge "$STABLE_NEEDED" ]; then
      echo "[$ts] fixture window stable — starting harvest"
      TASK_ID=FIX-VERIFIER-MARKER bash ~/Projects/brain/skills/kb-run-sprint/scripts/harvest-evidence.sh
      return_code=$?
      echo "[$(date -u +%H:%M:%S)] harvest exit: $return_code"
      exit "$return_code"
    fi
  else
    stable=0
    echo "[$ts] poll $i: fixture mutated — waiting"
  fi
  sleep 15
done
echo "CEILING: fixtures did not return to canonical within the watch window" >&2
exit 42
