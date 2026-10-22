cd /Users/justinrich/Projects/holocron && ( 
cd /Users/justinrich/Projects/holocron && export PG18=/opt/homebrew/opt/postgresql@18/bin DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod
"$PG18/psql" "$DATABASE_URL" -Atc "select d.id, d.title, d.is_public, coalesce(d.share_token,'NULL'), (select count(*) from regexp_matches(d.content, '!\[', 'g')) from documents d where d.id in ('00000000-0000-4000-8000-b00000000007','00000000-0000-4000-8000-b00000000013') order by d.id"
"$PG18/psql" "$DATABASE_URL" -Atc "select share_token from documents where id='00000000-0000-4000-8000-b0000000000c'"
 ) > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T190218Z/step6.raw 2>&1
EC=$?
tee -a /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T190218Z/step6.log < /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T190218Z/step6.raw
echo "@@GATE-EXIT=$EC@@" >> /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T190218Z/step6.log
printf "%s" "$EC" > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T190218Z/step6.exit
rm -f /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T190218Z/step6.raw
