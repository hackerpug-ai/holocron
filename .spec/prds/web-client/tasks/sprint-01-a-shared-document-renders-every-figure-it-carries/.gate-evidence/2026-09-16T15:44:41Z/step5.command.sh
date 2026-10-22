cd /Users/justinrich/Projects/holocron && ( export DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod; psql "$DATABASE_URL" -c "SELECT count(*) FROM documents WHERE share_token = 'e2e-share-token-00000000-0000-4000-8000-000000000001'" ) > .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/step5.raw 2>&1
EC=$?
tee -a .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/step5.log < .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/step5.raw
echo "@@GATE-EXIT=$EC@@" >> .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/step5.log
printf "%s" "$EC" > .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/step5.exit
rm -f .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/step5.raw
