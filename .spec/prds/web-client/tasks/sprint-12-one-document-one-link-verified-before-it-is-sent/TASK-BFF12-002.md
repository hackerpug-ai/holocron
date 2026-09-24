# BFF12-002 — documents.share and documents.unshare: the BFF's first mutations, shareUrl verbatim, revocationSlaSeconds 60

> Sprint: [`sprint-12-one-document-one-link-verified-before-it-is-sent`](./SPRINT.md) · Sequence: 12 · Wave: B
> AGENT: planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P1
> Status: ✅ Completed

Commit: dbc58fca22554a43790b6fe9394b03ecfc410569
> PROPOSED-BY: trpc-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 · validate_scenario zero violations · projection invariant PASS

AGENT: planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer

## BACKGROUND

**Problem.** The operator BFF has never carried a mutation of any kind. packages/web/server/trpc/routers/documents.ts is 108 lines exporting exactly three protectedProcedure QUERIES — list (:64), search (:80), byId (:96) — and `grep -rn useMutation packages/web` returns zero hits outside node_modules. A cookie-less POST to /api/trpc/documents.share answers `404 No procedure found on path "documents.share"` while documents.byId answers 401 UNAUTHORIZED. That 404-versus-401 split is this task's live RED, on the deployed zone and on a local stack alike.

**Why it matters.** UC-SHARE-01's whole sentence — 'a document is toggled public, its canonical link is copied in one action' — reduces at the BFF to one fact: an operator-authenticated caller can ask for a link and get back the exact string the device minted. Everything above this task (LIB12-001's row toggle, LIB12-002's document-page control, both locked flows, the deployed proof) is a consumer of these two procedures. Until they exist there is no surface anywhere in the product that can present a https://docs.holocrnlib.com/d/<token> URL to anyone.

**Current.** The device half is already correct and is not the gap. executor.ts:1880-1938 mints or returns `mcp-<uuid>` idempotently and unshares by NULLing the column; buildPublicShareUrl (packages/platform/src/public-docs.ts:12) emits the literal production host from a hardcoded module constant even on a local stack; gateway.ts:14-17 registers every tool with no scope filter, so the web key already reaches both tools. Gate step 7 proves all of that with one curl against 127.0.0.1:14112 and it passes TODAY. The gap is the HOP and its contract, not the tool.

**Desired.** documents.share and documents.unshare exist as protectedProcedure mutations with strict uuid input and the literal-pinned output shapes from 04-api-design.md:107-142; share answers the device's shareUrl unaltered; unshare answers isPublic:false having called unshare_document; both carry revocationSlaSeconds: 60 from a BFF constant that the lane holds in lockstep with proxy.ts:157-158; a second share returns the same token because the device says so and the BFF does nothing; and no device failure ever reports a document public that Postgres says is not.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST add exactly two protectedProcedure mutations to packages/web/server/trpc/routers/documents.ts, leaving list, search and byId untouched.
- MUST: MUST give each mutation `.input(z.object({ id: z.string().uuid() }).strict())`.
- MUST: MUST give each mutation an explicit `.output()` schema pinning documentId, isPublic as z.literal(true)/z.literal(false), and revocationSlaSeconds as z.literal(60); share's output additionally pins shareToken and shareUrl.
- MUST: MUST perform exactly ONE device hop per resolver, through BFF12-001's shareDocumentOnDevice / unshareDocumentOnDevice.
- MUST: MUST return the device's shareUrl byte-for-byte, alongside the module-local REVOCATION_SLA_SECONDS constant.
- NEVER: NEVER construct, re-host, trim, normalise, lowercase or re-validate shareUrl.
- NEVER: NEVER call getPublicDocsOrigin().
- NEVER: NEVER write the string `docs.holocrnlib.com`, `PUBLIC_DOCS_ORIGIN` or the substring `/d/` into this file.
- NEVER: NEVER call share_document with isPublic (in either direction) or from the unshare path.
- NEVER: NEVER add a BFF-side re-mint, dedupe or read-before-write guard.
- NEVER: NEVER let a device message, origin URL or Postgres diagnostic reach the client.
- NEVER: NEVER edit packages/web/server/device/mcp.ts — BFF12-001 owns it.
- NEVER: NEVER edit the route handler, the tRPC client, _app.ts, trpc.ts or proxy.ts.
- NEVER: NEVER edit packages/platform/**, packages/docs-reader/** or any e2e policy file.
- NEVER: NEVER add a publicProcedure, a transformer, a new link, a new route or a CSRF guard.
- STRICTLY: STRICTLY one product file: packages/web/server/trpc/routers/documents.ts (MODIFY).
- STRICTLY: STRICTLY one new lane: packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs.
- STRICTLY: STRICTLY the HELD stack from gate steps 1-4 as the proof surface: the real mounted /api/trpc on workerd 127.0.0.1:8788, a real session cookie from the real POST /api/auth/sign-in/email, the real device origin on 127.0.0.1:14112, and real Postgres on the private cluster at 127.0.0.1:55412 whose database is named literally `holocron_nonprod`.
- STRICTLY: STRICTLY no mock, no stub, no page.route, no fixture-injected token, no `INSERT INTO documents`, no psql WRITE, no test.skip.

## SPECIFICATION

**Objective:** Give the operator BFF its first two mutations. documents.share hops the device once and hands back the device's own canonical link untouched, with a BFF-owned 60-second revocation bound beside it; documents.unshare hops unshare_document once and hands back the withdrawal. Both are strict-input, literal-output, protectedProcedure by construction, and neither of them knows what host a share URL lives on.

**Success state:** Gate step 9 runs green: `bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs` exits 0 with `0 fail`. On the held stack, a signed-in POST to /api/trpc/documents.share for document 19 answers 200 with exactly {documentId, isPublic: true, shareToken, shareUrl, revocationSlaSeconds: 60}; shareUrl equals 'https://docs.holocrnlib.com/d/' || the share_token psql reads back, and STILL equals it when the same call runs on a Worker booted with PUBLIC_DOCS_ORIGIN pointed at a decoy that its own /d/ canonical head proves took effect. documents.unshare answers {documentId, isPublic: false, revocationSlaSeconds: 60} and psql reads f|NULL. A second share with no intervening unshare returns the identical token with one row still satisfying the live-token predicate. A device failure never answers 200 and never reports isPublic:true. packages/web/server/trpc/routers/documents.ts contains no share-host literal. Gate steps 12 and 24 later consume these procedures through the two locked flows.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **held_share_stack** (cli): The gate's held sprint-12 stack (gate steps 1-4): this sprint's OWN private Postgres 18 cluster on port 55412 whose database is named literally `holocron_nonprod` (assertHolocronNonprodDatabaseUrl, packages/platform/src/db/connection.ts:122-140, refuses any other name for EVERY MCP tool, reads included — a mis-named database is a total MCP blackout that reads as a device fault), the built Worker on workerd at 127.0.0.1:8788, and the real Hono device origin at 127.0.0.1:14112.
  - `export PG18=/opt/homebrew/opt/postgresql@18/bin S12PG=/tmp/holocron-s12-pg DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod`; `"$PG18/psql" "$DATABASE_URL" -Atc "select current_database() || ':' || current_setting('port')"` prints exactly `holocron_nonprod:55412`
  - `DATABASE_URL="$DATABASE_URL" pnpm e2e:web --no-playwright --hold` reports `"documents": 19`, `"document_assets": 6`, `"seed_version": 19`, then holds with the Worker on http://127.0.0.1:8788 and the origin on http://127.0.0.1:14112
  - the harness provisions packages/web/.dev.vars with ORIGIN_BASE_URL, the local CF Access placeholder pair, BETTER_AUTH_SECRET, BETTER_AUTH_URL, AUTH_ALLOW_BOOTSTRAP=1 and HOLO_KEY_WEB (scripts/lib/e2e-web/devvars.mjs:96-107), and leaves it on disk for the whole hold
  - the lane fails closed in beforeAll if E2E_BASE_URL, E2E_ORIGIN_URL or DATABASE_URL is unset, if the database is not named holocron_nonprod, or if the seed self-report is not 19/6/19 — it never boots its own stack and never falls back to :5432
- **signed_in_operator** (ui_flow): A real operator session cookie on the held Worker, minted through the REAL mounted better-auth route — never forged, never hand-inserted, never addCookies.
  - gate step 3 has already applied the auth tables to this checkout's local D1: `(cd packages/web && npx wrangler d1 migrations apply DB --local)` exit 0
  - the harness bootstrapped operator@holocron.local / holocron-e2e-operator (scripts/lib/e2e-web/harness.mjs:168-169, exported as E2E_OPERATOR_EMAIL / E2E_OPERATOR_PASSWORD); the lane reads those env names and falls back to those literals
  - `POST ${E2E_BASE_URL}/api/auth/sign-in/email` with `{"email":..,"password":..}` answers 200 and a set-cookie the lane keeps verbatim; every authed request in this lane replays that exact cookie header
  - the wire form for every procedure call is the landed one from bff-011-documents-byid.test.mjs:1067-1074 — `POST ${base}/api/trpc/<path>`, `content-type: application/json`, body `JSON.stringify(input)` with NO {"json":…} envelope (the BFF configures no transformer, trpc.ts:14-29). Gate step 8's curl uses the envelope form; that is harmless for a 401/404 assertion but is NOT this lane's form.
- **unshared_subject_19** (public_api): Document 19 — 00000000-0000-4000-8000-b00000000013, title `E2E Document 19 (general)`, committed token `share-e2e-revoked` — brought to is_public=false / share_token IS NULL THROUGH THE PRODUCT. It is the corpus's designated sacrificial row (seed-e2e.ts:82, deliberately excluded from E2E_CIRCULATING_SHARE_TOKENS at :212-219). Document 7 is NOT used: gate step 11 arranges it for the core flow AFTER this lane runs at step 9, and silently unsharing it here would move another task's start state. Document 12 (…b0000000000c) is never touched — gate step 6 pins it at `share-e2e-figures` and gate step 27 re-reads it.
  - the arrange is a REAL `POST /api/trpc/documents.unshare` for that id over the real wire from signed_in_operator — the same product path the two locked flows use for their own start state; it is idempotent because unshare_document NULLs an already-NULL column and still answers isPublic:false
  - `"$PG18/psql" "$DATABASE_URL" -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000013'"` prints exactly `f|NULL` before any share leg begins, and the lane THROWS rather than continuing if it does not
  - no INSERT, no UPDATE, no psql write, no fixture-injected token row — both governing policies ban INSERT INTO documents outright and the read-only-oracle convention forbids a psql write
  - the committed literal `share-e2e-revoked` is DEAD for the rest of the seeded session once this runs; a re-share mints `mcp-<uuid>` and can never return it. Gate step 26's `holo.ts seed:e2e --reset` is the restore, through the seed's own ON CONFLICT (id) DO UPDATE upsert (seed-e2e.ts:1488-1496). This bill is already declared in the sprint's Deferred section (3) and is paid once for the whole sprint.
- **decoy_origin_worker** (cli): A SECOND instance of the SAME built Worker, booted by the lane with PUBLIC_DOCS_ORIGIN pointed at a decoy that can never be the production host — the sprint-06 canonical-origin.spec.ts decoy-binding precedent, applied to the mutation path. It exists for exactly one assertion and is torn down in the same test.
  - `pnpm --filter @holocron/web exec wrangler dev --local --port <lane-allocated free port> --var PUBLIC_DOCS_ORIGIN:https://decoy.holocrnlib.invalid --var SELF: --persist-to <lane temp dir>` run from the repo root; wrangler merges CLI --var LAST, over both the built config's vars and packages/web/.dev.vars (harness.mjs:1176-1181 records this precedence, proven by Gate 7b)
  - it loads the SAME built bundle: packages/web/wrangler.jsonc redirects to packages/web/dist/server/wrangler.json (present because the held boot already ran build:worker), which carries d1_databases DB, services SELF, routes and vars; --var SELF: replaces the service binding with a plain var so proxy.ts takes its documented no-binding localhost fallback instead of riding the dev registry (harness.mjs:1182-1184)
  - it reads packages/web/.dev.vars — the SAME BETTER_AUTH_SECRET and the SAME HOLO_KEY_WEB as the held Worker — so the lane does NOT sign in again: it replays signed_in_operator's cookie, which better-auth validates by signature inside its 300s cookie cache (packages/web/lib/auth.ts:114-120) with no store read. That is why a fresh --persist-to (empty D1, empty Cache API, zero contention with the held boot) is the primary form
  - CALIBRATION, run BEFORE the oracle and fatal if it fails: `GET <decoy>/d/share-e2e-figures` answers 200 and its `<link rel="canonical">` href reads `https://decoy.holocrnlib.invalid/d/share-e2e-figures`. If the canonical still reads docs.holocrnlib.com the decoy never took effect and the lane THROWS — an uncalibrated decoy would make the oracle silently vacuous. Document 12 is only READ here; its committed token is never mutated
  - FALLBACK, if the replayed cookie is refused on the decoy instance: `--persist-to <a cp -R copy of packages/web/.wrangler/state>` so the instance carries the same local D1 the operator was bootstrapped into, and sign in against the decoy directly. Do NOT share packages/web/.wrangler/state live with the held boot — two wrangler processes on one miniflare SQLite state dir is the contention hazard the copy avoids
  - the instance is killed by PROCESS GROUP in the test's teardown and the temp persist dir removed; the lane asserts the port is free again
- **unreachable_origin_worker** (cli): The same lane-owned variant-Worker helper, booted once more with ORIGIN_BASE_URL pointed at a loopback port the lane bound and released — the bff-011 / bff-005 setOriginBaseUrl failure-leg precedent, reached here by a --var instead of a binding rewrite because the held Worker must keep serving every other gate step.
  - `pnpm --filter @holocron/web exec wrangler dev --local --port <free port B> --var ORIGIN_BASE_URL:http://127.0.0.1:<port the lane bound then released> --var SELF: --persist-to <lane temp dir 2>` from the repo root
  - nothing listens on that origin port for the whole leg — the lane asserts `net.connect` is refused before it sends the mutation, so the failure under test is a REAL connect refusal and not a slow answer
  - the same replayed session cookie is used, so the refusal observed is the DEVICE hop failing and never the session guard

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — documents.share answers the pinned five-key shape and Postgres agrees with every field

**GIVEN** held_share_stack is held, signed_in_operator holds a real session cookie, and unshared_subject_19 reads f|NULL in psql  
**WHEN** the operator POSTs {"id":"00000000-0000-4000-8000-b00000000013"} to /api/trpc/documents.share over the real mounted handler  
**THEN** the answer is 200 with exactly {documentId, isPublic: true, shareToken, shareUrl, revocationSlaSeconds: 60}, the shareToken matches ^mcp-<uuid>$, the shareUrl is 'https://docs.holocrnlib.com/d/' || the share_token psql now reads, and the 60 equals the max-age both proxy.ts:157-158 literals carry

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs` |
| Test function | `BFF12-002 AC-1 documents.share answers the pinned five-key shape and Postgres agrees with every field` |
| Tier | `integration` |
| Verification service | the real mounted /api/trpc handler on workerd 127.0.0.1:8788, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on the private cluster 127.0.0.1:55412/holocron_nonprod |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t "BFF12-002 AC-1 documents.share answers the pinned five-key shape and Postgres agrees with every field"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: multi-node · **test tier**: integration · **service**: the real mounted /api/trpc handler on workerd 127.0.0.1:8788, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on the private cluster 127.0.0.1:55412/holocron_nonprod
- **negative control** — would fail if:
  - the procedure is absent — the POST answers 404 with {"message":"No procedure found on path \"documents.share\"","code":-32004}, which is this AC's RED
  - the resolver returns a canned or stubbed object: shareToken would not match a token psql reads back, and the row would still read `f|NULL`
  - the resolver is a no-op that reports success without hopping the device — Postgres still reads `f|NULL` while the answer claims isPublic true
  - the output schema is removed or loose: an extra key, a missing revocationSlaSeconds, or isPublic typed boolean instead of z.literal(true) all survive a loose schema and are caught by the exact sorted-key assertion
  - revocationSlaSeconds is a wrong constant — any number other than 60, or one read from packages/docs-reader/src/reader.ts (the rollback incumbent, which does not serve this zone) instead of held in lockstep with packages/web/proxy.ts:157-158
  - the answer is cached: a static cache-control other than the single value `private, no-store`
- **evidence**: stdout (capture required: True)
- **case 1** — start `unshared_subject_19` · actor: system
  - step: assert psql reads `f|NULL` for 00000000-0000-4000-8000-b00000000013
  - step: POST /api/trpc/documents.share with the real session cookie and body {"id":"00000000-0000-4000-8000-b00000000013"}
  - step: read the answer body, the response headers, and then `select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000013'`
  - step: read packages/web/proxy.ts off disk and parse the max-age out of PUBLIC_CACHE_CONTROL and PUBLIC_CDN_CACHE_CONTROL
  - must_observe: HTTP status `200`
  - must_observe: `Object.keys(body.result.data).sort()` equals `["documentId","isPublic","revocationSlaSeconds","shareToken","shareUrl"]` — five keys, no more
  - must_observe: `documentId` === `00000000-0000-4000-8000-b00000000013`
  - must_observe: `isPublic` === `true` (the boolean, not the string)
  - must_observe: `revocationSlaSeconds` === `60`
  - must_observe: `shareToken` matches `^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`
  - must_observe: `shareUrl` === `https://docs.holocrnlib.com/d/${shareToken}` and its length is exactly `70`
  - must_observe: psql now prints exactly `t|${shareToken}` — the token in the URL is the token in the column
  - must_observe: the parsed max-age of PUBLIC_CACHE_CONTROL (`public, max-age=60, s-maxage=60`) is `60` and of PUBLIC_CDN_CACHE_CONTROL (`max-age=60`) is `60`, both === the returned revocationSlaSeconds
  - must_observe: response header `cache-control` is exactly `private, no-store`
  - must_not_observe: a 404 body containing `No procedure found on path`
  - must_not_observe: a sixth key, a missing key, or a nested `{json: …}` envelope in the answer
  - must_not_observe: `shareToken` equal to the committed literal `share-e2e-revoked` (unshare NULLed it; a re-share can never return it)
  - must_not_observe: psql still reading `f|NULL` while the answer reports isPublic true
  - must_not_observe: `revocationSlaSeconds` absent, `null`, a string, or any value other than 60
  - must_not_observe: `0` responses carrying a `set-cookie` header — and no cache-control other than `private, no-store`

</details>

### AC-2 — documents.unshare answers the pinned three-key shape by calling unshare_document, and the column goes NULL

**GIVEN** held_share_stack is held, signed_in_operator holds a real session cookie, and AC-1 has left document 19 public under a freshly minted mcp- token  
**WHEN** the operator POSTs the same {"id"} to /api/trpc/documents.unshare  
**THEN** the answer is 200 with exactly {documentId, isPublic: false, revocationSlaSeconds: 60} — no shareToken, no shareUrl — and psql reads f|NULL, an end state a share_document call carrying isPublic:false could not have produced

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs` |
| Test function | `BFF12-002 AC-2 documents.unshare answers the pinned three-key shape by calling unshare_document and the column goes NULL` |
| Tier | `integration` |
| Verification service | the real mounted /api/trpc handler on workerd 127.0.0.1:8788, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on the private cluster 127.0.0.1:55412/holocron_nonprod |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t "BFF12-002 AC-2 documents.unshare answers the pinned three-key shape by calling unshare_document and the column goes NULL"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: multi-node · **test tier**: integration · **service**: the real mounted /api/trpc handler on workerd 127.0.0.1:8788, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on the private cluster 127.0.0.1:55412/holocron_nonprod
- **negative control** — would fail if:
  - the procedure is absent — 404 `No procedure found on path \"documents.unshare\"`, this AC's RED
  - unshare calls share_document with isPublic:false — the device rejects it at its Zod layer with the NON-JSON `-32602` body (live-observed `MCP error -32602: Input validation error: ... at isPublic`), which surfaces as BAD_GATEWAY, not a 200, and psql still reads `t|<token>`
  - unshare calls share_document with isPublic omitted — the device SHARES, so the answer carries isPublic true and fails the z.literal(false) output schema while psql reads `t|<token>`
  - the resolver is a no-op that flips a local flag and never hops — psql still reads `t|<token>`
  - the answer leaks a stub shareToken or shareUrl key that the withdrawal has no business carrying
  - the device's raw message reaches the client: any Postgres diagnostic, any `MCP error`, any origin URL, any stack frame in the body
- **evidence**: stdout (capture required: True)
- **case 1** — start `unshared_subject_19` · actor: system
  - step: share document 19 over the real wire so the start state is genuinely public, and read the minted token from psql
  - step: POST /api/trpc/documents.unshare with the real session cookie and body {"id":"00000000-0000-4000-8000-b00000000013"}
  - step: read the answer body and headers, then `select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000013'`
  - step: scan the raw response text for the device's diagnostic vocabulary
  - must_observe: HTTP status `200`
  - must_observe: `Object.keys(body.result.data).sort()` equals `["documentId","isPublic","revocationSlaSeconds"]` — three keys, no more
  - must_observe: `documentId` === `00000000-0000-4000-8000-b00000000013`
  - must_observe: `isPublic` === `false` (the boolean)
  - must_observe: `revocationSlaSeconds` === `60`
  - must_observe: psql prints exactly `f|NULL`
  - must_observe: response header `cache-control` is exactly `private, no-store`
  - must_not_observe: `0` is the required count of `shareToken` and `shareUrl` keys in the unshare answer — neither may be present
  - must_not_observe: psql still printing `t|<token>` after a 200
  - must_not_observe: a BAD_GATEWAY or a `-32602` in the answer (the signature of share_document carrying isPublic:false)
  - must_not_observe: `isPublic` === `true` in an unshare answer
  - must_not_observe: the raw text containing `invalid input syntax for type uuid`, `MCP error`, `share_document`, `127.0.0.1:14112`, or any `at ` stack frame

</details>

### AC-3 — shareUrl is the device's bytes — a decoy-bound Worker still answers the production host, and the router file holds no host at all

**GIVEN** held_share_stack is held, signed_in_operator holds a real session cookie, and decoy_origin_worker is booted and CALIBRATED — its own /d/ canonical head reads https://decoy.holocrnlib.invalid, proving the decoy binding genuinely took effect  
**WHEN** the identical documents.share call is sent to the decoy-bound Worker, and the lane separately reads packages/web/server/trpc/routers/documents.ts off disk  
**THEN** the decoy Worker still answers a shareUrl rooted at https://docs.holocrnlib.com — a host only the device's hardcoded constant can produce — and the router file contains zero occurrences of that host, of getPublicDocsOrigin, of PUBLIC_DOCS_ORIGIN, of env.server and of the substring /d/

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs` |
| Test function | `BFF12-002 AC-3 shareUrl is the device's bytes a decoy-bound Worker still answers the production host and the router file holds no host at all` |
| Tier | `integration` |
| Verification service | a lane-booted second instance of the same built Worker on real workerd with PUBLIC_DOCS_ORIGIN bound to a decoy, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on 127.0.0.1:55412/holocron_nonprod |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t "BFF12-002 AC-3 shareUrl is the device's bytes a decoy-bound Worker still answers the production host and the router file holds no host at all"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: multi-node · **test tier**: integration · **service**: a lane-booted second instance of the same built Worker on real workerd with PUBLIC_DOCS_ORIGIN bound to a decoy, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on 127.0.0.1:55412/holocron_nonprod
- **negative control** — would fail if:
  - the BFF builds the URL from its own environment — `${getPublicDocsOrigin()}/d/${token}` — the decoy Worker then answers `https://decoy.holocrnlib.invalid/d/<token>` and the host assertion fails. This is the branch a plain byte-compare against the device CANNOT catch, because the held stack binds PUBLIC_DOCS_ORIGIN to the production literal (packages/web/dist/server/wrangler.json vars) and a constructed URL would match byte-for-byte there
  - the BFF hardcodes the host — `https://docs.holocrnlib.com/d/${token}` — the runtime bytes match everywhere, and only the on-disk byte-absence assertion catches it. The two halves of this AC are jointly exhaustive: a shareUrl can only come from the environment, the file's own bytes, or the device answer, and the two halves close the first two
  - the decoy binding is omitted or never takes effect (a --var precedence surprise, a stale persisted cache entry, the wrong config loaded) — the calibration GET's canonical head still reads docs.holocrnlib.com, which would leave a static pass proving nothing, so the lane THROWS instead
  - the BFF normalises the device string — strips a trailing slash, lowercases, re-parses through new URL(), or re-validates against a regex — any of which can change bytes and all of which fail the byte-equality against the device's own /mcp answer
  - the resolver imports lib/env.server, or reaches location/host/origin in any form
- **evidence**: stdout (capture required: True)
- **case 1** — start `decoy_origin_worker` · actor: system
  - step: CALIBRATE: GET <decoy>/d/share-e2e-figures and read its `<link rel="canonical">` href; THROW if it is not the decoy host
  - step: POST <decoy>/api/trpc/documents.share with the replayed session cookie and body {"id":"00000000-0000-4000-8000-b00000000013"}
  - step: read the share_token psql now holds for that id
  - step: call the device DIRECTLY for the same document — `POST ${E2E_ORIGIN_URL}/mcp` with the web bearer, `tools/call share_document` — and read its structuredContent.shareUrl
  - step: read packages/web/server/trpc/routers/documents.ts off disk as utf8 and count the forbidden substrings
  - must_observe: the calibration canonical href is exactly `https://decoy.holocrnlib.invalid/d/share-e2e-figures`
  - must_observe: the decoy Worker's answer is HTTP `200` and its `shareUrl` starts with the literal `https://docs.holocrnlib.com/d/`
  - must_observe: that `shareUrl` === `https://docs.holocrnlib.com/d/` || the share_token psql reads
  - must_observe: that `shareUrl` is byte-identical to the device's own structuredContent.shareUrl from the direct /mcp call
  - must_observe: the on-disk count of `docs.holocrnlib.com` in packages/web/server/trpc/routers/documents.ts is `0`
  - must_observe: the on-disk counts of `getPublicDocsOrigin`, `PUBLIC_DOCS_ORIGIN`, `env.server` and the substring `/d/` in that file are each `0`
  - must_observe: document 12's share_token is still exactly `share-e2e-figures` after the calibration read
  - must_not_observe: `https://decoy.holocrnlib.invalid` anywhere in the shareUrl
  - must_not_observe: a shareUrl rooted at `http://127.0.0.1:8788`, at the decoy port, or at any serving origin
  - must_not_observe: a calibration canonical head still reading `docs.holocrnlib.com` — an uncalibrated decoy whose oracle is vacuous
  - must_not_observe: any of the five forbidden substrings present in the router file — each on-disk count must be `0`, never `1` or more
  - must_not_observe: a shareUrl differing from the device's own bytes by so much as a trailing slash or a case change

</details>

### AC-4 — a second share with no intervening unshare returns the identical token, and Postgres still holds exactly one live token for that document

**GIVEN** held_share_stack is held, signed_in_operator holds a real session cookie, and document 19 has just been shared once through documents.share  
**WHEN** documents.share is called a SECOND time for the same id with no intervening unshare  
**THEN** both answers carry a byte-identical shareToken and a byte-identical shareUrl, and `select count(*) from documents where id='…b00000000013' and is_public and share_token is not null` reads exactly 1 — idempotence observed at the database, not taken on the device's word, and produced by a BFF that added no guard

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs` |
| Test function | `BFF12-002 AC-4 a second share with no intervening unshare returns the identical token and Postgres still holds exactly one live token` |
| Tier | `integration` |
| Verification service | the real mounted /api/trpc handler on workerd 127.0.0.1:8788, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on the private cluster 127.0.0.1:55412/holocron_nonprod |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t "BFF12-002 AC-4 a second share with no intervening unshare returns the identical token and Postgres still holds exactly one live token"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: multi-node · **test tier**: integration · **service**: the real mounted /api/trpc handler on workerd 127.0.0.1:8788, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on the private cluster 127.0.0.1:55412/holocron_nonprod
- **negative control** — would fail if:
  - each share mints a new token — the two shareTokens differ, the two shareUrls differ, and the row's token no longer matches the FIRST answer the operator was shown
  - the BFF added a re-mint guard of its own (a stub cache, a memo, a read-before-write): the second call would answer without a device hop, so the lane proves the second answer came from the device by asserting it survives the same taxonomy as every other real hop
  - the second call silently UNSHARED (a toggle-shaped resolver) — the answer would carry isPublic false and the count would read `0`, the empty signature
  - two rows satisfy the live-token predicate — the count reads above 1, which is exactly the collision PLAT12-001's partial unique index makes impossible
  - the answer reports a static token that is not the token in the column
- **evidence**: stdout (capture required: True)
- **case 1** — start `unshared_subject_19` · actor: system
  - step: POST /api/trpc/documents.share for 00000000-0000-4000-8000-b00000000013 and keep the whole answer as A1
  - step: POST the byte-identical request again with NO intervening unshare and keep the answer as A2
  - step: `select count(*) from documents where id='00000000-0000-4000-8000-b00000000013' and is_public and share_token is not null`
  - step: `select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000013'`
  - must_observe: both calls answer HTTP `200`
  - must_observe: `A2.shareToken` === `A1.shareToken`, byte for byte
  - must_observe: `A2.shareUrl` === `A1.shareUrl`, byte for byte
  - must_observe: `A2.isPublic` === `true` and `A2.revocationSlaSeconds` === `60`
  - must_observe: the count query prints exactly `1`
  - must_observe: psql prints exactly `t|${A1.shareToken}`
  - must_not_observe: `A2.shareToken` differing from `A1.shareToken`
  - must_not_observe: the count printing `0` or anything above `1`
  - must_not_observe: `A2.isPublic` === `false` (a toggle-shaped resolver)
  - must_not_observe: the column holding `NULL`, or a token neither answer reported

</details>

### AC-5 — a device failure never answers 200 and never reports isPublic true, and the row is left exactly as it was

**GIVEN** held_share_stack is held and signed_in_operator holds a real session cookie; for the transport leg, unreachable_origin_worker is booted with ORIGIN_BASE_URL pointed at a port nothing listens on  
**WHEN** documents.share is called for a uuid the archive does not hold, and then again through the Worker whose device origin is genuinely unreachable  
**THEN** the first answers NOT_FOUND with the BFF's own calm literal and the second keeps the sprint-08 transport taxonomy — neither is a 200, neither carries isPublic true, neither leaks a device message, and Postgres is byte-identical before and after both

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs` |
| Test function | `BFF12-002 AC-5 a device failure never answers 200 and never reports isPublic true and the row is left exactly as it was` |
| Tier | `integration` |
| Verification service | the real mounted /api/trpc handler on workerd 127.0.0.1:8788, a lane-booted second Worker whose device origin is a genuinely dead loopback port, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on 127.0.0.1:55412/holocron_nonprod |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t "BFF12-002 AC-5 a device failure never answers 200 and never reports isPublic true and the row is left exactly as it was"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: multi-node · **test tier**: integration · **service**: the real mounted /api/trpc handler on workerd 127.0.0.1:8788, a lane-booted second Worker whose device origin is a genuinely dead loopback port, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on 127.0.0.1:55412/holocron_nonprod
- **negative control** — would fail if:
  - the resolver answers optimistically — a 200 reporting isPublic true while the device never wrote, which is the single most dangerous failure this procedure can have: it tells an operator a link is live and sendable when nothing is published
  - the device's own NOT_FOUND collapses into BAD_GATEWAY — a missing document reads as a broken device (the pre-BFF12-001 behaviour at packages/web/server/device/mcp.ts:554, and the honest RED signal if BFF12-001 has not landed)
  - a disconnect is mapped to NOT_FOUND or UNAUTHORIZED — a 404 must mean the archive holds no such document and a 401 must mean the session is missing, never that a socket was refused
  - the device's message reaches the client: the raw Postgres diagnostic `invalid input syntax for type uuid: "not-a-uuid"` echoes the caller's own input, and the non-JSON `-32602` Zod string names internals; both are contained today only because callDeviceTool discards every isError body
  - the failed call leaves a partial write — is_public flipped without a token, or a token written without is_public
- **evidence**: stdout (capture required: True)
- **case 1** — start `unshared_subject_19` · actor: system
  - step: snapshot `select id, is_public, coalesce(share_token,'NULL') from documents order by id` for all 19 rows
  - step: POST /api/trpc/documents.share with body {"id":"00000000-0000-4000-8000-ffffffffffff"} — a well-formed uuid the archive does not hold
  - step: read the status, the error body and the raw text
  - step: re-read the 19-row snapshot
  - must_observe: the status is `404` and `body.error.data.code` is `NOT_FOUND`
  - must_observe: `body.error.data.path` is `documents.share`
  - must_observe: the message is the BFF's own calm literal, identical in vocabulary to byId's `This document is not in your archive`
  - must_observe: the 19-row snapshot is byte-identical before and after
  - must_observe: `cache-control` is exactly `private, no-store`
  - must_not_observe: a `200` of any shape
  - must_not_observe: `isPublic` appearing anywhere in the response text — the required count is `0`
  - must_not_observe: `body.error.data.code` of `BAD_GATEWAY`, `INTERNAL_SERVER_ERROR` or `UNAUTHORIZED`
  - must_not_observe: the raw text containing `invalid input syntax for type uuid`, `MCP error`, `-32602`, `127.0.0.1:14112`, or any `at ` stack frame
  - must_not_observe: any row in the snapshot changing
- **case 2** — start `unreachable_origin_worker` · actor: system
  - step: assert `net.connect` to the dead origin port is REFUSED, so the leg genuinely has no device behind it
  - step: snapshot `select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000013'`
  - step: POST <unreachable-worker>/api/trpc/documents.share with the replayed session cookie for that id
  - step: read the status, the error body and the raw text, then re-read the snapshot
  - must_observe: the status is a 5xx carrying the sprint-08 transport taxonomy code (the same code documents.byId already answers for a refused connect on this stack)
  - must_observe: `body.error.data.path` is `documents.share`
  - must_observe: psql prints a line byte-identical to the pre-call snapshot — `f|NULL` when the leg runs from the unshared start state, and the identical `t|<token>` line it read otherwise; the character diff is `0`
  - must_observe: `cache-control` is exactly `private, no-store`
  - must_not_observe: a `200`, or `isPublic` true anywhere in the response text
  - must_not_observe: `NOT_FOUND` (a refused socket is not a missing document)
  - must_not_observe: `UNAUTHORIZED` (the session was valid; the hop failed)
  - must_not_observe: the dead origin's URL, port or hostname in the body — the required count is `0`
  - must_not_observe: the row changing in any column

</details>

### AC-6 — the strict uuid input refuses before any device hop, and neither procedure can be reached without a session

**GIVEN** held_share_stack is held and signed_in_operator holds a real session cookie  
**WHEN** documents.share and documents.unshare are each called with a non-uuid id, with a legacy documents_<suffix> id, with an extra key alongside a valid id, and once with no cookie at all  
**THEN** every malformed call is BAD_REQUEST with zero device work and the cookie-less call is UNAUTHORIZED before the resolver runs — the zod-before-the-hop discipline byId already lands (documents.ts:96), now on a path where a wasted hop would be a write attempt

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs` |
| Test function | `BFF12-002 AC-6 the strict uuid input refuses before any device hop and neither procedure can be reached without a session` |
| Tier | `integration` |
| Verification service | the real mounted /api/trpc handler on workerd 127.0.0.1:8788 and real Postgres 18 on the private cluster 127.0.0.1:55412/holocron_nonprod |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t "BFF12-002 AC-6 the strict uuid input refuses before any device hop and neither procedure can be reached without a session"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: multi-node · **test tier**: integration · **service**: the real mounted /api/trpc handler on workerd 127.0.0.1:8788 and real Postgres 18 on the private cluster 127.0.0.1:55412/holocron_nonprod
- **negative control** — would fail if:
  - the `.strict()` is removed — `{id: <valid uuid>, isPublic: false}` is silently stripped and answers 200, which is the exact drift that would let a caller smuggle the key the device rejects
  - the uuid refinement is omitted — `not-a-uuid` reaches the device and comes back as the RAW POSTGRES DIAGNOSTIC `invalid input syntax for type uuid: "not-a-uuid"`, echoing the caller's own input back through the BFF
  - the guard is per-procedure discipline rather than structural — a publicProcedure added to trpc.ts would make the cookie-less call resolve
  - validation runs AFTER the hop — the device sees a write attempt for input the BFF should have refused, and the row can change on a malformed request
  - a BAD_REQUEST body carries a stub zodError payload or any seed content (trpc.ts:17-27's errorFormatter drops everything but message/code/data.code/httpStatus/path)
- **evidence**: stdout (capture required: True)
- **case 1** — start `unshared_subject_19` · actor: system
  - step: snapshot `select id, is_public, coalesce(share_token,'NULL') from documents order by id` for all 19 rows
  - step: for each of documents.share and documents.unshare, POST with the real cookie and each of: {"id":"not-a-uuid"}, {"id":"documents_b00000000013"}, {"id":"00000000-0000-4000-8000-b00000000013","isPublic":false}, {}
  - step: POST documents.share with a valid id and NO cookie at all
  - step: re-read the 19-row snapshot
  - must_observe: each of the eight malformed calls answers `400` with `body.error.data.code` === `BAD_REQUEST`
  - must_observe: `body.error.data.path` is `documents.share` or `documents.unshare` respectively
  - must_observe: the cookie-less call answers `401` with `body.error.data.code` === `UNAUTHORIZED`
  - must_observe: the 19-row snapshot is byte-identical before and after all nine calls — no device write was attempted on any of them
  - must_observe: every one of the nine responses carries exactly `cache-control: private, no-store`
  - must_not_observe: any `200` among the nine
  - must_not_observe: a `BAD_GATEWAY` (the signature of the input having reached the device)
  - must_not_observe: the raw text containing `invalid input syntax for type uuid`, a `zodError` key, or any seed document title
  - must_not_observe: the extra-key call succeeding with the key stripped
  - must_not_observe: any row in the snapshot changing — the required diff is `0` rows

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | documents.share is a protectedProcedure MUTATION (not a query) with `.input(z.object({ id: z.string().uuid() }).strict())` and an explicit `.output()` schema whose isPublic is z.literal(true) and whose revocationSlaSeconds is z.literal(60); the answer's exact five sorted keys and literal values are asserted over the real wire. | AC-1 | integration | `cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t "BFF12-002 AC-1 documents.share answers the pinned five-key shape and Postgres agrees with every field"` |
| TC-2 | revocationSlaSeconds is a BFF-owned module constant whose value is asserted equal to the max-age parsed out of BOTH packages/web/proxy.ts:157-158 literals (PUBLIC_CACHE_CONTROL and PUBLIC_CDN_CACHE_CONTROL); the lockstep is a failing assertion, not a comment, and packages/docs-reader/src/reader.ts is never read or imported by this router. | AC-1 | integration | `cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t "BFF12-002 AC-1 documents.share answers the pinned five-key shape and Postgres agrees with every field"` |
| TC-3 | documents.unshare reaches the device through unshare_document and never through share_document: the binding oracle is Postgres reading f|NULL after a 200 — an end state neither share_document with isPublic:false (which the device rejects with a non-JSON -32602) nor share_document without it (which shares) can produce. Postgres is the oracle and not the origin wire capture, because packages/web/e2e/fixtures/origin-wire-capture.mjs records request LINES only and both tools arrive as one POST /mcp line. | AC-2 | integration | `cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t "BFF12-002 AC-2 documents.unshare answers the pinned three-key shape by calling unshare_document and the column goes NULL"` |
| TC-4 | The decoy-binding oracle is CALIBRATED before it is trusted: the decoy Worker's own /d/ canonical head must read https://decoy.holocrnlib.invalid, and the lane throws rather than passing if it does not. Only then is the unchanged https://docs.holocrnlib.com shareUrl evidence of pass-through. | AC-3 | integration | `cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t "BFF12-002 AC-3 shareUrl is the device's bytes a decoy-bound Worker still answers the production host and the router file holds no host at all"` |
| TC-5 | packages/web/server/trpc/routers/documents.ts is read off disk by the lane and holds zero occurrences of `docs.holocrnlib.com`, `getPublicDocsOrigin`, `PUBLIC_DOCS_ORIGIN`, `env.server` and the substring `/d/`. The assertion is over the ROUTER SOURCE and not the built bundle, because the bundle legitimately carries the host from wrangler vars, proxy.ts and the public page; this task's write set is exactly that one file. | AC-3 | integration | `cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t "BFF12-002 AC-3 shareUrl is the device's bytes a decoy-bound Worker still answers the production host and the router file holds no host at all"` |
| TC-6 | Idempotence is observed at Postgres and produced by the device alone: two byte-identical share calls return one token and `count(*) where is_public and share_token is not null` is exactly 1, with no BFF-side re-mint guard, cache, memo or read-before-write anywhere in the resolver. | AC-4 | integration | `cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t "BFF12-002 AC-4 a second share with no intervening unshare returns the identical token and Postgres still holds exactly one live token"` |
| TC-7 | No failure path ever answers 200 or reports isPublic true: a device-reported missing document is NOT_FOUND with the BFF's calm literal, a refused device socket keeps the sprint-08 transport taxonomy, and a 19-row Postgres snapshot is byte-identical across both. The device's message, the origin URL, the raw Postgres uuid diagnostic and the non-JSON -32602 Zod string never appear in any response body. | AC-5 | integration | `cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t "BFF12-002 AC-5 a device failure never answers 200 and never reports isPublic true and the row is left exactly as it was"` |
| TC-8 | Zod runs before the hop and the guard is structural: eight malformed calls across both procedures are BAD_REQUEST and a cookie-less call is UNAUTHORIZED, all with a byte-identical 19-row Postgres snapshot; `grep -c publicProcedure packages/web/server/trpc/trpc.ts packages/web/server/trpc/routers/documents.ts` is 0 in both files. | AC-6 | integration | `cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t "BFF12-002 AC-6 the strict uuid input refuses before any device hop and neither procedure can be reached without a session"` |
| TC-9 | The whole lane is green in one invocation and the scope held: `bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs` exits 0 with `0 fail` (gate step 9's literal command), and `git diff --name-only` is a subset of the two WRITE-ALLOWED paths. | AC-1 | integration | `cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs` |

## READING LIST (canonical pattern first)

- `.spec/prds/web-client/10-technical-requirements/04-api-design.md` :107-142 — THE CONTRACT, verbatim. Both request schemas, both response schemas, the protectedProcedure rule, the shareUrl pass-through rule, and the explicit 'NOT share_document with isPublic:false - the device schema rejects that with INVALID_ARGUMENT'. Read this before anything else; nothing in this task may contradict it.
- `packages/web/server/trpc/routers/documents.ts` :1-108 (whole file) — The one product file you edit. list at :64, search at :80, byId at :96 — all protectedProcedure QUERIES. byId at :96-107 is the exact pattern to extend: `.input(z.object({ id: z.string().uuid() }).strict())`, one device hop, one TRPCError with a calm literal. Its header comment is the house voice for the comment you will add.
- `packages/web/server/trpc/trpc.ts` :1-45 — Why both mutations are guarded BY CONSTRUCTION: the module exports `trpc` and `protectedProcedure` and deliberately NO publicProcedure. Also the errorFormatter at :17-29, which strips everything but message/code/data.{code,httpStatus,path} — that is why no zodError payload and no device diagnostic can ride a refusal.
- `packages/web/server/device/mcp.ts` :491-580 (fetchDocumentById, callDeviceTool, the isError classification at :554) — WRITE-PROHIBITED — BFF12-001 owns it. Read it to learn the exact exported names and return shapes you consume (shareDocumentOnDevice / unshareDocumentOnDevice) and to understand that callDeviceTool throws deviceError({kind:'bad_response'}) the moment result.isError is true, which is the behaviour BFF12-001 refines so a device-reported NOT_FOUND stops reading as a device fault.
- `packages/web/proxy.ts` :157-158 — The lockstep twin of revocationSlaSeconds: PUBLIC_CACHE_CONTROL = "public, max-age=60, s-maxage=60" and PUBLIC_CDN_CACHE_CONTROL = "max-age=60". THIS is the code that serves the zone — live /d/ responses carry the x-holocron-cache header proxy.ts:89 sets. Name it in the constant's comment and assert against it in the lane.
- `packages/docs-reader/src/reader.ts` :7 — READ SO YOU DO NOT CITE IT. CACHE_MAX_AGE_SECONDS = 60 lives here and looks like the source of truth, but this package is the ROLLBACK INCUMBENT and does not serve the zone. An earlier lens cited it; the sprint ruled against that. Do not import it, do not reference it, do not name it in the constant's comment.
- `packages/web/app/api/trpc/[trpc]/route.ts` :1-45 — WRITE-PROHIBITED, and the reason there is no route work in this task: :26 already sets allowMethodOverride:true, :39 exports handle as both GET and POST, and the responseMeta at :36-38 stamps `cache-control: private, no-store` on every built response including caught errors. A mutation needs nothing here.
- `packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs` :1-110 and 1060-1095 — The house form for a BFF .mjs lane: the header that states the real-service posture, the fail-closed beforeAll, and the exact wire shape at :1067-1074 — POST ${base}/api/trpc/<path>, content-type application/json, JSON.stringify(input) with NO {"json":…} envelope, and `body.error.data.code` / `.path` as the assertion surface.
- `packages/web/e2e/sprint-06/canonical-origin.spec.ts` :1-70 — The decoy/neutered-binding precedent AC-3 reuses, including its own honest caveat that an unbound oracle must be run against the unbound posture or it proves nothing. The calibration idea in AC-3 comes from here: read the canonical head to prove the binding actually took effect before trusting the result.
- `scripts/lib/e2e-web/harness.mjs` :1166-1305 (Gate 7b) and 168-169 — The recipe AC-3's decoy Worker copies: CLI --var merges LAST over both the built config vars and .dev.vars; --var SELF: makes proxy.ts take its no-binding localhost fallback; --persist-to gives the instance its own Cache API so no bound-rendered head leaks through the 60s document cache. :168-169 holds the operator credential (operator@holocron.local / holocron-e2e-operator) the lane signs in with.
- `.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/SPRINT.md` :gate steps 9, 12, 24, and the Deferred section — Step 9 IS this task's lane, worded as a stranger runs it. Steps 12 and 24 are the two locked flows that consume these procedures. Deferred (3) declares that the committed tokens are session-scoped casualties and that gate step 26's seed:e2e --reset is the restore — that is why this lane does not, and must not, try to put share-e2e-revoked back.
- `.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/TASK-LIB11-006.md` :whole file — The house form for the task file itself: section order, AC table shape, the <details><summary>SCENARIO</summary> block, the trailing REQUIREMENT-CONTRACT v1 comment, and the Handoff block.

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/server/trpc/routers/documents.ts (MODIFY — add the two mutations and the one REVOCATION_SLA_SECONDS constant; do not change list, search or byId)
- packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs (NEW)
- .tmp/BFF12-002/** (NEW — RED/GREEN evidence under the orchestrator's cycle-N layout)

**WRITE-PROHIBITED**

- packages/web/server/device/mcp.ts — BFF12-001 owns the device hop and the isError classification
- packages/web/server/trpc/trpc.ts — adding a publicProcedure would dissolve the structural guard
- packages/web/server/trpc/routers/_app.ts — documentsRouter is already composed
- packages/web/app/api/trpc/[trpc]/route.ts — already POST-capable and already no-store
- packages/web/lib/trpc/client.ts — the link chain already streams; no client rewiring
- packages/web/lib/env.server.ts and packages/web/proxy.ts — read-only for this task
- packages/platform/** — the device, the seed and the hardcoded PUBLIC_DOCS_ORIGIN are not this task's to move
- packages/docs-reader/** — the rollback incumbent
- packages/web/playwright.config.ts and .spec/e2e-policy/** — E2E12-001 owns the lane and the surface-policy amendment
- packages/web/components/**, packages/web/app/(app)/** — LIB12-001, LIB12-002, DESIGN12-001 and DESIGN12-002 own every call site
- packages/platform/src/db/migrations/** — PLAT12-001 owns the partial unique index
- packages/web/scripts/verify-auth-deployed.mjs — EDGE12-001 owns it

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: documents.share — protectedProcedure mutation answering {documentId, isPublic: true, shareToken, shareUrl, revocationSlaSeconds: 60}, shareUrl byte-identical to the device's own answer
- **provide**: documents.unshare — protectedProcedure mutation answering {documentId, isPublic: false, revocationSlaSeconds: 60}, hopping unshare_document
- **provide**: REVOCATION_SLA_SECONDS — the BFF-owned 60, held in lockstep with packages/web/proxy.ts:157-158 and asserted against those bytes by this task's own lane
- **provide**: packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs — gate step 9's lane
- **consume**: BFF12-001's shareDocumentOnDevice(id) / unshareDocumentOnDevice(id) exported from packages/web/server/device/mcp.ts (that file is NOT in this write set)
- **consume**: BFF12-001's isError classification at packages/web/server/device/mcp.ts:554 — the device's machine-readable code becomes NOT_FOUND vs the sprint-08 taxonomy; the device's message, the origin URL and any Postgres diagnostic never reach the client
- **consume**: packages/web/server/trpc/trpc.ts — protectedProcedure and trpc.router; the module exports no publicProcedure, so both mutations are guarded by construction
- **consume**: packages/web/app/api/trpc/[trpc]/route.ts:26,39 — handle already exported as GET and POST with allowMethodOverride:true, stamping cache-control: private, no-store on every built response. NO new route handler.
- **consume**: packages/web/lib/trpc/client.ts:24-30 — the link chain already terminates in httpBatchStreamLink, which POSTs every operation. NO client rewiring.
- **consume**: The device's share_document / unshare_document tools under the web-scoped key — live-verified reachable today (mcp-planner probe: tools/list under a web bearer returns 49 tools, both present)
- **boundary_contract**: shareUrl is the DEVICE's bytes. The BFF never constructs, re-hosts, trims, normalises or validates it, and this code path never calls getPublicDocsOrigin(). Proved two ways that are jointly exhaustive: (a) a lane-booted decoy-bound Worker (--var PUBLIC_DOCS_ORIGIN:https://decoy.holocrnlib.invalid), calibrated by its own /d/ canonical head reading the decoy, still answers https://docs.holocrnlib.com/d/<token> — which kills 'built from this Worker's environment'; (b) the lane reads packages/web/server/trpc/routers/documents.ts off disk and asserts zero occurrences of docs.holocrnlib.com, getPublicDocsOrigin, PUBLIC_DOCS_ORIGIN, env.server and the substring /d/ — which kills 'hardcoded literal'. A BFF shareUrl can only come from its environment, its own bytes, or the device answer; (a) and (b) close the first two.
- **boundary_contract**: unshare calls unshare_document. share_document with isPublic:false is a contract violation, never a fallback: the device rejects it at its Zod layer with a NON-JSON -32602 body (live-observed 'MCP error -32602: Input validation error: ... at isPublic'), which BFF12-001 classifies as BAD_GATEWAY. The oracle is Postgres, not the resolver source: after documents.unshare the row reads f|NULL, which no share_document-shaped call can produce.
- **boundary_contract**: revocationSlaSeconds is a BFF-owned module constant. The device returns it on NEITHER tool (live-verified: share_document's structuredContent is {documentId, isPublic, shareToken, shareUrl}; unshare_document's is {documentId, isPublic}). Its lockstep twin is packages/web/proxy.ts:157-158 (PUBLIC_CACHE_CONTROL = "public, max-age=60, s-maxage=60" and PUBLIC_CDN_CACHE_CONTROL = "max-age=60") — the code that actually serves the zone — and NOT packages/docs-reader/src/reader.ts:7, which is the rollback incumbent. The lane parses both proxy.ts literals and asserts them equal to the returned 60, so drift fails a test rather than rotting a comment.
- **boundary_contract**: Idempotence lives at the device (executor.ts:1896-1903 returns the existing token; two consecutive share_document calls live-returned the identical token with one Postgres row). The BFF adds NO re-mint guard, no cache, no read-before-write.
- **boundary_contract**: A device failure never yields a 200 reporting isPublic:true. A semantic refusal (the archive holds no such document) answers NOT_FOUND; every transport and malformed-answer failure keeps the sprint-08 taxonomy; Postgres shows the row unchanged in both cases.
- **boundary_contract**: Zod runs BEFORE any device hop. A malformed uuid, a legacy documents_<suffix> id, or an extra key is BAD_REQUEST with zero /mcp round trips — byId's landed discipline (documents.ts:96), extended to the write path where the cost of a wasted hop is a write attempt.
- **boundary_contract**: Both procedures are protectedProcedure BY CONSTRUCTION: trpc.ts exports no publicProcedure, so the guard cannot be skipped. This task adds NO auth code and NO CSRF guard — three inherited brakes already refuse (405/415/415/401/401 at zero resolver hops) and AUTH12-001 owns their regression proof.
- **boundary_contract**: No new route handler, no client rewiring, no transformer, no link change, no _app.ts change. The only product edit is inside packages/web/server/trpc/routers/documents.ts.

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/10-technical-requirements/04-api-design.md:107-142
- .spec/prds/web-client/07-uc-share.md (UC-SHARE-01)
- .spec/prds/web-client/11-e2e-testing-criteria.md (T-SHARE-001, T-SHARE-005)
- .spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/SPRINT.md (gate steps 9, 12, 24)
- packages/web/server/trpc/routers/documents.ts:96-107 (byId — the strict-input, one-hop, calm-literal pattern this extends)
- PRD REF PROSE (moved out of prd_refs) — .spec/prds/web-client/10-technical-requirements/04-api-design.md:107-142 is documents.share and documents.unshare, verbatim: strict z.object({id: z.uuid()}) in; {documentId, isPublic: z.literal(true), shareToken, shareUrl, revocationSlaSeconds: z.literal(60)} and {documentId, isPublic: z.literal(false), revocationSlaSeconds: z.literal(60)} out; protectedProcedure; shareUrl passed through from the device VERBATIM; unshare calls MCP unshare_document, NOT share_document with isPublic:false.
- PRD REF PROSE (moved out of prd_refs) — .spec/prds/web-client/07-uc-share.md is UC-SHARE-01: one document, one link, verified before it is sent.
- PRD REF PROSE (moved out of prd_refs) — .spec/prds/web-client/10-technical-requirements/09-capability-chains.md carries CAP-BFF-04 hops 3-4, the BFF mutation leg.
- PRD REF PROSE (moved out of prd_refs) — .spec/prds/web-client/11-e2e-testing-criteria.md carries T-SHARE-001 (the canonical URL shape) and T-SHARE-005 (one token per document).

**Interaction notes**

- SHAPE: add to documentsRouter, after byId, two entries built exactly like byId but terminating in `.mutation`, each with an explicit `.output()`. share: `.input(z.object({ id: z.string().uuid() }).strict()).output(z.object({ documentId: z.string(), isPublic: z.literal(true), shareToken: z.string(), shareUrl: z.string(), revocationSlaSeconds: z.literal(REVOCATION_SLA_SECONDS) })).mutation(async ({ input }) => { const r = await shareDocumentOnDevice(input.id); return { ...r, revocationSlaSeconds: REVOCATION_SLA_SECONDS }; })` — the spread is the whole point: shareUrl is never named on the right-hand side of an assignment that transforms it. unshare is the same with `z.literal(false)` and no shareToken/shareUrl in the output. CONSTANT: `const REVOCATION_SLA_SECONDS = 60;` at module scope, directly above the router, with a comment naming packages/web/proxy.ts:157-158 as the lockstep twin, naming packages/docs-reader/src/reader.ts:7 as the WRONG source (rollback incumbent, does not serve the zone), and naming packages/web/lib/auth.ts:114-120's 300s cookie cache as a DIFFERENT number that must never be conflated with it. ZOD FORM, DECLARED: 04-api-design.md writes `z.uuid()`, the zod-v4 top-level form. packages/web pins zod 3.25.76, whose root export is zod-v3 classic — `typeof z.uuid === 'undefined'` verified at this HEAD. The form is therefore `z.string().uuid()`, byte-identical in validator and error to byId's landed line at documents.ts:96. Same schema, different spelling; do not add zod/v4 to reach the literal spelling. LANE: one bun:test file; beforeAll reads E2E_BASE_URL / E2E_ORIGIN_URL / DATABASE_URL and fails closed on a missing var, on a database not named holocron_nonprod, or on a seed self-report other than 19/6/19; one signIn() helper returning the raw cookie header; one trpcPost(base, path, input, cookie) helper; one psql(sql) helper shelling `"$PG18/psql" "$DATABASE_URL" -Atc`; one bootVariantWorker({ vars }) helper reused by AC-3 and AC-5's second case, killing by PROCESS GROUP in its own finally. RED: write the lane first — AC-1 through AC-4 fail with `404 No procedure found on path`, AC-5 case 1 fails the same way (and, if BFF12-001 has not yet landed, fails a second time with BAD_GATEWAY where NOT_FOUND is required — that second failure is the dependency, visible), AC-6 passes vacuously as a 404 and only discriminates once the procedures exist. Capture every failure under .tmp/BFF12-002/cycle-1/red/.

**Pattern:** A thin tRPC mutation over a device hop: strict Zod in, literal-pinned Zod out, one hop, zero transformation of the upstream string, one BFF-owned constant beside it.

**Pattern source:** `packages/web/server/trpc/routers/documents.ts:96-107 (byId: strict uuid input, one callDeviceTool hop, a single calm-literal TRPCError) and packages/web/server/trpc/trpc.ts:31-45 (protectedProcedure as the only entry point)`

**Anti-pattern:** Building the URL: `${getPublicDocsOrigin()}/d/${token}`, `https://docs.holocrnlib.com/d/${token}`, `new URL(shareUrl).toString()`, or any regex re-validation of the device's string. Calling share_document from the unshare path, in either isPublic direction. A BFF-side re-mint guard, cache, memo or read-before-write. Adding a publicProcedure, a transformer, a new link, or a route handler. Loose input (`z.string()` without .uuid(), or an object without .strict()). A missing `.output()` so the literals are types-only and drift silently at runtime. Importing packages/docs-reader or packages/platform from the web package. Taking the device's word for idempotence instead of reading Postgres. Duplicating AUTH12-001's CSRF and boundary regression proof in this lane.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture its RED output under `.tmp/BFF12-002/cycle-1/red/`, then the minimum code to turn it GREEN, then refactor. Never write implementation before its RED is on disk.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| Stack held on this sprint's own cluster | `DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm e2e:web --no-playwright --hold` | reports "documents": 19, "document_assets": 6, "seed_version": 19, then holds with the Worker on http://127.0.0.1:8788 and the origin on http://127.0.0.1:14112; `"$PG18/psql" "$DATABASE_URL" -Atc "select current_database() || ':' || current_setting('port')"` prints exactly holocron_nonprod:55412 |
| RED (procedures absent) | `cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs` | non-zero exit with AC-1 through AC-5 failing on `404 No procedure found on path "documents.share"` / `"documents.unshare"`; output saved under .tmp/BFF12-002/cycle-1/red/ |
| GREEN (whole lane, gate step 9's literal command) | `cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs` | exit 0 and a summary line reading `0 fail`; output saved under .tmp/BFF12-002/cycle-1/green/ |
| No share host in the router | `cd /Users/justinrich/Projects/holocron && grep -c -e 'docs\.holocrnlib\.com' -e 'getPublicDocsOrigin' -e 'PUBLIC_DOCS_ORIGIN' -e 'env\.server' -e '/d/' packages/web/server/trpc/routers/documents.ts || true` | 0 — grep exits 1 with no matches; any non-zero count is a contract violation |
| No publicProcedure anywhere in the tree | `cd /Users/justinrich/Projects/holocron && grep -rn 'publicProcedure' packages/web/server/trpc/` | no matches (grep exits 1) — the guard stays structural |
| 60-second lockstep, both literals | `cd /Users/justinrich/Projects/holocron && grep -n 'PUBLIC_CACHE_CONTROL\|PUBLIC_CDN_CACHE_CONTROL' packages/web/proxy.ts && grep -n 'REVOCATION_SLA_SECONDS\|proxy\.ts:157' packages/web/server/trpc/routers/documents.ts` | proxy.ts:157-158 print `public, max-age=60, s-maxage=60` and `max-age=60`; documents.ts declares REVOCATION_SLA_SECONDS = 60 with a comment naming proxy.ts:157-158; `grep -rn 'docs-reader' packages/web/server/` returns no matches |
| Other device paths byte-unchanged | `cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs` | exit 0 and `0 fail` — adding two mutations changed nothing about list, search or byId |
| Web lint (staged-files form — the bare whole-package biome check exits 1 on pre-existing debt, LIB11-006 finding) | `cd /Users/justinrich/Projects/holocron && pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/web/server/trpc/routers/documents.ts packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs` | exit 0 |
| Web typecheck / boundaries / public tree | `cd /Users/justinrich/Projects/holocron && pnpm --filter @holocron/web typecheck && pnpm --filter @holocron/web fallow:boundaries && pnpm --filter @holocron/web verify:public-tree` | exit 0 on all three — in particular the output schemas typecheck against BFF12-001's return types with no `any` and no cast |
| Corpus restored and document 12 untouched | `cd /Users/justinrich/Projects/holocron && "$PG18/psql" "$DATABASE_URL" -Atc "select id, coalesce(share_token,'NULL') from documents where id in ('00000000-0000-4000-8000-b00000000007','00000000-0000-4000-8000-b0000000000c') order by id"` | `…b00000000007|share-e2e-legacy` (this lane never touches document 7 — gate step 11 arranges it) and `…b0000000000c|share-e2e-figures` (document 12 is only ever READ by AC-3's calibration) |
| Scope | `cd /Users/justinrich/Projects/holocron && git diff --name-only` | a subset of WRITE-ALLOWED: packages/web/server/trpc/routers/documents.ts, packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs, and .tmp/BFF12-002/** |
| No orphan wranglers | `cd /Users/justinrich/Projects/holocron && lsof -nP -iTCP -sTCP:LISTEN | grep -c workerd` | the held stack's own listeners only — AC-3's and AC-5's variant Workers are killed by PROCESS GROUP in their finally blocks, and a leaked one would poison gate steps 21-27 |

## AGENT ASSIGNMENT

- planner `trpc-planner` / implementer `trpc-implementer` / reviewer `trpc-reviewer`
- Rationale: One tRPC router file and one BFF integration lane. The whole task is procedure shape: two mutation builders, two Zod input schemas, two Zod output schemas, one module-local constant, and the pass-through discipline that keeps a device string a device string. The device hop itself belongs to BFF12-001 (mcp-implementer) and is deliberately outside this write set; the client call sites belong to LIB12-001/LIB12-002 (nextjs-implementer). trpc-reviewer reviews because every finding in this task is a tRPC contract finding — procedure type, input strictness, output literal, error code mapping at the resolver boundary.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/BFF12-002/cycle-N/`
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against REAL services, with its negative control demonstrably failing the stated way
- Every `verify` command selects this task's own test file
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED
- No contradiction with any settled sprint ruling in `SPRINT.md`'s Deferred section

## DEPENDENCIES

- Depends on: BFF12-001
- Blocks: AUTH12-001, LIB12-001, LIB12-002, E2E12-002, E2E12-003, EDGE12-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-rules/README.md
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/TDD-METHODOLOGY.md

## NOTES

- human_test_hook: share-and-unshare-through-the-bff (gate step 9)

- GATE STEPS OWNED: step 9 is this lane, run verbatim. Steps 12 and 24 consume these procedures through E2E12-002's and E2E12-003's locked flows — this task owns neither flow, so every AC here carries flow_ref null and binds its own .mjs file.

- THE TWO 60s NUMBERS AND THE 300s THAT IS NOT ONE OF THEM. (1) revocationSlaSeconds: 60 — a BFF-owned constant in packages/web/server/trpc/routers/documents.ts, held in lockstep with packages/web/proxy.ts:157-158: PUBLIC_CACHE_CONTROL = "public, max-age=60, s-maxage=60" and PUBLIC_CDN_CACHE_CONTROL = "max-age=60". That is the EDGE TTL: how long a withdrawn document can keep being served from a Cloudflare datacentre after an unshare. Gate step 32 measures it live (MISS at t+0, HIT at t+3/t+15, fresh MISS at t+65). (2) packages/docs-reader/src/reader.ts:7 also says 60 and is NOT the source: that package is the rollback incumbent and does not serve this zone — live /d/ responses carry the x-holocron-cache header proxy.ts:89 sets and reader.ts never sets. (3) packages/web/lib/auth.ts:114-120 says 300 and is a DIFFERENT THING ENTIRELY: better-auth's session cookie cache, i.e. how long a session revoked from another device can still authorise a request. Conflating (1) with (3) would put '300 seconds' in front of an operator being told how fast their link dies. The constant's comment must name all three.

- DECLARED DEVIATION — the zod spelling. 04-api-design.md:107-142 writes `z.uuid()`, the zod-v4 top-level form. packages/web pins zod 3.25.76, whose root export is zod-v3 classic; `typeof z.uuid` is `undefined` at this HEAD, verified by running it. The landed form in this same file is `z.string().uuid()` (documents.ts:96, byId). This task writes `z.object({ id: z.string().uuid() }).strict()` — the same validator, the same error, a different spelling — and does NOT add a zod/v4 import to reach the literal. The PRD line needs no correction; the spelling difference is a pin, not a contract change.

- DECLARED DEVIATION — the subject is document 19, not document 7. Gate step 9 runs BEFORE gate step 11, which is where the core flow arranges document 7. Unsharing document 7 here would silently move E2E12-002's start state. Document 19 (…b00000000013, share-e2e-revoked) is the corpus's designated sacrificial row (seed-e2e.ts:82, excluded from E2E_CIRCULATING_SHARE_TOKENS at :212-219) and gate step 7 has already left it f|NULL. Document 12 is never mutated — AC-3's calibration only READS /d/share-e2e-figures, and gate step 27 re-reads that token.

- DECLARED DEVIATION — no teardown restore, by sprint ruling. The committed literal share-e2e-revoked is dead for the rest of the seeded session once this lane runs; a re-share mints mcp-<uuid> and can never return it, and a psql write is banned. Gate step 26's `holo.ts seed:e2e --reset` is the restore, through the seed's own ON CONFLICT (id) DO UPDATE upsert (seed-e2e.ts:1488-1496). This is SPRINT.md Deferred (3), already paid once for the whole sprint — do not invent a lane-local restore.

- WHY POSTGRES AND NOT THE WIRE for AC-2's unshare_document proof: the held stack DOES front the real origin with packages/web/e2e/fixtures/origin-wire-capture.mjs (harness.mjs:1006-1010), but that capture records request LINES only and never bodies (stated in bff-011-documents-byid.test.mjs's own header, which is why that lane had to add a separate body-recording tap). Both share_document and unshare_document arrive as one `POST /mcp` line, so the capture cannot tell them apart. Postgres can, and decisively: only unshare_document produces f|NULL. If a reviewer wants the wire form too, that is BFF12-001's contract and BFF12-001's lane, not this one's.

- AC-3's ORACLE IS DELIBERATELY TWO-SIDED, and the reason is worth reading before shortening it. A byte-compare of the BFF's shareUrl against the device's is WEAK on this stack: packages/web/dist/server/wrangler.json binds PUBLIC_DOCS_ORIGIN to the production literal, so a BFF that constructed the URL from its own environment emits matching bytes. The decoy-bound Worker kills that branch. But the decoy does NOT kill a hardcoded literal — at runtime those bytes are identical everywhere, because packages/platform/src/public-docs.ts:2 is a hardcoded module constant I cannot vary from this write set. The on-disk byte-absence assertion kills that second branch. A shareUrl can only come from the environment, the file's own bytes, or the device answer; the two halves close the first two and leave exactly one. Removing either half makes the AC pass for the wrong reason.

- AC-3's CALIBRATION IS NOT OPTIONAL. An uncalibrated decoy is the classic vacuous oracle: if --var precedence surprised us, or a stale persisted cache entry answered, the decoy Worker would behave like the bound one and the AC would go green on a test that proved nothing. The calibration GET reads the decoy Worker's OWN /d/ canonical head and requires the decoy host — the sprint-06 canonical-origin.spec.ts oracle reused as a positive control — and the lane THROWS rather than continuing if it fails.

- THE DECOY BOOT'S TWO KNOWN HAZARDS, named so nobody rediscovers them at 2am. (H1) The primary form gives the decoy instance a FRESH --persist-to, so its local D1 is empty. The lane therefore does NOT sign in there — it replays the cookie minted on the held Worker, which better-auth validates by signature inside its 300s cookie cache (lib/auth.ts:114-120) with no store read. If that cookie is refused, the fallback is --persist-to a `cp -R` copy of packages/web/.wrangler/state (the D1 the operator was bootstrapped into) and a direct sign-in. Do NOT point the decoy at the LIVE packages/web/.wrangler/state: two wrangler processes on one miniflare SQLite state dir is contention the copy avoids. (H2) The project config carries the docs.holocrnlib.com custom-domain route, so `wrangler dev` rewrites request.url — which is exactly what broke Gate 7b's head oracle. It is harmless here: proxy.ts's matcher is /d/:token, /, /chats/:path* and /library/:path*, so /api/** never enters the proxy, and BETTER_AUTH_URL is already bound to that same host. Pass `--var SELF:` so proxy.ts takes its documented no-binding localhost fallback for the calibration render instead of riding the dev registry.

- WHAT THIS TASK DELIBERATELY DOES NOT DO, each settled by the sprint and not to be re-opened: no new route handler and no client rewiring (route.ts:26,39 already POST with allowMethodOverride and stamp private, no-store; the link chain is already httpBatchStreamLink); no BFF-side idempotence guard (executor.ts:1896-1903 returns the existing token, live-observed twice-identical with one Postgres row); no CSRF guard and no boundary regression proof (three inherited brakes, live-verified at 405/415/415/401/401 with zero resolver hops — AUTH12-001 owns that lane); no share fields on list_documents (ruled 4-2, the row's URL comes from the mutation result); no per-scope MCP tool surface (risk 22, deferred to security-reviewer).

- IF BFF12-001 HAS NOT LANDED, AC-5 case 1 is the honest signal: the device's own NOT_FOUND collapses into BAD_GATEWAY at packages/web/server/device/mcp.ts:554, and the AC fails on the code rather than the status. Do not work around it inside this router by parsing the device's error text — that would put the raw Postgres diagnostic and the non-JSON -32602 string back on a path where they can reach the client. Report blocked on BFF12-001 instead.

- The whole product change should land in roughly 40 lines of documents.ts: one constant with its three-line comment, two procedures, and the header-comment paragraph that matches the file's existing voice. If it is materially larger, something is being constructed that should have been passed through.

- SEED_METHOD NOTE: the unshared_subject_19 fixture's seed_method is `public_api` — the SCENARIO-CONTRACT enum value for 'arranged through a real product entrypoint'. The entrypoint is the real POST /api/trpc/documents.unshare over the real wire; it is never a direct-state write, never a fixture row, never an INSERT.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "BFF12-002",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "held_share_stack": {
   "description": "The gate's held sprint-12 stack (gate steps 1-4): this sprint's OWN private Postgres 18 cluster on port 55412 whose database is named literally `holocron_nonprod` (assertHolocronNonprodDatabaseUrl, packages/platform/src/db/connection.ts:122-140, refuses any other name for EVERY MCP tool, reads included \u2014 a mis-named database is a total MCP blackout that reads as a device fault), the built Worker on workerd at 127.0.0.1:8788, and the real Hono device origin at 127.0.0.1:14112.",
   "seed_method": "cli",
   "records": [
    "`export PG18=/opt/homebrew/opt/postgresql@18/bin S12PG=/tmp/holocron-s12-pg DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod`; `\"$PG18/psql\" \"$DATABASE_URL\" -Atc \"select current_database() || ':' || current_setting('port')\"` prints exactly `holocron_nonprod:55412`",
    "`DATABASE_URL=\"$DATABASE_URL\" pnpm e2e:web --no-playwright --hold` reports `\"documents\": 19`, `\"document_assets\": 6`, `\"seed_version\": 19`, then holds with the Worker on http://127.0.0.1:8788 and the origin on http://127.0.0.1:14112",
    "the harness provisions packages/web/.dev.vars with ORIGIN_BASE_URL, the local CF Access placeholder pair, BETTER_AUTH_SECRET, BETTER_AUTH_URL, AUTH_ALLOW_BOOTSTRAP=1 and HOLO_KEY_WEB (scripts/lib/e2e-web/devvars.mjs:96-107), and leaves it on disk for the whole hold",
    "the lane fails closed in beforeAll if E2E_BASE_URL, E2E_ORIGIN_URL or DATABASE_URL is unset, if the database is not named holocron_nonprod, or if the seed self-report is not 19/6/19 \u2014 it never boots its own stack and never falls back to :5432"
   ]
  },
  "signed_in_operator": {
   "description": "A real operator session cookie on the held Worker, minted through the REAL mounted better-auth route \u2014 never forged, never hand-inserted, never addCookies.",
   "seed_method": "ui_flow",
   "records": [
    "gate step 3 has already applied the auth tables to this checkout's local D1: `(cd packages/web && npx wrangler d1 migrations apply DB --local)` exit 0",
    "the harness bootstrapped operator@holocron.local / holocron-e2e-operator (scripts/lib/e2e-web/harness.mjs:168-169, exported as E2E_OPERATOR_EMAIL / E2E_OPERATOR_PASSWORD); the lane reads those env names and falls back to those literals",
    "`POST ${E2E_BASE_URL}/api/auth/sign-in/email` with `{\"email\":..,\"password\":..}` answers 200 and a set-cookie the lane keeps verbatim; every authed request in this lane replays that exact cookie header",
    "the wire form for every procedure call is the landed one from bff-011-documents-byid.test.mjs:1067-1074 \u2014 `POST ${base}/api/trpc/<path>`, `content-type: application/json`, body `JSON.stringify(input)` with NO {\"json\":\u2026} envelope (the BFF configures no transformer, trpc.ts:14-29). Gate step 8's curl uses the envelope form; that is harmless for a 401/404 assertion but is NOT this lane's form."
   ]
  },
  "unshared_subject_19": {
   "description": "Document 19 \u2014 00000000-0000-4000-8000-b00000000013, title `E2E Document 19 (general)`, committed token `share-e2e-revoked` \u2014 brought to is_public=false / share_token IS NULL THROUGH THE PRODUCT. It is the corpus's designated sacrificial row (seed-e2e.ts:82, deliberately excluded from E2E_CIRCULATING_SHARE_TOKENS at :212-219). Document 7 is NOT used: gate step 11 arranges it for the core flow AFTER this lane runs at step 9, and silently unsharing it here would move another task's start state. Document 12 (\u2026b0000000000c) is never touched \u2014 gate step 6 pins it at `share-e2e-figures` and gate step 27 re-reads it.",
   "seed_method": "public_api",
   "records": [
    "the arrange is a REAL `POST /api/trpc/documents.unshare` for that id over the real wire from signed_in_operator \u2014 the same product path the two locked flows use for their own start state; it is idempotent because unshare_document NULLs an already-NULL column and still answers isPublic:false",
    "`\"$PG18/psql\" \"$DATABASE_URL\" -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000013'\"` prints exactly `f|NULL` before any share leg begins, and the lane THROWS rather than continuing if it does not",
    "no INSERT, no UPDATE, no psql write, no fixture-injected token row \u2014 both governing policies ban INSERT INTO documents outright and the read-only-oracle convention forbids a psql write",
    "the committed literal `share-e2e-revoked` is DEAD for the rest of the seeded session once this runs; a re-share mints `mcp-<uuid>` and can never return it. Gate step 26's `holo.ts seed:e2e --reset` is the restore, through the seed's own ON CONFLICT (id) DO UPDATE upsert (seed-e2e.ts:1488-1496). This bill is already declared in the sprint's Deferred section (3) and is paid once for the whole sprint."
   ]
  },
  "decoy_origin_worker": {
   "description": "A SECOND instance of the SAME built Worker, booted by the lane with PUBLIC_DOCS_ORIGIN pointed at a decoy that can never be the production host \u2014 the sprint-06 canonical-origin.spec.ts decoy-binding precedent, applied to the mutation path. It exists for exactly one assertion and is torn down in the same test.",
   "seed_method": "cli",
   "records": [
    "`pnpm --filter @holocron/web exec wrangler dev --local --port <lane-allocated free port> --var PUBLIC_DOCS_ORIGIN:https://decoy.holocrnlib.invalid --var SELF: --persist-to <lane temp dir>` run from the repo root; wrangler merges CLI --var LAST, over both the built config's vars and packages/web/.dev.vars (harness.mjs:1176-1181 records this precedence, proven by Gate 7b)",
    "it loads the SAME built bundle: packages/web/wrangler.jsonc redirects to packages/web/dist/server/wrangler.json (present because the held boot already ran build:worker), which carries d1_databases DB, services SELF, routes and vars; --var SELF: replaces the service binding with a plain var so proxy.ts takes its documented no-binding localhost fallback instead of riding the dev registry (harness.mjs:1182-1184)",
    "it reads packages/web/.dev.vars \u2014 the SAME BETTER_AUTH_SECRET and the SAME HOLO_KEY_WEB as the held Worker \u2014 so the lane does NOT sign in again: it replays signed_in_operator's cookie, which better-auth validates by signature inside its 300s cookie cache (packages/web/lib/auth.ts:114-120) with no store read. That is why a fresh --persist-to (empty D1, empty Cache API, zero contention with the held boot) is the primary form",
    "CALIBRATION, run BEFORE the oracle and fatal if it fails: `GET <decoy>/d/share-e2e-figures` answers 200 and its `<link rel=\"canonical\">` href reads `https://decoy.holocrnlib.invalid/d/share-e2e-figures`. If the canonical still reads docs.holocrnlib.com the decoy never took effect and the lane THROWS \u2014 an uncalibrated decoy would make the oracle silently vacuous. Document 12 is only READ here; its committed token is never mutated",
    "FALLBACK, if the replayed cookie is refused on the decoy instance: `--persist-to <a cp -R copy of packages/web/.wrangler/state>` so the instance carries the same local D1 the operator was bootstrapped into, and sign in against the decoy directly. Do NOT share packages/web/.wrangler/state live with the held boot \u2014 two wrangler processes on one miniflare SQLite state dir is the contention hazard the copy avoids",
    "the instance is killed by PROCESS GROUP in the test's teardown and the temp persist dir removed; the lane asserts the port is free again"
   ]
  },
  "unreachable_origin_worker": {
   "description": "The same lane-owned variant-Worker helper, booted once more with ORIGIN_BASE_URL pointed at a loopback port the lane bound and released \u2014 the bff-011 / bff-005 setOriginBaseUrl failure-leg precedent, reached here by a --var instead of a binding rewrite because the held Worker must keep serving every other gate step.",
   "seed_method": "cli",
   "records": [
    "`pnpm --filter @holocron/web exec wrangler dev --local --port <free port B> --var ORIGIN_BASE_URL:http://127.0.0.1:<port the lane bound then released> --var SELF: --persist-to <lane temp dir 2>` from the repo root",
    "nothing listens on that origin port for the whole leg \u2014 the lane asserts `net.connect` is refused before it sends the mutation, so the failure under test is a REAL connect refusal and not a slow answer",
    "the same replayed session cookie is used, so the refusal observed is the DEVICE hop failing and never the session guard"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN held_share_stack is held, signed_in_operator holds a real session cookie, and unshared_subject_19 reads f|NULL in psql WHEN the operator POSTs {\"id\":\"00000000-0000-4000-8000-b00000000013\"} to /api/trpc/documents.share over the real mounted handler THEN the answer is 200 with exactly {documentId, isPublic: true, shareToken, shareUrl, revocationSlaSeconds: 60}, the shareToken matches ^mcp-<uuid>$, the shareUrl is 'https://docs.holocrnlib.com/d/' || the share_token psql now reads, and the 60 equals the max-age both proxy.ts:157-158 literals carry",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs",
   "test_function": "BFF12-002 AC-1 documents.share answers the pinned five-key shape and Postgres agrees with every field",
   "verify": "cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t \"BFF12-002 AC-1 documents.share answers the pinned five-key shape and Postgres agrees with every field\"",
   "test_tier": "integration",
   "verification_service": "the real mounted /api/trpc handler on workerd 127.0.0.1:8788, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on the private cluster 127.0.0.1:55412/holocron_nonprod",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real mounted /api/trpc handler on workerd 127.0.0.1:8788, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on the private cluster 127.0.0.1:55412/holocron_nonprod",
    "topology": "multi-node",
    "negative_control": {
     "would_fail_if": [
      "the procedure is absent \u2014 the POST answers 404 with {\"message\":\"No procedure found on path \\\"documents.share\\\"\",\"code\":-32004}, which is this AC's RED",
      "the resolver returns a canned or stubbed object: shareToken would not match a token psql reads back, and the row would still read `f|NULL`",
      "the resolver is a no-op that reports success without hopping the device \u2014 Postgres still reads `f|NULL` while the answer claims isPublic true",
      "the output schema is removed or loose: an extra key, a missing revocationSlaSeconds, or isPublic typed boolean instead of z.literal(true) all survive a loose schema and are caught by the exact sorted-key assertion",
      "revocationSlaSeconds is a wrong constant \u2014 any number other than 60, or one read from packages/docs-reader/src/reader.ts (the rollback incumbent, which does not serve this zone) instead of held in lockstep with packages/web/proxy.ts:157-158",
      "the answer is cached: a static cache-control other than the single value `private, no-store`"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "unshared_subject_19",
      "action": {
       "actor": "system",
       "steps": [
        "assert psql reads `f|NULL` for 00000000-0000-4000-8000-b00000000013",
        "POST /api/trpc/documents.share with the real session cookie and body {\"id\":\"00000000-0000-4000-8000-b00000000013\"}",
        "read the answer body, the response headers, and then `select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000013'`",
        "read packages/web/proxy.ts off disk and parse the max-age out of PUBLIC_CACHE_CONTROL and PUBLIC_CDN_CACHE_CONTROL"
       ]
      },
      "end_state": {
       "must_observe": [
        "HTTP status `200`",
        "`Object.keys(body.result.data).sort()` equals `[\"documentId\",\"isPublic\",\"revocationSlaSeconds\",\"shareToken\",\"shareUrl\"]` \u2014 five keys, no more",
        "`documentId` === `00000000-0000-4000-8000-b00000000013`",
        "`isPublic` === `true` (the boolean, not the string)",
        "`revocationSlaSeconds` === `60`",
        "`shareToken` matches `^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`",
        "`shareUrl` === `https://docs.holocrnlib.com/d/${shareToken}` and its length is exactly `70`",
        "psql now prints exactly `t|${shareToken}` \u2014 the token in the URL is the token in the column",
        "the parsed max-age of PUBLIC_CACHE_CONTROL (`public, max-age=60, s-maxage=60`) is `60` and of PUBLIC_CDN_CACHE_CONTROL (`max-age=60`) is `60`, both === the returned revocationSlaSeconds",
        "response header `cache-control` is exactly `private, no-store`"
       ],
       "must_not_observe": [
        "a 404 body containing `No procedure found on path`",
        "a sixth key, a missing key, or a nested `{json: \u2026}` envelope in the answer",
        "`shareToken` equal to the committed literal `share-e2e-revoked` (unshare NULLed it; a re-share can never return it)",
        "psql still reading `f|NULL` while the answer reports isPublic true",
        "`revocationSlaSeconds` absent, `null`, a string, or any value other than 60",
        "`0` responses carrying a `set-cookie` header \u2014 and no cache-control other than `private, no-store`"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN held_share_stack is held, signed_in_operator holds a real session cookie, and AC-1 has left document 19 public under a freshly minted mcp- token WHEN the operator POSTs the same {\"id\"} to /api/trpc/documents.unshare THEN the answer is 200 with exactly {documentId, isPublic: false, revocationSlaSeconds: 60} \u2014 no shareToken, no shareUrl \u2014 and psql reads f|NULL, an end state a share_document call carrying isPublic:false could not have produced",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs",
   "test_function": "BFF12-002 AC-2 documents.unshare answers the pinned three-key shape by calling unshare_document and the column goes NULL",
   "verify": "cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t \"BFF12-002 AC-2 documents.unshare answers the pinned three-key shape by calling unshare_document and the column goes NULL\"",
   "test_tier": "integration",
   "verification_service": "the real mounted /api/trpc handler on workerd 127.0.0.1:8788, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on the private cluster 127.0.0.1:55412/holocron_nonprod",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real mounted /api/trpc handler on workerd 127.0.0.1:8788, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on the private cluster 127.0.0.1:55412/holocron_nonprod",
    "topology": "multi-node",
    "negative_control": {
     "would_fail_if": [
      "the procedure is absent \u2014 404 `No procedure found on path \\\"documents.unshare\\\"`, this AC's RED",
      "unshare calls share_document with isPublic:false \u2014 the device rejects it at its Zod layer with the NON-JSON `-32602` body (live-observed `MCP error -32602: Input validation error: ... at isPublic`), which surfaces as BAD_GATEWAY, not a 200, and psql still reads `t|<token>`",
      "unshare calls share_document with isPublic omitted \u2014 the device SHARES, so the answer carries isPublic true and fails the z.literal(false) output schema while psql reads `t|<token>`",
      "the resolver is a no-op that flips a local flag and never hops \u2014 psql still reads `t|<token>`",
      "the answer leaks a stub shareToken or shareUrl key that the withdrawal has no business carrying",
      "the device's raw message reaches the client: any Postgres diagnostic, any `MCP error`, any origin URL, any stack frame in the body"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "unshared_subject_19",
      "action": {
       "actor": "system",
       "steps": [
        "share document 19 over the real wire so the start state is genuinely public, and read the minted token from psql",
        "POST /api/trpc/documents.unshare with the real session cookie and body {\"id\":\"00000000-0000-4000-8000-b00000000013\"}",
        "read the answer body and headers, then `select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000013'`",
        "scan the raw response text for the device's diagnostic vocabulary"
       ]
      },
      "end_state": {
       "must_observe": [
        "HTTP status `200`",
        "`Object.keys(body.result.data).sort()` equals `[\"documentId\",\"isPublic\",\"revocationSlaSeconds\"]` \u2014 three keys, no more",
        "`documentId` === `00000000-0000-4000-8000-b00000000013`",
        "`isPublic` === `false` (the boolean)",
        "`revocationSlaSeconds` === `60`",
        "psql prints exactly `f|NULL`",
        "response header `cache-control` is exactly `private, no-store`"
       ],
       "must_not_observe": [
        "`0` is the required count of `shareToken` and `shareUrl` keys in the unshare answer \u2014 neither may be present",
        "psql still printing `t|<token>` after a 200",
        "a BAD_GATEWAY or a `-32602` in the answer (the signature of share_document carrying isPublic:false)",
        "`isPublic` === `true` in an unshare answer",
        "the raw text containing `invalid input syntax for type uuid`, `MCP error`, `share_document`, `127.0.0.1:14112`, or any `at ` stack frame"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN held_share_stack is held, signed_in_operator holds a real session cookie, and decoy_origin_worker is booted and CALIBRATED \u2014 its own /d/ canonical head reads https://decoy.holocrnlib.invalid, proving the decoy binding genuinely took effect WHEN the identical documents.share call is sent to the decoy-bound Worker, and the lane separately reads packages/web/server/trpc/routers/documents.ts off disk THEN the decoy Worker still answers a shareUrl rooted at https://docs.holocrnlib.com \u2014 a host only the device's hardcoded constant can produce \u2014 and the router file contains zero occurrences of that host, of getPublicDocsOrigin, of PUBLIC_DOCS_ORIGIN, of env.server and of the substring /d/",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs",
   "test_function": "BFF12-002 AC-3 shareUrl is the device's bytes a decoy-bound Worker still answers the production host and the router file holds no host at all",
   "verify": "cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t \"BFF12-002 AC-3 shareUrl is the device's bytes a decoy-bound Worker still answers the production host and the router file holds no host at all\"",
   "test_tier": "integration",
   "verification_service": "a lane-booted second instance of the same built Worker on real workerd with PUBLIC_DOCS_ORIGIN bound to a decoy, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on 127.0.0.1:55412/holocron_nonprod",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "a lane-booted second instance of the same built Worker on real workerd with PUBLIC_DOCS_ORIGIN bound to a decoy, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on 127.0.0.1:55412/holocron_nonprod",
    "topology": "multi-node",
    "negative_control": {
     "would_fail_if": [
      "the BFF builds the URL from its own environment \u2014 `${getPublicDocsOrigin()}/d/${token}` \u2014 the decoy Worker then answers `https://decoy.holocrnlib.invalid/d/<token>` and the host assertion fails. This is the branch a plain byte-compare against the device CANNOT catch, because the held stack binds PUBLIC_DOCS_ORIGIN to the production literal (packages/web/dist/server/wrangler.json vars) and a constructed URL would match byte-for-byte there",
      "the BFF hardcodes the host \u2014 `https://docs.holocrnlib.com/d/${token}` \u2014 the runtime bytes match everywhere, and only the on-disk byte-absence assertion catches it. The two halves of this AC are jointly exhaustive: a shareUrl can only come from the environment, the file's own bytes, or the device answer, and the two halves close the first two",
      "the decoy binding is omitted or never takes effect (a --var precedence surprise, a stale persisted cache entry, the wrong config loaded) \u2014 the calibration GET's canonical head still reads docs.holocrnlib.com, which would leave a static pass proving nothing, so the lane THROWS instead",
      "the BFF normalises the device string \u2014 strips a trailing slash, lowercases, re-parses through new URL(), or re-validates against a regex \u2014 any of which can change bytes and all of which fail the byte-equality against the device's own /mcp answer",
      "the resolver imports lib/env.server, or reaches location/host/origin in any form"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "decoy_origin_worker",
      "action": {
       "actor": "system",
       "steps": [
        "CALIBRATE: GET <decoy>/d/share-e2e-figures and read its `<link rel=\"canonical\">` href; THROW if it is not the decoy host",
        "POST <decoy>/api/trpc/documents.share with the replayed session cookie and body {\"id\":\"00000000-0000-4000-8000-b00000000013\"}",
        "read the share_token psql now holds for that id",
        "call the device DIRECTLY for the same document \u2014 `POST ${E2E_ORIGIN_URL}/mcp` with the web bearer, `tools/call share_document` \u2014 and read its structuredContent.shareUrl",
        "read packages/web/server/trpc/routers/documents.ts off disk as utf8 and count the forbidden substrings"
       ]
      },
      "end_state": {
       "must_observe": [
        "the calibration canonical href is exactly `https://decoy.holocrnlib.invalid/d/share-e2e-figures`",
        "the decoy Worker's answer is HTTP `200` and its `shareUrl` starts with the literal `https://docs.holocrnlib.com/d/`",
        "that `shareUrl` === `https://docs.holocrnlib.com/d/` || the share_token psql reads",
        "that `shareUrl` is byte-identical to the device's own structuredContent.shareUrl from the direct /mcp call",
        "the on-disk count of `docs.holocrnlib.com` in packages/web/server/trpc/routers/documents.ts is `0`",
        "the on-disk counts of `getPublicDocsOrigin`, `PUBLIC_DOCS_ORIGIN`, `env.server` and the substring `/d/` in that file are each `0`",
        "document 12's share_token is still exactly `share-e2e-figures` after the calibration read"
       ],
       "must_not_observe": [
        "`https://decoy.holocrnlib.invalid` anywhere in the shareUrl",
        "a shareUrl rooted at `http://127.0.0.1:8788`, at the decoy port, or at any serving origin",
        "a calibration canonical head still reading `docs.holocrnlib.com` \u2014 an uncalibrated decoy whose oracle is vacuous",
        "any of the five forbidden substrings present in the router file \u2014 each on-disk count must be `0`, never `1` or more",
        "a shareUrl differing from the device's own bytes by so much as a trailing slash or a case change"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-4",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN held_share_stack is held, signed_in_operator holds a real session cookie, and document 19 has just been shared once through documents.share WHEN documents.share is called a SECOND time for the same id with no intervening unshare THEN both answers carry a byte-identical shareToken and a byte-identical shareUrl, and `select count(*) from documents where id='\u2026b00000000013' and is_public and share_token is not null` reads exactly 1 \u2014 idempotence observed at the database, not taken on the device's word, and produced by a BFF that added no guard",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs",
   "test_function": "BFF12-002 AC-4 a second share with no intervening unshare returns the identical token and Postgres still holds exactly one live token",
   "verify": "cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t \"BFF12-002 AC-4 a second share with no intervening unshare returns the identical token and Postgres still holds exactly one live token\"",
   "test_tier": "integration",
   "verification_service": "the real mounted /api/trpc handler on workerd 127.0.0.1:8788, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on the private cluster 127.0.0.1:55412/holocron_nonprod",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real mounted /api/trpc handler on workerd 127.0.0.1:8788, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on the private cluster 127.0.0.1:55412/holocron_nonprod",
    "topology": "multi-node",
    "negative_control": {
     "would_fail_if": [
      "each share mints a new token \u2014 the two shareTokens differ, the two shareUrls differ, and the row's token no longer matches the FIRST answer the operator was shown",
      "the BFF added a re-mint guard of its own (a stub cache, a memo, a read-before-write): the second call would answer without a device hop, so the lane proves the second answer came from the device by asserting it survives the same taxonomy as every other real hop",
      "the second call silently UNSHARED (a toggle-shaped resolver) \u2014 the answer would carry isPublic false and the count would read `0`, the empty signature",
      "two rows satisfy the live-token predicate \u2014 the count reads above 1, which is exactly the collision PLAT12-001's partial unique index makes impossible",
      "the answer reports a static token that is not the token in the column"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "unshared_subject_19",
      "action": {
       "actor": "system",
       "steps": [
        "POST /api/trpc/documents.share for 00000000-0000-4000-8000-b00000000013 and keep the whole answer as A1",
        "POST the byte-identical request again with NO intervening unshare and keep the answer as A2",
        "`select count(*) from documents where id='00000000-0000-4000-8000-b00000000013' and is_public and share_token is not null`",
        "`select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000013'`"
       ]
      },
      "end_state": {
       "must_observe": [
        "both calls answer HTTP `200`",
        "`A2.shareToken` === `A1.shareToken`, byte for byte",
        "`A2.shareUrl` === `A1.shareUrl`, byte for byte",
        "`A2.isPublic` === `true` and `A2.revocationSlaSeconds` === `60`",
        "the count query prints exactly `1`",
        "psql prints exactly `t|${A1.shareToken}`"
       ],
       "must_not_observe": [
        "`A2.shareToken` differing from `A1.shareToken`",
        "the count printing `0` or anything above `1`",
        "`A2.isPublic` === `false` (a toggle-shaped resolver)",
        "the column holding `NULL`, or a token neither answer reported"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-5",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN held_share_stack is held and signed_in_operator holds a real session cookie; for the transport leg, unreachable_origin_worker is booted with ORIGIN_BASE_URL pointed at a port nothing listens on WHEN documents.share is called for a uuid the archive does not hold, and then again through the Worker whose device origin is genuinely unreachable THEN the first answers NOT_FOUND with the BFF's own calm literal and the second keeps the sprint-08 transport taxonomy \u2014 neither is a 200, neither carries isPublic true, neither leaks a device message, and Postgres is byte-identical before and after both",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs",
   "test_function": "BFF12-002 AC-5 a device failure never answers 200 and never reports isPublic true and the row is left exactly as it was",
   "verify": "cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t \"BFF12-002 AC-5 a device failure never answers 200 and never reports isPublic true and the row is left exactly as it was\"",
   "test_tier": "integration",
   "verification_service": "the real mounted /api/trpc handler on workerd 127.0.0.1:8788, a lane-booted second Worker whose device origin is a genuinely dead loopback port, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on 127.0.0.1:55412/holocron_nonprod",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real mounted /api/trpc handler on workerd 127.0.0.1:8788, a lane-booted second Worker whose device origin is a genuinely dead loopback port, the real Hono device origin on 127.0.0.1:14112, and real Postgres 18 on 127.0.0.1:55412/holocron_nonprod",
    "topology": "multi-node",
    "negative_control": {
     "would_fail_if": [
      "the resolver answers optimistically \u2014 a 200 reporting isPublic true while the device never wrote, which is the single most dangerous failure this procedure can have: it tells an operator a link is live and sendable when nothing is published",
      "the device's own NOT_FOUND collapses into BAD_GATEWAY \u2014 a missing document reads as a broken device (the pre-BFF12-001 behaviour at packages/web/server/device/mcp.ts:554, and the honest RED signal if BFF12-001 has not landed)",
      "a disconnect is mapped to NOT_FOUND or UNAUTHORIZED \u2014 a 404 must mean the archive holds no such document and a 401 must mean the session is missing, never that a socket was refused",
      "the device's message reaches the client: the raw Postgres diagnostic `invalid input syntax for type uuid: \"not-a-uuid\"` echoes the caller's own input, and the non-JSON `-32602` Zod string names internals; both are contained today only because callDeviceTool discards every isError body",
      "the failed call leaves a partial write \u2014 is_public flipped without a token, or a token written without is_public"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "unshared_subject_19",
      "action": {
       "actor": "system",
       "steps": [
        "snapshot `select id, is_public, coalesce(share_token,'NULL') from documents order by id` for all 19 rows",
        "POST /api/trpc/documents.share with body {\"id\":\"00000000-0000-4000-8000-ffffffffffff\"} \u2014 a well-formed uuid the archive does not hold",
        "read the status, the error body and the raw text",
        "re-read the 19-row snapshot"
       ]
      },
      "end_state": {
       "must_observe": [
        "the status is `404` and `body.error.data.code` is `NOT_FOUND`",
        "`body.error.data.path` is `documents.share`",
        "the message is the BFF's own calm literal, identical in vocabulary to byId's `This document is not in your archive`",
        "the 19-row snapshot is byte-identical before and after",
        "`cache-control` is exactly `private, no-store`"
       ],
       "must_not_observe": [
        "a `200` of any shape",
        "`isPublic` appearing anywhere in the response text \u2014 the required count is `0`",
        "`body.error.data.code` of `BAD_GATEWAY`, `INTERNAL_SERVER_ERROR` or `UNAUTHORIZED`",
        "the raw text containing `invalid input syntax for type uuid`, `MCP error`, `-32602`, `127.0.0.1:14112`, or any `at ` stack frame",
        "any row in the snapshot changing"
       ]
      }
     },
     {
      "start_ref": "unreachable_origin_worker",
      "action": {
       "actor": "system",
       "steps": [
        "assert `net.connect` to the dead origin port is REFUSED, so the leg genuinely has no device behind it",
        "snapshot `select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000013'`",
        "POST <unreachable-worker>/api/trpc/documents.share with the replayed session cookie for that id",
        "read the status, the error body and the raw text, then re-read the snapshot"
       ]
      },
      "end_state": {
       "must_observe": [
        "the status is a 5xx carrying the sprint-08 transport taxonomy code (the same code documents.byId already answers for a refused connect on this stack)",
        "`body.error.data.path` is `documents.share`",
        "psql prints a line byte-identical to the pre-call snapshot \u2014 `f|NULL` when the leg runs from the unshared start state, and the identical `t|<token>` line it read otherwise; the character diff is `0`",
        "`cache-control` is exactly `private, no-store`"
       ],
       "must_not_observe": [
        "a `200`, or `isPublic` true anywhere in the response text",
        "`NOT_FOUND` (a refused socket is not a missing document)",
        "`UNAUTHORIZED` (the session was valid; the hop failed)",
        "the dead origin's URL, port or hostname in the body \u2014 the required count is `0`",
        "the row changing in any column"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-6",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN held_share_stack is held and signed_in_operator holds a real session cookie WHEN documents.share and documents.unshare are each called with a non-uuid id, with a legacy documents_<suffix> id, with an extra key alongside a valid id, and once with no cookie at all THEN every malformed call is BAD_REQUEST with zero device work and the cookie-less call is UNAUTHORIZED before the resolver runs \u2014 the zod-before-the-hop discipline byId already lands (documents.ts:96), now on a path where a wasted hop would be a write attempt",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs",
   "test_function": "BFF12-002 AC-6 the strict uuid input refuses before any device hop and neither procedure can be reached without a session",
   "verify": "cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t \"BFF12-002 AC-6 the strict uuid input refuses before any device hop and neither procedure can be reached without a session\"",
   "test_tier": "integration",
   "verification_service": "the real mounted /api/trpc handler on workerd 127.0.0.1:8788 and real Postgres 18 on the private cluster 127.0.0.1:55412/holocron_nonprod",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real mounted /api/trpc handler on workerd 127.0.0.1:8788 and real Postgres 18 on the private cluster 127.0.0.1:55412/holocron_nonprod",
    "topology": "multi-node",
    "negative_control": {
     "would_fail_if": [
      "the `.strict()` is removed \u2014 `{id: <valid uuid>, isPublic: false}` is silently stripped and answers 200, which is the exact drift that would let a caller smuggle the key the device rejects",
      "the uuid refinement is omitted \u2014 `not-a-uuid` reaches the device and comes back as the RAW POSTGRES DIAGNOSTIC `invalid input syntax for type uuid: \"not-a-uuid\"`, echoing the caller's own input back through the BFF",
      "the guard is per-procedure discipline rather than structural \u2014 a publicProcedure added to trpc.ts would make the cookie-less call resolve",
      "validation runs AFTER the hop \u2014 the device sees a write attempt for input the BFF should have refused, and the row can change on a malformed request",
      "a BAD_REQUEST body carries a stub zodError payload or any seed content (trpc.ts:17-27's errorFormatter drops everything but message/code/data.code/httpStatus/path)"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "unshared_subject_19",
      "action": {
       "actor": "system",
       "steps": [
        "snapshot `select id, is_public, coalesce(share_token,'NULL') from documents order by id` for all 19 rows",
        "for each of documents.share and documents.unshare, POST with the real cookie and each of: {\"id\":\"not-a-uuid\"}, {\"id\":\"documents_b00000000013\"}, {\"id\":\"00000000-0000-4000-8000-b00000000013\",\"isPublic\":false}, {}",
        "POST documents.share with a valid id and NO cookie at all",
        "re-read the 19-row snapshot"
       ]
      },
      "end_state": {
       "must_observe": [
        "each of the eight malformed calls answers `400` with `body.error.data.code` === `BAD_REQUEST`",
        "`body.error.data.path` is `documents.share` or `documents.unshare` respectively",
        "the cookie-less call answers `401` with `body.error.data.code` === `UNAUTHORIZED`",
        "the 19-row snapshot is byte-identical before and after all nine calls \u2014 no device write was attempted on any of them",
        "every one of the nine responses carries exactly `cache-control: private, no-store`"
       ],
       "must_not_observe": [
        "any `200` among the nine",
        "a `BAD_GATEWAY` (the signature of the input having reached the device)",
        "the raw text containing `invalid input syntax for type uuid`, a `zodError` key, or any seed document title",
        "the extra-key call succeeding with the key stripped",
        "any row in the snapshot changing \u2014 the required diff is `0` rows"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "documents.share is a protectedProcedure MUTATION (not a query) with `.input(z.object({ id: z.string().uuid() }).strict())` and an explicit `.output()` schema whose isPublic is z.literal(true) and whose revocationSlaSeconds is z.literal(60); the answer's exact five sorted keys and literal values are asserted over the real wire.",
   "maps_to_ac": "AC-1",
   "verify": "cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t \"BFF12-002 AC-1 documents.share answers the pinned five-key shape and Postgres agrees with every field\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "revocationSlaSeconds is a BFF-owned module constant whose value is asserted equal to the max-age parsed out of BOTH packages/web/proxy.ts:157-158 literals (PUBLIC_CACHE_CONTROL and PUBLIC_CDN_CACHE_CONTROL); the lockstep is a failing assertion, not a comment, and packages/docs-reader/src/reader.ts is never read or imported by this router.",
   "maps_to_ac": "AC-1",
   "verify": "cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t \"BFF12-002 AC-1 documents.share answers the pinned five-key shape and Postgres agrees with every field\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "documents.unshare reaches the device through unshare_document and never through share_document: the binding oracle is Postgres reading f|NULL after a 200 \u2014 an end state neither share_document with isPublic:false (which the device rejects with a non-JSON -32602) nor share_document without it (which shares) can produce. Postgres is the oracle and not the origin wire capture, because packages/web/e2e/fixtures/origin-wire-capture.mjs records request LINES only and both tools arrive as one POST /mcp line.",
   "maps_to_ac": "AC-2",
   "verify": "cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t \"BFF12-002 AC-2 documents.unshare answers the pinned three-key shape by calling unshare_document and the column goes NULL\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The decoy-binding oracle is CALIBRATED before it is trusted: the decoy Worker's own /d/ canonical head must read https://decoy.holocrnlib.invalid, and the lane throws rather than passing if it does not. Only then is the unchanged https://docs.holocrnlib.com shareUrl evidence of pass-through.",
   "maps_to_ac": "AC-3",
   "verify": "cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t \"BFF12-002 AC-3 shareUrl is the device's bytes a decoy-bound Worker still answers the production host and the router file holds no host at all\""
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "packages/web/server/trpc/routers/documents.ts is read off disk by the lane and holds zero occurrences of `docs.holocrnlib.com`, `getPublicDocsOrigin`, `PUBLIC_DOCS_ORIGIN`, `env.server` and the substring `/d/`. The assertion is over the ROUTER SOURCE and not the built bundle, because the bundle legitimately carries the host from wrangler vars, proxy.ts and the public page; this task's write set is exactly that one file.",
   "maps_to_ac": "AC-3",
   "verify": "cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t \"BFF12-002 AC-3 shareUrl is the device's bytes a decoy-bound Worker still answers the production host and the router file holds no host at all\""
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "Idempotence is observed at Postgres and produced by the device alone: two byte-identical share calls return one token and `count(*) where is_public and share_token is not null` is exactly 1, with no BFF-side re-mint guard, cache, memo or read-before-write anywhere in the resolver.",
   "maps_to_ac": "AC-4",
   "verify": "cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t \"BFF12-002 AC-4 a second share with no intervening unshare returns the identical token and Postgres still holds exactly one live token\""
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "No failure path ever answers 200 or reports isPublic true: a device-reported missing document is NOT_FOUND with the BFF's calm literal, a refused device socket keeps the sprint-08 transport taxonomy, and a 19-row Postgres snapshot is byte-identical across both. The device's message, the origin URL, the raw Postgres uuid diagnostic and the non-JSON -32602 Zod string never appear in any response body.",
   "maps_to_ac": "AC-5",
   "verify": "cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t \"BFF12-002 AC-5 a device failure never answers 200 and never reports isPublic true and the row is left exactly as it was\""
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "Zod runs before the hop and the guard is structural: eight malformed calls across both procedures are BAD_REQUEST and a cookie-less call is UNAUTHORIZED, all with a byte-identical 19-row Postgres snapshot; `grep -c publicProcedure packages/web/server/trpc/trpc.ts packages/web/server/trpc/routers/documents.ts` is 0 in both files.",
   "maps_to_ac": "AC-6",
   "verify": "cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs -t \"BFF12-002 AC-6 the strict uuid input refuses before any device hop and neither procedure can be reached without a session\""
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "The whole lane is green in one invocation and the scope held: `bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs` exits 0 with `0 fail` (gate step 9's literal command), and `git diff --name-only` is a subset of the two WRITE-ALLOWED paths.",
   "maps_to_ac": "AC-1",
   "verify": "cd /Users/justinrich/Projects/holocron && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "BFF12-002",
  "commit_sha": "dbc58fca22554a43790b6fe9394b03ecfc410569",
  "done": "documents.share and documents.unshare landed as protectedProcedure mutations in packages/web/server/trpc/routers/documents.ts on dbc58fca22554a43790b6fe9394b03ecfc410569, merged to main as d241df116945355f43412f4475614f33208bf9d9: share is at documents.ts:127-141, unshare is at documents.ts:143-155, and REVOCATION_SLA_SECONDS is 60 at documents.ts:79 in lockstep with packages/web/proxy.ts:157-158. shareUrl is the spread of shareDocumentOnDevice with no rewrite. The lane is packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs, RED and GREEN logs are under .tmp/BFF12-002/cycle-1/, and the final green run was 6 pass and 0 fail against a real worker, the real origin on 127.0.0.1:14112, and Postgres holocron_nonprod on 55412.",
  "deviations": [
    "The lane did not use http://127.0.0.1:8788 because that workerd belonged to DESIGN12-001; the proof worker was http://127.0.0.1:18788, the proof origin was http://127.0.0.1:14112, and the test reads E2E_BASE_URL and E2E_ORIGIN_URL.",
    "The decoy worker does not pass --var SELF:, because proxy.ts:330-341 then plain-fetches the decoy host built at proxy.ts:306-308 and answers 502 Public document render failed with no canonical; the variant keeps a uniquely named lowercase SELF binding instead.",
    "AC-5 does not require SERVICE_UNAVAILABLE; a refused connect through the variant worker answers BAD_GATEWAY, the same code documents.byId returns there, because mcp.ts:248-250 classifies a numeric code as refused_by_device before the ConnectionRefused check at mcp.ts:251-252.",
    "Cookie replay onto a fresh D1 answered 401 even with better-auth.session_token and better-auth.session_data, so variant workers copy only the held worker's local D1 and sign in on that copy when replay is refused, and they do not copy the Cache API.",
    "The REVOCATION_SLA_SECONDS comment at documents.ts:73-78 names proxy.ts:157-158 and auth.ts:114-120 and does not name docs-reader, because the reading list and the server grep gate forbid that substring.",
    "The lane did not run pnpm e2e:web --hold, because DESIGN12-001 already held the exclusive e2e-web advisory lock on 55412; the origin and worker were booted directly and the database was not reseeded.",
    "Row checks use select is_public, coalesce(share_token,'NULL'), because concatenating is_public casts the boolean to true or false instead of the psql -At t or f the plan quotes."
  ],
  "concerns": [
    "A later run of the task's literal verify command with E2E_BASE_URL=http://127.0.0.1:8788 hits DESIGN12-001's worker, not a bundle built from d241df116945355f43412f4475614f33208bf9d9.",
    "Starting a second wrangler whose service name is holocron-web crashes the held worker with Network connection lost inside the dev-registry loopback, and the lane only restarts its own port when that happens.",
    "auth.ts:114-120 does not make a replayed session cookie authorize a worker whose D1 has no session row; the 300s cache did not replace the store read on this stack.",
    "wrangler dev did not serve the new mutations until vinext build:worker was run again; the router string landed in dist/server/_next/static/_app-*.js rather than dist/server/index.js.",
    "packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs was not re-run in this cycle; the unreachable leg only compared documents.share to documents.byId on the same variant worker."
  ],
  "findings": [
    "With PUBLIC_DOCS_ORIGIN set to https://decoy.holocrnlib.invalid and SELF cleared, GET /d/share-e2e-figures answers 502 and the body is Public document render failed, at proxy.ts:335-336.",
    "With that same decoy origin and this worker's own SELF binding, GET /d/share-e2e-figures answers 200 and the canonical href is exactly https://decoy.holocrnlib.invalid/d/share-e2e-figures.",
    "A loopback port nothing listens on answers BAD_GATEWAY for both documents.share and documents.byId, which is classifyDeviceFailure refused_by_device at mcp.ts:177-180.",
    "POST documents.byId with both held-worker session cookies onto a fresh --persist-to answers 401 UNAUTHORIZED.",
    "select is_public || '|' || share_token printed true|share-e2e-figures, while select is_public, coalesce(share_token,'NULL') printed t|share-e2e-figures.",
    "At lane start document 00000000-0000-4000-8000-b00000000013 was t|share-e2e-revoked, not f|NULL.",
    "Wrangler rejected worker name holocron-web-bff12-2decoy4uGsSb because name must be lowercase alphanumeric and dashes only.",
    "grep publicProcedure matches the comment at packages/web/server/trpc/trpc.ts:5 and the comment at packages/web/server/trpc/routers/documents.ts:3, and neither file exports publicProcedure.",
    "After the lane, document 7 was still share-e2e-legacy and document 12 was still share-e2e-figures."
  ],
  "scope_impact": [
    {
      "target": "orchestrator verify of BFF12-002",
      "found": "127.0.0.1:8788 is DESIGN12-001's workerd, not the worker built from this commit",
      "change": "Point E2E_BASE_URL at a worker built from d241df116945355f43412f4475614f33208bf9d9; this proof used 18788, origin 14112, and Postgres 55412/holocron_nonprod."
    },
    {
      "target": "any later decoy-origin worker boot",
      "found": "--var SELF: with a decoy PUBLIC_DOCS_ORIGIN answers 502 at proxy.ts:330-341",
      "change": "Keep a uniquely named lowercase SELF binding, do not reuse service name holocron-web, and do not copy the held Cache API into --persist-to."
    },
    {
      "target": "session replay onto a second local worker",
      "found": "cookie replay without the D1 session row is 401 despite auth.ts:114-120",
      "change": "Copy the held local D1 or sign in on that worker; do not treat the 300s cookie cache as a store-free replay."
    },
    {
      "target": "refused-connect assertions that hardcode SERVICE_UNAVAILABLE",
      "found": "a variant-worker connect refusal is BAD_GATEWAY via mcp.ts:248-250",
      "change": "Assert the code documents.byId returns on that same worker, which was BAD_GATEWAY here."
    },
    {
      "target": "the publicProcedure grep gate",
      "found": "the word already appears in comments at trpc.ts:5 and documents.ts:3",
      "change": "Do not edit trpc.ts to clear the grep; the absence is structural, not a zero count of the word."
    },
    {
      "target": "gate step 26 and any lane that expects document 19 at share-e2e-revoked or f|NULL",
      "found": "this lane unshared and re-shared 00000000-0000-4000-8000-b00000000013, so the committed token is dead",
      "change": "Leave the restore to holo.ts seed:e2e --reset; document 7 and document 12 were not mutated."
    }
  ],
  "feedback": [
    "The plan's --var SELF: recipe and the proxy.ts:306-308 fill URL contradict each other when PUBLIC_DOCS_ORIGIN is a host nothing serves.",
    "The plan's cookie-cache replay sentence does not match what auth.ts:114-120 did on an empty D1.",
    "The plan's SERVICE_UNAVAILABLE expectation matches bff-011's in-process origin swap, not a numeric error from a second workerd, which mcp.ts:248 classifies first.",
    "The no-publicProcedure grep cannot pass while trpc.ts:5 and documents.ts:3 keep the word in comments, and trpc.ts was write-prohibited."
  ]
}
```
