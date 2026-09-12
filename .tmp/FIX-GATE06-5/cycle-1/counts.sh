#!/usr/bin/env bash
# Read-only: row count of every public base table on the PRIVATE cluster (port 45462).
set -euo pipefail
PSQL=/opt/homebrew/opt/postgresql@18/bin/psql
URL=postgres://postgres@127.0.0.1:45462/holocron_nonprod
case "$URL" in *:5432/*) echo ABORT-5432 >&2; exit 1;; esac
tables=$($PSQL "$URL" -Atc "select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and relkind='r' order by 1")
printf '{'
sep=''
for t in $tables; do
  n=$($PSQL "$URL" -Atc "select count(*) from public.\"$t\"")
  printf '%s"%s":%s' "$sep" "$t" "$n"; sep=','
done
printf '}\n'
