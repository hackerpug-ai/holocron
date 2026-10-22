cd /Users/justinrich/Projects/holocron && ( curl -si http://127.0.0.1:8788/d/share-e2e-figures | grep -i '^cloudflare-cdn-cache-control:' ) > .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/step22.raw 2>&1
EC=$?
tee -a .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/step22.log < .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/step22.raw
echo "@@GATE-EXIT=$EC@@" >> .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/step22.log
printf "%s" "$EC" > .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/step22.exit
rm -f .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/step22.raw
