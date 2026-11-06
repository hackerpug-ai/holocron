#!/usr/bin/env bash
# hive-host-prepare.sh — prepare the hive's host once, over Herdr, without sudo.
#
#   HOLO_HIVE_HOST=<machine> bash scripts/hive-host-prepare.sh [--fleet-doc <path>] [--worktree <path>]
#
# The host is a parameter: every step below runs on the machine named by
# HOLO_HIVE_HOST through `hc exec` found on the PATH, with the host's argv after
# `--`. `HOLO_HIVE_HOST=local` runs the same steps here.
#
# Every step checks before it acts and prints one line — `created <thing>`,
# `updated <thing>` or `already present <thing>` — so a second run on a prepared
# host prints only `already present` lines and `prepared <host>`.
#
# No machine name, pool address, model name or port of the pool appears here: the
# pool and the roles come from the host's own fleet document, rendered by
# scripts/hive-router-config.ts.
set -euo pipefail

SELF=hive-host-prepare
RENDER_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=$(cd "$RENDER_DIR/.." && pwd)
RENDER="$RENDER_DIR/hive-router-config.ts"

UNIT_NAME=fulcrum-hive-router
LITELLM_SPEC='litellm[proxy]==1.106.6'
LITELLM_VERSION=1.106.6
CHUNK_BYTES=7000000

die() {
  echo "$SELF: $1" >&2
  exit "${2:-1}"
}

usage() {
  echo "usage: $SELF [--fleet-doc <path>] [--worktree <path>]" >&2
  exit 2
}

FLEET_DOC=''
WORKTREE=''
while [[ $# -gt 0 ]]; do
  case "$1" in
    --fleet-doc)
      [[ $# -ge 2 ]] || usage
      FLEET_DOC=$2
      shift 2
      ;;
    --worktree)
      [[ $# -ge 2 ]] || usage
      WORKTREE=$2
      shift 2
      ;;
    -h | --help) usage ;;
    *) usage ;;
  esac
done

# ── the host check, before any other command ────────────────────────────────
HOST=${HOLO_HIVE_HOST:-}
if [[ -z "$HOST" ]]; then
  echo "$SELF: host_not_set: HOLO_HIVE_HOST is not set, so no machine was contacted." >&2
  echo '{"error": "host_not_set", "setting": "HOLO_HIVE_HOST"}'
  exit 2
fi
if [[ "$HOST" != local && ! "$HOST" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]]; then
  echo "$SELF: host_invalid: HOLO_HIVE_HOST is not a machine name" >&2
  echo '{"error": "host_invalid", "setting": "HOLO_HIVE_HOST"}'
  exit 2
fi

# ── one transport ───────────────────────────────────────────────────────────
# host_sh [-i] '<sh script>' [args…] — `hc` from the PATH, host argv after `--`.
host_sh() {
  if [[ "${1:-}" == -i ]]; then
    shift
    if [[ "$HOST" == local ]]; then
      sh -c "$@"
    else
      hc exec -i --on "$HOST" --timeout 600 -- sh -c "$@"
    fi
  elif [[ "$HOST" == local ]]; then
    sh -c "$@"
  else
    hc exec --on "$HOST" --timeout 600 -- sh -c "$@"
  fi
}

# host_q: the same call, with a failure read as empty output.
host_q() {
  host_sh "$@" 2>/dev/null || true
}

host_sh 'true' >/dev/null 2>&1 || die "host_unreachable: $HOST did not answer through Herdr" 1

TMP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/hive-prepare.XXXXXX")
SHIP_DIR=''
cleanup() {
  rm -rf "$TMP_DIR"
  if [[ -n "$SHIP_DIR" ]]; then
    rm -rf "$SHIP_DIR"
  fi
  return 0
}
trap cleanup EXIT

sha_file() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
  else
    shasum -a 256 "$1" | awk '{print $1}'
  fi
}

sha_stdin() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum | awk '{print $1}'
  else
    shasum -a 256 | awk '{print $1}'
  fi
}

# ── (a) the fleet document ──────────────────────────────────────────────────
FLEET_LOCAL="$TMP_DIR/fleet.json"
if [[ -n "$FLEET_DOC" ]]; then
  [[ -f "$FLEET_DOC" ]] || die "fleet_document_missing: $FLEET_DOC is not a readable file" 1
  bun "$RENDER" --roles <"$FLEET_DOC" >/dev/null
  cp "$FLEET_DOC" "$FLEET_LOCAL"
  local_sha=$(sha_file "$FLEET_LOCAL")
  host_sha=$(host_q 'f="$HOME/.fleet/config.json"; if [ -f "$f" ]; then sha256sum "$f" | cut -d" " -f1; else echo missing; fi')
  if [[ "$host_sha" == missing ]]; then
    host_sh -i 'mkdir -p "$HOME/.fleet" && cat > "$HOME/.fleet/config.json"' <"$FLEET_LOCAL" ||
      die "fleet_document_unwritten: $HOST did not take ~/.fleet/config.json" 1
    echo "created fleet document ~/.fleet/config.json"
  elif [[ "$host_sha" != "$local_sha" ]]; then
    host_sh -i 'cat > "$HOME/.fleet/config.json"' <"$FLEET_LOCAL" ||
      die "fleet_document_unwritten: $HOST did not take ~/.fleet/config.json" 1
    echo "updated fleet document ~/.fleet/config.json"
  else
    echo "already present fleet document ~/.fleet/config.json"
  fi
else
  if ! host_sh 'test -f "$HOME/.fleet/config.json"' >/dev/null 2>&1; then
    die "fleet_document_missing: $HOST has no ~/.fleet/config.json; pass --fleet-doc <path>" 1
  fi
  host_sh 'cat "$HOME/.fleet/config.json"' >"$FLEET_LOCAL"
  bun "$RENDER" --roles <"$FLEET_LOCAL" >/dev/null
  echo "already present fleet document ~/.fleet/config.json"
fi

KEY_ENV=$(bun "$RENDER" --key-env <"$FLEET_LOCAL")
PORT=$(bun "$RENDER" --router-port <"$FLEET_LOCAL")
ROLES=$(bun "$RENDER" --roles <"$FLEET_LOCAL")

# ── (b) the hive's Postgres 18 + pgvector, loopback only ────────────────────
CONTAINER_STATE=$(host_q 'if ! docker inspect fulcrum-hive-pg >/dev/null 2>&1; then echo missing
  elif [ "$(docker inspect -f "{{.State.Running}}" fulcrum-hive-pg)" = true ]; then echo running
  else echo stopped; fi')
case "$CONTAINER_STATE" in
  missing)
    host_sh 'docker run -d --name fulcrum-hive-pg --restart unless-stopped --network host \
      -e POSTGRES_USER=fulcrum -e POSTGRES_DB=fulcrum -e POSTGRES_HOST_AUTH_METHOD=trust \
      -e PGPORT=5433 -v fulcrum-hive-pg-data:/var/lib/postgresql \
      pgvector/pgvector:0.8.7-pg18 -c listen_addresses=127.0.0.1' >/dev/null ||
      die "container_unmade: $HOST did not start fulcrum-hive-pg" 1
    echo created container fulcrum-hive-pg
    ;;
  stopped)
    host_sh 'docker start fulcrum-hive-pg' >/dev/null ||
      die "container_unstarted: $HOST did not start fulcrum-hive-pg" 1
    echo updated container fulcrum-hive-pg
    ;;
  *)
    echo already present container fulcrum-hive-pg
    ;;
esac

pg_ready=''
for _ in $(seq 60); do
  if host_sh 'docker exec fulcrum-hive-pg pg_isready -h 127.0.0.1' >/dev/null 2>&1; then
    pg_ready=1
    break
  fi
  sleep 1
done
[[ -n "$pg_ready" ]] || die "pg_not_ready: fulcrum-hive-pg on $HOST did not answer pg_isready within 60 s" 1

# ── (c) the vector extension in database fulcrum ────────────────────────────
have_vector=$(host_q 'docker exec fulcrum-hive-pg psql -U fulcrum -d fulcrum -Atc "$1"' \
  sh "select extname from pg_extension where extname = 'vector'")
if [[ "$have_vector" != vector ]]; then
  host_sh 'docker exec fulcrum-hive-pg psql -U fulcrum -d fulcrum -Atc "$1"' \
    sh 'CREATE EXTENSION IF NOT EXISTS vector' >/dev/null ||
    die "vector_uncreated: $HOST did not create the vector extension in fulcrum" 1
  echo created database vector
else
  echo already present database vector
fi

# ── (d) the hive home ───────────────────────────────────────────────────────
HIVE_ENV='DATABASE_URL=postgres://fulcrum@127.0.0.1:5433/fulcrum
FULCRUM_ARCHIVE_URL=http://127.0.0.1:9/mcp'
home_state=$(host_q 'if [ -f "$HOME/fulcrum/hive.env" ] && [ -d "$HOME/fulcrum/releases" ]; then
    if [ "$(cat "$HOME/fulcrum/hive.env")" = "$1" ]; then echo present; else echo differs; fi
  elif [ -e "$HOME/fulcrum/hive.env" ] || [ -d "$HOME/fulcrum/releases" ]; then echo differs
  else echo missing; fi' sh "$HIVE_ENV")
case "$home_state" in
  missing)
    host_sh 'mkdir -p "$HOME/fulcrum/releases" && printf "%s\n" "$1" > "$HOME/fulcrum/hive.env"' \
      sh "$HIVE_ENV" || die "hive_home_unwritten: $HOST did not take ~/fulcrum" 1
    echo created hive home "~/fulcrum"
    ;;
  differs)
    host_sh 'mkdir -p "$HOME/fulcrum/releases" && printf "%s\n" "$1" > "$HOME/fulcrum/hive.env"' \
      sh "$HIVE_ENV" || die "hive_home_unwritten: $HOST did not take ~/fulcrum" 1
    echo updated hive home "~/fulcrum"
    ;;
  *)
    echo already present hive home "~/fulcrum"
    ;;
esac

# ── (e) the router key file — generated in the host's own shell, never echoed ─
KEY_STATE=$(host_q 'p="$HOME/.config/fleet/router.env"
  mkdir -p "$HOME/.config/fleet" || exit 1
  chmod 700 "$HOME/.config/fleet"
  if [ ! -f "$p" ]; then
    k=$(python3 -c "import secrets;print(secrets.token_urlsafe(32))") || exit 1
    printf "%s=sk-%s\n" "$1" "$k" > "$p" && chmod 600 "$p" && echo created
  elif ! grep -q "^$1=" "$p"; then
    k=$(python3 -c "import secrets;print(secrets.token_urlsafe(32))") || exit 1
    printf "%s=sk-%s\n" "$1" "$k" >> "$p" && chmod 600 "$p" && echo updated
  else
    chmod 600 "$p" && echo present
  fi' sh "$KEY_ENV")
case "$KEY_STATE" in
  created) echo "created router env ~/.config/fleet/router.env" ;;
  updated) echo "updated router env ~/.config/fleet/router.env" ;;
  *) echo "already present router env ~/.config/fleet/router.env" ;;
esac

# ── (f) LiteLLM in user space, pinned ───────────────────────────────────────
# (f), (g), (h) also decide whether the router must be restarted.
#
# `prisma` rides along because the proxy's own authentication-error path imports
# it: without it a refused request answers 500 instead of 401, and the router
# would look broken rather than closed. The pinned proxy stays 1.106.6.
LITELLM_CHANGED=0
LITELLM_VERSION_FOUND=$(host_q '$HOME/.local/bin/litellm --version 2>/dev/null')
LITELLM_PRISMA=$(host_q '"$HOME/.local/share/uv/tools/litellm/bin/python" -c "import prisma" >/dev/null 2>&1 && echo ok')
if [[ "$LITELLM_VERSION_FOUND" != *"$LITELLM_VERSION"* || "$LITELLM_PRISMA" != ok ]]; then
  host_sh 'uv tool install --force "$1" --with prisma >/dev/null 2>&1' sh "$LITELLM_SPEC" ||
    die "litellm_install_failed: uv could not install $LITELLM_SPEC on $HOST" 1
  LITELLM_CHANGED=1
  if [[ -n "$LITELLM_VERSION_FOUND" ]]; then
    echo "updated litellm $LITELLM_VERSION"
  else
    echo "created litellm $LITELLM_VERSION"
  fi
else
  echo "already present litellm $LITELLM_VERSION"
fi

# ── (g) the rendered router config ──────────────────────────────────────────
ROUTER_JSON="$TMP_DIR/hive-router.json"
bun "$RENDER" <"$FLEET_LOCAL" >"$ROUTER_JSON"
CONFIG_CHANGED=0
config_sha=$(sha_file "$ROUTER_JSON")
host_config_sha=$(host_q 'f="$HOME/.config/fleet/hive-router.json"; if [ -f "$f" ]; then sha256sum "$f" | cut -d" " -f1; else echo missing; fi')
if [[ "$host_config_sha" == missing ]]; then
  host_sh -i 'mkdir -p "$HOME/.config/fleet" && cat > "$HOME/.config/fleet/hive-router.json"' \
    <"$ROUTER_JSON" || die "router_config_unwritten: $HOST did not take ~/.config/fleet/hive-router.json" 1
  CONFIG_CHANGED=1
  echo "created router config ~/.config/fleet/hive-router.json"
elif [[ "$host_config_sha" != "$config_sha" ]]; then
  host_sh -i 'cat > "$HOME/.config/fleet/hive-router.json"' <"$ROUTER_JSON" ||
    die "router_config_unwritten: $HOST did not take ~/.config/fleet/hive-router.json" 1
  CONFIG_CHANGED=1
  echo "updated router config ~/.config/fleet/hive-router.json"
else
  echo "already present router config ~/.config/fleet/hive-router.json"
fi

# ── (h) the systemd user unit ───────────────────────────────────────────────
UNIT_LOCAL="$TMP_DIR/fulcrum-hive-router.service"
cat >"$UNIT_LOCAL" <<UNIT
[Unit]
Description=Fulcrum hive model router (LiteLLM, loopback only)
After=network-online.target

[Service]
EnvironmentFile=%h/.config/fleet/router.env
ExecStart=%h/.local/bin/litellm --config %h/.config/fleet/hive-router.json --host 127.0.0.1 --port $PORT
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
UNIT

UNIT_CHANGED=0
UNIT_CREATED=0
UNIT_RESTARTED=0
host_unit_sha=$(host_q 'f="$HOME/.config/systemd/user/fulcrum-hive-router.service"; if [ -f "$f" ]; then sha256sum "$f" | cut -d" " -f1; else echo missing; fi')
unit_sha=$(sha_file "$UNIT_LOCAL")
if [[ "$host_unit_sha" == missing ]]; then
  host_sh -i 'mkdir -p "$HOME/.config/systemd/user" && cat > "$HOME/.config/systemd/user/fulcrum-hive-router.service"' \
    <"$UNIT_LOCAL" || die "router_unit_unwritten: $HOST did not take the user unit" 1
  UNIT_CHANGED=1
  UNIT_CREATED=1
  host_sh 'systemctl --user daemon-reload' >/dev/null
elif [[ "$host_unit_sha" != "$unit_sha" ]]; then
  host_sh -i 'cat > "$HOME/.config/systemd/user/fulcrum-hive-router.service"' <"$UNIT_LOCAL" ||
    die "router_unit_unwritten: $HOST did not take the user unit" 1
  UNIT_CHANGED=1
  host_sh 'systemctl --user daemon-reload' >/dev/null
fi

unit_enabled=$(host_q "systemctl --user is-enabled $UNIT_NAME 2>/dev/null || true")
if [[ "$unit_enabled" != enabled ]]; then
  host_sh "systemctl --user enable $UNIT_NAME" >/dev/null 2>&1 || true
  UNIT_CHANGED=1
fi
unit_active=$(host_q "systemctl --user is-active $UNIT_NAME 2>/dev/null || true")
if [[ "$CONFIG_CHANGED" == 1 || "$UNIT_CHANGED" == 1 || "$LITELLM_CHANGED" == 1 || "$unit_active" != active ]]; then
  host_sh "systemctl --user restart $UNIT_NAME" >/dev/null 2>&1 || true
  UNIT_RESTARTED=1
fi
if [[ "$UNIT_CREATED" == 1 ]]; then
  echo "created router unit $UNIT_NAME"
elif [[ "$CONFIG_CHANGED$UNIT_CHANGED" != 00 ]]; then
  echo "updated router unit $UNIT_NAME"
else
  echo "already present router unit $UNIT_NAME"
fi

# ── (i) the router is ready when the keyed read lists every role ────────────
list_roles() {
  printf '%s' "$1" | bun -e '
    const body = await Bun.stdin.text();
    try {
      const parsed = JSON.parse(body) as { data?: { model_name?: string }[] };
      const roles = [...new Set((parsed.data ?? []).map((row) => row.model_name ?? ""))].filter(
        (role) => role.length > 0
      );
      console.log(roles.sort().join(" "));
    } catch {
      console.log("");
    }'
}

missing="$ROLES"
for _ in $(seq 120); do
  model_info=$(host_q 'set -a; . "$HOME/.config/fleet/router.env"; set +a
    k=$(printenv "$1"); [ -n "$k" ] || exit 1
    curl -s -m 5 -H "Authorization: Bearer $k" "http://127.0.0.1:$2/model/info"' sh "$KEY_ENV" "$PORT")
  listed=$(list_roles "$model_info")
  missing=''
  for role in $ROLES; do
    [[ " $listed " == *" $role "* ]] || missing="$missing $role"
  done
  missing=${missing# }
  [[ -z "$missing" ]] && break
  sleep 1
done
[[ -z "$missing" ]] ||
  die "router_not_ready: the router on $HOST did not list $missing within 120 s" 1
if [[ "$CONFIG_CHANGED$UNIT_CHANGED$LITELLM_CHANGED$UNIT_RESTARTED" == 0000 ]]; then
  echo "already present router ready: $ROLES"
else
  echo "updated router ready: $ROLES"
fi

# ── (j) the pinned pnpm ─────────────────────────────────────────────────────
if [[ -n "$WORKTREE" ]]; then
  [[ -f "$WORKTREE/package.json" ]] || die "worktree_missing: $WORKTREE holds no package.json" 2
  shipped_manifest=$(cat "$WORKTREE/package.json")
else
  shipped_manifest=$(git -C "$REPO_ROOT" show HEAD:package.json)
fi
PNPM_VERSION=$(printf '%s' "$shipped_manifest" |
  bun -e 'const p = JSON.parse(await Bun.stdin.text()) as { packageManager?: string };
    const value = p.packageManager ?? "";
    console.log(value.startsWith("pnpm@") ? value.slice("pnpm@".length) : "");')
[[ -n "$PNPM_VERSION" ]] || die "pnpm_version_missing: the shipped package.json names no pnpm packageManager" 1

found_pnpm=$(host_q '"$HOME/.local/share/fulcrum-pnpm/node_modules/.bin/pnpm" --version 2>/dev/null')
if [[ "$found_pnpm" != "$PNPM_VERSION" ]]; then
  host_sh 'npm install --prefix "$HOME/.local/share/fulcrum-pnpm" "pnpm@$1" >/dev/null 2>&1' \
    sh "$PNPM_VERSION" ||
    die "pnpm_install_failed: npm could not install pnpm@$PNPM_VERSION on $HOST" 1
  if [[ -n "$found_pnpm" ]]; then
    echo "updated pnpm $PNPM_VERSION"
  else
    echo "created pnpm $PNPM_VERSION"
  fi
else
  echo "already present pnpm $PNPM_VERSION"
fi

# ── the tree to ship: the worktree's files, or HEAD ─────────────────────────
produce_tar() {
  if [[ -n "$WORKTREE" ]]; then
    (cd "$WORKTREE" && git ls-files -z --cached --others --exclude-standard | tar --null -T - -c)
  else
    git -C "$REPO_ROOT" archive --format=tar HEAD
  fi
}

# ship_tar '<host sh script>' [args…] — stdin is the tar; the script reads it.
# Herdr caps one call's stdin at 8 MB, so a large tree goes as chunked appends of
# the same `hc exec -i` call: every host argv still follows `--`.
ship_tar() {
  local script=$1
  shift
  if [[ "$HOST" == local ]]; then
    host_sh -i "$script" sh "$@"
    return
  fi
  SHIP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/hive-ship.XXXXXX")
  split -b "$CHUNK_BYTES" - "$SHIP_DIR/chunk."
  local chunk
  for chunk in "$SHIP_DIR"/chunk.*; do
    if ! hc exec -i --on "$HOST" --timeout 600 -- sh -c "$script" sh "$@" <"$chunk"; then
      echo "$SELF: ship_failed: $HOST did not accept a chunk of the tree" >&2
      return 1
    fi
  done
  rm -rf "$SHIP_DIR"
  SHIP_DIR=''
}

# ── (k) the pnpm store, filled for the shipped tree's lockfile ──────────────
if [[ -n "$WORKTREE" ]]; then
  LOCK_SHA=$(sha_file "$WORKTREE/pnpm-lock.yaml")
else
  LOCK_SHA=$(git -C "$REPO_ROOT" show HEAD:pnpm-lock.yaml | sha_stdin)
fi
[[ -n "$LOCK_SHA" ]] || die "lockfile_missing: the shipped tree holds no pnpm-lock.yaml" 1
marker_exists=$(host_q 'f="$HOME/.local/share/fulcrum-pnpm/warm/$1.done"; [ -f "$f" ] && echo yes || echo no' sh "$LOCK_SHA")
if [[ "$marker_exists" == yes ]]; then
  echo "already present pnpm store ${LOCK_SHA:0:12}"
else
  # The warm directory is built in the host's own shell: `hc exec` does not
  # expand `~`, and a `$HOME` written into an argument would stay literal.
  WARM_SH='w="$HOME/.local/share/fulcrum-pnpm/warm/$1"'
  host_sh "$WARM_SH"'; mkdir -p "$(dirname "$w")" && rm -rf "$w" "$w.tar" && mkdir -p "$w"' \
    sh "$LOCK_SHA" || die "store_warm_failed: $HOST did not make room for the tree" 1
  produce_tar | ship_tar "$WARM_SH"'; cat >> "$w.tar"' "$LOCK_SHA" ||
    die "store_warm_failed: $HOST did not accept the tree for the store" 1
  host_sh "$WARM_SH"'; tar -x -C "$w" -f "$w.tar" && rm -f "$w.tar"' sh "$LOCK_SHA" ||
    die "store_warm_failed: $HOST could not expand the tree for the store" 1
  host_sh "$WARM_SH"'; s=${2:-$HOME/.local/share/fulcrum-pnpm/store}; case $s in "~/"*) s="$HOME/${s#\~/}";; esac
    cd "$w" && CI=true "$HOME/.local/share/fulcrum-pnpm/node_modules/.bin/pnpm" install \
      --frozen-lockfile --filter "platform..." --store-dir "$s" --ignore-scripts >/dev/null 2>&1' \
    sh "$LOCK_SHA" "${HIVE_PNPM_STORE:-}" ||
    die "store_warm_failed: the networked install did not finish on $HOST; the store is not filled for ${LOCK_SHA:0:12}" 1
  host_sh 'rm -rf "$HOME/.local/share/fulcrum-pnpm/warm/$1"' sh "$LOCK_SHA"
  host_sh ': > "$HOME/.local/share/fulcrum-pnpm/warm/$1.done"' sh "$LOCK_SHA" ||
    die "store_warm_failed: $HOST did not write the marker for ${LOCK_SHA:0:12}" 1
  echo "created pnpm store ${LOCK_SHA:0:12}"
fi

echo "prepared $HOST"
