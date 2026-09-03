cd /Users/justinrich/Projects/holocron && ( pnpm --filter @holocron/web verify:public-tree ) > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-03T19:07:41Z/step25.raw 2>&1
EC=$?
tee -a /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-03T19:07:41Z/step25.log < /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-03T19:07:41Z/step25.raw
echo "@@GATE-EXIT=$EC@@" >> /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-03T19:07:41Z/step25.log
printf "%s" "$EC" > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-03T19:07:41Z/step25.exit
rm -f /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-03T19:07:41Z/step25.raw
