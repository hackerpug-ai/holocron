#!/bin/bash
cd /Users/justinrich/Projects/holocron || exit 1
unset HOLO_KEY_WEB HOLO_KEY_MCP
export PG18=/opt/homebrew/opt/postgresql@18/bin
export S12PG=/tmp/holocron-s12-pg
export DATABASE_URL='postgres://127.0.0.1:55412/holocron_nonprod'
export E2E_ORIGIN_URL='http://127.0.0.1:14112'
export E2E_BASE_URL='http://127.0.0.1:8788'
exec pnpm e2e:web --no-playwright --hold
