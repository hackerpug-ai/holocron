# Release the production platform on host `holocron` (origin behind `origin-docs.holocrnlib.com`)

Runbook for releasing the current platform image to the production host. Everything below
was executed for real on 2026-09-12 (FIX-EDGE-006-2): cycle 1 ended in a fail-closed
abort + rollback caused by a then-main-branch gap ("Known blocker", resolved the same day
by FIX-EDGE-006-3); cycle 2 released the reconciled `0cad339bc` successfully end to end.
Observed outputs are inline; the rollback section is battle-tested, not theoretical.

## Topology (what you are releasing onto)

- Host: `holocron` = `holocron.tail011a51.ts.net` (SSH as `holocron@holocron`, arm64, Docker Desktop + Compose).
- Twelve-service production stack: compose project `holocron-production`
  (postgres, mastra, scheduler, zero-cache, edge, langfuse-web, langfuse-worker,
  langfuse-postgres, langfuse-clickhouse, langfuse-redis, langfuse-minio, otel-collector).
- Mastra is published on host loopback `127.0.0.1:44111` → container `4111`; private
  Tailscale Serve fronts `https://holocron.tail011a51.ts.net:44111`.
- `origin-docs.holocrnlib.com` → Cloudflare Tunnel (LaunchAgent `com.holocron.cloudflared`
  on the host) → `http://127.0.0.1:44111`, `/article/*` only.
- Image registry: `holocron-registry` container (registry:2) on host `localhost:5000`.
- Release staging convention on the host:
  `~/Projects/holocron/.tmp/releases/<full-40-hex-sha>/{src/,out/}` — `src/` is the exact
  committed tree (`git archive`), `out/` holds `release-manifest.json`, `image-lock.json`,
  `compose.yaml`, `pgbackrest.conf`.
- Secrets: `~/Projects/holocron/services/platform/config/secrets.yaml` (mode 0600; store
  root = its directory). Operator env: `~/Projects/holocron/.env` (LANGFUSE_*, FLEET_URL, …).
- Build happens ON the host (arm64); the operator machine must NOT build locally — its
  `localhost:5000` is the wrong registry.

## Pre-flight (read-only)

```sh
# from the operator machine
ssh -o BatchMode=yes holocron@holocron 'export PATH=/usr/local/bin:/opt/homebrew/bin:$PATH
  docker ps --format "{{.Names}}|{{.Status}}" | grep holocron-production | sort
  docker inspect holocron-production-mastra-1 \
    --format "image={{.Config.Image}} revision={{index .Config.Labels \"org.opencontainers.image.revision\"}}"
  curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:44111/health'
```

Observed 2026-09-12 (pre-release): 12/12 up; mastra
`localhost:5000/holocron-platform@sha256:e3db189e…` revision `b712073c…`; `/health` 200.

Verify the rollback anchor (the currently-running digest) is in the registry:

```sh
ssh -o BatchMode=yes holocron@holocron 'export PATH=/usr/local/bin:/opt/homebrew/bin:$PATH
  docker buildx imagetools inspect --format "{{.Manifest.Digest}}" \
    localhost:5000/holocron-platform@sha256:<current-digest>'
# observed: sha256:e3db189e9faf… (resolves — anchor present)
```

Record the pre-release behavior of the public origin (CF Access creds from `.env`):

```sh
set -a; source ~/Projects/holocron/.env; set +a   # operator checkout
TOKEN=<a real circulating token>
curl -sS -D - -o /dev/null -H 'Accept: application/json' \
  -H "CF-Access-Client-Id: $CF_ACCESS_CLIENT_ID" \
  -H "CF-Access-Client-Secret: $CF_ACCESS_CLIENT_SECRET" \
  "https://origin-docs.holocrnlib.com/article/$TOKEN" | grep -iE "^HTTP|^content-type"
```

Observed: `HTTP/2 200` + `content-type: text/html; charset=utf-8` (pre-PLAT-003 image).

## Stage the release (committed bytes only; build on the host)

The repo stager `scripts/stage-holocron-release.sh` does exactly this when the operator
machine has no Docker; because the operator machine may have Docker Desktop up (which would
wrongly build locally), run the same documented steps explicitly against the host-side
convention:

```sh
# from a CLEAN operator checkout whose HEAD is the SHA you release
SHA=$(git rev-parse HEAD)            # 2026-09-12: 237ddb85adf91c46a3a370cd2732fc24dc0e0aa8
git archive --format=tar "$SHA" > "/tmp/holocron-$SHA.tar"

ssh -o BatchMode=yes holocron@holocron \
  "REL=\$HOME/Projects/holocron/.tmp/releases/$SHA; rm -rf \"\$REL\"; mkdir -p \"\$REL/src\" \"\$REL/out\"; echo \$REL"
scp -o BatchMode=yes -q "/tmp/holocron-$SHA.tar" "holocron@holocron:Projects/holocron/.tmp/releases/$SHA/src.tar"

ssh -o BatchMode=yes holocron@holocron "REL=\$HOME/Projects/holocron/.tmp/releases/$SHA
  cd \"\$REL\" && tar -xf src.tar -C src && cd src
  export PATH=/usr/local/bin:/opt/homebrew/bin:/Users/holocron/.bun/bin:\$PATH
  export HOLO_OCI_REGISTRY=localhost:5000
  export HOLO_PREVIOUS_PLATFORM_IMAGE='localhost:5000/holocron-platform@sha256:<current-digest>'
  export SOURCE_REVISION=$SHA OUT_DIR=\"\$REL/out\" ASSUME_CLEAN_ARCHIVE=1
  bun -e '
    import { stageExactRelease } from \"./packages/platform/src/deploy/production-release.ts\";
    const manifest = stageExactRelease({
      sourceRevision: process.env.SOURCE_REVISION!,
      outDir: process.env.OUT_DIR!,
      registry: process.env.HOLO_OCI_REGISTRY,
      previousImage: process.env.HOLO_PREVIOUS_PLATFORM_IMAGE,
      cwd: process.cwd(),
      assumeCleanArchive: true,
    });
    process.stdout.write(JSON.stringify({ ok: true, manifest }, null, 2) + \"\n\");
  ' | tee \"\$REL/stage.log\""
```

Set `HOLO_PREVIOUS_PLATFORM_IMAGE` to the digest that is running RIGHT NOW — it is the
rollback anchor `deploy:apply` verifies and `deploy:rollback-preflight` uses.

Observed 2026-09-12: manifest emitted with
`platform = localhost:5000/holocron-platform@sha256:b4e40a86…`,
`previousPlatform = …e3db189e…`, `sourceRevision = 237ddb85a…`; image revision label
verified on the host via
`docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}'`
→ `237ddb85adf91c46a3a370cd2732fc24dc0e0aa8`.

## Apply (the real release; runs ON the host, from the staged tree)

Since the observability-lineage merge (0cad339bc, 2026-09-12), the CLI's import graph
includes `drizzle-orm` etc., so the staged tree needs its dependencies installed on the
host BEFORE the apply (the Docker image is unaffected — it installs its own deps at
build). One-time per staged release:

```sh
ssh -o BatchMode=yes holocron@holocron 'export PATH=/usr/local/bin:/opt/homebrew/bin:/Users/holocron/.bun/bin:$PATH
  cd ~/Projects/holocron/.tmp/releases/<SHA>/src
  npx -y pnpm@9.15.4 install --frozen-lockfile --ignore-scripts'
```

Observed 2026-09-12 (cycle 2): resolves from the committed `pnpm-lock.yaml`
(`drizzle-orm` 0.45.2 verified). `--ignore-scripts` is sufficient — only the CLI's module
graph must load, not native build tooling. Without this step the apply dies at
`Cannot find module 'drizzle-orm/postgres-js'`.

Then the apply:

```sh
ssh -o BatchMode=yes holocron@holocron 'export PATH=/usr/local/bin:/opt/homebrew/bin:/Users/holocron/.bun/bin:$PATH
  REL="$HOME/Projects/holocron/.tmp/releases/<SHA>"
  cd "$REL/src"
  set -a; source "$HOME/Projects/holocron/.env"; set +a     # compose interpolation needs LANGFUSE_*, FLEET_URL, …
  export HOLO_SECRETS_PATH="$HOME/Projects/holocron/services/platform/config/secrets.yaml"
  export HOLO_SECRET_STORE_ROOT="$HOME/Projects/holocron/services/platform/config"
  bun packages/platform/src/cli/holo.ts deploy:apply --authorize \
    --release "$REL/out/image-lock.json" \
    --base-url "https://holocron.tail011a51.ts.net:44111" \
    --target holocron --json'
```

Notes from the 2026-09-12 runs:

- Attempt 1 (cycle 1) without sourcing `~/Projects/holocron/.env` failed closed BEFORE
  any Docker mutation: `required variable LANGFUSE_OTLP_ENDPOINT is missing a value`.
  Sourcing `.env` is mandatory (this mirrors the sanctioned
  `scripts/deploy-inference1.sh`, which sources the operator `.env` first).
- Cycle 1's apply passed validation and ran
  `docker compose up -d --force-recreate --wait` (volume-preserving; never `down -v`),
  then failed closed because the image's strict `/health` stayed 503 — see
  "Known blocker" (resolved the same day; see the resolution note there).
- Cycle 2 (post-merge, SHA 0cad339bc, image `af9c1bf0…`) succeeded end to end:
  `"authorized": true`, 12 services, `volumeDeletions: 0`, strict `/health` 200 with
  `observability.ready=true`, `exportState=ready`, `failing_dependency=null`.

On success the command prints a deployment record (`"authorized": true`, twelve services,
`volumeDeletions: 0`) — the b712073c rollback run's record is the shape to expect.

## Verify the release (the four FIX-EDGE-006-2 checks)

```sh
# AC-3 — the running service IS the released build
ssh -o BatchMode=yes holocron@holocron 'docker inspect holocron-production-mastra-1 \
  --format "image={{.Config.Image}} revision={{index .Config.Labels \"org.opencontainers.image.revision\"}}"'
# expect: image = the lock's image, revision = the released SHA

# AC-1 — JSON honored (must be 200 application/json after the PLAT-003 release)
curl -sS -D - -H 'Accept: application/json' \
  -H "CF-Access-Client-Id: $CF_ACCESS_CLIENT_ID" \
  -H "CF-Access-Client-Secret: $CF_ACCESS_CLIENT_SECRET" \
  "https://origin-docs.holocrnlib.com/article/$TOKEN" | grep -iE "^HTTP|^content-type"

# AC-2 — incumbent HTML shape unchanged (no Accept header)
curl -sS -D - -o /dev/null \
  -H "CF-Access-Client-Id: $CF_ACCESS_CLIENT_ID" \
  -H "CF-Access-Client-Secret: $CF_ACCESS_CLIENT_SECRET" \
  "https://origin-docs.holocrnlib.com/article/$TOKEN" | grep -iE "^HTTP|^content-type"
# expect: 200 text/html, same as before the release
```

## Rollback (executed for real on 2026-09-12; ~1 minute, volumes preserved)

```sh
ssh -o BatchMode=yes holocron@holocron 'export PATH=/usr/local/bin:/opt/homebrew/bin:/Users/holocron/.bun/bin:$PATH
  OLD_REL="$HOME/Projects/holocron/.tmp/releases/<previous-SHA>"   # e.g. b712073c5609f494…
  cd "$OLD_REL/src"
  set -a; source "$HOME/Projects/holocron/.env"; set +a
  export HOLO_SECRETS_PATH="$HOME/Projects/holocron/services/platform/config/secrets.yaml"
  export HOLO_SECRET_STORE_ROOT="$HOME/Projects/holocron/services/platform/config"
  bun packages/platform/src/cli/holo.ts deploy:apply --authorize \
    --release "$OLD_REL/out/image-lock.json" \
    --base-url "https://holocron.tail011a51.ts.net:44111" \
    --target holocron --json'
```

Then re-run the pre-flight block: 12/12 `healthy`, mastra image = previous digest,
`curl http://127.0.0.1:44111/health` → 200.

Observed 2026-09-12 rollback: record `deployedAt: 2026-09-12T07:52:39.517Z`,
image `…e3db189e…`, all twelve services `healthy`, `/health` 200, both public origin
curl shapes back to the incumbent (`200 text/html`).

Keep at least the current + previous release dirs under `~/Projects/holocron/.tmp/releases/`
— they are the rollback units. The registry retains all pushed digests.

## Known blocker (why main could not be released on 2026-09-12, cycle 1) — RESOLVED same day

> **Resolution (2026-09-12, FIX-EDGE-006-3):** the observability lineage (origin/main's
> mk6 commits) was merged into the JSON-capable tree; main's compose
> (`packages/platform/deploy/compose/compose.yaml`, sha `7dfce783…`) again carries the
> mastra observability wiring. Cycle 2 released `0cad339bc` (image `af9c1bf0…`) with the
> procedure above, unchanged except for the new staged-tree `pnpm install` step, and the
> strict gate passed live (`/health` 200, `observability.ready=true`). The analysis below
> is kept for the record.

A release built from local `main` fails its own health gate, permanently:

- The generated override sets `HOLO_PRODUCTION_READINESS=1`; strict `/health`
  (`packages/platform/src/http/health.ts:459,477-483,571`) returns 503 unless
  `observability.ready`.
- `observability.ready` needs `externalState === 'ready'`
  (`packages/platform/src/observability/health.ts:45-49`), which needs
  `LANGFUSE_BASE_URL` and a reachable `OTEL_COLLECTOR_METRICS_URL`
  (`packages/platform/src/observability/config.ts:87,94-96`;
  `packages/platform/src/observability/export-health.ts:138-155`). Without them the state
  is permanently `'unknown'` — this is not warmup.
- main's `packages/platform/deploy/compose/compose.yaml` (sha `6ab42e14…`) does not set
  them on mastra. The deployed compose (b712073c, sha `7dfce783…`, lines 108-111) does.
- Git cause: the deployed lineage (merge `b712073c`, and `origin/main` = `292c8941`)
  carries 24 mk6 observability/deploy production commits (Aug 24-28, incl.
  `148838372 fix(observability): wire mastra OTLP export to collector…`) that local main
  never merged. Conversely `origin/main` lacks the JSON branch (`d82d791ce`, PLAT-003,
  Sep 1) that local main carries. Neither lineage alone releases the fix.
- Fix (outside this runbook's task): land the observability wiring on local main (merge
  `292c8941` or cherry-pick `148838372` + the compose/otel bits), then re-run Stage →
  Apply → Verify above unchanged.

Non-gating red herring: `fleet.roles.rerank.present=false` shows up in the degraded body,
but rerank is explicitly non-gating
(`packages/platform/src/inference/probe-fleet-roles.ts:68-71`).
