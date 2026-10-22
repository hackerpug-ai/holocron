cd /Users/justinrich/Projects/holocron && ( 
cd /Users/justinrich/Projects/holocron && export PG18=/opt/homebrew/opt/postgresql@18/bin S12PG=/tmp/holocron-s12-pg DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod
mkdir -p "$S12PG"
[ -d "$S12PG/data" ] || "$PG18/initdb" -D "$S12PG/data" -U "$USER" -A trust >/dev/null
"$PG18/pg_ctl" -D "$S12PG/data" status >/dev/null || "$PG18/pg_ctl" -D "$S12PG/data" -o "-p 55412 -k $S12PG" -l "$S12PG/pg.log" -w start >/dev/null
"$PG18/createdb" -h 127.0.0.1 -p 55412 holocron_nonprod 2>/dev/null || true
"$PG18/psql" "$DATABASE_URL" -Atc "select current_database() || ':' || current_setting('port')"
 ) > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193251Z/step2.raw 2>&1
EC=$?
tee -a /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193251Z/step2.log < /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193251Z/step2.raw
echo "@@GATE-EXIT=$EC@@" >> /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193251Z/step2.log
printf "%s" "$EC" > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193251Z/step2.exit
rm -f /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T193251Z/step2.raw
