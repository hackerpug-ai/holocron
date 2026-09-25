cd /Users/justinrich/Projects/holocron && ( 
cd /Users/justinrich/Projects/holocron && export PG18=/opt/homebrew/opt/postgresql@18/bin DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod
DATABASE_URL="$DATABASE_URL" bun packages/platform/src/cli/holo.ts seed:e2e --reset --json | tail -1
"$PG18/psql" "$DATABASE_URL" -Atc "select id, share_token from documents where id in ('00000000-0000-4000-8000-b00000000007','00000000-0000-4000-8000-b0000000000c','00000000-0000-4000-8000-b00000000013') order by id"
 ) > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193457Z/step26.raw 2>&1
EC=$?
tee -a /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193457Z/step26.log < /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193457Z/step26.raw
echo "@@GATE-EXIT=$EC@@" >> /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193457Z/step26.log
printf "%s" "$EC" > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193457Z/step26.exit
rm -f /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193457Z/step26.raw
