---
stability: CONSTITUTION
last_validated: 2026-11-02
prd_version: 2.0.0
---

# E2E Harness Constitution

From the mastra-planner harness-constitution proposal (staged verbatim at
`.tmp/kb-prd-plan/archive-fulcrum-split/proposals/mastra-planner.harness-constitution.json`),
grounded in the existing test reality: `packages/web/e2e` (Playwright, chromium+webkit, `retries: 0`
explicit, origin booted outside Playwright), platform vitest lanes gated by `PLATFORM_IT`, and the
`packages/platform/tests/cutover` precedent.

## Reality gate — surfaces

| Surface | Framework | Runner | Present / provision |
|---------|-----------|--------|---------------------|
| web (reader + cockpit) | Playwright (existing harness) | `pnpm e2e:web` extended with `E2E_ORIGIN=archive`: boots the archive Worker (wrangler dev, preview D1/R2/Vectorize) as the origin instead of the Hono device process; everything else (cold boot, real-repository seeding, process-group cleanup on every terminal path) stays | **present** — provision only the archive-origin mode |
| archive Worker + MCP door | Vitest + `@cloudflare/vitest-pool-workers` (in-runtime) + real-MCP-client contract tests (official SDK, stateless Streamable HTTP) vs `wrangler dev` per-PR and vs preview URLs pre-promotion | `pnpm --filter @holocron/archive test:e2e` — D1 migrations + fixture seed (documents, share tokens, client keys, a queued request) → wrangler dev on a fixed port → pool-workers suite → MCP contract suite → teardown | **provision** (patterns have repo precedent) |
| Fulcrum hive | Vitest integration lane: REAL Fulcrum process (bun) + REAL Postgres (private/testcontainers — never the shared nonprod DB) + the real local fleet for acceptance + real wrangler-dev archive | `pnpm test:fulcrum:e2e` — preflight, reset+seed, boot both, drive claim/report/deliver over the real door, kill process groups on every terminal path. On the operator machine the lane reaches the host's router through an SSH tunnel and `FLEET_URL`; host acceptance runs on the host itself | **provision** (Fulcrum has never run standalone) |
| CLI (`holo clients`, migration runner) | Vitest driving the real CLI as a subprocess against wrangler dev + local D1; assert exit codes, stdout contract, resulting D1 state | `pnpm test:cli` | **provision** (holo CLI exists; `clients` subcommands new) |
| migration / cutover rehearsal | The real migration runner against a full preview stack; pinned fixture dataset (nightly) and restored production snapshot (pre-cutover) | `pnpm migrate:rehearse --dataset fixture` / `--dataset snapshot`; both end with a machine-checkable verification report | **provision** (pipeline new; cutover-test precedent exists) |

## Acceptance versus supplemental replay

Candidate-bound real provider and fleet execution is required before archive-chat and hive
acceptance criteria close. The archive-chat check uses the Anthropic provider already chosen for
that verification. The hive check uses the real local fleet. An unavailable dependency keeps
acceptance pending. Canned core-provider acceptance and skip-based completion do not close those
checks. A supplemental replay lane is allowed only with explicit human permission, and it never
closes the criterion it stands in for.

## Determinism seams (supplemental lanes only)

- **Archive chat agent (Mastra):** the agent loop, tools, D1Store memory, and route handlers run
  real against the Anthropic provider for acceptance. A recorded fixture may be used only in a
  supplemental lane that a person has permitted. Assert engine outcomes: memory rows, which tools
  ran, request/delivery statuses, refusal codes. Do not assert the assistant's wording.
- **Fulcrum research runs:** acceptance runs the real fleet to a finished local artifact, including
  while a disposable archive endpoint is unavailable, then delivers. Process, Postgres, queue,
  workflows, and the outbox are real in every lane. A fixture-replay fleet does not close
  acceptance.
- **Embeddings:** the acceptance lane uses the real remote provider. It includes a query with zero
  lexical matches, exact indexed passage identities, and a wrong-ID index of the same count, which
  must fail. Recorded vectors may support RRF math only in a supplemental lane.
- **Web + door + CLI:** no model involved; real seeded D1/R2 state over real transports; the
  existing rules hold (chromium+webkit, retries 0, whatever answers the base URL is what is tested).
  Storage failure drills use disposable R2 and D1. They do not mock the storage outcome.

## Proven reference flows (spike gates — the deep build waits on these)

1. **web:** open a seeded `/d/<token>` page (active + withdrawn variants) in `E2E_ORIGIN=archive`
   mode — proves the whole post-split reader substrate. Gate: green through `pnpm e2e:web
   --origin=archive` before any sprint depends on the archive as origin.
2. **door:** a real MCP client does initialize → tools/list → hybrid_search (hit) → (no-result) →
   store_document → a retired tool (`TOOL_RETIRED`) → bad key (`KEY_UNKNOWN`), against `wrangler
   dev`. Gate: green in the first archive spike; the same suite re-runs against preview URLs as the
   pre-promotion gate.
3. **hive:** claim → run on the real fleet → deliver atomically; same-ID retry returns the stored
   confirmation; a changed payload does not overwrite committed figures. Gate: green on that
   candidate before any Fulcrum acceptance criterion closes. A skipped fleet leaves the gate pending.
4. **CLI:** `holo clients issue fulcrum` → use the key once → `revoke` → replay (`KEY_REVOKED`
   naming the date) → `list` shows `last_used_at`. Gate: green once `clients` exists (blocked-by
   the door flow).
5. **migration:** the full pipeline on the pinned fixture, including a forced mid-import kill and
   resume. Gate: green twice in a row (clean + interrupted) before the pipeline is trusted; the
   snapshot rehearsal is the pre-cutover gate, never skipped.

## Landmine ledger (non-exhaustive — append as found)

Tailnet/fleet deps in test paths (acceptance that names the fleet fails closed when the fleet is
down; a skip leaves that acceptance pending) · sleeping minis with no supervisor · D1
preview-vs-local drift (pinned wrangler/workerd; nightly preview-URL replay) · edge-cache TTLs
(freshly seeded unique tokens; assertions follow the purge) · the 67 production tokens are frozen
and never used as fixtures (they live only in the rehearsal gates) · Playwright default retries
(pinned `retries: 0` everywhere) · wrangler dev port races and orphaned children (runner owns boot/
cleanup on EVERY terminal path) · shared-nonprod-Postgres seed collisions (private randomly-suffixed
DB or testcontainers) · Vectorize dims+metric immutable and local-vs-real drift (one shared
constant; nightly preview lane verifies) · Mastra bundle vs the 10 MB cap (dry-run bundle check is
a per-PR gate from week one) · the janitor storm (rehearsal preflight asserts the scheduler is
stopped and the source frozen) · `127.0.0.1:4545` on `inference1` is not the fleet router (a lane
that defaults to it talks to a different proxy, so hive lanes take `FLEET_URL` and check the role on
`/model/info`) · the leftover Holocron stack on `inference1` (lanes never use its database or
`:4111`).

## Flake policy

Run once; failures are real; no retry — in every lane, `retries` pinned explicitly to 0.
Nondeterminism is removed at the seams (unique tokens, deterministic seeds, and, only on a
permitted supplemental lane, a recorded model signal). A flaky flow is a broken flow. Fleet
unavailability keeps fleet acceptance pending. New landmines are appended to the ledger and
back-ported into runner preflight, never silently absorbed.

## CI lanes

- **per-PR (blocking):** lint + typecheck; unit vitest; platform integration (gated, no Postgres);
  archive Worker suite + MCP door contract (wrangler dev); CLI suite; web e2e `E2E_ORIGIN=archive`
  (existing sprint lanes stay on Hono-origin mode until their origin-swap sprint); bundle-size
  dry-run check.
- **pre-promotion (per deploy):** the door contract suite against the candidate version's preview
  URL with real bindings; monitor-candidate probe; promotion blocked on green.
- **nightly:** live-Postgres Fulcrum lane; candidate-bound fleet completion (a skip does not close
  the hive criteria); embedding parity lane (threshold failure blocks provider sign-off, not the
  merge); preview-URL contract drift replay; monitor end-to-end (webhook test sink + heartbeat);
  migration rehearsal on the fixture dataset incl. the forced-interrupt resume.
- **pre-cutover (owner-run, manual):** full snapshot rehearsal with ALL migration gates; 67/67
  production tokens verified on staging (same documentId, withdrawn stays withdrawn, figures
  render); one real MCP search+save from a terminal agent; write-block drill (`ARCHIVE_READ_ONLY`
  during pause, reads unaffected); rollback drill on a restored snapshot (post-cutover save,
  update, file, withdrawal, revocation, and completed research, then pause, reconcile, and change
  authority only after reconciliation succeeds).

## Migration rehearsal gates

Per-table count parity (exact, all content tables) · share-token parity (67/67, withdrawn stays
withdrawn, figures from R2) · file integrity (sha256 of **every** object, never a sample) ·
embedding completeness (vector count == passage count AND indexed passage ids equal the expected
ids; a same-count wrong-id index fails) · meaning-search parity (≥80% same top document, zero
empty-that-wasn't, including one query whose lexical branch has zero hits) · idempotence/resume
(interrupted re-run converges; completed stage re-run changes nothing) · write-block drill · delivery path on the rehearsed stack (atomic
land + idempotent retry). The rehearsal ends by exercising the product against the result — the
door and web reference flows against the freshly rehearsed stack: the migration is not done until
reads work, not just counts match.
