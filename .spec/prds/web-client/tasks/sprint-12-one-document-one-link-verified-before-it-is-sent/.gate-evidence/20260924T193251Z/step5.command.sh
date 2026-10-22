cd /Users/justinrich/Projects/holocron && ( 
cd /Users/justinrich/Projects/holocron && export PG18=/opt/homebrew/opt/postgresql@18/bin DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod
"$PG18/psql" "$DATABASE_URL" -Atc "select indexdef from pg_indexes where tablename='documents' and indexname='documents_share_token_live_unique'"
"$PG18/psql" "$DATABASE_URL" -c "begin; update documents set share_token='collision-probe' where id='00000000-0000-4000-8000-b00000000007'; update documents set share_token='collision-probe' where id='00000000-0000-4000-8000-b00000000013'; rollback;"
"$PG18/psql" "$DATABASE_URL" -Atc "select count(*) from documents where share_token='collision-probe'"
 ) > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193251Z/step5.raw 2>&1
EC=$?
tee -a /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193251Z/step5.log < /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193251Z/step5.raw
echo "@@GATE-EXIT=$EC@@" >> /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193251Z/step5.log
printf "%s" "$EC" > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193251Z/step5.exit
rm -f /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193251Z/step5.raw
