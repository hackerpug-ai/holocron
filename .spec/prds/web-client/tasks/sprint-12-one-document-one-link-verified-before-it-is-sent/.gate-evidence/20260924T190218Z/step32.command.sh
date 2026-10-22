cd /Users/justinrich/Projects/holocron && ( 
T="mcp-$(uuidgen | tr 'A-Z' 'a-z')"; prev=0; for t in 0 3 15 65 90; do sleep $((t-prev)); prev=$t; printf 't+%s ' "$t"; curl -sSI "https://docs.holocrnlib.com/d/$T" | grep -Ei '^(cf-cache-status|age|cache-control|cloudflare-cdn-cache-control):' | tr -d '\r' | tr '\n' ' '; echo; done
 ) > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T190218Z/step32.raw 2>&1
EC=$?
tee -a /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T190218Z/step32.log < /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T190218Z/step32.raw
echo "@@GATE-EXIT=$EC@@" >> /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T190218Z/step32.log
printf "%s" "$EC" > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T190218Z/step32.exit
rm -f /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T190218Z/step32.raw
