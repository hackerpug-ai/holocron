# DPRB-002 — An archive candidate's door is judged on its own version URL by a real MCP client before it may take traffic

> Sprint: [`sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble`](./SPRINT.md) · Sequence: 6 · Wave: A
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** Archive versions ship today with plain `wrangler deploy` (packages/archive/package.json `deploy`; AGENTS.md Deploy Policy). Nothing judges a version before it takes traffic. Cloudflare already serves every uploaded version at its own Version Preview URL: a keyless POST to `https://39f674f2-holocron-archive.justin-d51.workers.dev/mcp` answers the door's `401 KEY_UNKNOWN` (observed 2026-11-04). But nothing in the repo runs the door contract against such an address.

**Why it matters.** UC-ARCH-05 AC-2 and T-ARCH-020 require that a deliberately broken archive update is rejected and the previous version keeps serving. SHIP-001's promotion gate uploads the candidate and runs this check on its version address, and promotes only on exit 0. Gate steps 18, 20, 25 and 38 print this check's lines.

**Current.** `pnpm -C packages/archive run test:door` boots a local `wrangler dev` and issues keys with `--local` into a run-scoped D1, so it cannot be pointed at a deployed version. `DOOR_TARGET_URL` in `tests/harness/door-harness.ts` is only a switch that one self-test sets. No `monitor` or `promotion` client exists on production or preview.

**Desired.** One operator command, `pnpm -C packages/archive run check:candidate-door <door url>/mcp` with the key in `DOOR_TARGET_KEY`, judges any single door address with a real MCP client. It prints five named lines and a verdict, and it never writes.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Take the key only from env `DOOR_TARGET_KEY`, never from argv, so it never appears in `ps` or shell history. Never print it or any header that holds it. With the URL or the key missing, print one line to stderr and exit 2 before any request: `DOOR_TARGET_KEY is not set` for the key, `usage: check:candidate-door <door url ending /mcp> (key in env DOOR_TARGET_KEY)` for the URL. Ignore a literal `--` argument.
- MUST: Derive the expected tool set at run time from `catalog` in `packages/archive/src/door/catalog.ts` (14 rows at fcf04b190) plus the `dispositions` rows in `packages/archive/src/door/dispositions.ts` whose `listed` is `true` (36 at fcf04b190), imported by the script. Never write a literal list. The reserved `delete_document` and the 6 unlisted retired aliases are not expected in `tools/list`.
- MUST: Run all five checks in this order and print one line for each: `default deny`, `handshake`, `stateless`, `catalog`, `admission`. Then print `candidate door: PASS` with exit 0 only when all five read `ok`, else `candidate door: FAIL` with exit 1. After a failed `handshake`, the three lines that follow read `<check>: FAIL not reached`.
- MUST: Word a failed handshake as `handshake: FAIL <reason> <detail>`, using DPRB-001's reason words: `DOOR_HTTP HTTP <status>`, `DOOR_KEY_REFUSED <code>`, `DOOR_UNREACHABLE <message>` or `DOOR_NOT_MCP <what was seen>`. A door answering 500 prints exactly `handshake: FAIL DOOR_HTTP HTTP 500`, the line gate steps 18 and 38 quote.
- MUST: Use the official `@modelcontextprotocol/sdk` 1.30.0 `Client` and `StreamableHTTPClientTransport` for `handshake`, `catalog` (`client.listTools()`, which also compiles every advertised outputSchema) and `admission`, and a plain `fetch` POST for `default deny` and `stateless`. Close the client in a `finally`.
- NEVER: Call a tool that can write. The only `tools/call` is the reserved `delete_document` with `{"documentId":"candidate-door-check"}`. It is registered with no executable handler (endpoint.ts lines 250-265), so even a candidate with broken admission on the production Worker cannot change content.
- NEVER: Upload to, deploy, promote or roll back the production Worker `holocron-archive` from this task's proofs, and never run `wrangler versions deploy` on any Worker. Only gate steps 18, 25 and 38, inside the owner's drill window, touch production.
- NEVER: Import anything from `packages/monitor`. The reason words are restated in this script, and the BOUNDARY CONTRACTS name the parity with DPRB-001.
- STRICTLY: Proofs upload never-deployed versions to `holocron-archive-preview` only, each with `--tag dprb-good-<run>` or `--tag dprb-broken-<run>` and a `--message` that says never deploy. Each case reads the preview Worker's `(100%)` version id from `wrangler deployments list --env preview --json` before and after and asserts it is unchanged.
- STRICTLY: The broken candidate is uploaded with `--var 'PUBLIC_DOCS_ORIGIN: '`, the same spelling as SHIP-001's flow and gate steps 18 and 38. wrangler 4.127.1 keeps the single space (`collectPlainTextVars` splits at the first `:` and does not trim), and the door trims it to empty and throws before the key check.
- STRICTLY: The `catalog` line compares the door with THIS checkout's tool list. It is meaningful only on an address that serves exactly one version built from this checkout: a Version Preview URL, or the Worker's own address once the candidate holds 100%. Gate step 20 therefore greps only the other four lines.
- STRICTLY: Each case issues its own preview client through `holo()` from `tests/harness/holo-cli.ts`, keeps the secret in memory only, and revokes the client before the case ends, on every exit path.

## SPECIFICATION

**Objective:** `pnpm -C packages/archive run check:candidate-door <version-url>/mcp` (script `bun scripts/candidate-door.ts`, key from env `DOOR_TARGET_KEY`) runs five checks against one uploaded archive version's own URL and prints one line per check, then `candidate door: PASS` with exit 0 or `candidate door: FAIL` with exit 1. The checks: `default deny` (a keyless initialize answers HTTP 401 with JSON code `KEY_UNKNOWN` and `WWW-Authenticate: Bearer`); `handshake` (the official SDK 1.30.0 Client initializes against serverInfo name `holocron-archive` with the tools capability; a failure reads `handshake: FAIL <reason> <detail>` in DPRB-001's reason words: `DOOR_HTTP HTTP <status>`, `DOOR_KEY_REFUSED <code>`, `DOOR_UNREACHABLE <message>` or `DOOR_NOT_MCP <what was seen>`, so a door answering 500 prints `handshake: FAIL DOOR_HTTP HTTP 500`); `stateless` (a raw initialize with the key answers 200 and no `mcp-session-id` header); `catalog` (`client.listTools()` returns exactly the set of catalog.ts row names plus the dispositions.ts names marked listed, read from the same checkout that built the candidate, and the line names any missing or extra name); `admission` (`tools/call` of the reserved `delete_document` with the read-only key answers `isError` true naming `KEY_SCOPE_MISSING` and `archive:write`).

**Success state:** A healthy candidate uploaded from the checkout passes all five checks. A candidate uploaded with `--var 'PUBLIC_DOCS_ORIGIN: '` prints `default deny: FAIL expected HTTP 401 KEY_UNKNOWN, got HTTP 500` and `handshake: FAIL DOOR_HTTP HTTP 500`. The Sprint 01 preview version `f60ab3fc` fails only `catalog`. Both failures exit 1. A missing key exits 2 before any request. No upload changes the active preview version. SHIP-001's promotion gate runs this command on each candidate as a run-time command (no code edge) and runs `wrangler versions deploy` only on exit 0.

**Why a new check and not `test:door`:** The existing door contract suite (`pnpm -C packages/archive run test:door`) cannot be pointed at a deployed version as it stands. Every file issues its keys with `holo clients issue --local` into a run-scoped local D1 and reads local R2. `DOOR_TARGET_URL` in tests/harness/door-harness.ts lines 374-378 is only a switch, and its one self-test is the only file that sets it. This check is the deployed-safe subset of that contract, and it never writes.

**Output contract** (one line per check, in this order; the gate steps quote these literals):

- `default deny: ok 401 KEY_UNKNOWN` | `default deny: FAIL expected HTTP 401 KEY_UNKNOWN, got HTTP <status>` (or `got <code>` when the status is 401 with another code)
- `handshake: ok holocron-archive` | `handshake: FAIL <reason> <detail>`
- `stateless: ok no mcp-session-id` | `stateless: FAIL <what was seen>` | `stateless: FAIL not reached`
- `catalog: ok <N> tools` | `catalog: FAIL missing <m>: <first 5 names>; extra <k>: <first 5 names>` | `catalog: FAIL not reached`
- `admission: ok KEY_SCOPE_MISSING archive:write` | `admission: FAIL <what was seen>` | `admission: FAIL not reached`
- `candidate door: PASS` (exit 0) | `candidate door: FAIL` (exit 1); usage or missing key: one stderr line, exit 2

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **good_candidate_preview** (cli): a healthy candidate uploaded from the task's checkout by the case itself with `pnpm -C packages/archive exec wrangler versions upload --env preview --tag dprb-good-<run> --message "DPRB-002 healthy candidate, never deploy"`, whose output line `Version Preview URL: https://<8 hex>-holocron-archive-preview.justin-d51.workers.dev` is read; a client `dcand-<run>` issued with `bin/holo clients issue dcand-<run> --scopes archive:read --env preview`; and the preview Worker's active version id read from `wrangler deployments list --env preview` before the upload
  - the upload prints `Worker Version ID:` and `Version Preview URL:` lines
  - the checkout's catalog.ts lists 14 served rows and dispositions.ts 36 listed retired names (50 at fcf04b190)
- **broken_candidate_preview** (cli): a deliberately broken candidate uploaded by the case with `pnpm -C packages/archive exec wrangler versions upload --env preview --var 'PUBLIC_DOCS_ORIGIN: ' --tag dprb-broken-<run> --message "DPRB-002 deliberately broken candidate, never deploy"`. The upload itself succeeds. Every `/mcp` request to its Version Preview URL answers HTTP 500, because `doorPublicDocsOrigin` throws before the key check (endpoint.ts lines 314-322, the Sprint 01 DOOR-REQUIRED-VARS guard)
  - the upload exits 0 and prints a `Version Preview URL:` line
  - a keyless POST to that URL's `/mcp` answers HTTP `500`
  - the value is one space, which wrangler 4.127.1 keeps as is (`collectPlainTextVars` splits at the first `:` and does not trim), and the door trims it to empty and throws
- **stale_candidate_preview** (cli): the Sprint 01 preview version `f60ab3fc-754b-42af-a367-cdf0bc7e3100` (named in .tmp/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/sprint-goal-state.json `deploys`), still served at `https://f60ab3fc-holocron-archive-preview.justin-d51.workers.dev/mcp` with the preview D1 bound. Its door predates TOOL-001, so its tools/list differs from the checkout's catalog
  - a keyless POST to `https://f60ab3fc-holocron-archive-preview.justin-d51.workers.dev/mcp` answers HTTP `401` `KEY_UNKNOWN` (observed 2026-11-04)
  - `wrangler versions view f60ab3fc-754b-42af-a367-cdf0bc7e3100 --env preview` exits 0

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A candidate uploaded from this checkout passes all five checks on its own version address and takes no traffic [PRIMARY]

**GIVEN** a healthy candidate uploaded to `holocron-archive-preview` from the task's checkout with `--tag dprb-good-<run>`, a fresh preview client `dcand-<run>` (`archive:read`), and the preview Worker's `(100%)` version id read before the upload  
**WHEN** the case runs `DOOR_TARGET_KEY=<the dcand-<run> secret> pnpm -C packages/archive run check:candidate-door <Version Preview URL>/mcp`  
**THEN** it prints `default deny: ok 401 KEY_UNKNOWN`, `handshake: ok holocron-archive`, `stateless: ok no mcp-session-id`, `catalog: ok 50 tools` (catalog.ts rows plus listed dispositions.ts rows at the checkout), `admission: ok KEY_SCOPE_MISSING archive:write` and `candidate door: PASS`, exits 0, and `wrangler deployments list --env preview` shows the same `(100%)` version id as before the upload

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-06/candidate-door.test.ts` |
| Test function | `CANDIDATE-DOOR-PASS` |
| Tier | `integration` |
| Verification service | real `wrangler versions upload --env preview` to the operator's Cloudflare account (real Worker versions of `holocron-archive-preview`, real D1 `holocron-archive-preview` bindings, served at their real Version Preview URLs), real `bin/holo clients issue\|revoke --env preview`, and the real `bun scripts/candidate-door.ts` check driving the official MCP SDK client |
| Surface policy | `null` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-PASS` |
| Positive example | the good candidate's Version Preview URL with a fresh `dcand-<run>` key prints `default deny: ok 401 KEY_UNKNOWN`, `handshake: ok holocron-archive`, `stateless: ok no mcp-session-id`, `catalog: ok 50 tools`, `admission: ok KEY_SCOPE_MISSING archive:write`, `candidate door: PASS`, exit 0, and the preview Worker's active version is unchanged |
| RED input | on base `check:candidate-door` is not a script in packages/archive/package.json, so `pnpm run` exits non-zero with `ERR_PNPM_NO_SCRIPT` and the case is red. A check that compares tools/list with a literal list also fails, because its count does not equal catalog.length plus the listed dispositions. |

SCENARIO_SUMMARY: A healthy version uploaded from this checkout is judged on its own Version Preview URL by the real check, passes all five lines, and never takes traffic.

### AC-2 — A broken or drifted candidate is refused with the failing check named, and a missing key is refused before any request

**GIVEN** a broken candidate uploaded with `--var 'PUBLIC_DOCS_ORIGIN: '` and `--tag dprb-broken-<run>`, the Sprint 01 preview version `f60ab3fc` at its own Version Preview URL, and the same `dcand-<run>` key  
**WHEN** the case runs the check on each address, and once more on the good address with `DOOR_TARGET_KEY` unset  
**THEN** the broken candidate prints `default deny: FAIL expected HTTP 401 KEY_UNKNOWN, got HTTP 500`, `handshake: FAIL DOOR_HTTP HTTP 500` and `candidate door: FAIL` and exits 1, with the preview Worker's `(100%)` version id unchanged; `f60ab3fc` prints `default deny: ok 401 KEY_UNKNOWN`, `handshake: ok holocron-archive`, a `catalog: FAIL` line naming at least 1 missing tool and `candidate door: FAIL` and exits 1; with no key the check prints `DOOR_TARGET_KEY is not set` on stderr, sends no request and exits 2

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-06/candidate-door.test.ts` |
| Test function | `CANDIDATE-DOOR-REFUSE` |
| Tier | `integration` |
| Verification service | real `wrangler versions upload --env preview` to the operator's Cloudflare account (real Worker versions of `holocron-archive-preview`, real D1 `holocron-archive-preview` bindings, served at their real Version Preview URLs), real `bin/holo clients issue\|revoke --env preview`, and the real `bun scripts/candidate-door.ts` check driving the official MCP SDK client |
| Surface policy | `null` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-REFUSE` |
| Positive example | the candidate uploaded with `--var 'PUBLIC_DOCS_ORIGIN: '` prints `default deny: FAIL expected HTTP 401 KEY_UNKNOWN, got HTTP 500`, `handshake: FAIL DOOR_HTTP HTTP 500` and `candidate door: FAIL`, and exits 1. `https://f60ab3fc-holocron-archive-preview.justin-d51.workers.dev/mcp` prints `default deny: ok`, `handshake: ok holocron-archive`, a `catalog: FAIL missing …` line and `candidate door: FAIL`, and exits 1. A run without `DOOR_TARGET_KEY` exits 2 with `DOOR_TARGET_KEY is not set`. |
| RED input | a check that only asks whether the URL answers passes the broken candidate on its 500 status. A check without the catalog comparison passes `f60ab3fc`. A check that exits 0 with a warning lets either through. Each makes the case red. |

SCENARIO_SUMMARY: A version whose door answers 500, and a version serving another tool list, each print the failing check by name and exit 1; a run with no key exits 2 before any request.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The check exits 0 when given the good candidate's Version Preview URL and an active preview key. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-PASS` |
| TC-2 | The `catalog:` line's tool count equals catalog.length plus the listed dispositions when the candidate was uploaded from the checkout. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-PASS` |
| TC-3 | The preview Worker's active version id is identical before and after a candidate upload. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-PASS` |
| TC-4 | The check exits 1 with `default deny: FAIL` naming `HTTP 500` when the candidate was uploaded with a blank `PUBLIC_DOCS_ORIGIN`. | AC-2 | error | `pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-REFUSE` |
| TC-5 | The check prints a `catalog: FAIL` line when the URL is version `f60ab3fc`'s Version Preview URL. | AC-2 | error | `pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-REFUSE` |
| TC-6 | The check exits 2 without sending a request when `DOOR_TARGET_KEY` is unset. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-REFUSE` |
| TC-7 | The handshake line reads `handshake: FAIL DOOR_HTTP HTTP 500` when the candidate's door answers HTTP 500. | AC-2 | error | `pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-REFUSE` |

## READING LIST (canonical pattern first)

- packages/archive/src/door/endpoint.ts :199-282 — what tools/list advertises: catalog rows, then dispositions marked listed; aliases and the reserved name unlisted
- packages/archive/src/door/endpoint.ts :305-380 — blank PUBLIC_DOCS_ORIGIN throws before the key check (the broken candidate); stateless transport
- packages/archive/src/door/catalog.ts :195-358 — the 14 served rows the expected set is read from
- packages/archive/src/door/dispositions.ts :100-160 — the `listed` flag that decides which retired names tools/list shows
- packages/archive/src/door/reserved-denials.ts :1-44 — delete_document: the denial-only name and its archive:write scope
- packages/archive/src/door/admission.ts :52-77 — scope refusal comes first, so a read key gets KEY_SCOPE_MISSING
- packages/archive/tests/harness/door-harness.ts :365-517 — DOOR_TARGET_URL switch, connectClient and rawPost the check's calls mirror
- packages/archive/tests/sprint-01/door021-preview.e2e.test.ts :40-100 — how a lane drives the real pinned wrangler as a subprocess and asserts its output
- packages/archive/scripts/check-deploy-migrations.mjs :1-60 — the existing deploy-check script shape: one line per environment, a failing exit code
- packages/archive/package.json :1-20 — scripts block the new `check:candidate-door` joins
- AGENTS.md :29-90 — the value-free secret index the new key names join
- AGENTS.md :340-400 — today's archive deploy procedure: `wrangler deploy` with no candidate check
- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md :95-103 — pre-promotion lane: door contract suite against the candidate version's preview URL with real bindings
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md :93-106 — CAP-DEPL-01 hops: versions upload, door contract and monitor probe on the version URL, promotion

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/scripts/candidate-door.ts (NEW)
- packages/archive/package.json (MODIFY)
- packages/archive/tests/sprint-06/candidate-door.test.ts (NEW)
- AGENTS.md (MODIFY)

**WRITE-PROHIBITED**

- packages/archive/src/** - the door is read as the expected surface, never changed by this task
- packages/archive/wrangler.jsonc - SHIP-001's; it adds `preview_urls: true`
- packages/archive/scripts/promote-archive.mjs - SHIP-001's; it runs this check as a command
- packages/archive/tests/harness/** - shared helpers are used as they are
- packages/archive/tests/sprint-01/** and packages/archive/tests/sprint-02/** - earlier sprints' tests, not superseded
- packages/monitor/** - MON-001, DPRB-001 and MON-003's
- .env - the operator's file; gate step 13 appends the key there and no task writes it

**EXCLUSIVE RESOURCES:** `deploy:holocron-archive`

## CAPABILITY CHAIN

- **touches**: CAP-DEPL-01
- **prd**: UC-ARCH-05 AC-2, T-ARCH-020 (a deliberately broken archive deploy is rejected), 09-capability-chains.md CAP-DEPL-01 (door contract suite + monitor probe against the version URL), 11-e2e-testing.md CI lanes: pre-promotion (door contract suite against the candidate version's preview URL with real bindings)
- **provide**: `pnpm -C packages/archive run check:candidate-door <version-url>/mcp` with env `DOOR_TARGET_KEY`: exit 0 = PASS, 1 = FAIL, 2 = usage. Output lines `default deny|handshake|stateless|catalog|admission: ok …|FAIL …`, then `candidate door: PASS|FAIL`. SHIP-001 runs it as a command (steps 18, 25); a person runs it alone on any door address (steps 20, 38).
- **provide**: the production `promotion` door client (`archive:read` only), whose secret the gate step writes into the ignored `.env` as `HOLO_KEY_PROMOTION`
- **consume**: Sprint 01's preview stack (DOOR-021) and the Version Preview URLs Cloudflare serves for its versions: `https://<first 8 hex of version id>-holocron-archive-preview.justin-d51.workers.dev`, live today
- **consume**: Sprint 01 `bin/holo clients issue|revoke --env preview` (DOOR-007, DOOR-008)
- **consume**: the door's catalog, dispositions and reserved denial in the checkout (Sprint 01 and Sprint 02 code), read as the expected surface
- **boundary_contract**: Candidate check (DPRB-002 to SHIP-001): argv is one door URL ending `/mcp`, and env `DOOR_TARGET_KEY` holds the key. For a production candidate that URL is `https://<first 8 hex of version id>-holocron-archive.justin-d51.workers.dev/mcp`, it runs on production D1, and the key is `HOLO_KEY_PROMOTION` from `.env`. SHIP-001 promotes only on exit 0. On exit 1 or 2 it prints the check's lines and runs no `wrangler versions deploy`. The `catalog` line compares the door with THIS checkout's tool list, so it is meaningful only on an address that serves exactly one version built from this checkout: a Version Preview URL, or the Worker's own address once the candidate holds 100%. On the Worker's own address during a 10% or 50% split, Cloudflare routes each of the check's requests to either version, and a good update that changes the tool list would read `catalog: FAIL`.
- **boundary_contract**: Monitor parity: the check's `handshake` and `catalog` lines cover everything DPRB-001's door verdict requires (server `holocron-archive`, at least 1 tool). A candidate that passes therefore cannot trip the monitor's door probe the moment it takes traffic. If DPRB-001 later adds a criterion, this check adds it too.
- **boundary_contract**: No writes: the check's only tool call is the reserved `delete_document`, which has no executable handler. The check never needs a write-capable key, so it never observes `ARCHIVE_READ_ONLY`. The production write lock (`DOOR_MODE`) on a candidate is a deploy-config fact for the lead's gate to read from `wrangler versions view <id> --json`.

## DESIGN / CODE PATTERN

**References**

- ~/Projects/brain/docs/mcp-rules/transport.md (Streamable HTTP, stateless mode)
- ~/Projects/brain/docs/mcp-rules/security.md (bearer handling, never log the key)
- ~/Projects/brain/docs/mcp-rules/testing.md (SDK client against the real transport)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md (CI lanes: pre-promotion)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md (CAP-DEPL-01)

**Interaction notes**

- SDK AND TRANSPORT: the official `@modelcontextprotocol/sdk` 1.30.0, the door's own pin, as a Streamable HTTP client. The door is stateless (`sessionIdGenerator: undefined`, endpoint.ts lines 374-377). FastMCP is not involved: this is a client of an existing server. Auth is the door's Sprint 01 model, a named bearer key resolved per request (DOOR-005), not OAuth.
- UPLOAD OUTPUT: `wrangler versions upload` prints `Worker Version ID: <uuid>` and, while the Worker's subdomain has previews enabled, `Version Preview URL: https://<first 8 hex>-<worker>.justin-d51.workers.dev` (node_modules/wrangler/wrangler-dist/cli.js lines 151157-151169). The check's URL is that value plus `/mcp`. A missing `Version Preview URL:` line fails the case by name, because SHIP-001 sets `preview_urls: true` in wrangler.jsonc to keep it.
- ACTIVE VERSION: read it with `pnpm exec wrangler deployments list --env preview --json` from `packages/archive`. Take the last entry's `versions` with `percentage` 100.
- RAW ANSWERS: the door's transport requires `accept: application/json, text/event-stream` on every POST, and with `text/event-stream` it answers an SSE body (`event: message` / `data: {…}`). The raw `stateless` check reads the `data:` line. The `default deny` 401 is plain JSON `{code, message, action}` with `www-authenticate: Bearer` (auth.ts lines 183-200).
- STALE FIXTURE: Cloudflare keeps the last 100 versions of a Worker. If `f60ab3fc-754b-42af-a367-cdf0bc7e3100` has aged out of `wrangler versions list --env preview`, the case fails with `fixture version f60ab3fc no longer retained`, and the task stops and reports it. Never substitute a version picked at run time.
- RUNTIME: `bun scripts/candidate-door.ts` (bun 1.4.2 on the operator's Mac) imports the catalog's TypeScript with extensionless imports. A planning-time run of `bun -e` imported `catalog.ts` and `dispositions.ts` and counted 14 rows, 36 listed and 6 unlisted. Use only `node:` and web-standard APIs, no `Bun.*`, so the root `tsgo --noEmit` checks it.
- PNPM ARGS: pnpm 10.32.1 strips a leading `--` before a script's arguments, measured with a scratch package. The check still ignores a literal `--`, because SHIP-001's `promote` may forward one.

**Pattern:**

```ts
const url = process.argv.slice(2).find((a) => a !== '--');
const key = process.env.DOOR_TARGET_KEY;
if (!url) fail2('usage: check:candidate-door <door url ending /mcp> (key in env DOOR_TARGET_KEY)');
if (!key) fail2('DOOR_TARGET_KEY is not set');
const expected = new Set([...catalog.map((r) => r.name), ...dispositions.filter((d) => d.listed).map((d) => d.name)]);
lines.push(await defaultDeny(url));            // raw POST, no Authorization
const client = await handshake(url, key);       // SDK Client.connect; FAIL <reason> <detail>
lines.push(client ? await stateless(url, key) : 'stateless: FAIL not reached');
lines.push(client ? await catalogLine(client, expected) : 'catalog: FAIL not reached');
lines.push(client ? await admission(client) : 'admission: FAIL not reached'); // delete_document only
console.log([...lines, `candidate door: ${lines.every((l) => / ok( |$)/.test(l)) ? 'PASS' : 'FAIL'}`].join('\n'));
```

**Pattern source:** packages/archive/tests/harness/door-harness.ts:478-517; packages/archive/scripts/check-deploy-migrations.mjs:1-60

**Anti-pattern:** A literal tool list; a key read from argv; a `store_document` call to test admission; stopping at the first failure; a check that only asks whether the URL answers 200; any `wrangler versions deploy` in a proof.

## AGENT INSTRUCTIONS (TDD Flow)

Read `catalog.ts`, `dispositions.ts`, `reserved-denials.ts` and `endpoint.ts` as Sprint 01 and Sprint 02 left them, and `holo-cli.ts` for `holo()`. Write `tests/sprint-06/candidate-door.test.ts` first and run both verify commands. On base they fail because `pnpm run check:candidate-door` answers `ERR_PNPM_NO_SCRIPT`. Save the RED output in the orchestrator's evidence root for this task and cycle, never under a repo path outside WRITE-ALLOWED. Then write `scripts/candidate-door.ts`, add `"check:candidate-door": "bun scripts/candidate-door.ts"` to `packages/archive/package.json` `scripts`, and add `HOLO_KEY_PROMOTION` (a read-only archive door key for the pre-promotion check, issued by `holo clients issue promotion`) to the value-free secret index in AGENTS.md. Turn both cases GREEN and save that output in the same evidence root. Each case needs the operator's Cloudflare login. Without it, wrangler's own words fail the case, never a skip.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-PASS` | exit 0 | the good candidate's Version Preview URL with a fresh `dcand-<run>` key prints `default deny: ok 401 KEY_UNKNOWN`, `handshake: ok holocron-archive`, `stateless: ok no mcp-session-id`, `catalog: ok 50 tools`, `admission: ok KEY_SCOPE_MISSING archive:write`, `candidate door: PASS`, exit 0, and the preview Worker's active version is unchanged |
| GREEN AC-2 | `pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-REFUSE` | exit 0 | the candidate uploaded with `--var 'PUBLIC_DOCS_ORIGIN: '` prints `default deny: FAIL expected HTTP 401 KEY_UNKNOWN, got HTTP 500`, `handshake: FAIL DOOR_HTTP HTTP 500` and `candidate door: FAIL`, and exits 1. `https://f60ab3fc-holocron-archive-preview.justin-d51.workers.dev/mcp` prints `default deny: ok`, `handshake: ok holocron-archive`, a `catalog: FAIL missing …` line and `candidate door: FAIL`, and exits 1. A run without `DOOR_TARGET_KEY` exits 2 with `DOOR_TARGET_KEY is not set`. |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/scripts/candidate-door.ts packages/archive/package.json packages/archive/tests/sprint-06/candidate-door.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules and tests compile under the root `tsgo --noEmit` |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where no listed zone imports a package it is not allowed to |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: The check is an MCP client contract against the door's own surface: refusal without a key, the handshake, the stateless transport, the advertised tool list and the admission refusal. That is the MCP suite's domain. The upload, staged traffic and rollback around it are SHIP-001's.

## EVIDENCE GATES

- RED and GREEN logs in the orchestrator's evidence root for DPRB-002
- the GREEN log holds the good candidate's five `ok` lines and `candidate door: PASS`, the broken candidate's `default deny: FAIL … HTTP 500` and `handshake: FAIL DOOR_HTTP HTTP 500`, the stale version's `catalog: FAIL missing …`, and the two `(100%)` version ids before and after each upload
- no log line holds a `holo_` secret
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- Both cases ran against real uploaded preview versions and the real Sprint 01 version `f60ab3fc`, with clients issued and revoked by the real `holo`
- The expected tool set comes from `catalog.ts` and `dispositions.ts` at run time, not from a literal
- The only `tools/call` in the script is `delete_document`
- `DOOR_TARGET_KEY` is never read from argv and never printed
- No proof ran `wrangler versions deploy`, and the preview Worker's `(100%)` version id was unchanged after every upload
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** none
- **Blocks:** none

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/mcp-rules/README.md
- ~/Projects/brain/docs/mcp-rules/transport.md
- ~/Projects/brain/docs/mcp-rules/security.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

OWNER QUESTIONS: OPEN owner question (SPRINT.md, question 4): may the plan add the two read-only production door clients `monitor` and `promotion`? Until it is answered no gate step issues either client. This task's own proofs run only on the preview door with run-scoped clients, so they do not wait on it. OPEN owner question (SPRINT.md, question 2): the 60-minute production drill window. Gate steps 18, 20, 25 and 38 touch production inside it; nothing in this task's own proofs touches production.

GATE STEPS that exercise this task: 13 (issues the `promotion` client into `.env` as `HOLO_KEY_PROMOTION`), 18 (SHIP-001's `promote` refuses the broken candidate and prints this check's `default deny: FAIL …`, `handshake: FAIL DOOR_HTTP HTTP 500` and `candidate door: FAIL`), 20 (this check alone on the production door, grepping the four version-independent lines), 25 (`candidate door: PASS` at each traffic step), 38 (the door broken by hand past the gate: `handshake: FAIL DOOR_HTTP HTTP 500`). Every literal in AC-1 and AC-2 matches those steps.

FUSION RULINGS folded in. F2: SHIP-001 owns FLOW-ARCH05-broken-deploy-previous-serves, and its broken upload is this task's `--var 'PUBLIC_DOCS_ORIGIN: '`. F7: this task stays its own record. SHIP-001 runs it as a command, so there is no `depends_on` edge, and SHIP-001's proofs name this check as the output they test against. F9: the exclusive token is `deploy:holocron-archive`, which covers both archive Workers. Repair: SHIP-001 runs this check on the candidate's Version Preview URL after 10% and 50%, and on the Worker's own address only after 100% plus 30 seconds, because the `catalog` line is checkout-relative.

PROMOTION KEY: for a production candidate the version address runs on production D1, so the key is the `promotion` client's (gate step 13), mapped by SHIP-001 into `DOOR_TARGET_KEY`. This task's proofs never need it: they run on preview versions with run-scoped preview clients.

RESIDUAL: each run leaves one revoked `dcand-<run>` row in `holo clients list --env preview`, because the CLI has no DELETE, and two never-deployed tagged versions in the preview Worker's version list. This is the same residual Sprint 01 recorded for DOOR-018.

MCP RULES: `~/Projects/brain/docs/mcp-rules/transport.md` line 80 says the official SDK needs Node APIs that Workers lack. This repo's door already runs SDK 1.30.0 on workerd, so this task follows the repo, not that line.

STANDING REVIEW: security-reviewer covers this task, because it handles a production read key (`promotion` in `.env`, read only from `DOOR_TARGET_KEY`). The task's reviewer stays mcp-reviewer.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DPRB-002",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "good_candidate_preview": {
   "description": "a healthy candidate uploaded from the task's checkout by the case itself with `pnpm -C packages/archive exec wrangler versions upload --env preview --tag dprb-good-<run> --message \"DPRB-002 healthy candidate, never deploy\"`, whose output line `Version Preview URL: https://<8 hex>-holocron-archive-preview.justin-d51.workers.dev` is read; a client `dcand-<run>` issued with `bin/holo clients issue dcand-<run> --scopes archive:read --env preview`; and the preview Worker's active version id read from `wrangler deployments list --env preview` before the upload",
   "seed_method": "cli",
   "records": [
    "the upload prints `Worker Version ID:` and `Version Preview URL:` lines",
    "the checkout's catalog.ts lists 14 served rows and dispositions.ts 36 listed retired names (50 at fcf04b190)"
   ]
  },
  "broken_candidate_preview": {
   "description": "a deliberately broken candidate uploaded by the case with `pnpm -C packages/archive exec wrangler versions upload --env preview --var 'PUBLIC_DOCS_ORIGIN: ' --tag dprb-broken-<run> --message \"DPRB-002 deliberately broken candidate, never deploy\"`. The upload itself succeeds. Every `/mcp` request to its Version Preview URL answers HTTP 500, because `doorPublicDocsOrigin` throws before the key check (endpoint.ts lines 314-322, the Sprint 01 DOOR-REQUIRED-VARS guard)",
   "seed_method": "cli",
   "records": [
    "the upload exits 0 and prints a `Version Preview URL:` line",
    "a keyless POST to that URL's `/mcp` answers HTTP `500`",
    "the value is one space, which wrangler 4.127.1 keeps as is (`collectPlainTextVars` splits at the first `:` and does not trim), and the door trims it to empty and throws"
   ]
  },
  "stale_candidate_preview": {
   "description": "the Sprint 01 preview version `f60ab3fc-754b-42af-a367-cdf0bc7e3100` (named in .tmp/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/sprint-goal-state.json `deploys`), still served at `https://f60ab3fc-holocron-archive-preview.justin-d51.workers.dev/mcp` with the preview D1 bound. Its door predates TOOL-001, so its tools/list differs from the checkout's catalog",
   "seed_method": "cli",
   "records": [
    "a keyless POST to `https://f60ab3fc-holocron-archive-preview.justin-d51.workers.dev/mcp` answers HTTP `401` `KEY_UNKNOWN` (observed 2026-11-04)",
    "`wrangler versions view f60ab3fc-754b-42af-a367-cdf0bc7e3100 --env preview` exits 0"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a healthy candidate uploaded to `holocron-archive-preview` from the task's checkout with `--tag dprb-good-<run>`, a fresh preview client `dcand-<run>` (`archive:read`), and the preview Worker's `(100%)` version id read before the upload WHEN the case runs `DOOR_TARGET_KEY=<the dcand-<run> secret> pnpm -C packages/archive run check:candidate-door <Version Preview URL>/mcp` THEN it prints `default deny: ok 401 KEY_UNKNOWN`, `handshake: ok holocron-archive`, `stateless: ok no mcp-session-id`, `catalog: ok 50 tools` (catalog.ts rows plus listed dispositions.ts rows at the checkout), `admission: ok KEY_SCOPE_MISSING archive:write` and `candidate door: PASS`, exits 0, and `wrangler deployments list --env preview` shows the same `(100%)` version id as before the upload",
   "maps_to_ac": null,
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-06/candidate-door.test.ts",
   "test_function": "CANDIDATE-DOOR-PASS",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-PASS",
   "positive_example": "the good candidate's Version Preview URL with a fresh `dcand-<run>` key prints `default deny: ok 401 KEY_UNKNOWN`, `handshake: ok holocron-archive`, `stateless: ok no mcp-session-id`, `catalog: ok 50 tools`, `admission: ok KEY_SCOPE_MISSING archive:write`, `candidate door: PASS`, exit 0, and the preview Worker's active version is unchanged",
   "red_input": "on base `check:candidate-door` is not a script in packages/archive/package.json, so `pnpm run` exits non-zero with `ERR_PNPM_NO_SCRIPT` and the case is red. A check that compares tools/list with a literal list also fails, because its count does not equal catalog.length plus the listed dispositions.",
   "test_tier": "integration",
   "verification_service": "real `wrangler versions upload --env preview` to the operator's Cloudflare account (real Worker versions of `holocron-archive-preview`, real D1 `holocron-archive-preview` bindings, served at their real Version Preview URLs), real `bin/holo clients issue|revoke --env preview`, and the real `bun scripts/candidate-door.ts` check driving the official MCP SDK client",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real `wrangler versions upload --env preview` to the operator's Cloudflare account (real Worker versions of `holocron-archive-preview`, real D1 `holocron-archive-preview` bindings, served at their real Version Preview URLs), real `bin/holo clients issue|revoke --env preview`, and the real `bun scripts/candidate-door.ts` check driving the official MCP SDK client",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the check is a stub that prints PASS without contacting the candidate URL",
      "the check compares tools/list with a hardcoded or empty list instead of the checkout's catalog",
      "the candidate URL is disconnected, so no handshake completes",
      "the upload deployed the candidate, so the preview Worker's active version changed"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "api_response"
     ],
     "examples": [
      "check stdout: `default deny: ok 401 KEY_UNKNOWN` … `catalog: ok 50 tools` … `candidate door: PASS`",
      "`wrangler deployments list --env preview` naming the same active version before and after"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a version uploaded from this checkout is judged on its own URL by a real MCP client: refusal without a key, a handshake with the door's name, no session, exactly the catalog's tool names, and a scope refusal, and that judging it never gives it traffic",
     "examples": [
      "a bun script importing catalog.ts and dispositions.ts and driving the SDK Client against argv[2]"
     ]
    },
    "cases": [
     {
      "start_ref": "good_candidate_preview",
      "action": {
       "actor": "cli_user",
       "steps": [
        "upload the good candidate and read its Version Preview URL",
        "run `DOOR_TARGET_KEY=<dcand-<run> secret> pnpm -C packages/archive run check:candidate-door <Version Preview URL>/mcp`",
        "read `wrangler deployments list --env preview` again, then revoke `dcand-<run>`"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code `0`",
        "stdout line `candidate door: PASS`",
        "stdout line `catalog: ok 50 tools`, where 50 equals catalog.length plus the listed dispositions at the checkout",
        "stdout line `admission: ok KEY_SCOPE_MISSING archive:write`",
        "`wrangler deployments list --env preview` shows the same `(100%)` version id before and after the upload"
       ],
       "must_not_observe": [
        "`candidate door: FAIL`",
        "`catalog: ok 0 tools`",
        "a new active preview version at `(100%)`"
       ]
      }
     }
    ],
    "primary": true
   }
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN a broken candidate uploaded with `--var 'PUBLIC_DOCS_ORIGIN: '` and `--tag dprb-broken-<run>`, the Sprint 01 preview version `f60ab3fc` at its own Version Preview URL, and the same `dcand-<run>` key WHEN the case runs the check on each address, and once more on the good address with `DOOR_TARGET_KEY` unset THEN the broken candidate prints `default deny: FAIL expected HTTP 401 KEY_UNKNOWN, got HTTP 500`, `handshake: FAIL DOOR_HTTP HTTP 500` and `candidate door: FAIL` and exits 1, with the preview Worker's `(100%)` version id unchanged; `f60ab3fc` prints `default deny: ok 401 KEY_UNKNOWN`, `handshake: ok holocron-archive`, a `catalog: FAIL` line naming at least 1 missing tool and `candidate door: FAIL` and exits 1; with no key the check prints `DOOR_TARGET_KEY is not set` on stderr, sends no request and exits 2",
   "maps_to_ac": null,
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-06/candidate-door.test.ts",
   "test_function": "CANDIDATE-DOOR-REFUSE",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-REFUSE",
   "positive_example": "the candidate uploaded with `--var 'PUBLIC_DOCS_ORIGIN: '` prints `default deny: FAIL expected HTTP 401 KEY_UNKNOWN, got HTTP 500`, `handshake: FAIL DOOR_HTTP HTTP 500` and `candidate door: FAIL`, and exits 1. `https://f60ab3fc-holocron-archive-preview.justin-d51.workers.dev/mcp` prints `default deny: ok`, `handshake: ok holocron-archive`, a `catalog: FAIL missing …` line and `candidate door: FAIL`, and exits 1. A run without `DOOR_TARGET_KEY` exits 2 with `DOOR_TARGET_KEY is not set`.",
   "red_input": "a check that only asks whether the URL answers passes the broken candidate on its 500 status. A check without the catalog comparison passes `f60ab3fc`. A check that exits 0 with a warning lets either through. Each makes the case red.",
   "test_tier": "integration",
   "verification_service": "real `wrangler versions upload --env preview` to the operator's Cloudflare account (real Worker versions of `holocron-archive-preview`, real D1 `holocron-archive-preview` bindings, served at their real Version Preview URLs), real `bin/holo clients issue|revoke --env preview`, and the real `bun scripts/candidate-door.ts` check driving the official MCP SDK client",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real `wrangler versions upload --env preview` to the operator's Cloudflare account (real Worker versions of `holocron-archive-preview`, real D1 `holocron-archive-preview` bindings, served at their real Version Preview URLs), real `bin/holo clients issue|revoke --env preview`, and the real `bun scripts/candidate-door.ts` check driving the official MCP SDK client",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the check is a stub that always prints PASS",
      "the check stops at the first failure and exits 0",
      "the catalog comparison is skipped, so the stale door passes",
      "the candidate URL is disconnected, so the check cannot say which check failed"
     ]
    },
    "evidence": {
     "forms": [
      "stdout"
     ],
     "examples": [
      "check stdout `default deny: FAIL expected HTTP 401 KEY_UNKNOWN, got HTTP 500` … `candidate door: FAIL` and exit code 1"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a candidate whose door is broken, or serves a different tool set than the checkout declares, is refused with the failing check named and a non-zero exit, while the active version is unchanged",
     "examples": [
      "each check runs and prints its own line; the verdict is the AND of all five"
     ]
    },
    "cases": [
     {
      "start_ref": "broken_candidate_preview",
      "action": {
       "actor": "cli_user",
       "steps": [
        "upload the broken candidate and read its Version Preview URL",
        "run `DOOR_TARGET_KEY=<dcand-<run> secret> pnpm -C packages/archive run check:candidate-door <broken URL>/mcp`",
        "read `wrangler deployments list --env preview` again"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code `1`",
        "stdout line `default deny: FAIL expected HTTP 401 KEY_UNKNOWN, got HTTP 500`",
        "stdout line `handshake: FAIL DOOR_HTTP HTTP 500`",
        "stdout line `candidate door: FAIL`",
        "`wrangler deployments list --env preview` shows the same `(100%)` version id before and after the upload"
       ],
       "must_not_observe": [
        "`candidate door: PASS`",
        "exit code `0`"
       ]
      }
     },
     {
      "start_ref": "stale_candidate_preview",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `DOOR_TARGET_KEY=<dcand-<run> secret> pnpm -C packages/archive run check:candidate-door https://f60ab3fc-holocron-archive-preview.justin-d51.workers.dev/mcp`"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code `1`",
        "stdout line `default deny: ok 401 KEY_UNKNOWN`",
        "stdout line `handshake: ok holocron-archive`",
        "a `catalog: FAIL` line naming at least 1 missing tool name from the checkout's catalog or dispositions",
        "stdout line `candidate door: FAIL`"
       ],
       "must_not_observe": [
        "`catalog: ok`",
        "`candidate door: PASS`",
        "an empty stdout"
       ]
      }
     },
     {
      "start_ref": "good_candidate_preview",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `pnpm -C packages/archive run check:candidate-door <good Version Preview URL>/mcp` with `DOOR_TARGET_KEY` unset"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code `2`",
        "stderr line `DOOR_TARGET_KEY is not set`"
       ],
       "must_not_observe": [
        "`candidate door: PASS`",
        "a `default deny:` line (no request is sent)"
       ]
      }
     }
    ],
    "primary": false
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The check exits 0 when given the good candidate's Version Preview URL and an active preview key.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-PASS",
   "positive_example": "the good candidate's Version Preview URL with a fresh `dcand-<run>` key exits 0"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The `catalog:` line's tool count equals catalog.length plus the listed dispositions when the candidate was uploaded from the checkout.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-PASS",
   "positive_example": "`catalog: ok 50 tools` at fcf04b190, where catalog.ts holds 14 rows and dispositions.ts 36 rows with `listed: true`"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The preview Worker's active version id is identical before and after a candidate upload.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-PASS",
   "positive_example": "the `(100%)` version id read from `wrangler deployments list --env preview --json` is the same string before and after the upload"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The check exits 1 with `default deny: FAIL` naming `HTTP 500` when the candidate was uploaded with a blank `PUBLIC_DOCS_ORIGIN`.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-REFUSE",
   "positive_example": "the candidate uploaded with `--var 'PUBLIC_DOCS_ORIGIN: '` prints `default deny: FAIL expected HTTP 401 KEY_UNKNOWN, got HTTP 500` and exits 1"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The check prints a `catalog: FAIL` line when the URL is version `f60ab3fc`'s Version Preview URL.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-REFUSE",
   "positive_example": "`https://f60ab3fc-holocron-archive-preview.justin-d51.workers.dev/mcp` prints `catalog: FAIL missing …` and exits 1"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The check exits 2 without sending a request when `DOOR_TARGET_KEY` is unset.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-REFUSE",
   "positive_example": "a run with `DOOR_TARGET_KEY` unset prints `DOOR_TARGET_KEY is not set` on stderr and exits 2"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "The handshake line reads `handshake: FAIL DOOR_HTTP HTTP 500` when the candidate's door answers HTTP 500.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/candidate-door.test.ts -t CANDIDATE-DOOR-REFUSE",
   "positive_example": "the candidate uploaded with `--var 'PUBLIC_DOCS_ORIGIN: '` prints `handshake: FAIL DOOR_HTTP HTTP 500`"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/scripts/candidate-door.ts (NEW)",
   "packages/archive/package.json (MODIFY)",
   "packages/archive/tests/sprint-06/candidate-door.test.ts (NEW)",
   "AGENTS.md (MODIFY)"
  ],
  "write_prohibited": [
   "packages/archive/src/** - the door is read as the expected surface, never changed by this task",
   "packages/archive/wrangler.jsonc - SHIP-001's; it adds `preview_urls: true`",
   "packages/archive/scripts/promote-archive.mjs - SHIP-001's; it runs this check as a command",
   "packages/archive/tests/harness/** - shared helpers are used as they are",
   "packages/archive/tests/sprint-01/** and packages/archive/tests/sprint-02/** - earlier sprints' tests, not superseded",
   "packages/monitor/** - MON-001, DPRB-001 and MON-003's",
   ".env - the operator's file; gate step 13 appends the key there and no task writes it"
  ]
 },
 "exclusive_resources": [
  "deploy:holocron-archive"
 ],
 "integration_obligations": []
}
-->

## Handoff

```json
{
  "task": "DPRB-002",
  "commit_sha": "d307d3610206ba55d6d62c898c180dc92868713e",
  "done": "DPRB-002 landed as a new operator command, `pnpm -C packages/archive run check:candidate-door <door url>/mcp` (`bun scripts/candidate-door.ts`), which judges one uploaded archive version on its own Version Preview URL through five named checks — `default deny` (keyless initialize answers 401 KEY_UNKNOWN with a bearer challenge), `handshake` (official MCP SDK 1.30.0 Client over StreamableHTTPClientTransport against serverInfo `holocron-archive` with the tools capability, failing in DPRB-001's words DOOR_HTTP/DOOR_KEY_REFUSED/DOOR_UNREACHABLE/DOOR_NOT_MCP), `stateless` (raw initialize with the key answers 200 and sets no mcp-session-id), `catalog` (`client.listTools()` equals this checkout's catalog.ts rows plus the dispositions.ts rows marked listed — 50 — read from those modules at run time, never a literal), and `admission` (the only tools/call is the reserved delete_document with a read-only key, answering isError naming KEY_SCOPE_MISSING and archive:write) — printing one line per check plus `candidate door: PASS|FAIL`, exit 0/1, and exit 2 on usage or a missing DOOR_TARGET_KEY before any request. Two integration cases drive real services only: `wrangler versions upload --env preview` for a healthy candidate and for a candidate uploaded with `--var 'PUBLIC_DOCS_ORIGIN: '` (whose door answers 500), the still-served Sprint 01 version f60ab3fc at its own URL (whose tool list predates TOOL-001), clients issued and revoked through `holo()`/`bin/holo clients … --env preview`, and the preview Worker's (100%) version id asserted identical before and after every upload. AGENTS.md gained the value-free HOLO_KEY_PROMOTION entry. Both AC verifies exit 0 with the check's five lines and verdict in the log; root lint, typecheck and boundaries pass; `git diff --name-only` is exactly the WRITE-ALLOWED set.",
  "deviations": [
    "AC-1's verify ran four times, not once: the RED run at base (ERR_PNPM_NO_SCRIPT), a first green attempt that failed because the test's line reader did not filter pnpm's two-line script banner, a green pass that produced a log with no check lines because this Vitest lane swallows `console.log` on a passing test, and the final green run after switching the evidence printer to `process.stdout.write`. The green log on file is the final run. AC-2's verify ran twice: RED at base, then green.",
    "AC-2 uploads its own healthy candidate in addition to the broken one, so the missing-key case is self-contained when the case runs alone under `-t CANDIDATE-DOOR-REFUSE` (the case list's `start_ref: good_candidate_preview`); that makes three candidate uploads per full verify, each tagged `dprb-good-<run>`/`dprb-broken-<run>` with a never-deploy message.",
    "Two exploratory uploads (`--tag dprb-probe1`, `--tag dprb-probe2`) were made before the cases existed, to confirm the upload output shape, the version-URL 401/500 answers and the SDK error class; both are never-deployed residual versions in the preview Worker and neither is used as evidence.",
    "The stale-fixture retention rule in NOTES (\"if f60ab3fc has aged out of `wrangler versions list`\") was applied as `versions view` exit 0, because the version is retained but paginated out of the list's first page."
  ],
  "concerns": [
    "`pnpm run` prefixes a two-line banner (`> @holocron/archive@0.1.0 check:candidate-door` and `> bun scripts/candidate-door.ts \"<url>\"`) on stdout, so any gate step that greps the command's raw stdout must either match the labelled lines only or run `bun scripts/candidate-door.ts` directly; SHIP-001 should know this before it greps steps 18 and 38.",
    "The stale version's line currently reads `catalog: FAIL missing 43: …; extra 0: `; the exact count follows the checkout's catalog, so it will drift as tools are added — the case asserts only that the count is positive and that a named missing tool belongs to this checkout's expected set, which is the property that matters.",
    "Cloudflare's version retention is a rolling window; if f60ab3fc ages out the REFUSE case fails with the named message `fixture version f60ab3fc no longer retained`, which needs a planner re-fixture rather than a run-time substitute (the task forbids substituting a version picked at run time).",
    "The check cannot separate \"door healthy, key revoked\" from \"door broken\" beyond the `DOOR_KEY_REFUSED <code>` line, which is DPRB-001's contract and is deliberate; it never prints the key or any header that holds it.",
    "Every run leaves a revoked `dcand-<run>` row in `holo clients list --env preview` (the CLI has no DELETE) and two never-deployed tagged versions in the preview Worker's version list — the residual the task's NOTES already record for DOOR-018."
  ],
  "findings": [
    "A Version Preview URL is a real door address: a keyless POST to `https://<8hex>-holocron-archive-preview.justin-d51.workers.dev/mcp` answers 401 `KEY_UNKNOWN` with `www-authenticate: Bearer`, and a keyed initialize answers 200 `text/event-stream` with `data: {\"result\":{…,\"serverInfo\":{\"name\":\"holocron-archive\"}}}` and no `mcp-session-id`.",
    "The broken candidate (`--var 'PUBLIC_DOCS_ORIGIN: '`) throws in `doorPublicDocsOrigin` before the key check, so every `/mcp` request answers HTTP 500 — including the keyless one — which is exactly what makes the `default deny` line the first to catch it.",
    "The Sprint 01 version f60ab3fc is still served and retained (`versions view` exits 0, keyless POST answers 401 KEY_UNKNOWN) but no longer appears in the first page of `wrangler versions list --env preview`, which holds 10 entries.",
    "Its tool list is a strict subset of this checkout's 50 names — 7 served, 43 missing, 0 extra — so `catalog` alone catches it while `default deny`, `handshake`, `stateless` and `admission` all read ok.",
    "DPRB-001's `listTools()` ban does not carry over: this check runs on Bun, not workerd, and `listTools()` is required here because it compiles every advertised outputSchema.",
    "Asserting the preview Worker's active version before and after every upload proved that `wrangler versions upload` never takes traffic: it stayed 09834e70-5002-471a-b0e8-788ad4d67179 across all uploads and checks."
  ],
  "scope_impact": [
    {
      "target": "DPRB-002",
      "found": "Archive versions shipped with a plain `wrangler deploy` and nothing judged a version before it took traffic, so a deliberately broken archive update could only be discovered after promotion.",
      "change": "`packages/archive/scripts/candidate-door.ts` (new) plus the `check:candidate-door` script and `packages/archive/tests/sprint-06/candidate-door.test.ts` (new) now judge one uploaded version on its own Version Preview URL and exit non-zero on any failed check, and `AGENTS.md` records the value-free `HOLO_KEY_PROMOTION` name the pre-promotion check reads from `DOOR_TARGET_KEY` — committed as c9dec0e3e623b6426902832b49cf49259ccde051."
    }
  ],
  "feedback": [
    "Keep the observation-printing pattern in this lane: `process.stdout.write` is visible in a passing Vitest run's log while `console.log` is swallowed, and a passing run whose log holds no evidence does not satisfy an evidence gate.",
    "The `default deny` check is the highest-value line of the five: it catches a misconfigured candidate (missing var or binding) before the SDK client is even built, and it is the line the gate steps quote for a 500.",
    "For SHIP-001's promote step: read the check's labelled lines rather than the whole stdout, and treat any non-zero exit (1 or 2) as \"do not run `wrangler versions deploy`\"."
  ]
}
```
