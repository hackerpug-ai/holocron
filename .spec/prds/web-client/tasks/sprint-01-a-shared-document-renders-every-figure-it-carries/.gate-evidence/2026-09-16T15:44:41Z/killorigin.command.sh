cd /Users/justinrich/Projects/holocron && ( pkill -f "PORT=14111" ; for p in $(lsof -nP -iTCP:14111 -sTCP:LISTEN -t 2>/dev/null); do kill -9 $p 2>/dev/null; done; sleep 3; echo "listeners=$(lsof -nP -iTCP:14111 -sTCP:LISTEN 2>/dev/null | wc -l | tr -d " ")" ) > .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/killorigin.raw 2>&1
EC=$?
tee -a .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/killorigin.log < .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/killorigin.raw
echo "@@GATE-EXIT=$EC@@" >> .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/killorigin.log
printf "%s" "$EC" > .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/killorigin.exit
rm -f .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/killorigin.raw
