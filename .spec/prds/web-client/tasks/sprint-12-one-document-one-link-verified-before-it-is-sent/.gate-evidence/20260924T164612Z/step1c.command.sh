cd /Users/justinrich/Projects/holocron && ( set -u
refuse() { echo "REFUSE pgid=$1 reason=$2"; }
kill_listener() {
  local pid="$1" why="$2"
  if ! ps -p "$pid" >/dev/null 2>&1; then echo "already-dead pid=$pid why=$why"; return 0; fi
  local pgid
  pgid=$(ps -o pgid= -p "$pid" | tr -d ' ')
  echo "pid=$pid pgid=$pgid why=$why"
  if [ "$pgid" = "20356" ]; then refuse "$pgid" "protected grok pgid"; return 0; fi
  # do not kill postgres or port 4111 even if asked
  if [ "$pid" = "66751" ] || [ "$pid" = "14671" ]; then refuse "$pgid" "protected pid $pid"; return 0; fi
  kill -- -"$pgid"
  echo "killed pgid=$pgid from pid=$pid"
}
echo '--- before ---'
lsof -nP -iTCP:8788 -sTCP:LISTEN || true
lsof -nP -iTCP:14112 -sTCP:LISTEN || true
lsof -nP -iTCP:50868 -sTCP:LISTEN || true
kill_listener 34338 '8788 workerd'
kill_listener 30549 '14112 bun device'
kill_listener 37964 '50868 workerd leftover wrangler'
# earlier hold parent (pgid must not be 20356)
kill_listener 26784 'earlier e2e-web --hold parent'
# origin wire child of that hold, if still alive
if ps -p 32967 >/dev/null 2>&1; then kill_listener 32967 'origin-wire-capture from earlier hold'; fi
sleep 1
echo '--- after 8788 ---'
lsof -nP -iTCP:8788 -sTCP:LISTEN || true
echo '--- after 14112 ---'
lsof -nP -iTCP:14112 -sTCP:LISTEN || true
echo '--- after 50868 ---'
lsof -nP -iTCP:50868 -sTCP:LISTEN || true
echo '--- postgres 55412 still ---'
lsof -nP -iTCP:55412 -sTCP:LISTEN || true
echo '--- 4111 still ---'
lsof -nP -iTCP:4111 -sTCP:LISTEN || true
echo '--- grok 20356 still ---'
ps -p 20356 -o pid,pgid,command || true ) > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step1c.raw 2>&1
EC=$?
tee -a /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step1c.log < /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step1c.raw
echo "@@GATE-EXIT=$EC@@" >> /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step1c.log
printf "%s" "$EC" > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step1c.exit
rm -f /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step1c.raw
