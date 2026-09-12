#!/usr/bin/env bash
# FIX-EDGE-006-3 AC-2: generate the local strict-gate compose environment.
#
# Reproduces the production gate locally: the SAME merged compose file the
# release uses, with a deploy-override-shaped strict block
# (HOLO_PRODUCTION_READINESS=1 + deployment identity + boot-cycle break).
# All values are locally generated; the langfuse keys are random and are the
# SAME values langfuse-web auto-inits its project with, so the authenticated
# v2 health probe in export-health.ts succeeds against the real container.
#
# Usage: gen-env.sh <IMAGE_REF> <SOURCE_REVISION_40HEX> <COMPOSE_SHA256_64HEX> <IMAGE_DIGEST sha256:...>
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"

rand_hex() { openssl rand -hex "$1"; }

PG_PW="$(rand_hex 16)"
LANGFUSE_PG_PW="$(rand_hex 16)"
LANGFUSE_PK="pk-lf-$(rand_hex 16)"
LANGFUSE_SK="sk-lf-$(rand_hex 16)"
AUTH_HEADER="Basic $(printf '%s:%s' "$LANGFUSE_PK" "$LANGFUSE_SK" | base64)"
NOW_ISO="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

IMAGE_REF="${1:?image ref}"
REVISION="${2:?40-hex source revision}"
COMPOSE_SHA="${3:?64-hex compose sha256}"
IMAGE_DIGEST="${4:?sha256:<64hex> image digest}"

mkdir -p "$DIR/data/holocron-blobs" "$DIR/data/holocron-assimilate"

cat > "$DIR/compose.env" <<EOF
# Generated $(date -u +%Y-%m-%dT%H:%M:%SZ) by gen-env.sh — local strict-gate bring-up. Never committed secrets are all throwaway-local.
HOLO_PLATFORM_IMAGE=${IMAGE_REF}
POSTGRES_DB=holocron
POSTGRES_USER=holocron
POSTGRES_PASSWORD=${PG_PW}
DATABASE_URL=postgres://holocron:${PG_PW}@postgres:5432/holocron
MASTRA_API_KEY=$(rand_hex 16)
FLEET_KEY=$(rand_hex 16)
FLEET_URL=http://host.docker.internal:4545
ZERO_ADMIN_PASSWORD=$(rand_hex 16)
LANGFUSE_DATABASE_URL=postgres://langfuse:${LANGFUSE_PG_PW}@langfuse-postgres:5432/langfuse
LANGFUSE_NEXTAUTH_URL=http://127.0.0.1:44111
LANGFUSE_NEXTAUTH_SECRET=$(rand_hex 16)
LANGFUSE_SALT=$(rand_hex 16)
LANGFUSE_ENCRYPTION_KEY=$(rand_hex 32)
LANGFUSE_CLICKHOUSE_MIGRATION_URL=clickhouse://langfuse-clickhouse:9000
LANGFUSE_CLICKHOUSE_URL=http://langfuse-clickhouse:8123
LANGFUSE_CLICKHOUSE_DB=default
LANGFUSE_CLICKHOUSE_USER=clickhouse
LANGFUSE_CLICKHOUSE_PASSWORD=$(rand_hex 12)
LANGFUSE_S3_BUCKET=langfuse
LANGFUSE_S3_ACCESS_KEY_ID=$(rand_hex 12)
LANGFUSE_S3_SECRET_ACCESS_KEY=$(rand_hex 16)
LANGFUSE_S3_ENDPOINT=http://langfuse-minio:9000
LANGFUSE_REDIS_AUTH=$(rand_hex 12)
LANGFUSE_POSTGRES_USER=langfuse
LANGFUSE_POSTGRES_DB=langfuse
LANGFUSE_POSTGRES_PASSWORD=${LANGFUSE_PG_PW}
LANGFUSE_INIT_ORG_ID=holocron-local
LANGFUSE_INIT_ORG_NAME=Holocron Local
LANGFUSE_INIT_PROJECT_ID=holocron
LANGFUSE_INIT_PROJECT_NAME=Holocron
LANGFUSE_INIT_PROJECT_PUBLIC_KEY=${LANGFUSE_PK}
LANGFUSE_INIT_PROJECT_SECRET_KEY=${LANGFUSE_SK}
LANGFUSE_INIT_USER_EMAIL=ops@local.invalid
LANGFUSE_INIT_USER_NAME=ops
LANGFUSE_INIT_USER_PASSWORD=$(rand_hex 12)
LANGFUSE_PUBLIC_KEY=${LANGFUSE_PK}
LANGFUSE_SECRET_KEY=${LANGFUSE_SK}
LANGFUSE_OTLP_ENDPOINT=http://langfuse-web:3000/api/public/otel
LANGFUSE_AUTH_HEADER=${AUTH_HEADER}
DEEPSEEK_API_KEY=
JINA_API_KEY=
EXA_API_KEY=
HOLO_BLOB_HOST_PATH=${DIR}/data/holocron-blobs
HOLO_ASSIMILATE_SCRATCH=${DIR}/data/holocron-assimilate
# Namespace every durable volume away from any pre-existing local defaults.
HOLO_POSTGRES_VOLUME=fix-edge-006-3-postgres
HOLO_ZERO_CACHE_VOLUME=fix-edge-006-3-zero-cache
HOLO_LANGFUSE_POSTGRES_VOLUME=fix-edge-006-3-langfuse-postgres
HOLO_CLICKHOUSE_DATA_VOLUME=fix-edge-006-3-clickhouse-data
HOLO_CLICKHOUSE_LOGS_VOLUME=fix-edge-006-3-clickhouse-logs
HOLO_MINIO_VOLUME=fix-edge-006-3-minio
HOLO_REDIS_VOLUME=fix-edge-006-3-redis
HOLO_OTEL_QUEUE_VOLUME=fix-edge-006-3-otel-queue
EOF

cat > "$DIR/strict-override.yaml" <<EOF
# FIX-EDGE-006-3 AC-2 local strict override — same shape as
# renderDeploymentOverride() in packages/platform/src/deploy/production-deploy.ts:
# strict identity env on mastra + the zero-cache boot-cycle break
# (depends_on !override to postgres-only). Real local values.
services:
  mastra:
    environment:
      HOLO_PRODUCTION_READINESS: "1"
      HOLO_DEPLOYMENT_REQUIRED: "1"
      HOLO_DANGEROUS_ALLOW_PROD_DB: "1"
      HOLO_DEPLOY_HOST: holocron-local
      HOLO_DEPLOY_RUNTIME: container
      HOLO_IMAGE_DIGEST: "${IMAGE_DIGEST}"
      HOLO_SOURCE_REVISION: "${REVISION}"
      HOLO_COMPOSE_GENERATION: fix-edge-006-3-ac2
      HOLO_COMPOSE_SHA256: "${COMPOSE_SHA}"
      HOLO_DEPLOYED_AT: "${NOW_ISO}"
      ZERO_CACHE_URL: http://zero-cache:4848
    extra_hosts:
      - "host.docker.internal:host-gateway"
  zero-cache:
    depends_on: !override
      postgres:
        condition: service_healthy
        restart: true
  # LOCAL-ONLY DEVIATION (documented in AC-2 evidence): the merged compose pins
  # clickhouse@sha256:8a790dd3... which Docker Hub has purged ("no such
  # manifest"); the production host runs it from local cache. Substituted with
  # the current 25.3-alpine amd64 child digest (this daemon is x86_64) so the
  # local strict-gate run can bring up a real ClickHouse. Nothing about the
  # health gate depends on the CH point version.
  langfuse-clickhouse:
    image: docker.io/clickhouse/clickhouse-server@sha256:c5fab8a44d3ecd1474f47a22a68bf0bae3f4c7c04bee3819282763b9e2564afb
EOF

echo "wrote $DIR/compose.env and $DIR/strict-override.yaml (throwaway-local secrets, real topology)"
