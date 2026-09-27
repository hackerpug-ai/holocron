# FIX-GATE-36 — step 36 portable verify refused on all four docker-backed dimensions

## Symptom (deterministic on retry)

Step 36 ran, over BatchMode ssh:

```
ssh holocron "cd <releaseTree> && /Users/holocron/.bun/bin/bun packages/platform/src/cli/holo.ts deploy:verify --portable --json" | jq -r .ok
```

It refused twice, exit 1, stdout empty:

```
deploy:verify refused: portable receipt verification failed: live_services, live_volumes, live_memory_contract, memory_drift_rejected
```

Receipt under test: sprint-13 PLAT13-002 deploy (`sourceRevision 199515f3ba43…`, deployedAt 2026-09-26T03:19:47.994Z, memory plan `{postgres:8, mastra:6, scheduler:2, zero-cache:3, edge:0.5, langfuse-web:2, langfuse-worker:2, langfuse-postgres:2, langfuse-clickhouse:4, langfuse-redis:0.5, langfuse-minio:0.5, otel-collector:0.5}`).

## Diagnosis — nothing on the host drifted; the invocation lost `docker`

Read-only inspection of the host against `.tmp/REDHAT-FIX-S29-DEPLOY/deployment-record.json` in the release tree:

- **Containers:** all 12 recorded container IDs still exist, running, labels match `com.docker.compose.service`, `Created` timestamps are the deploy moment (2026-09-26T03:19:56–03:20:05Z). The stack was never recreated after deploy. (`green/host-state-diagnostic.json`)
- **Memory:** every live `HostConfig.Memory` matches the receipt plan byte-for-byte (postgres 8589934592 = 8 GiB, mastra 6442450944 = 6 GiB, …). No drift.
- **Volumes:** all 8 named volumes present (`holocron-postgres`, `zero-cache`, `langfuse-postgres`, `clickhouse-data`, `clickhouse-logs`, `minio-data`, `redis-data`, `otel-collector-queue`).
- **Host uptime:** 45 days — no reboot.

The four failing dimensions are exactly the four that shell out to `docker` (`packages/platform/src/deploy/verify-production.ts`, `live_services` / `live_volumes` / `live_memory_contract` / `memory_drift_rejected` all call `runner('docker', …)` with `env: process.env`). Over non-interactive ssh, `PATH=/usr/bin:/bin:/usr/sbin:/sbin`; `docker` lives at `/usr/local/bin/docker` (symlink into Docker.app), so every `docker` invocation fails and all four dimensions go false — while every receipt-parsing dimension, health (HTTP), and identity (fetch) dimension passes.

The gate step already fixed this hazard class for `bun` ("The absolute bun path is deliberate: sprint 11's step 57 failed because non-interactive ssh has no bun on PATH") but not for `docker`. The deploy pipeline itself always exports the path — PLAT13-002's own `rollbackCommand` begins `ssh holocron 'cd … && export PATH=/usr/local/bin:$PATH && …'`.

## Reconciliation

None required on the host — no rollback, no redeploy, no receipt edit, no verifier change. The fix is running the verifier the way the deploy pipeline documents: add `export PATH=/usr/local/bin:$PATH &&` inside the ssh command. SPRINT.md step 36 was amended with the same one-line export, mirroring the existing bun fix in the step's own text.

## Proof

- RED (`red/`): exact gate command without the export → exit 1, refusal `portable receipt verification failed: live_services, live_volumes, live_memory_contract, memory_drift_rejected` (`verify-red.err`).
- GREEN (`green/`):
  - `verify-green.out` — same verify with the export → exit 0, `ok: true`, all 15 dimensions pass (`live_service_count=12`, `live_volume_count=8; receipt_named_volume_count=8`, "live HostConfig.Memory matches receipt.memoryLimitsGib", `memory_drift_rejected=true`, `serve_health_status=200`).
  - `step36-gate-form.out` — the step-36 pipe form with the export prints exactly `true` (exit 0).
  - `step36-deploy-json.out` — `sourceRevision 199515f3ba430d3183deac243bb3a7f2c3e3c3f3`, totals read from live (1800/66; two documents added since deploy; the live lane re-writes these by design).
  - `device-release-live.log` — `env HOLO_DEPLOY_LIVE=1 vitest run --project integration packages/platform/tests/integration/sprint-13/device-release-live.test.ts` → `1 passed` file (4 tests), exit 0.
  - `host-state-diagnostic.json` — receipt container IDs × live inspect, receipt volumes × `docker volume inspect`.
