cd /Users/justinrich/Projects/holocron && ( kill -CONT $(lsof -tiTCP:14112 -sTCP:LISTEN) ) > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/.gate-evidence/20260922T162429Z/stepS47a.raw 2>&1
EC=$?
tee -a /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/.gate-evidence/20260922T162429Z/stepS47a.log < /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/.gate-evidence/20260922T162429Z/stepS47a.raw
echo "@@GATE-EXIT=$EC@@" >> /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/.gate-evidence/20260922T162429Z/stepS47a.log
printf "%s" "$EC" > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/.gate-evidence/20260922T162429Z/stepS47a.exit
rm -f /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/.gate-evidence/20260922T162429Z/stepS47a.raw
