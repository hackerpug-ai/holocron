cd /Users/justinrich/Projects/holocron && ( cd /Users/justinrich/Projects/holocron && echo "== does browser parse popoverTarget? =="; node -e "
const s = require(\"fs\").readFileSync(\".tmp/g26f.html\",\"utf8\");
const m = s.match(/<button[^>]*popoverTarget[^>]*>/);
console.log(\"raw served:\", m ? m[0] : \"none\");
console.log(\"camelCase count:\", (s.match(/popoverTarget=/g)||[]).length);
console.log(\"lowercase count:\", (s.match(/popovertarget=/g)||[]).length);
" ) > .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/probe26m.raw 2>&1
EC=$?
tee -a .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/probe26m.log < .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/probe26m.raw
echo "@@GATE-EXIT=$EC@@" >> .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/probe26m.log
printf "%s" "$EC" > .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/probe26m.exit
rm -f .spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/.gate-evidence/2026-09-16T15:44:41Z/probe26m.raw
