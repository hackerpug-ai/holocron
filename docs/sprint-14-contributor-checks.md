# Sprint 14 contributor checks

Ship Commander runs Sprint 14 proof commands through one checkout-local wrapper:

```bash
node scripts/sc-sprint14-check.mjs <native-task-id> -- <executable> <argument>...
```

The literal `--` is required. The wrapper preserves the executable's real exit
code. Run it from the candidate checkout root. It refuses a parent directory,
another checkout, or an unknown Sprint 14 task ID.

## Host setup

Checkout preparation must install the frozen lockfile before a proof runs. The
200-document fixture also needs the normal, persistent Holocron embedding
router. Its owner must start the documented fleet router on `FLEET_URL`; the
real seed preflight fails before writing when the embedding role is unavailable.

Set `SC_SPRINT14_CHECK_ROOT` to one absolute host path that every contributor
check and land process can reach. Do not derive it from `HOME` or `TMPDIR`,
because contributor homes are confined and temporary directories can differ.
The current Sprint 14 host path is `/tmp/holocron-s14-pg`.

Set every wrapper validation entry's `terminationGraceMs` to `1800000`. The
host runner must let the wrapper restore and independently inspect its fixture
after cancellation before it escalates to `SIGKILL`. This bound covers the
600-second search-fixture restore, two 150-second local database inspection
budgets, harness and PostgreSQL cleanup, final source identity checks, receipt
write, and margin. It bounds cancellation cleanup only; it does not cap
dispatch duration.

The wrapper uses this root for:

- `check-lock`, the atomically published shared check and land owner record
- `data/`, the private PostgreSQL 18 cluster on port 55414
- `receipts/`, one mode-0600 receipt directory per run

The lock serializes component, local web, platform, and production proof
commands. A waiter verifies the recorded process ID, process start identity,
and wrapper command. It waits for a known active owner within the configured
timeout. It refuses an unknown owner without signaling that process. `SIGINT`
or `SIGTERM` aborts a waiter before it can acquire the lock or run its queued
command.
A recognized dead owner is also refused and left in place. An operator must
inspect and remove that stale lock. The wrapper does not automatically reap it
because that could delete a newly published live owner's directory.

## Local fixture modes

The wrapper owns three separate databases in the same private PostgreSQL 18
cluster:

| Database | Fixture | Used by |
| --- | --- | --- |
| `holocron_test_s14_gate` | 200 documents, 6 assets, document 200 private with no token | Sprint 14 web, BFF, Library, and scoped flow proofs |
| `holocron_test_s14_revoke` | 19 public documents, 6 assets, canonical document 12 and 19 tokens | Platform proof |
| `holocron_nonprod` | Separate 19-document legacy world | Sprint 12 BFF mutation and Sprint 04/05 regressions selected for BFF14-001 |

Each database carries a Sprint 14 ownership marker. Before a reset, the
wrapper verifies the database name, port, marker, and either a recognized
empty first-use state or the exact retained fixture identity. It refuses
foreign or damaged content before running the seed.

The 200-document and legacy lanes reuse `scripts/e2e-web.mjs` for the real
seed, PostgreSQL advisory lock, Worker build, local D1 migrations, origin,
wire capture, workerd readiness, BetterAuth bootstrap, and owned process
cleanup. The platform lane uses the real platform seed directly. Every local
lane restores its fixture and runs an independent PostgreSQL query after the
command, after restoration, and after process cleanup. Assertion failure,
cancellation, restoration failure, and cleanup failure do not suppress those
queries or replace the command's original failure.
If an abrupt harness failure bypasses its own exit handler, the wrapper removes
the run-scoped Worker bindings only when their full content matches a known
harness provisioning shape. It preserves and reports any foreign file.

The wrapper generates the established local fixture credentials internally.
Project configuration must pass environment-variable names only. Local lanes
can receive these names:

```text
SC_SPRINT14_CHECK_ROOT
SC_SPRINT14_CHECK_LOCK_TIMEOUT_MS
FLEET_URL
E2E_BASE_URL
E2E_ORIGIN_URL
E2E_WIRE_PORT
DATABASE_URL
HOLO_DANGEROUS_ALLOW_PROD_DB
E2E_REVOCATION_GATED
E2E_HOLO_KEY_WEB
E2E_HOLO_KEY_MCP
HOLO_KEY_WEB
HOLO_KEY_MCP
E2E_OPERATOR_EMAIL
E2E_OPERATOR_PASSWORD
E2E_ORIGIN_PID_FILE
PLATFORM_IT
```

Do not put credential values in Ship Commander configuration or reports.

## Command selection

The component proof stays in command-only mode. It still uses the shared lock,
while its script owns Storybook port 6014 and Chromium:

```bash
node scripts/sc-sprint14-check.mjs s14v3-design-001 -- \
  node packages/web/scripts/verify-revocation-components.mjs
```

The scoped `run_flow.py` commands for E2E14-002, E2E14-003, and E2E14-004 use
the 200-document mode. They remain contributor proofs; they do not judge or
complete a manual operator gate.

For BFF14-001, these paths select the separate `holocron_nonprod` legacy
fixture when they appear in the argument vector:

```text
packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs
packages/web/e2e/sprint-04/opengraph-image-route.spec.ts
packages/web/e2e/public-asset-route.spec.ts
packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts
```

All other browser, Bun, and scoped flow commands on local web-affecting tasks
use the 200-document world. Static typecheck, lint, boundary, and build commands
use command-only mode while retaining the shared lock and receipt.

## Production proof

Production lanes require a separate explicit opt-in and use the same shared
lock. Canary tasks require `HOLO_REVOCATION_LIVE=1`. Deployment verification
requires `HOLO_DEPLOY_LIVE=1`. Production proof is refused when `CI=true`.

`s14v3-edge-001` accepts exactly this verification-only argument vector:

```bash
node scripts/sc-sprint14-check.mjs s14v3-edge-001 -- \
  bun test packages/web/e2e/sprint-14/edge14-verify-live.test.mjs
```

Mounted check and land never run `edge14-deploy-live.test.mjs`, `wrangler
deploy`, or a package deployment script. Deployment remains a separately
authorized contributor action. Repeated check and land only verify the
existing deployment receipt and exact candidate identity.

Production proof also requires these environment names:

```text
SC_SPRINT14_SSH_CONFIG
SSH_AUTH_SOCK
```

`SC_SPRINT14_SSH_CONFIG` must name the real host SSH configuration by absolute
path. The wrapper checks `ssh -G` and a real noninteractive connection through
the existing agent socket. It creates a run-local executable shim that adds
`-F` for child commands. It does not copy a private key into a contributor
checkout.

## Receipts

Each receipt records the native task ID, mode, candidate commit and content
fingerprint, changed source paths, built Worker hash, owned process IDs and
working directories, fixture identities, command exit, restoration result,
cleanup result, and final exit. The command section records the executable
name, argument count, and an argument-vector hash. It does not record argument
values or environment values.

The candidate fingerprint includes tracked changes and the contents of
untracked source files. The wrapper compares it again after acquiring the
shared lock, before the proof command, after the command, and after cleanup.
It refuses or fails a proof when the candidate changes during any of those
boundaries. Generated build, browser, report, and receipt paths are excluded
from the fingerprint.

These checks are contributor verification fixtures. Running them does not
tick, answer, or judge any of Sprint 14's 44 operator gate steps. Mission
acceptance remains operator-owned.
