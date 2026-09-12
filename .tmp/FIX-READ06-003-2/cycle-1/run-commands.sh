# Private PG18 spin-up (port 5433, advisory-lock isolation from the shared cluster)
export PGROOT=/opt/homebrew/opt/postgresql@18
rm -rf .tmp/FIX-READ06-003-2/pg18 && mkdir -p .tmp/FIX-READ06-003-2/pg18
$PGROOT/bin/initdb -D .tmp/FIX-READ06-003-2/pg18/data -U postgres --auth=trust
$PGROOT/bin/psql -h 127.0.0.1 -p 5433 -U postgres -c "CREATE ROLE justinrich WITH LOGIN SUPERUSER"  # after start
$PGROOT/bin/pg_ctl -D .tmp/FIX-READ06-003-2/pg18/data -l .tmp/FIX-READ06-003-2/pg18/pg.log -o "-p 5433" start
DATABASE_URL_OWNER=postgres://127.0.0.1:5433/postgres bun packages/platform/src/cli/holo.ts db:provision-nonprod --json
# Managed harness, private worker port + private DB
DATABASE_URL=postgres://127.0.0.1:5433/holocron_nonprod E2E_BASE_URL=http://127.0.0.1:18878 node scripts/e2e-web.mjs
