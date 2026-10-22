cd /Users/justinrich/Projects/holocron && ( rm -f /tmp/s12-op.cookie /tmp/s12-signin.body
signin=$(curl -sS -c /tmp/s12-op.cookie -o /tmp/s12-signin.body -w '%{http_code}' -X POST http://127.0.0.1:8788/api/auth/sign-in/email -H 'Content-Type: application/json' -d '{"email":"operator@holocron.local","password":"holocron-e2e-operator"}')
echo "signin_http=$signin"
echo "cookie_bytes=$(wc -c < /tmp/s12-op.cookie)"
echo '--- signed share body ---'
curl -sS -b /tmp/s12-op.cookie -w '\nhttp=%{http_code}\n' -X POST http://127.0.0.1:8788/api/trpc/documents.share -H 'Content-Type: application/json' -d '{"json":{"id":"00000000-0000-4000-8000-ffffffffffff"}}' ) > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8b.raw 2>&1
EC=$?
tee -a /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8b.log < /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8b.raw
echo "@@GATE-EXIT=$EC@@" >> /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8b.log
printf "%s" "$EC" > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8b.exit
rm -f /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T164612Z/step8b.raw
