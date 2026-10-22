cd /Users/justinrich/Projects/holocron && ( 
cd /Users/justinrich/Projects/holocron && export PG18=/opt/homebrew/opt/postgresql@18/bin DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod
sed -n '3p' ".tmp/sprint-12-one-document-one-link-verified-before-it-is-sent/e2e-evidence/UC-SHARE-01-one-document-one-link-and-nothing-else-is-shareable.json"
"$PG18/psql" "$DATABASE_URL" -Atc "select count(*) from documents where id='00000000-0000-4000-8000-b00000000013' and is_public and share_token is not null"
 ) > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T190218Z/step24.raw 2>&1
EC=$?
tee -a /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T190218Z/step24.log < /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T190218Z/step24.raw
echo "@@GATE-EXIT=$EC@@" >> /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T190218Z/step24.log
printf "%s" "$EC" > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T190218Z/step24.exit
rm -f /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T190218Z/step24.raw
