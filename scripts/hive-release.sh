#!/usr/bin/env bash
# hive-release.sh — ship the candidate tree to the hive's host, over Herdr.
#
#   HOLO_HIVE_HOST=<machine> [HOLO_HIVE_HOME=~/fulcrum] bash scripts/hive-release.sh [--id <id>] [--worktree <path>]
#
# The host is a parameter: every host-side command runs on the machine named by
# HOLO_HIVE_HOST through `hc exec` found on the PATH, with the host's argv after
# `--`, and nothing here fetches from the network on the host. The release's own
# half installs from the store that scripts/hive-host-prepare.sh filled.
#
# It ships files and repoints `<home>/current` in one rename. It starts, stops
# and migrates nothing.
set -euo pipefail

SELF=hive-release
SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=$(cd "$SCRIPT_DIR/.." && pwd)
CHUNK_BYTES=7000000

die() {
  echo "$SELF: $1" >&2
  exit "${2:-1}"
}

usage() {
  echo "usage: $SELF [--id <id>] [--worktree <path>]" >&2
  exit 2
}

ID_ARG=''
WORKTREE=''
while [[ $# -gt 0 ]]; do
  case "$1" in
    --id)
      [[ $# -ge 2 ]] || usage
      ID_ARG=$2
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

# ── the hive home and the release id ────────────────────────────────────────
HIVE_HOME=${HOLO_HIVE_HOME:-'~/fulcrum'}
if [[ ! "$HIVE_HOME" =~ ^(~/|/)[A-Za-z0-9._/-]+$ ]]; then
  echo "$SELF: home_invalid: HOLO_HIVE_HOME is not a path under the home or the root" >&2
  echo '{"error": "home_invalid", "setting": "HOLO_HIVE_HOME"}'
  exit 2
fi

if [[ -n "$WORKTREE" ]]; then
  [[ -d "$WORKTREE" ]] || die "worktree_missing: $WORKTREE is not a directory" 2
  ID=${ID_ARG:-"$(git -C "$WORKTREE" rev-parse --short HEAD)-wt"}
else
  ID=${ID_ARG:-"$(git -C "$REPO_ROOT" rev-parse --short HEAD)"}
fi
if [[ ! "$ID" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]]; then
  die "id_invalid: --id is not a release id" 2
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

host_sh 'true' >/dev/null 2>&1 || die "host_unreachable: $HOST did not answer through Herdr" 1

TMP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/hive-release.XXXXXX")
SHIP_DIR=''
cleanup() {
  rm -rf "$TMP_DIR"
  if [[ -n "$SHIP_DIR" ]]; then
    rm -rf "$SHIP_DIR"
  fi
  return 0
}
trap cleanup EXIT

# `hc` does not expand `~` in arguments: every host path starting `~/` is
# expanded inside the host's shell. $1 is the hive home, $2 the release id.
HOME_SH='case $1 in "~/"*) h="$HOME/${1#\~/}";; *) h=$1;; esac'

# ── claim the id: refuse only what the host is serving, replace anything else ─
# `current` is the release the host serves — the operator's own definition of
# "in use", and the only pointer this script already owns, so the guard never
# learns the unit name. Any other existing directory is the previous tree of the
# same id: it leaves in one rename, so the id is never absent and never
# half-written, and every failure below puts it back.
discard_release() {
  host_sh "$HOME_SH"'; d="$h/releases/$2"
    rm -rf "$d" "$h/releases/$2.tar"
    if [ -e "$d.replaced" ]; then mv "$d.replaced" "$d"; fi' sh "$HIVE_HOME" "$ID" || true
}

set +e
created=$(host_sh "$HOME_SH"'; d="$h/releases/$2"
  if [ -e "$d" ]; then
    cur=$(readlink "$h/current" 2>/dev/null || true)
    case "$cur" in
      "releases/$2" | "$h/releases/$2")
        exit 9
        ;;
      *)
        rm -rf "$d.replaced"
        mv "$d" "$d.replaced" || exit 1
        mkdir -p "$d" || { mv "$d.replaced" "$d"; exit 1; }
        printf "%s\n" "$d"
        ;;
    esac
  else
    rm -rf "$d.replaced"
    mkdir -p "$d" && printf "%s\n" "$d"
  fi' sh "$HIVE_HOME" "$ID" 2>&1)
rc=$?
set -e
if [[ $rc == 9 ]]; then
  echo "$SELF: release $ID already exists" >&2
  exit 1
fi
[[ $rc == 0 ]] || die "release_prepare_failed: $HOST did not make room for $ID: $created" 1

# ── ship the tree ───────────────────────────────────────────────────────────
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

host_sh "$HOME_SH"'; rm -f "$h/releases/$2.tar"' sh "$HIVE_HOME" "$ID" || {
  discard_release
  die "release_prepare_failed: $HOST did not clear the incoming tree for $ID" 1
}
if ! produce_tar | ship_tar "$HOME_SH"'; cat >> "$h/releases/$2.tar"' "$HIVE_HOME" "$ID"; then
  discard_release
  die "ship_failed: $HOST did not accept the tree of $ID" 1
fi
host_sh "$HOME_SH"'; tar -x -C "$h/releases/$2" -f "$h/releases/$2.tar" && rm -f "$h/releases/$2.tar"' \
  sh "$HIVE_HOME" "$ID" || {
  discard_release
  die "release_extract_failed: $HOST could not expand the tree of $ID" 1
}

# ── install from the host's store only, then repoint `current` ──────────────
# Exit 8 is an incomplete store: the release dir goes, `current` stays.
INSTALL='cd "$h/releases/$2" || exit 1
  s=${3:-$HOME/.local/share/fulcrum-pnpm/store}; case $s in "~/"*) s="$HOME/${s#\~/}";; esac
  log="$h/releases/$2.install.log"
  if ! CI=true "$HOME/.local/share/fulcrum-pnpm/node_modules/.bin/pnpm" install --frozen-lockfile --offline --filter "platform..." --store-dir "$s" --ignore-scripts >"$log" 2>&1; then
    grep -m1 -E "ERR_PNPM_NO_OFFLINE[A-Z_]*.*" "$log" >&2 || tail -40 "$log" >&2
    rm -rf "$h/releases/$2" "$log"; exit 8
  fi
  ln -sfn "releases/$2" "$h/current.next" &&
    bun -e "require(\"fs\").renameSync(process.argv.at(-2), process.argv.at(-1))" "$h/current.next" "$h/current"'

ERR="$TMP_DIR/install.err"
set +e
host_sh "$HOME_SH; $INSTALL" sh "$HIVE_HOME" "$ID" "${HIVE_PNPM_STORE:-}" 2>"$ERR"
rc=$?
set -e

pkg_from() {
  sed -n -e 's#.*/-/\([^ ]*\)\.tgz.*#\1#p' -e 's#.*Failed to resolve \([^ ]*\) .*#\1#p' "$1" | head -1
}

if [[ $rc == 8 ]]; then
  package=$(pkg_from "$ERR")
  [[ -n "$package" ]] || package=$(sed -n 's/^ERR_PNPM_NO_OFFLINE[A-Z_]*: *//p' "$ERR" | head -1)
  discard_release
  echo "$SELF: release_store_incomplete: ${package:-a package} is not in the host's pnpm store; re-run scripts/hive-host-prepare.sh" >&2
  exit 1
fi
if [[ $rc != 0 ]]; then
  discard_release
  die "release_install_failed: the install of $ID on $HOST did not finish: $(tail -3 "$ERR")" 1
fi

# The release landed: the tree it displaced is no longer needed.
host_sh "$HOME_SH"'; rm -rf "$h/releases/$2.replaced"' sh "$HIVE_HOME" "$ID" ||
  die "release_cleanup_failed: $HOST kept $ID.replaced beside the release it landed" 1

echo "released $ID to $HOST"
