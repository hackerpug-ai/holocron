# FIX-EDGE-006-2 — cycle 1 evidence notes (BLOCKED after real release attempt + rollback)

All times below are host-local (GMT-6) unless marked Z. Production host: `holocron`
(`holocron.tail011a51.ts.net`, hostname `holocrons-MBP.lan`, arm64). Circulating token used
for probes: `mcp-fbdeabce-9b1c-4568-ad3a-3c3f1e775328` (from EDGE-006 zone-baseline).
CF Access credentials read from operator `.env` (names only: `CF_ACCESS_CLIENT_ID`,
`CF_ACCESS_CLIENT_SECRET`; values never written to any evidence file — the one
`set-cookie: CF_Authorization` JWT that appeared in the RED capture was scrubbed in place).

## Timeline

| Time (local) | Event | Evidence |
|---|---|---|
| 01:45 | RED AC-1: `Accept: application/json` → **200 `content-type: text/html; charset=utf-8`**, `<!DOCTYPE html>` body — reviewer's finding reproduced | `red/ac1-json-accept-curl.txt` |
| 01:45 | RED AC-2: no Accept → 200 text/html incumbent shape | `red/ac2-html-curl.txt` |
| 01:46 | Host BEFORE state: mastra running image `localhost:5000/holocron-platform@sha256:e3db189e…`, revision label `b712073c…`, started 2026-08-31T18:17Z; 12 services | `red/host-before-state.txt` |
| 01:48 | `git archive 237ddb85a` (167.9 MB) shipped to host `~/Projects/holocron/.tmp/releases/237ddb85a…/` (stager's documented remote branch: committed bytes only) | — |
| 01:49 | `stageExactRelease` ran ON host (bun): built + pushed image `localhost:5000/holocron-platform@sha256:b4e40a86…` (revision label 237ddb85a verified in registry + locally), wrote release-manifest/image-lock/compose/pgbackrest.conf. `previousImage` pinned to the true incumbent `e3db189e…` (rollback anchor verified via `docker buildx imagetools inspect`) | `host-artifacts/stage.stdout.json`, `host-artifacts/release-manifest.json` |
| 01:51 | `holo deploy:apply --authorize` attempt 1 failed closed BEFORE mutation: compose interpolation requires `LANGFUSE_OTLP_ENDPOINT` (host `.env` not yet sourced — sanctioned wrapper `scripts/deploy-inference1.sh` sources it) | `host-artifacts/apply-attempt1.log` |
| 01:51 | Apply attempt 2 (`.env` sourced): `docker compose up -d --force-recreate --wait` recreated services; **mastra `/health` 503 `status: degraded`** → compose `--wait` failed → `scheduler`+`edge` never started → **loopback origin :44111 answered 503** (production incident window opened) | observed live via `docker exec … bun -e fetch(/health)` |
| 01:52 | Diagnosis from the failing container: db ready, fleet ready (rerank role absent but NON-gating per `probe-fleet-roles.ts:68-71`), **`observability.ready=false`, `exportReady=false`** → `failing_dependency: observability` | transcript + code chain below |
| 01:52 | **ROLLBACK**: `deploy:apply --authorize` with the previous release lock `.tmp/releases/b712073c…/out/image-lock.json` — record `deployedAt: 2026-09-12T07:52:39.517Z` | `rollback-verification.txt` |
| 01:53–54 | Verified restored: 12/12 `healthy`, mastra back on `e3db189e`/`b712073c`, loopback `/health` **200**. Incident window ≈ 2–3 min (503 on :44111) | `rollback-verification.txt` |
| 01:58 | Post-rollback curls: JSON-Accept still 200 text/html (finding stands, release blocked); no-Accept HTML incumbent unchanged (AC-2 parity preserved) | `red/post-rollback-json-accept-curl.txt`, `green/post-rollback-html-curl.txt` |

## Root cause of the failed release (code chain, all on main 237ddb85a)

1. `packages/platform/src/deploy/production-deploy.ts` `renderDeploymentOverride` sets
   `HOLO_PRODUCTION_READINESS: "1"` on mastra (observed in generated override, line 13).
2. `packages/platform/src/http/health.ts:459` — strict mode; `health.ts:477-483` —
   `allReady` includes `observability.ready`; `health.ts:571` — strict + not-allReady → **503**.
3. `packages/platform/src/observability/health.ts:45-49` — `exportReady` requires
   `readExportHealth().externalState === 'ready'`.
4. `packages/platform/src/observability/export-health.ts:138-155` — `externalState` can only be
   `'ready'` when `langfuseReachable === true` AND collector metrics reachable.
5. `packages/platform/src/observability/config.ts:87,94-96` — those probes need
   `LANGFUSE_BASE_URL` (else `langfuseBaseUrl=null` → `probeLangfuseHealth` returns `null`,
   never `true`) and `OTEL_COLLECTOR_METRICS_URL` (default `http://127.0.0.1:18888/metrics`
   — unreachable inside the mastra container → `collectorMetricsReachable=false`).
   Result: `externalState` stays `'unknown'` → permanent 503. Not warmup.
6. `packages/platform/deploy/compose/compose.yaml` (mastra `environment:`) on main sets
   NEITHER — the wiring (`OTEL_COLLECTOR_URL`, `OTEL_COLLECTOR_METRICS_URL`,
   `LANGFUSE_BASE_URL`, `LANGFUSE_PUBLIC_KEY`, langfuse secret mount, collector ordering)
   exists in the DEPLOYED compose (sha `7dfce783…`, b712073c lines 108-111) but not in
   main's compose (sha `6ab42e14…`). Diff: `host-artifacts/compose-diff-b712073c-to-main.txt`.
7. Why: local main `237ddb85a` and the deployed lineage diverged. The deployed merge
   `b712073c` (Aug 31) contains **24 production commits NOT on local main** (the mk6
   observability/deploy fix line, Aug 24–28 — incl. `148838372 fix(observability): wire
   mastra OTLP export to collector and stop false LANGFUSE_UNREACHABLE failures`).
   origin/main (`292c8941`, Aug 28) carries that line but is itself **130 commits behind
   the JSON branch** (`d82d791ce` PLAT-003, Sep 1). Neither lineage alone releases the fix:
   - local main: has JSON branch, lacks OBS compose wiring → strict health can never pass.
   - origin/main / b712073c: has OBS wiring, lacks the JSON branch → releases fine but does
     not fix the finding.

## Non-gating red herring, documented so nobody chases it

`fleet.roles.rerank.present=false` appears in the degraded body, but rerank is explicitly
NON-gating (`packages/platform/src/inference/probe-fleet-roles.ts:68-71`; `fleet.ready=true`
was observed). The 503 was observability-only.

## Production state at hand-off

- Running: b712073c / image `e3db189e…` — identical to pre-task state, 12/12 healthy,
  `/health` 200, origin serving HTML for both Accept shapes (AC-1 remains RED).
- Staged but NOT deployed: image `b4e40a86…` (237ddb85a) sits in the host registry and
  `~/Projects/holocron/.tmp/releases/237ddb85a…/` — safe to leave; it is not referenced by
  any running container. Rollback anchor `e3db189e…` verified present.
- Rollback procedure was executed for real and is documented in
  `docs/ops/release-platform-origin-docs.md`.
