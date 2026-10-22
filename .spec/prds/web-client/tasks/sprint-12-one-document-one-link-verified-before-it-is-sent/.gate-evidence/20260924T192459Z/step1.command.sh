cd /Users/justinrich/Projects/holocron && ( 
cd /Users/justinrich/Projects/holocron && unset HOLO_KEY_WEB HOLO_KEY_MCP && export PG18=/opt/homebrew/opt/postgresql@18/bin S12PG=/tmp/holocron-s12-pg DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod
python3 - <<'PY'
import subprocess
parent="20356"
for port in (8788, 14112):
    out=subprocess.run(["lsof","-nP",f"-iTCP:{port}","-sTCP:LISTEN","-t"],capture_output=True,text=True).stdout.split()
    for pid in out:
        pgid=subprocess.run(["ps","-o","pgid=","-p",pid],capture_output=True,text=True).stdout.strip()
        if pgid and pgid != parent:
            subprocess.run(["kill","--",f"-{pgid}"],check=False)
PY
sleep 2
echo '--- lsof ---'
lsof -nP -iTCP:8788 -sTCP:LISTEN || true
lsof -nP -iTCP:14112 -sTCP:LISTEN || true
echo STEP1_DONE
 ) > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T192459Z/step1.raw 2>&1
EC=$?
tee -a /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T192459Z/step1.log < /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T192459Z/step1.raw
echo "@@GATE-EXIT=$EC@@" >> /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T192459Z/step1.log
printf "%s" "$EC" > /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T192459Z/step1.exit
rm -f /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/.gate-evidence/20260924T192459Z/step1.raw
