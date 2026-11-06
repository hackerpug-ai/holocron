#!/usr/bin/env bash
# hive-survivor-copy.sh — build the hive's own device-shaped source, and copy its
# survivor tables into a hive database once, with a watermark.
#
#   HOLO_HIVE_HOST=<machine> [HOLO_HIVE_HOME=~/fulcrum] \
#     bash scripts/hive-survivor-copy.sh source --db <name> [--documents <n>]
#
#   HOLO_HIVE_HOST=<machine> [HOLO_HIVE_HOME=~/fulcrum] \
#     bash scripts/hive-survivor-copy.sh copy --source-db <name> --target-db <name>
#
# `source` builds the hive's own source database inside the host's `fulcrum-hive-pg`:
# it creates the database when the container does not list it, applies the DEVICE
# migration set (the default directory — no `HOLO_MIGRATIONS_DIR`), and runs
# `packages/platform/src/hive/survivor-source.ts` on the host with the shipped tree's
# own `bun`, which writes the committed corpus through `writeDocumentCorpus` and
# embeds every passage through the host router's `embed` role. Nothing here reads
# another machine's database, and no passage or vector is written with SQL.
#
# `copy` refuses a second copy before it writes anything, applies the SURVIVOR
# migration set to the target, then moves exactly `HIVE_SURVIVOR_TABLES` minus the
# five `hive_*` tables and `inference_telemetry` in one `pg_dump` snapshot piped into
# one `psql --single-transaction`, with the one `hive_survivor_copy` row inserted in
# that same transaction.
#
# The host is a parameter: every host-side command runs on the machine named by
# HOLO_HIVE_HOST through `hc exec` found on the PATH, or here when the value is
# `local`. There is no default machine, and no machine is named in this file.
#
# The router key is never read here at all: the loader reads it through HIVE-010's
# `readHiveRouter()`. Output names databases only — no URL and no password is printed.
set -euo pipefail

SELF=hive-survivor-copy
SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=$(cd "$SCRIPT_DIR/.." && pwd)

# The host's Postgres 18 + pgvector container, prepared once by HIVE-002.
CONTAINER=fulcrum-hive-pg
PG_USER=fulcrum
# Herdr's own ceiling for one call. `source` resumes, so reaching it costs a second
# run, never a wrong result.
HOST_TIMEOUT_S=600

# The survivor tables that are never copied: the hive's own bookkeeping starts with
# its first run, and `inference_telemetry` starts with its first model call.
NEVER_COPIED='hive_runs hive_artifacts hive_delivery_outbox hive_survivor_copy hive_boots inference_telemetry'

die() {
  echo "$SELF: $1" >&2
  exit "${2:-1}"
}

usage() {
  echo "usage: $SELF source --db <name> [--documents <n>]" >&2
  echo "       $SELF copy --source-db <name> --target-db <name>" >&2
  exit 2
}

VERB=${1:-}
case "$VERB" in
  source | copy) shift ;;
  -h | --help) usage ;;
  *) usage ;;
esac

DB=''
SOURCE_DB=''
TARGET_DB=''
DOCUMENTS=''
while [[ $# -gt 0 ]]; do
  case "$1" in
    --db)
      [[ $# -ge 2 ]] || usage
      DB=$2
      shift 2
      ;;
    --source-db)
      [[ $# -ge 2 ]] || usage
      SOURCE_DB=$2
      shift 2
      ;;
    --target-db)
      [[ $# -ge 2 ]] || usage
      TARGET_DB=$2
      shift 2
      ;;
    --documents)
      [[ $# -ge 2 ]] || usage
      DOCUMENTS=$2
      shift 2
      ;;
    *) usage ;;
  esac
done

# ── the host check, before any other command ────────────────────────────────
# No default and no fallback: without this setting the command acts on no machine.
HOST=${HOLO_HIVE_HOST:-}
if [[ -z "$HOST" ]]; then
  echo "$SELF: host_not_set: set HOLO_HIVE_HOST" >&2
  exit 2
fi

# ── the hive home and the names this verb acts on ───────────────────────────
HIVE_HOME=${HOLO_HIVE_HOME:-'~/fulcrum'}
if [[ ! "$HIVE_HOME" =~ ^(~/|/)[A-Za-z0-9._/-]+$ ]]; then
  die 'home_invalid: HOLO_HIVE_HOME is not a path under the home or the root' 2
fi

name_ok() {
  [[ "$1" =~ ^[a-z][a-z0-9_]{0,60}$ ]]
}

if [[ "$VERB" == source ]]; then
  [[ -n "$DB" ]] || usage
  name_ok "$DB" || die "database_invalid: \"$DB\" is not a database name" 2
  if [[ -n "$DOCUMENTS" && ! "$DOCUMENTS" =~ ^[1-9][0-9]*$ ]]; then
    die 'documents_invalid: --documents needs a positive whole number' 2
  fi
else
  [[ -n "$SOURCE_DB" && -n "$TARGET_DB" ]] || usage
  name_ok "$SOURCE_DB" || die "database_invalid: \"$SOURCE_DB\" is not a database name" 2
  name_ok "$TARGET_DB" || die "database_invalid: \"$TARGET_DB\" is not a database name" 2
  [[ "$SOURCE_DB" != "$TARGET_DB" ]] ||
    die 'database_invalid: the source and the target are the same database' 2
fi

# ── one transport ───────────────────────────────────────────────────────────
# host '<sh script>' [args…] — `hc` from the PATH, the host's argv after `--`.
# Every script below is passed as an argument and reads no stdin, so no `-i`.
host() {
  if [[ "$HOST" == local ]]; then
    sh -c "$@"
  else
    hc exec --on "$HOST" --timeout "$HOST_TIMEOUT_S" -- sh -c "$@"
  fi
}

if [[ "$VERB" == source ]]; then
  # ── (a) the database, created in the container when it is not there ───────
  # $1 the database, $2 the container, $3 the user.
  CREATE=$(cat <<'EOS'
set -e
if docker exec "$2" psql -U "$3" -lqt | cut -d'|' -f1 | tr -d ' ' | grep -qx "$1"; then
  echo "already present database $1"
else
  docker exec "$2" createdb -U "$3" "$1"
  echo "created database $1"
fi
EOS
)
  created=$(host "$CREATE" sh "$DB" "$CONTAINER" "$PG_USER") ||
    die "source_database_failed: $HOST did not bring $DB up in $CONTAINER"
  echo "$created"

  # ── (b) the DEVICE migration set on the source ────────────────────────────
  # $1 the hive home, $2 the database. Never `HOLO_MIGRATIONS_DIR`: the device set is
  # the default directory, so the copy is proven on the schema a later copy from the
  # device will read. `bin/holo db:migrate --json` prints its whole result, URL
  # included, so it is read from a file and only the counts are echoed.
  MIGRATE_SOURCE=$(cat <<'EOS'
set -e
case $1 in "~/"*) h="$HOME/${1#\~/}";; *) h=$1;; esac
tree=$(readlink -f "$h/current")
[ -d "$tree" ] || { echo "the release tree $h/current is not there" >&2; exit 1; }
base=$(sed -n "s/^DATABASE_URL=//p" "$h/hive.env" | head -1)
[ -n "$base" ] || { echo "the hive home holds no DATABASE_URL" >&2; exit 1; }
prefix=${base%%\?*}
prefix=${prefix%/*}
url="$prefix/$2"
cd "$tree"
unset DATABASE_URL_OWNER
unset HOLO_MIGRATIONS_DIR
log=$(mktemp)
if DATABASE_URL="$url" bin/holo db:migrate --json >"$log" 2>&1; then
  bun -e '
const result = JSON.parse(await Bun.file(process.argv.at(-1)).text());
console.log("migrations applied " + String(result.migrationsApplied.length) + ", tables " + String(result.tableCount));
' "$log"
else
  bun -e '
const raw = await Bun.file(process.argv.at(-1)).text();
let errors = [];
try {
  const result = JSON.parse(raw);
  if (Array.isArray(result.errors)) errors = result.errors;
} catch {}
if (errors.length === 0) errors = [raw.trim().split("\n").slice(-6).join(" | ")];
console.error("migration failed: " + errors.join("; "));
' "$log"
  rm -f "$log"
  exit 1
fi
rm -f "$log"
EOS
)
  migrated=$(host "$MIGRATE_SOURCE" sh "$HIVE_HOME" "$DB") ||
    die "source_migrate_failed: the device migration set did not apply to $DB on $HOST"
  echo "source $DB: $migrated"

  # ── (c) the corpus through the product's own ingestion path ───────────────
  # $1 the hive home, $2 the database, $3 the document count (may be empty).
  LOAD=$(cat <<'EOS'
set -e
case $1 in "~/"*) h="$HOME/${1#\~/}";; *) h=$1;; esac
tree=$(readlink -f "$h/current")
[ -d "$tree" ] || { echo "the release tree $h/current is not there" >&2; exit 1; }
base=$(sed -n "s/^DATABASE_URL=//p" "$h/hive.env" | head -1)
[ -n "$base" ] || { echo "the hive home holds no DATABASE_URL" >&2; exit 1; }
prefix=${base%%\?*}
prefix=${prefix%/*}
url="$prefix/$2"
cd "$tree"
unset DATABASE_URL_OWNER
if [ -n "${3:-}" ]; then
  DATABASE_URL="$url" bun "$tree/packages/platform/src/hive/survivor-source.ts" --documents "$3"
else
  DATABASE_URL="$url" bun "$tree/packages/platform/src/hive/survivor-source.ts"
fi
EOS
)
  loader=$(host "$LOAD" sh "$HIVE_HOME" "$DB" "$DOCUMENTS") ||
    die "source_load_failed: the corpus loader did not finish on $HOST"

  # The loader's own JSON is the receipt; the line below is the verb's contract.
  printf '%s\n' "$loader" | bun -e '
const text = await Bun.stdin.text();
const line = text
  .split("\n")
  .map((part) => part.trim())
  .filter((part) => part.startsWith("{"))
  .pop();
if (line === undefined) {
  console.error("the loader printed no counts");
  process.exit(1);
}
const counts = JSON.parse(line);
console.log(
  "source " + counts.database + ": " + String(counts.sources) + " sources, " +
    String(counts.passages) + " passages, " + String(counts.withoutEmbedding) +
    " without embedding"
);
' || die 'source_load_failed: the loader reported no counts'
  exit 0
fi

# ── copy (a): refuse a second copy before anything is written ───────────────
# $1 the target, $2 the container, $3 the user.
REFUSE=$(cat <<'EOS'
set -e
if ! docker exec "$2" psql -U "$3" -lqt | cut -d'|' -f1 | tr -d ' ' | grep -qx "$1"; then
  echo "the target database $1 is not in $2" >&2
  exit 1
fi
if [ "$(docker exec "$2" psql -U "$3" -d "$1" -Atc "select to_regclass('public.hive_survivor_copy') is not null")" = t ]; then
  row=$(docker exec "$2" psql -U "$3" -d "$1" -Atc "select count(*) || '|' || coalesce(max(watermark)::text, '') from public.hive_survivor_copy")
  count=${row%%|*}
  watermark=${row#*|}
  if [ "${count:-0}" -gt 0 ]; then
    echo "SURVIVOR_ALREADY_COPIED: the target already holds a survivor copy taken at $watermark" >&2
    exit 1
  fi
fi
echo "no survivor copy in $1 yet"
EOS
)
if ! host "$REFUSE" sh "$TARGET_DB" "$CONTAINER" "$PG_USER"; then
  # The refusal is the copy's own answer, verbatim; the script's status is 1.
  exit 1
fi

# ── copy (b): the SURVIVOR migration set on the target ──────────────────────
# $1 the hive home, $2 the target. The migrations directory is the release's real
# path, not `current`: the runner compares the string with the directory its own
# module lives in, and naming the symlink would fall back to the device rule.
MIGRATE_TARGET=$(cat <<'EOS'
set -e
case $1 in "~/"*) h="$HOME/${1#\~/}";; *) h=$1;; esac
tree=$(readlink -f "$h/current")
[ -d "$tree" ] || { echo "the release tree $h/current is not there" >&2; exit 1; }
base=$(sed -n "s/^DATABASE_URL=//p" "$h/hive.env" | head -1)
[ -n "$base" ] || { echo "the hive home holds no DATABASE_URL" >&2; exit 1; }
prefix=${base%%\?*}
prefix=${prefix%/*}
url="$prefix/$2"
cd "$tree"
unset DATABASE_URL_OWNER
log=$(mktemp)
if DATABASE_URL="$url" HOLO_MIGRATIONS_DIR="$tree/packages/platform/src/hive/migrations" \
  bin/holo db:migrate --json >"$log" 2>&1; then
  bun -e '
const result = JSON.parse(await Bun.file(process.argv.at(-1)).text());
console.log("migrations applied " + String(result.migrationsApplied.length) + ", tables " + String(result.tableCount));
' "$log"
else
  bun -e '
const raw = await Bun.file(process.argv.at(-1)).text();
let errors = [];
try {
  const result = JSON.parse(raw);
  if (Array.isArray(result.errors)) errors = result.errors;
} catch {}
if (errors.length === 0) errors = [raw.trim().split("\n").slice(-6).join(" | ")];
console.error("migration failed: " + errors.join("; "));
' "$log"
  rm -f "$log"
  exit 1
fi
rm -f "$log"
EOS
)
migrated_target=$(host "$MIGRATE_TARGET" sh "$HIVE_HOME" "$TARGET_DB") ||
  die "copy_migrate_failed: the survivor migration set did not apply to $TARGET_DB on $HOST"
echo "target $TARGET_DB: $migrated_target"

# ── copy (c): the table list, from HIVE-001's own list ──────────────────────
# $1 the hive home, $2 the never-copied names.
TABLES=$(cat <<'EOS'
set -e
case $1 in "~/"*) h="$HOME/${1#\~/}";; *) h=$1;; esac
tree=$(readlink -f "$h/current")
[ -d "$tree" ] || { echo "the release tree $h/current is not there" >&2; exit 1; }
cd "$tree"
bun -e '
const { HIVE_SURVIVOR_TABLES } = await import(process.argv.at(-1));
const never = new Set(
  process.argv
    .at(-2)
    .split(" ")
    .filter((name) => name.length > 0)
);
console.log(HIVE_SURVIVOR_TABLES.filter((name) => !never.has(name)).join(" "));
' "$2" "$tree/packages/platform/src/db/migrate.ts"
EOS
)
tables=$(host "$TABLES" sh "$HIVE_HOME" "$NEVER_COPIED") ||
  die "copy_tables_failed: $HOST could not read the survivor table list"
tables=$(printf '%s' "$tables" | tr -s '[:space:]' ' ' | sed -e 's/^ //' -e 's/ $//')
[[ -n "$tables" ]] || die 'copy_tables_failed: the survivor table list came back empty'
table_count=$(printf '%s' "$tables" | wc -w | tr -d ' ')

# ── copy (d): one snapshot, one transaction, the watermark inside it ────────
# $1 the source, $2 the target, $3 the container, $4 the user, $5 the tables.
# The watermark is read on the source just before `pg_dump` takes its snapshot; the
# per-table counts are computed in the target inside the same transaction, so they
# are the counts the load actually wrote.
COPY=$(cat <<'EOS'
set -e
watermark=$(docker exec "$3" psql -U "$4" -d "$1" -Atc 'select now()')
[ -n "$watermark" ] || { echo "the source $1 did not answer select now()" >&2; exit 1; }
tablespec=''
counts=''
for table in $5; do
  tablespec="$tablespec --table=public.$table"
  if [ -n "$counts" ]; then counts="$counts, "; fi
  counts="$counts'$table', (select count(*) from public.$table)"
done
insert="INSERT INTO public.hive_survivor_copy (watermark, source, table_counts) SELECT '$watermark'::timestamptz, 'host:$1', jsonb_build_object($counts)"
docker exec "$3" sh -c '
  set -e
  { pg_dump -U "$4" -d "$1" --data-only --no-owner --no-privileges --disable-triggers $5
    printf "%s\n" "$3"
  } | psql -q -U "$4" -d "$2" --single-transaction -v ON_ERROR_STOP=1
' sh "$1" "$2" "$insert" "$4" "$tablespec"
passages=$(docker exec "$3" psql -U "$4" -d "$2" -Atc 'select count(*) from public.passages')
printf '%s|%s\n' "$watermark" "$passages"
EOS
)
copied=$(host "$COPY" sh "$SOURCE_DB" "$TARGET_DB" "$CONTAINER" "$PG_USER" "$tables") ||
  die "copy_failed: $HOST did not load $SOURCE_DB into $TARGET_DB"
# The verb's line is the last thing the host printed: the dump's own chatter cannot
# be mistaken for the watermark.
copied=$(printf '%s\n' "$copied" | tail -n 1)
watermark=${copied%%|*}
passages=${copied#*|}
echo "copied $table_count tables, $passages passages, watermark $watermark"
