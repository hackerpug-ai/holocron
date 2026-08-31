cd /Users/justinrich/Projects/holocron && ( echo PROBE-OK && bin/holo 2>&1 | head -3 && echo PROBE-DONE ) > .spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/.gate-evidence/2026-08-31T15:41:35Z/probe1.raw 2>&1
EC=$?
tee -a .spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/.gate-evidence/2026-08-31T15:41:35Z/probe1.log < .spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/.gate-evidence/2026-08-31T15:41:35Z/probe1.raw
echo "@@GATE-EXIT=$EC@@" >> .spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/.gate-evidence/2026-08-31T15:41:35Z/probe1.log
printf "%s" "$EC" > .spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/.gate-evidence/2026-08-31T15:41:35Z/probe1.exit
rm -f .spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/.gate-evidence/2026-08-31T15:41:35Z/probe1.raw
