#!/bin/bash
# LIB11-005 held-world launcher — roots in the task worktree, waits for a free slot.
cd /Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/LIB11-005 || exit 90
PG18=/opt/homebrew/opt/postgresql@18/bin
export DATABASE_URL=postgres://127.0.0.1:55411/holocron_nonprod
for attempt in $(seq 1 120); do
  port_busy=$(lsof -nP -iTCP:8788 -sTCP:LISTEN | wc -l | tr -d ' ')
  lock_held=$("$PG18/psql" "$DATABASE_URL" -Atc "select count(*) from pg_locks where locktype='advisory' and classid=171 and objid=1812073296" 2>/dev/null)
  if [ "$port_busy" = "0" ] && [ "$lock_held" = "0" ]; then
    echo "attempt $attempt: port and lock free — booting"
    unset HOLO_KEY_WEB HOLO_KEY_MCP
    export E2E_SEED_MODE=empty E2E_ORIGIN_URL=http://127.0.0.1:14112
    exec pnpm e2e:web --no-playwright --hold
  fi
  sleep 15
done
echo "gave up after 120 attempts"
exit 1
