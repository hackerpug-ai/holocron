#!/bin/bash
# SHELL07-009 run-scoped held-stack env. Port substitution recorded: the
# origin is pinned to 4222 and the Worker to 8789 because 4111 is held by the
# operator's `holo service:up` and 8788 may be grabbed by parallel sprint-07
# workers (the SHELL07-005 relocation precedent). Private Postgres cluster
# (5545) — the shared-nonprod collision rule.
export DATABASE_URL=postgres://postgres@127.0.0.1:5545/holocron_nonprod
export E2E_BASE_URL=http://127.0.0.1:8789
export E2E_ORIGIN_URL=http://127.0.0.1:4222
