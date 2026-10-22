cd /Users/justinrich/Projects/holocron && ( cd packages/web && npx vinext check ) > .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/step10.raw 2>&1
EC=$?
tee -a .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/step10.log < .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/step10.raw
echo "@@GATE-EXIT=$EC@@" >> .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/step10.log
printf "%s" "$EC" > .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/step10.exit
rm -f .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/step10.raw
