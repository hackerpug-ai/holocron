#!/usr/bin/env bash
# FIX-EDGE-006-3 AC-2 run 2 — reconciled tree (58ef91c03)
set -u
cd "$(dirname "$0")/../../../.." || exit 1
UP() { env -u DATABASE_URL -u DEEPSEEK_API_KEY -u JINA_API_KEY -u EXA_API_KEY docker compose -p fix-edge-006-3-ac2 -f packages/platform/deploy/compose/compose.yaml -f .tmp/FIX-EDGE-006-3/ac2/strict-override.yaml --env-file .tmp/FIX-EDGE-006-3/ac2/compose.env "$@"; }
echo "[$(date -u +%H:%M:%S)] up langfuse leg + postgres + zero"
UP up -d > /dev/null 2>&1
echo "[$(date -u +%H:%M:%S)] waiting for langfuse-web healthy (emulated first boot: CH 26.4 migrations + project init)"
for i in $(seq 1 80); do
  ST=$(docker inspect fix-edge-006-3-ac2-langfuse-web-1 --format '{{.State.Health.Status}}' 2>/dev/null)
  [ "$ST" = "healthy" ] && { echo "[$(date -u +%H:%M:%S)] langfuse-web healthy after ~$((i*20))s"; break; }
  [ "$i" = "80" ] && { echo "langfuse-web never healthy"; exit 1; }
  sleep 20
done
echo "[$(date -u +%H:%M:%S)] starting full stack"
UP up -d > /dev/null 2>&1
for SVC in fix-edge-006-3-ac2-mastra-1 fix-edge-006-3-ac2-scheduler-1 fix-edge-006-3-ac2-edge-1; do docker start "$SVC" > /dev/null 2>&1; done
echo "[$(date -u +%H:%M:%S)] converging strict gate (direct)"
for i in $(seq 1 90); do
  R=$(docker exec fix-edge-006-3-ac2-mastra-1 bun -e 'const r=await fetch("http://127.0.0.1:4111/health");process.stdout.write(String(r.status))' 2>/dev/null)
  [ "$R" = "200" ] && break
  sleep 20
done
if [ "$R" != "200" ]; then echo "never 200 direct"; exit 1; fi
echo "[$(date -u +%H:%M:%S)] DIRECT 200 — capturing"
docker exec fix-edge-006-3-ac2-mastra-1 bun -e 'const r=await fetch("http://127.0.0.1:4111/health");process.stdout.write(JSON.stringify({at:new Date().toISOString(),via:"direct",code:r.status,body:await r.json()},null,1))' > .tmp/FIX-EDGE-006-3/ac2/r2-health-200-direct.json 2>/dev/null
echo "[$(date -u +%H:%M:%S)] capturing via edge"
for i in $(seq 1 12); do
  docker run --rm --network fix-edge-006-3-ac2_default docker.io/library/caddy:2 sh -c 'wget -q -O- --timeout=45 http://edge:44111/health 2>/dev/null' > /tmp/r2edge.json 2>/dev/null
  if python3 -c "import json;d=json.load(open('/tmp/r2edge.json'));exit(0 if d.get('status')=='ok' else 1)" 2>/dev/null; then
    cp /tmp/r2edge.json .tmp/FIX-EDGE-006-3/ac2/r2-health-200-via-edge.json
    echo "[$(date -u +%H:%M:%S)] EDGE 200 captured"
    break
  fi
  sleep 10
done
docker ps -a --format '{{.Names}}|{{.Status}}' | grep fix-edge | sort > .tmp/FIX-EDGE-006-3/ac2/r2-stack-state.txt
echo "[$(date -u +%H:%M:%S)] done"
