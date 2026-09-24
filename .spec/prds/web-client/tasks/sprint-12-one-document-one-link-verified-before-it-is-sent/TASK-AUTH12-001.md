# AUTH12-001 — Prove the share mutation refuses every cookie-less, forged, proxy-bypassed and revoked caller at zero device cost

> Sprint: [`sprint-12-one-document-one-link-verified-before-it-is-sent`](./SPRINT.md) · Sequence: 12 · Wave: C
> AGENT: planner=betterauth-planner | implementer=nextjs-implementer | reviewer=betterauth-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P1
> Status: ✅ Completed

Commit: 6216b77c157780e16a78cf03a578116a2fe32fe0
> PROPOSED-BY: betterauth-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 · validate_scenario zero violations · projection invariant PASS

AGENT: planner=betterauth-planner | implementer=nextjs-implementer | reviewer=betterauth-reviewer

## BACKGROUND

**Problem.** Sprint 12 flips the operator BFF from read-only to WRITE. Nothing in packages/web has ever issued a mutation through this wire, and the three brakes that make a cross-site publish impossible are all inherited dependency defaults that no test in this repo pins: better-auth's sameSite: 'lax' cookie default (node_modules/better-auth/dist/cookies/index.mjs:35), tRPC's content-type gate (resolveResponse getContentTypeHandler:227-236, which throws from getRequestInfo BEFORE ctxManager.create), and mutation: ["POST"] in both of resolveResponse's method maps (:1796-1805).

**Why it matters.** Each brake is one line away from silently disappearing. packages/web/lib/auth.ts:105-109 sets exactly one key under `advanced` (useSecureCookies) and never advanced.defaultCookieAttributes or advanced.cookies, BOTH of which spread AFTER the sameSite default at cookies/index.mjs:38-40 and would overwrite it with no error. Until today that brake protected a READ of the archive. From documents.share it protects against a stranger publishing a private document to the public internet.

**Current.** Live-verified against the repo's pinned @trpc/server with app/api/trpc/[trpc]/route.ts's exact options and a resolver-hop counter: GET on a mutation -> 405 METHOD_NOT_SUPPORTED / 0 hops; POST text/plain -> 415 / 0 hops; POST application/x-www-form-urlencoded -> 415 / 0 hops; POST application/json with no session -> 401 UNAUTHORIZED / 0 hops; POST of a query through the override -> 401 / 0 hops. totalResolverHops 0 across all five. No test in this repo asserts any of it, and gate step 10 is RED with `Cannot find module`.

**Desired.** One new Bun lane, no product code, run against the gate's held stack in gate step 10's exact form: the method and content-type refusals, the session refusals (absent / forged / x-holocron-inner-render), the calibrated zero-hop proof with its fail-closed channel, and the real sign-in -> share -> sign-out -> replay revocation leg with the Set-Cookie attributes PINNED as assertions rather than assumptions. documents.unshare carries every leg alongside documents.share: an unauthenticated caller must not be able to take a link DOWN any more than put one up.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST calibrate the device-hop counter with a known-good hop that moves .tmp/e2e-web/logs/origin-wire.jsonl by at least 1 BEFORE any zero in this lane is trusted.
- MUST: MUST fail closed (throw, naming the path) when that log file is absent or unreadable.
- MUST: MUST cover documents.unshare with every leg documents.share gets.
- MUST: MUST leave document 19 (00000000-0000-4000-8000-b00000000013) at isPublic false when the lane exits so gate step 21's edge flow starts where gate step 7 left it.
- NEVER: NEVER write product code of any kind — no CSRF token, no double-submit cookie, no Origin allowlist, no new middleware.
- NEVER: NEVER remove or weaken allowMethodOverride: true at app/api/trpc/[trpc]/route.ts:26.
- NEVER: NEVER touch packages/web/scripts/verify-auth-deployed.mjs (EDGE12-001 owns that file; sprint 11's caseReadingColumnBoundary is sealed evidence).
- NEVER: NEVER read .tmp/e2e-web/logs/origin-request-log.jsonl to claim a zero — that channel records /article/:shareToken only.
- NEVER: NEVER treat a 404 "No procedure found on path" as a refusal.
- STRICTLY: STRICTLY one new file (packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs) plus its evidence under .tmp/AUTH12-001/.
- STRICTLY: Every state change to document 19 travels the real /api/trpc wire from a session minted by the real /api/auth/sign-in/email — no INSERT, no UPDATE, no psql write, and no minted, injected or hand-built cookie on any positive leg.
- STRICTLY: The forged cookie is the only synthetic credential and it exists solely to be refused.

## SPECIFICATION

**Objective:** Prove, on the gate's held sprint-12 stack and at zero device cost, that documents.share and documents.unshare refuse every cookie-less, forged, proxy-bypassed, wrong-method, wrong-content-type and revoked caller — pinning the three inherited brakes (SameSite=Lax, tRPC's content-type gate, mutation: ["POST"]) as assertions so a one-line removal fails a test instead of shipping.

**Success state:** Gate step 10's command exits 0 with `0 fail`. The lane's four ACs pass against the real held Worker, real better-auth on workerd-local D1 and the real wire capture; the evidence under .tmp/AUTH12-001/ records the calibration delta, every observed status, the literal Set-Cookie attributes, and the zero deltas. packages/web/scripts/verify-auth-deployed.mjs and packages/web/e2e/sprint-11/** are byte-unchanged. Document 19 exits at isPublic false with no live token.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **held_sprint12_world** (cli): The gate-step-4 held stack: the built vinext Worker on real workerd at 127.0.0.1:8788, the real Hono origin at 127.0.0.1:14112, and a PRIVATE Postgres 18 cluster on port 55412 whose database is named literally `holocron_nonprod`, seeded by the real `holo seed:e2e --reset --json`
  - `DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm e2e:web --no-playwright --hold` prints `"documents": 19`, `"document_assets": 6` and `"seed_version": 19`, then the Worker on `http://127.0.0.1:8788` and the origin on `http://127.0.0.1:14112`, then holds
  - the database name is literally `holocron_nonprod` on port `55412` (sprint 11 holds `55411`): `assertHolocronNonprodDatabaseUrl` (packages/platform/src/db/connection.ts:122-140) refuses every other name for every MCP tool, reads included
  - gate step 3 has applied `0001_auth_tables.sql` to this checkout's local D1 (`cd packages/web && npx wrangler d1 migrations apply DB --local`), and the harness bootstrapped the operator `operator@holocron.local` with password `holocron-e2e-operator` (scripts/lib/e2e-web/harness.mjs:168-169)
  - the Worker's `BETTER_AUTH_URL` binding is `http://127.0.0.1:8788` (scripts/lib/e2e-web/devvars.mjs:74), so `useSecureCookies` resolves `false` (packages/web/lib/auth.ts:105-109) and the session cookie name carries no `__Secure-` prefix
  - BFF12-002 has registered `documents.share` and `documents.unshare` on `appRouter`; before that every leg of this lane answers `404 "No procedure found on path"` instead of the asserted `405`/`415`/`401`
- **calibrated_wire_counter** (cli): The harness-owned Worker-to-origin wire capture — the only calibrated device-hop channel for this lane, read as real JSONL and never as an in-process counter
  - the held harness boots `node packages/web/e2e/fixtures/origin-wire-capture.mjs --listen 127.0.0.1:14113 --upstream 127.0.0.1:14112` and points the Worker's `ORIGIN_BASE_URL` at the capture (scripts/lib/e2e-web/harness.mjs:995-1042); the capture is a byte-for-byte TCP pass-through that records only the request line
  - its JSONL lands at the deterministic path `.tmp/e2e-web/logs/origin-wire.jsonl` (`observationPath(repoRoot, "originWireJsonl")`, scripts/lib/e2e-web/logs.mjs:28-31), truncated at boot, one `{ts, seq, method, path}` line per request head forwarded upstream
  - the lane resolves that path as `process.env.E2E_ORIGIN_WIRE_LOG ?? <repoRoot>/.tmp/e2e-web/logs/origin-wire.jsonl` — the harness exports `E2E_ORIGIN_WIRE_LOG` to the Playwright pass only (scripts/lib/e2e-web/harness.mjs:1566), never to a `bun test` terminal, so the lane must resolve and then PROVE the path
  - the device hop this lane counts is `POST /mcp` (packages/web/server/device/mcp.ts:537); one `documents.share` may register more than one `/mcp` line (the per-request MCP client handshakes before `tools/call`), so the calibration asserts a delta of at least `1` and records the observed number verbatim
  - the platform's `HOLO_ORIGIN_REQUEST_LOG` channel writes `.tmp/e2e-web/logs/origin-request-log.jsonl` and records `/article/:shareToken` only — it can never carry a `/mcp` line and is never read by this lane
- **real_operator_session** (public_api): A session minted through the REAL form endpoint on the held Worker, with its Set-Cookie bytes read rather than assumed
  - `POST http://127.0.0.1:8788/api/auth/sign-in/email` with header `origin: http://127.0.0.1:8788`, `content-type: application/json` and body `{"email":"operator@holocron.local","password":"holocron-e2e-operator"}` answers `200`
  - its `Set-Cookie` harvest (`response.headers.getSetCookie()`) carries a name ending `better-auth.session_token`; the jar this lane keeps is the `better-auth.`-prefixed pairs joined with `; `, exactly the landed shape at packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs:232-256
  - `/sign-in/email` is rate limited at `window 60, max 10` in D1 (packages/web/lib/auth.ts rateLimit customRules), so the lane performs at most three sign-ins for the whole file
  - no cookie is ever minted, hand-built or injected for a positive leg: every authenticated probe carries bytes this endpoint returned. The forged value `<minted-name>=forged.not-a-session` exists only to be refused
- **subject_document_19** (cli): Document 19 — the corpus's designated sacrificial row, the only document this lane mutates, and only over the real /api/trpc wire
  - document 19 is `00000000-0000-4000-8000-b00000000013`, documented as the sacrificial row at packages/platform/src/db/fixtures/seed-e2e.ts:82 and deliberately EXCLUDED from `E2E_CIRCULATING_SHARE_TOKENS` at :212-219 so a lane stays free to revoke it
  - gate step 7 leaves it at `is_public = f` and `share_token = NULL` before this lane runs, confirmed there by `psql -Atc` printing exactly `f|NULL`
  - every state change this lane makes travels `POST /api/trpc/documents.share` or `POST /api/trpc/documents.unshare` from a real signed-in session — no `INSERT`, no `UPDATE`, no psql write
  - gate step 26's `holo.ts seed:e2e --reset` restores the committed literal `share-e2e-revoked` through the seed's own `ON CONFLICT (id) DO UPDATE` upsert (seed-e2e.ts:1488-1496); a re-share can only ever mint `mcp-<uuid>`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A wrong method or a non-JSON content type is refused on both share and unshare, before any context is built and at zero device cost

**GIVEN** the held sprint-12 world from gate step 4, with the wire counter CALIBRATED — one known-good signed-in `documents.share` has moved `.tmp/e2e-web/logs/origin-wire.jsonl` by at least 1 `/mcp` line  
**WHEN** `GET /api/trpc/documents.share` and `GET /api/trpc/documents.unshare` are issued, and each procedure is POSTed with `content-type: text/plain` and again with `content-type: application/x-www-form-urlencoded`  
**THEN** the two GETs answer `405 METHOD_NOT_SUPPORTED` and the four non-JSON POSTs answer `415 UNSUPPORTED_MEDIA_TYPE`, every one carrying exactly one `cache-control: private, no-store`, no `Location`, no `set-cookie` and an error body whose `data` keys are a subset of code/httpStatus/path — and the `/mcp` wire delta across all six is exactly `0`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs` |
| Test function | `AUTH12-001 AC-1 — a wrong method or a non-JSON content type is refused on both share and unshare at zero device cost` |
| Tier | `integration` |
| Verification service | the REAL held sprint-12 stack from gate step 4 — the built vinext Worker on real workerd at 127.0.0.1:8788 serving the REAL app/api/trpc/[trpc]/route.ts with its landed options (allowMethodOverride: true, responseMeta private/no-store) over the REAL appRouter, the real Hono origin at 127.0.0.1:14112 behind the harness-owned wire capture (packages/web/e2e/fixtures/origin-wire-capture.mjs, JSONL at .tmp/e2e-web/logs/origin-wire.jsonl), on a private Postgres 18 cluster named holocron_nonprod at port 55412 seeded by the real `holo seed:e2e --reset --json` |
| Surface policy | `None` |
| Verify | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs -t "AUTH12-001 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the REAL held sprint-12 stack from gate step 4 — the built vinext Worker on real workerd at 127.0.0.1:8788 serving the REAL app/api/trpc/[trpc]/route.ts over the REAL appRouter, the real Hono origin at 127.0.0.1:14112 behind the harness-owned wire capture, on a private Postgres 18 cluster named holocron_nonprod at port 55412
- **negative control** — would fail if:
  - the wire counter is a stub or a mock in-process tally rather than the real `.tmp/e2e-web/logs/origin-wire.jsonl` the capture writes, so a zero means nothing
  - the counter reads a path that does not exist and an empty or absent file is silently treated as `0` device hops
  - `allowMethodOverride: true` is removed or the mutation method map is widened, so a top-level `GET` navigation reaches `documents.share` instead of `405`
  - tRPC's content-type gate is disconnected (a custom handler accepts `text/plain`), so an HTML form POST reaches `createContext` and spends a device hop
  - the probes run against a static shell or an undeployed router that answers `404 "No procedure found on path"` for every path, which a weaker assertion would read as a pass
  - `responseMeta` is removed from route.ts, so a refusal ships with no `cache-control` or with a cacheable one
- **evidence**: api_response (capture required: True)
- **case 1** — start `held_sprint12_world` · actor: api_client
  - step: calibrate first: sign in through the real `POST /api/auth/sign-in/email`, record the `/mcp` line count in `.tmp/e2e-web/logs/origin-wire.jsonl`, call `documents.share` for `00000000-0000-4000-8000-b00000000013` over the authed wire, and require the `/mcp` delta to be at least `1`
  - step: `GET http://127.0.0.1:8788/api/trpc/documents.share` with no cookie and no body; the same `GET` for `documents.unshare`
  - step: `POST` both procedures with `content-type: text/plain` and body `{"json":{"id":"00000000-0000-4000-8000-b00000000013"}}`
  - step: `POST` both procedures with `content-type: application/x-www-form-urlencoded` and body `json=%7B%7D`
  - step: re-read the `/mcp` line count after all six probes and write every observed status, header and body shape to `.tmp/AUTH12-001/cycle-1/green/ac1-method-and-media.json`
  - must_observe: the calibration `documents.share` answered `200` and moved the `/mcp` counter by at least `1`, with the observed delta recorded verbatim in the evidence JSON
  - must_observe: both `GET` probes answer `405` with `error.json.data.code` equal to `"METHOD_NOT_SUPPORTED"` and `error.json.data.httpStatus` equal to `405`
  - must_observe: all four non-JSON `POST` probes answer `415` with `error.json.data.code` equal to `"UNSUPPORTED_MEDIA_TYPE"` and `error.json.data.httpStatus` equal to `415`
  - must_observe: every one of the six responses carries exactly `1` `cache-control` header whose value is the literal `private, no-store`
  - must_observe: each error body's `error.json.data` key set is a subset of `["code", "httpStatus", "path"]`, at most `3` keys
  - must_observe: the `/mcp` wire delta across all six probes is exactly `0`
  - must_not_observe: a `200`, a `204` or any procedure result on any of the six probes
  - must_not_observe: a `Location` header, a `302` or a `307` on any refusal
  - must_not_observe: any `set-cookie` header on a refusal (`0` expected on all six)
  - must_not_observe: a `404` carrying `No procedure found on path` — an unregistered procedure must never be read as a refused caller
  - must_not_observe: any new `/mcp` line in the wire log after the calibration line (`0` expected)
  - must_not_observe: the literals `at Object.`, `node_modules`, `.mjs:` or `stack` anywhere in a refusal body

</details>

### AC-2 — An absent, forged or proxy-bypass-header session is a 401 on both share and unshare, at zero device cost

**GIVEN** the held sprint-12 world with the wire counter re-calibrated by a known-good signed-in `documents.share`  
**WHEN** `documents.share` and `documents.unshare` are each POSTed as well-formed `application/json` three ways — with no cookie, with `x-holocron-inner-render: 1` and no cookie, and with `<minted-session-cookie-name>=forged.not-a-session`  
**THEN** all six answer `401 UNAUTHORIZED` with exactly one `cache-control: private, no-store`, no `Location`, no `set-cookie`, no leaked frame in the body, and the `/mcp` wire delta across all six is exactly `0`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs` |
| Test function | `AUTH12-001 AC-2 — absent, forged and proxy-bypass sessions each get a 401 on share and unshare with zero device requests` |
| Tier | `integration` |
| Verification service | the REAL held sprint-12 stack from gate step 4 — the built vinext Worker on real workerd at 127.0.0.1:8788 serving the REAL app/api/trpc/[trpc]/route.ts and the REAL protectedProcedure guard (packages/web/server/trpc/trpc.ts:37-44), real better-auth on wrangler-local D1 (0001_auth_tables.sql), the real Hono origin at 127.0.0.1:14112 behind the harness-owned wire capture, on a private Postgres 18 cluster named holocron_nonprod at port 55412 |
| Surface policy | `None` |
| Verify | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs -t "AUTH12-001 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the REAL held sprint-12 stack — the built Worker on workerd at 127.0.0.1:8788, the REAL protectedProcedure guard, real better-auth on wrangler-local D1, the real origin at 127.0.0.1:14112 behind the harness-owned wire capture
- **negative control** — would fail if:
  - the guard checks cookie presence instead of resolving the session, so a forged token is accepted and a real publish happens
  - the wire counter is a stub or a mock, or an absent log file is read as an empty list, so the zero-hop claim is fabricated
  - `protectedProcedure` is bypassed on the mutation path (a `publicProcedure` is introduced), so an anonymous caller publishes a private document
  - the handler redirects to `/sign-in` instead of refusing, handing a fetch client an HTML page
  - the proxy's `x-holocron-inner-render` bypass is wired onto `/api/trpc/**`, so that header alone reaches the mutation with no session
  - the error body is built by a static passthrough of the caught error rather than the errorFormatter, so a stack frame or the caller's own input is echoed back
- **evidence**: api_response (capture required: True)
- **case 1** — start `held_sprint12_world` · actor: api_client
  - step: re-calibrate: record the `/mcp` line count, run one signed-in `documents.share` for `00000000-0000-4000-8000-b00000000013`, and require the delta to be at least `1`
  - step: `POST /api/trpc/documents.share` and `POST /api/trpc/documents.unshare` with `content-type: application/json`, body `{"json":{"id":"00000000-0000-4000-8000-b00000000013"}}` and NO cookie
  - step: repeat both with header `x-holocron-inner-render: 1` and still no cookie — one probe spent to retire the proxy-bypass question permanently, because `/api/trpc/**` is not in proxy.ts's matcher (`proxy.ts:172-174`)
  - step: repeat both with cookie `<minted-session-cookie-name>=forged.not-a-session`
  - step: re-read the `/mcp` line count and write every observed status, header and body to `.tmp/AUTH12-001/cycle-1/green/ac2-session-refusals.json`
  - must_observe: the re-calibration `documents.share` answered `200` and moved the `/mcp` counter by at least `1`
  - must_observe: all `6` probes answer `401` with `error.json.data.code` equal to `"UNAUTHORIZED"` and `error.json.data.httpStatus` equal to `401`
  - must_observe: every one of the `6` responses carries exactly `1` `cache-control` header whose value is the literal `private, no-store`
  - must_observe: each `401` body's `error.json.data` key set is a subset of `["code", "httpStatus", "path"]`, at most `3` keys
  - must_observe: the `/mcp` wire delta across all `6` probes is exactly `0`
  - must_not_observe: a `200` or any `shareUrl` on any of the six probes
  - must_not_observe: a `302`, a `307` or any `Location` header pointing at `/sign-in`
  - must_not_observe: any `set-cookie` header on a refusal (`0` expected on all six)
  - must_not_observe: a `403` or a `500` where a `401` is contracted
  - must_not_observe: any new `/mcp` line after the calibration line (`0` expected)
  - must_not_observe: the caller's own input, a Postgres diagnostic such as `invalid input syntax for type uuid`, or the literals `stack`, `at Object.` or `node_modules` in a refusal body

</details>

### AC-3 — The device-hop counter is calibrated and fails closed: a known-good hop moves it, a refused caller does not, and a missing log throws instead of returning zero

**GIVEN** the held sprint-12 world and the harness-owned wire capture writing `.tmp/e2e-web/logs/origin-wire.jsonl`  
**WHEN** the lane resolves the wire-log path, runs one known-good signed-in `documents.share`, then one cookie-less `documents.share`, then calls its own reader against a path that does not exist  
**THEN** the resolved path is the capture's JSONL (never `origin-request-log.jsonl`), the known-good share moves the `/mcp` count by at least 1, the cookie-less one moves it by exactly 0, and the reader THROWS on the missing path rather than returning 0

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs` |
| Test function | `AUTH12-001 AC-3 — the device-hop counter is calibrated against a known-good hop and fails closed on a missing wire log` |
| Tier | `integration` |
| Verification service | the REAL harness-owned wire capture (packages/web/e2e/fixtures/origin-wire-capture.mjs) booted by gate step 4 at 127.0.0.1:14113 fronting the real Hono origin at 127.0.0.1:14112, its real JSONL at .tmp/e2e-web/logs/origin-wire.jsonl, read from disk against the built Worker on workerd at 127.0.0.1:8788 over a private Postgres 18 cluster named holocron_nonprod at port 55412 |
| Surface policy | `None` |
| Verify | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs -t "AUTH12-001 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the REAL harness-owned wire capture booted by gate step 4 at 127.0.0.1:14113 fronting the real origin at 127.0.0.1:14112, its real JSONL at .tmp/e2e-web/logs/origin-wire.jsonl, read from disk against the built Worker on workerd at 127.0.0.1:8788
- **negative control** — would fail if:
  - the counter is a mock or a stub tally incremented inside the lane instead of lines read from the capture's real JSONL
  - an absent or empty log file is silently read as `0` hops, so every zero-hop claim in this task is fabricated
  - the lane reads `.tmp/e2e-web/logs/origin-request-log.jsonl` (the `HOLO_ORIGIN_REQUEST_LOG` channel), which records `/article/:shareToken` only and can never carry a `/mcp` line
  - the counter is static — it never moves for a known-good hop either, so a zero on a refusal proves nothing
  - the path is hardcoded to a stale run directory that no longer receives lines
- **evidence**: api_response (capture required: True)
- **case 1** — start `calibrated_wire_counter` · actor: api_client
  - step: resolve the wire-log path as `process.env.E2E_ORIGIN_WIRE_LOG ?? <repoRoot>/.tmp/e2e-web/logs/origin-wire.jsonl` and assert the resolved string ends `origin-wire.jsonl`
  - step: record the `/mcp` line count, then run one signed-in `documents.share` for `00000000-0000-4000-8000-b00000000013` over the authed wire and read the count again
  - step: run one cookie-less `documents.share` for the same id immediately afterwards and read the count a third time
  - step: write the resolved path and all three counts to `.tmp/AUTH12-001/cycle-1/green/ac3-counter-calibration.json`
  - must_observe: the resolved wire-log path ends `.tmp/e2e-web/logs/origin-wire.jsonl` and the file exists with at least `1` line before any zero is asserted
  - must_observe: the signed-in `documents.share` answers `200` with `isPublic` `true`, a `shareToken` matching `^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$` and a `shareUrl` beginning with the literal `https://docs.holocrnlib.com/d/`
  - must_observe: the `/mcp` line delta for that one known-good share is at least `1`, and the observed delta is written verbatim into the evidence JSON
  - must_observe: the cookie-less `documents.share` answers `401` and moves the same counter by exactly `0`, so the counter demonstrably discriminates
  - must_not_observe: a `/mcp` delta of `0` for the known-good share — an unmoving counter proves nothing
  - must_not_observe: `.tmp/e2e-web/logs/origin-request-log.jsonl` opened or read anywhere in the lane
  - must_not_observe: an in-process request tally, a hardcoded constant, or any count not parsed from the capture's real JSONL lines
  - must_not_observe: an empty array standing in for the channel when the file is unreadable
- **case 2** — start `calibrated_wire_counter` · actor: api_client
  - step: call the lane's own wire-entry reader with a path under the evidence directory that does not exist
  - step: record the thrown message to `.tmp/AUTH12-001/cycle-1/green/ac3-fail-closed.json`
  - must_observe: the reader throws, and its message contains the literal substring `origin-wire.jsonl` naming the missing wire-capture log path
  - must_observe: the real `.tmp/e2e-web/logs/origin-wire.jsonl` is left untouched by this case: `0` bytes written to it by the lane
  - must_not_observe: a returned count of `0` from a missing file
  - must_not_observe: an empty array returned in place of a throw
  - must_not_observe: the missing-path case silently passing with no assertion at all

</details>

### AC-4 — The minted session cookie's HttpOnly, Path=/ and SameSite=Lax are pinned, and a really signed-out session cannot replay a share or an unshare

**GIVEN** a session minted by the REAL `POST /api/auth/sign-in/email` on the held Worker, with its `Set-Cookie` bytes read rather than assumed  
**WHEN** `documents.share` succeeds under that cookie, `POST /api/auth/sign-out` runs, and the SAME cookie replays both `documents.share` and `documents.unshare`  
**THEN** the cookie carries the literal attributes `HttpOnly`, `Path=/` and `SameSite=Lax`; the pre-sign-out share answered `200`; both replays answer `401 UNAUTHORIZED` with no `Location`; the replay `/mcp` delta is exactly `0`; and the lane leaves document 19 at `isPublic` `false`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs` |
| Test function | `AUTH12-001 AC-4 — the session cookie attributes are pinned and a signed-out session replays share and unshare into a 401` |
| Tier | `integration` |
| Verification service | the REAL mounted app/api/auth/[...all]/route.ts on the held Worker at 127.0.0.1:8788 with real better-auth on wrangler-local D1 (0001_auth_tables.sql, real session rows), the REAL app/api/trpc/[trpc]/route.ts over the REAL appRouter, the real Hono origin at 127.0.0.1:14112 behind the harness-owned wire capture, on a private Postgres 18 cluster named holocron_nonprod at port 55412 |
| Surface policy | `None` |
| Verify | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs -t "AUTH12-001 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the REAL mounted app/api/auth/[...all]/route.ts on the held Worker at 127.0.0.1:8788 with real better-auth on wrangler-local D1 (real session rows), the REAL /api/trpc route over the REAL appRouter, the real origin at 127.0.0.1:14112 behind the harness-owned wire capture
- **negative control** — would fail if:
  - `advanced.defaultCookieAttributes` or `advanced.cookies` is added to packages/web/lib/auth.ts, silently overwriting better-auth's `sameSite: 'lax'` default with `None` and removing the CSRF brake
  - the `SameSite` attribute is asserted from the better-auth default in code rather than read off the real `Set-Cookie` bytes, so the assertion is a static restatement of the dependency and can never fail
  - a module-level session memo, a stub session, or `caches.default` keeps honouring a token whose D1 session row was deleted, so the replay publishes
  - sign-out is mocked or short-circuited so no session row is actually removed and the `401` is meaningless
  - the replay answers `401` only because the procedure is absent (`404` mistaken for a refusal) rather than because the session was revoked
  - the lane leaves document 19 public, so gate step 21's edge flow no longer starts from an unshared row
- **evidence**: api_response (capture required: True)
- **case 1** — start `real_operator_session` · actor: api_client
  - step: `POST http://127.0.0.1:8788/api/auth/sign-in/email` with `origin: http://127.0.0.1:8788` and `{"email":"operator@holocron.local","password":"holocron-e2e-operator"}`
  - step: harvest `response.headers.getSetCookie()` and select the header whose name ends `better-auth.session_token`
  - step: assert the literal attribute substrings on those raw bytes and record them to `.tmp/AUTH12-001/cycle-1/green/ac4-cookie-attributes.json`
  - must_observe: the sign-in answers `200`
  - must_observe: the harvested `Set-Cookie` for the name ending `better-auth.session_token` contains the literal `HttpOnly`
  - must_observe: the same header contains the literal `Path=/`
  - must_observe: the same header contains the literal `SameSite=Lax`, read off the response bytes and not from a default in code
  - must_observe: the cookie name carries no `__Secure-` prefix on this http harness, matching `useSecureCookies` resolving `false` for `BETTER_AUTH_URL` `http://127.0.0.1:8788`
  - must_not_observe: `SameSite=None`, `SameSite=Strict`, or `0` occurrences of a `SameSite` attribute on the session cookie
  - must_not_observe: a missing `HttpOnly` attribute
  - must_not_observe: `0` `Set-Cookie` headers on a successful sign-in
  - must_not_observe: a `SameSite` value asserted from a constant in the lane rather than from the response bytes
- **case 2** — start `subject_document_19` · actor: api_client
  - step: record the `/mcp` line count, then `POST /api/trpc/documents.share` for `00000000-0000-4000-8000-b00000000013` with the harvested cookie jar
  - step: `POST http://127.0.0.1:8788/api/auth/sign-out` with `origin: http://127.0.0.1:8788` and the same jar
  - step: replay `POST /api/trpc/documents.share` with the SAME jar; then replay `POST /api/trpc/documents.unshare` with the SAME jar
  - step: re-read the `/mcp` line count and record every status, header and delta to `.tmp/AUTH12-001/cycle-1/green/ac4-revoked-replay.json`
  - must_observe: the pre-sign-out `documents.share` answers `200` with `isPublic` `true` and a `shareUrl` beginning `https://docs.holocrnlib.com/d/`, and moves the `/mcp` counter by at least `1` — the calibration that makes the later zero mean something
  - must_observe: `POST /api/auth/sign-out` answers `200`
  - must_observe: the replayed `documents.share` answers `401` with `error.json.data.code` equal to `"UNAUTHORIZED"`
  - must_observe: the replayed `documents.unshare` answers `401` with `error.json.data.code` equal to `"UNAUTHORIZED"`
  - must_observe: the `/mcp` delta across both replays is exactly `0`, and each replay carries exactly `1` `cache-control` header whose value is the literal `private, no-store`
  - must_not_observe: a `200` on either replay — a memo or a cached session still authorising a publish
  - must_not_observe: any new `/mcp` line after sign-out (`0` expected)
  - must_not_observe: a `Location` header or a redirect to `/sign-in` on either replay
  - must_not_observe: no successful share before sign-out, which would make the `401` prove nothing
  - must_not_observe: a `404 "No procedure found on path"` standing in for the revocation `401`
- **case 3** — start `subject_document_19` · actor: api_client
  - step: sign in once more through the real `POST /api/auth/sign-in/email`
  - step: `POST /api/trpc/documents.unshare` for `00000000-0000-4000-8000-b00000000013` over the authed wire
  - step: read the row back with a signed-in `POST /api/trpc/documents.byId` for the same id and record it to `.tmp/AUTH12-001/cycle-1/green/ac4-world-restored.json`
  - must_observe: `documents.unshare` answers `200` with `isPublic` `false`
  - must_observe: the signed-in `documents.byId` for `00000000-0000-4000-8000-b00000000013` answers `200` with `isPublic` `false`
  - must_observe: the lane performed at most `3` sign-ins for the whole file, staying inside the `/sign-in/email` limit of `10` per `60` seconds
  - must_not_observe: `isPublic` `true` left behind on document 19 when the lane exits (`0` live tokens expected before gate step 21)
  - must_not_observe: any `INSERT`, `UPDATE` or psql write used to restore the row
  - must_not_observe: a restore performed by editing the seed or by re-running `seed:e2e` from inside this lane

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The method map is pinned on BOTH procedures: a top-level GET to documents.share and to documents.unshare answers 405 METHOD_NOT_SUPPORTED, which is the regression pin on app/api/trpc/[trpc]/route.ts:26 — allowMethodOverride widens only query and subscription to also accept POST (resolveResponse:1796-1805) and is itself gated behind req.method === "POST" (:1881), so it can never widen anything a GET reaches. | AC-1 | integration | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs -t "AUTH12-001 AC-1"` |
| TC-2 | The refusal precedes createContext: every 401 on share and unshare carries exactly one cache-control: private, no-store, zero set-cookie headers, no Location, an error data key set inside {code, httpStatus, path}, and a /mcp wire delta of exactly 0 — including the x-holocron-inner-render probe, which retires the proxy-bypass question because /api/trpc/** is not in proxy.ts's matcher (proxy.ts:172-174). | AC-2 | integration | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs -t "AUTH12-001 AC-2"` |
| TC-3 | The device-hop channel is the wire capture's real JSONL and nothing else: the resolved path ends .tmp/e2e-web/logs/origin-wire.jsonl, a known-good hop moves the /mcp count by at least 1, a refused caller moves it by 0, a missing log throws instead of returning 0, and .tmp/e2e-web/logs/origin-request-log.jsonl is never opened. | AC-3 | integration | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs -t "AUTH12-001 AC-3"` |
| TC-4 | The SameSite=Lax pin is read off the real Set-Cookie bytes, not restated from the better-auth default: adding advanced.defaultCookieAttributes or advanced.cookies to packages/web/lib/auth.ts (both of which spread AFTER the sameSite default at better-auth/dist/cookies/index.mjs:38-40) fails this lane, and a really signed-out session replays both share and unshare into a 401 at zero device cost. | AC-4 | integration | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs -t "AUTH12-001 AC-4"` |
| TC-5 | The whole lane runs green in gate step 10's exact form against the held stack — exit code 0 and a summary line reading `0 fail` — with all four ACs in one file and no test skipped, quarantined or grep-excluded. | AC-1 | integration | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs` |

## READING LIST (canonical pattern first)

- `packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs` :617-707 — THE TEMPLATE. AC-2's calibrate -> refuse -> recount -> second-sign-in -> sign-out -> replay shape, verbatim: the known-good hop registering exactly one wire line before any zero is trusted, the no-cookie / inner-render / forged-token legs, and the revoked-session replay. Copy the shape, swap the surface from the asset route to /api/trpc.
- `packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs` :174-280 — The landed helpers to copy rather than reinvent: writeEvidence, the wire-entry reader (path-filtered JSONL parse), bodyText, authPost (content-type + origin), sessionTokenPairFrom / cookiesFrom (the __Secure- tolerant name match), and expectContractHeaders (cache-control, no Location, zero set-cookie).
- `packages/web/app/api/trpc/[trpc]/route.ts` :1-39 — The whole surface under test, WRITE-PROHIBITED. allowMethodOverride: true at :26 with the accurate comment, and responseMeta at :33-35 appending exactly one cache-control: private, no-store onto every built response, caught errors included.
- `packages/web/server/trpc/trpc.ts` :13-44 — The errorFormatter that drops everything but {code, httpStatus, path} — the reason AC-1 and AC-2 can assert an exact key subset — and protectedProcedure throwing UNAUTHORIZED before any resolver work. No publicProcedure exists by construction.
- `packages/web/lib/auth.ts` :95-130 — WRITE-PROHIBITED. advanced sets exactly one key (useSecureCookies) and never defaultCookieAttributes or cookies, which is why SameSite=Lax survives; session.cookieCache maxAge 300 at :114-120 (CAP-AUTH-04) — the 300-second number, NOT the 60-second one; and the /sign-in/email rate limit of 10 per 60s that caps this lane at three sign-ins.
- `packages/web/proxy.ts` :157-174 — BOTH numbers in one place so they cannot be conflated: PUBLIC_CACHE_CONTROL `public, max-age=60, s-maxage=60` at :157-158 is the PUBLIC READER edge TTL that BFF12-002's revocationSlaSeconds: 60 reports; and the matcher at :172-174 excludes /api/trpc/**, which is why the x-holocron-inner-render bypass is structurally irrelevant here.
- `packages/web/e2e/fixtures/origin-wire-capture.mjs` :1-40, 84-100 — WRITE-PROHIBITED. The only calibrated device-hop channel: a byte-for-byte pass-through recording one {ts, seq, method, path} JSONL line per forwarded request head, truncated at boot. Its own header states why HOLO_ORIGIN_REQUEST_LOG must never be used to claim a zero.
- `scripts/lib/e2e-web/harness.mjs` :305-320, 995-1042, 1560-1572 — Where the held stack puts the capture: wirePort = originPort + 1 (so 14113 fronting the origin at 14112), the Worker's ORIGIN_BASE_URL pointed at the capture, and E2E_ORIGIN_WIRE_LOG exported to the PLAYWRIGHT pass only — which is why this bun lane must resolve the path itself and then prove it.
- `scripts/lib/e2e-web/logs.mjs` :17-33, 57-61 — The deterministic observation paths: .tmp/e2e-web/logs/origin-wire.jsonl (originWireJsonl) versus .tmp/e2e-web/logs/origin-request-log.jsonl (originRequestLog). The second one is the trap.
- `packages/web/server/device/mcp.ts` :530-545 — The hop path this lane counts: the streamable-HTTP client targets `${baseUrl}/mcp`, so every device round trip appears as a POST /mcp line on the capture. A single share may register more than one line (handshake then tools/call), which is why the calibration asserts >= 1 and records the observed number.
- `.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/SPRINT.md` :steps 3 and 10, plus the UNDECIDED, DECLARED paragraph — This task's two gate steps verbatim, and the 300-second publish window this task proves it CANNOT close. Step 10's expected text is the AC set restated for a stranger; match it exactly.
- `packages/web/server/trpc/routers/documents.ts` :1-40, 96-108 — WRITE-PROHIBITED (BFF12-002 owns it). The protectedProcedure-by-construction header, and byId's shape — the read-back this lane uses to assert isPublic false without touching psql.

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs (NEW)
- .tmp/AUTH12-001/** (NEW — RED/GREEN evidence only, cycle-N layout; no product artifact)

**WRITE-PROHIBITED**

- packages/web/scripts/verify-auth-deployed.mjs — EDGE12-001 owns this file; AUTH12-002 was CUT and its deployed assertions folded there. Sprint 11's caseReadingColumnBoundary inside it is sealed evidence.
- packages/web/lib/auth.ts
- packages/web/app/api/trpc/[trpc]/route.ts
- packages/web/app/api/auth/[...all]/route.ts
- packages/web/server/trpc/**
- packages/web/server/device/**
- packages/web/proxy.ts
- packages/web/e2e/fixtures/origin-wire-capture.mjs
- packages/web/e2e/sprint-11/**
- packages/platform/src/db/fixtures/seed-e2e.ts
- scripts/lib/e2e-web/**
- .spec/e2e-policy/**

## CAPABILITY CHAIN

- **touches**: CAP-AUTH-03, CAP-AUTH-04, CAP-BFF-04
- **provide**: A regression proof that a cookie-less, forged-cookie, proxy-bypass-header, wrong-method or wrong-content-type caller can never reach documents.share or documents.unshare, at zero device round trips, on the held sprint-12 stack
- **provide**: A pinned, byte-read record of the operator session cookie's HttpOnly, Path=/ and SameSite=Lax attributes, so a future edit to advanced.defaultCookieAttributes or advanced.cookies in packages/web/lib/auth.ts FAILS a test instead of silently removing the CSRF brake
- **provide**: A CALIBRATED device-hop counter usage pattern for the held world: a known-good hop must move .tmp/e2e-web/logs/origin-wire.jsonl before any zero is trusted, and an absent log is a hard failure rather than a zero
- **provide**: The same-browser sign-out revocation proof for the WRITE path: a session really signed out cannot replay a publish
- **consume**: BFF12-002's documents.share and documents.unshare registered on appRouter (packages/web/server/trpc/routers/documents.ts) — until they are registered every leg answers 404 "No procedure found on path" instead of the asserted 405/415/401; the orchestrator has wired that edge
- **consume**: packages/web/e2e/fixtures/origin-wire-capture.mjs — the ONLY calibrated device-hop channel, booted by the held harness at originPort+1 (127.0.0.1:14113) fronting the origin at 127.0.0.1:14112, writing .tmp/e2e-web/logs/origin-wire.jsonl (scripts/lib/e2e-web/harness.mjs:995-1042, scripts/lib/e2e-web/logs.mjs:28-31). The platform's HOLO_ORIGIN_REQUEST_LOG channel records /article/:shareToken only and MUST NEVER be used to claim a zero here
- **consume**: The gate-step-4 held stack: built Worker on real workerd at 127.0.0.1:8788, Hono origin at 127.0.0.1:14112, private Postgres 18 cluster on port 55412 whose database is named literally holocron_nonprod
- **consume**: Gate step 3's local D1 migration (npx wrangler d1 migrations apply DB --local, 0001_auth_tables.sql) — without it /api/auth/sign-in/email has no user table and AC-4 fails at sign-in rather than at the thing it tests
- **consume**: packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs:174-280 — the landed helper shapes (writeEvidence, wire-entry reader, authPost, sessionTokenPairFrom, expectContractHeaders) this lane copies rather than reinvents
- **boundary_contract**: A mutation refused for want of a session costs ZERO device round trips, CALIBRATED — a known-good hop must register on the wire capture's real JSONL before any zero is trusted, and an absent log file is a hard failure, never a zero
- **boundary_contract**: The refusal is always a refusal, never a redirect: no Location header and no Set-Cookie on any 401, 405 or 415 from /api/trpc
- **boundary_contract**: Every /api/trpc response carries exactly one cache-control header whose value is the literal `private, no-store` — the 405 and 415 shapes included (app/api/trpc/[trpc]/route.ts:33-35)
- **boundary_contract**: The session cookie's SameSite attribute is part of the CONTRACT: a change to advanced.defaultCookieAttributes or advanced.cookies in packages/web/lib/auth.ts must FAIL this lane
- **boundary_contract**: The refusal body carries only the JSON-RPC error fields the errorFormatter builds (packages/web/server/trpc/trpc.ts:14-27): data keys are a subset of code, httpStatus, path — never a stack frame, never a device diagnostic, never the caller's own input echoed back
- **boundary_contract**: 404 is a FAIL, never a pass: an unregistered procedure and a refused stranger must never be conflated. The 404-versus-401 discriminator is this lane's RED and is EDGE12-001's deployed assertion; this lane never writes to packages/web/scripts/verify-auth-deployed.mjs
- **boundary_contract**: allowMethodOverride: true STAYS. resolveResponse defines BOTH method maps with mutation: ["POST"] and gates the override flag itself behind req.method === "POST", so it can never widen anything a GET reaches; removing it would break every existing query, all of which travel as POSTs on this wire

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/SPRINT.md (gate steps 3 and 10; the Deferred UNDECIDED paragraph)
- .tmp/kb-sprint-tasks-plan/sprint-12-one-document-one-link-verified-before-it-is-sent/proposals/betterauth-planner.json (csrf_finding: the three brakes and the live 405/415/415/401/401 at 0 resolver hops; rulings.central; rulings.allowMethodOverride; rulings.no_proxy_work; OPERATOR_DECISION_SURFACED)
- .spec/prds/web-client/10-technical-requirements/04-api-design.md (the POST-for-everything BFF wire)
- .spec/prds/web-client/11-e2e-testing-criteria.md
- packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs (the landed boundary-lane house form)

**Interaction notes**

- LANE SKELETON. One `bun:test` file, four `test()` blocks named `AUTH12-001 AC-N — …` so `-t "AUTH12-001 AC-N"` selects exactly one. No `beforeAll` boot: the world is the HELD stack, so `beforeAll` only (a) resolves `BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:8788"`, (b) resolves `WIRE = process.env.E2E_ORIGIN_WIRE_LOG ?? path.resolve(repoRoot, ".tmp/e2e-web/logs/origin-wire.jsonl")` and asserts the file exists — FAIL CLOSED here, not later, (c) probes `${BASE}/api/trpc/documents.byId` cookie-less and asserts the answer is `401`, never `404`, so a stack missing BFF12-002 is reported as an unwired world rather than as a passing boundary.
- HELPERS, copied from lib11-002:174-280 — `mcpWireEntries()` reads WIRE, splits lines, JSON.parses, keeps `entry.path === "/mcp"` (or startsWith), and THROWS naming the path when the file is absent; `trpcPost(procedure, {cookie, contentType, body, extraHeaders})`; `trpcGet(procedure)`; `authPost(pathname, body, cookie)` sending `origin: http://127.0.0.1:8788`; `cookiesFrom(setCookieHeaders)` and `sessionTokenPairFrom(...)`; `expectRefusalHeaders(response, {status})` asserting exactly one `cache-control: private, no-store`, `location` null and `getSetCookie().length === 0`; `expectNoLeak(bodyText)` asserting `0` occurrences of `stack`, `at Object.`, `node_modules`, `.mjs:` and of the caller's own uuid.
- CALIBRATION IS A HELPER, NOT A COMMENT: `await calibrate(cookie)` records the count, issues one real signed-in `documents.share`, and `expect(delta).toBeGreaterThanOrEqual(1)` — every AC calls it before asserting a zero.
- WORLD HYGIENE: an `afterAll` signs in once and calls `documents.unshare` for document 19, and AC-4 case 3 asserts the restored state through `documents.byId`.
- BODY SHAPES: the single-call (non-batched) form `{"json":{"id":"…"}}` matching gate step 8's curl; `text/plain` carries the same JSON text; `application/x-www-form-urlencoded` carries `json=%7B%7D`.
- RED FIRST: write all four blocks and run them before anything else exists (see verification_gates RED-1 and RED-2).
- EVIDENCE: `writeEvidence(name, payload)` honours `AUTH12_001_EVIDENCE_DIR` and defaults to `.tmp/AUTH12-001/cycle-1/green/`.

**Pattern:** A held-world boundary lane: real HTTP probes against the held Worker, paired with a CALIBRATED byte-level device-hop counter read from the wire capture's own JSONL and failing closed when that channel is missing

**Pattern source:** `packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs:617-707 (the calibrate -> refuse -> recount -> revoke AC-2 shape) and :174-280 (writeEvidence, the wire-entry reader, authPost, sessionTokenPairFrom, expectContractHeaders)`

**Anti-pattern:** An in-process or mocked hop counter; treating an absent/empty wire log as `0`; reading `.tmp/e2e-web/logs/origin-request-log.jsonl` (which records `/article/:shareToken` only) to claim a zero; a minted, hand-built or injected cookie on a POSITIVE leg; a psql write to reach or restore a start state; accepting `404 "No procedure found on path"` as a refusal; adding a CSRF token, double-submit cookie, Origin allowlist or new middleware; removing `allowMethodOverride: true` to 'harden the mutation' (it breaks every existing query, all of which travel as POSTs); editing `packages/web/scripts/verify-auth-deployed.mjs` or anything under `packages/web/e2e/sprint-11/`; a Playwright spec (the operator surface policy's `require_any` demands a real `page.goto` this lane can never perform); `test.skip`, `.only`, or a grep-excluded block.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture its RED output under `.tmp/AUTH12-001/cycle-1/red/`, then the minimum code to turn it GREEN, then refactor. Never write implementation before its RED is on disk.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| Held world present (the lane's precondition, gate steps 1-4) | `lsof -nP -iTCP:8788 -sTCP:LISTEN && lsof -nP -iTCP:14112 -sTCP:LISTEN && "$PG18/psql" "$DATABASE_URL" -Atc "select current_database() || ':' || current_setting('port')"` | both lsof commands print a listening line, and psql prints exactly `holocron_nonprod:55412` |
| Device-hop channel exists before any zero is claimed | `test -s .tmp/e2e-web/logs/origin-wire.jsonl && head -1 .tmp/e2e-web/logs/origin-wire.jsonl` | exit 0 and one JSON line carrying `"method"` and `"path"` keys — an absent or empty file means the lane's zeros are unprovable and the run must stop, not pass |
| RED-1 (lane absent — the sprint's own declared RED for gate step 10) | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs` | non-zero exit printing `Cannot find module`; captured to .tmp/AUTH12-001/cycle-1/red/lane-absent.log |
| RED-2 (the 404-versus-401 discriminator — EVIDENCE CAPTURE ONLY, never an AC) | `curl -sS -o /dev/null -w '%{http_code}\n' -X POST https://docs.holocrnlib.com/api/trpc/documents.share -H 'Content-Type: application/json' -d '{"json":{"id":"00000000-0000-4000-8000-ffffffffffff"}}' ; curl -sS -o /dev/null -w '%{http_code}\n' -X POST https://docs.holocrnlib.com/api/trpc/documents.byId -H 'Content-Type: application/json' -d '{"json":{"id":"00000000-0000-4000-8000-ffffffffffff"}}'` | `404` then `401` — the credential-free proof that an unregistered procedure and a refused stranger are different answers, so this lane's 401 assertions are not vacuous. Captured to .tmp/AUTH12-001/cycle-1/red/404-vs-401-discriminator.json. This is EDGE12-001's deployed territory: capture it, never assert it here, and never write to packages/web/scripts/verify-auth-deployed.mjs. |
| GREEN (lane, gate step 10's exact form) | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs` | exit code 0 and a summary line reading `0 fail` |
| GREEN (per AC) | `for ac in AC-1 AC-2 AC-3 AC-4; do E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs -t "AUTH12-001 $ac" || exit 1; done` | four runs, each exit 0 with `0 fail` and exactly `1 pass` |
| World hygiene — document 19 restored for gate step 21 | `"$PG18/psql" "$DATABASE_URL" -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000013'"` | exactly `f|NULL` after the lane exits |
| Seed integrity — the lane touched no other row | `"$PG18/psql" "$DATABASE_URL" -Atc "select count(*) from documents" ; "$PG18/psql" "$DATABASE_URL" -Atc "select share_token from documents where id in ('00000000-0000-4000-8000-b00000000007','00000000-0000-4000-8000-b0000000000c') order by id"` | `19`, then exactly two lines reading `share-e2e-legacy` and `share-e2e-figures` — this lane mutates document 19 only |
| EDGE12-001's file untouched (the AUTH12-002 cut, enforced) | `git diff --exit-code -- packages/web/scripts/verify-auth-deployed.mjs packages/web/e2e/sprint-11 .spec/e2e-policy packages/web/lib/auth.ts 'packages/web/app/api/trpc' packages/web/server/trpc packages/web/proxy.ts` | exit 0 — no product code, no sealed sprint-11 evidence and no policy file changed by this task |
| No skipped or narrowed tests | `grep -nE '\.skip\(|\.only\(|todo\(|xtest\(' packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs` | no matches (grep exit 1) — all four ACs run on every invocation |
| Lint (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs` | exit 0 |
| Typecheck (web) | `pnpm --filter @holocron/web typecheck` | exit 0 |
| Boundaries (web) | `pnpm --filter @holocron/web fallow:boundaries` | exit 0 |
| Public-tree guard | `pnpm --filter @holocron/web verify:public-tree` | exit 0 |
| Scope | `git diff --name-only` | a subset of WRITE-ALLOWED: packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs and .tmp/AUTH12-001/** |

## AGENT ASSIGNMENT

- planner `betterauth-planner` / implementer `nextjs-implementer` / reviewer `betterauth-reviewer`
- Rationale: No product code. One node lane on a landed template (packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs:617-707, the calibrate -> refuse -> recount -> revoke shape) reused almost verbatim against the gate's held stack. The 3 rather than 2 is the four NEW response shapes this app has never emitted (405, 415, and the mutation-typed 401 on both documents.share and documents.unshare), each needing its body checked for a leaked frame, plus reading the real Set-Cookie attributes off the wire instead of trusting the better-auth default. Implementer is nextjs-implementer because the lane is a Bun/Node integration harness against Next route handlers; reviewer is betterauth-reviewer because every assertion is a session-boundary contract.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/AUTH12-001/cycle-N/`
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against REAL services, with its negative control demonstrably failing the stated way
- Every `verify` command selects this task's own test file
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED
- No contradiction with any settled sprint ruling in `SPRINT.md`'s Deferred section

## DEPENDENCIES

- Depends on: BFF12-002
- Blocks: —

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-rules/README.md
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

- human_test_hook: share-mutation-boundary-refuses-every-caller (gate steps 3 and 10 are this task's).

- THIS IS A REGRESSION PROOF, NOT NEW CODE. protectedProcedure guards mutations exactly as it guards queries, and CSRF is already covered twice over by inherited defaults. Three brakes, none of them application code anyone here wrote: (1) better-auth's `sameSite: 'lax'` session-cookie default at node_modules/better-auth/dist/cookies/index.mjs:35, which packages/web/lib/auth.ts:105-109 never overrides — `advanced` sets exactly one key (useSecureCookies) and never `defaultCookieAttributes` or `cookies`, BOTH of which spread AFTER the sameSite default at cookies/index.mjs:38-40; (2) tRPC's content-type gate, getContentTypeHandler at resolveResponse:227-236, which throws from getRequestInfo — evaluated into infoTuple at :1882, BEFORE ctxManager.create at :1934 — so the refusal precedes createContext, getSession and any D1 read; an HTML form can only emit text/plain, x-www-form-urlencoded or multipart/form-data, and the two no-preflight text shapes are both refused; (3) `mutation: ["POST"]` in BOTH of resolveResponse's method maps (:1796-1805), so no <img>, <link> or top-level navigation GET — the one vector Lax deliberately permits — reaches a mutation. Measured live against the repo's pinned @trpc/server with route.ts's exact options and a resolver-hop counter: 405 / 415 / 415 / 401 / 401 at totalResolverHops 0. All three are one line from silently disappearing, and today's blast radius changed from 'a stranger reads the archive' to 'a stranger publishes a private document to the public internet'.

- TWO NUMBERS, DO NOT CONFLATE THEM. (a) 60 SECONDS is the PUBLIC READER edge cache TTL at packages/web/proxy.ts:157-158 — `PUBLIC_CACHE_CONTROL = "public, max-age=60, s-maxage=60"` and `PUBLIC_CDN_CACHE_CONTROL = "max-age=60"`. That is the bound BFF12-002 reports to the operator as `revocationSlaSeconds: 60` and gate step 32 measures on the real edge; it governs how long a withdrawn /d/<token> keeps serving. It is NOT packages/docs-reader/src/reader.ts:7, which is the rollback incumbent and does not serve this zone. (b) 300 SECONDS is the SESSION cookie cache at packages/web/lib/auth.ts:114-120 — `session.cookieCache.maxAge = 300`, whose own comment calls it the stated sign-out revocation lag (CAP-AUTH-04). better-auth validates the `session_data` cookie by SIGNATURE and its own expiresAt (better-auth/dist/cookies/cache.mjs:6-26) with no store read, so a session revoked server-side elsewhere can still authorise a WRITE for up to five minutes. An implementer who reads 60 where 300 belongs will write an assertion that can never fail.

- THE 300-SECOND PUBLISH WINDOW IS A DECLARED, UNDECIDED GAP AND THIS TASK PROVES IT CANNOT CLOSE IT. AC-4 proves the SAME-BROWSER case only: sign-out's Set-Cookie clears both the session token and the cached session_data in the one jar the lane holds, so the replay is a real 401. A session revoked from a different machine or browser profile is NOT covered — until this sprint that window bought a stale READ; from documents.share it buys a PUBLISH TO THE PUBLIC INTERNET. The fix would be `disableCookieCache` on the mutation path only, trading the window for a per-mutation D1 read on the hot path. That is an operator decision, it is recorded in SPRINT.md's UNDECIDED, DECLARED paragraph, and it has NOT been made. Do not close it inside this task; do not weaken AC-4 to imply it is closed.

- NO FLOW, AND WHY. Both locked flows are PRODUCT flows. This lane binds `flow_ref: null` on every AC because `.spec/e2e-policy/operator-shell-surface.json`'s `require_any` is exactly `["page\\.goto\\([^)]*/sign-in", "page\\.goto\\([^)]*/library"]` — it demands a real `page.goto` to /sign-in or /library as the driver, which a cookie-less curl probe by definition never performs; and the same policy bans `page.route` / `context.route`, so the refusals cannot be simulated in-browser either. The proof lane is a node test; the gate contribution is terminal steps, which is sprint 11's house form (lib11-002 carries `Surface policy: None` for the same reason).

- AUTH12-002 WAS CUT — DO NOT RE-FILE IT. It collided with EDGE12-001 on packages/web/scripts/verify-auth-deployed.mjs and its deployed assertions were folded into EDGE12-001, which owns that file. Sprint 12 DOES own a deploy (gate steps 28-31), so the deployed leg is covered: step 28 captures the credential-free 404 RED before the deploy and step 31 proves the 401 after it. A deployed 401 could not prove zero device hops anyway — there is no tunnel to count. This lane proves the boundary on the held LOCAL stack, where sprint-12 code definitely runs and where hops are actually countable.

- allowMethodOverride STAYS. If a reviewer flags app/api/trpc/[trpc]/route.ts:26 as a mutation hazard, that reviewer is wrong and the evidence is resolveResponse:1796-1805 (both maps define `mutation: ["POST"]` — identical; the override widens only query and subscription to ALSO accept POST) and :1881 (the flag itself is gated behind `&& req.method === "POST"`, so it can never widen anything a GET reaches). Removing it would break every existing query, all of which travel as POSTs on this wire.

- NO NEW CSRF GUARD IS A SPRINT-12 TASK. Anyone proposing a CSRF token, a double-submit cookie or an Origin allowlist should be shown the live 405/415/415/401/401 first: adding an untested refusal path on the sprint that first enables writes is a NET RISK INCREASE. The one real residual is honest and stated — there is no Origin check anywhere on /api/trpc (route.ts has none, fetchRequestHandler ships none, better-auth's trustedOrigins governs /api/auth/* only), so a same-SITE cross-ORIGIN attacker (XSS, or a hostile page on a *.holocrnlib.com sibling) is not barred by SameSite=Lax by definition — and is not fixed by any of those proposals either. Pre-existing since sprint 07, identical in kind for documents.byId.

- proxy.ts IS NOT IN THE PATH. proxy.ts:172-174 declares `matcher: ["/d/:token", "/", "/chats/:path*", "/library/:path*"]` — /api/trpc/** is NOT matched, so the x-holocron-inner-render bypass the asset route had to defend against is structurally irrelevant here, and the tRPC route handler is not merely the load-bearing boundary but the ONLY code that runs. AC-2 still spends one probe on that header to retire the question permanently.

- CALIBRATE BEFORE YOU TRUST A ZERO. packages/web/e2e/fixtures/origin-wire-capture.mjs is the only calibrated channel. The held harness boots it at originPort+1 (127.0.0.1:14113) fronting the origin at 127.0.0.1:14112 and points the Worker's ORIGIN_BASE_URL at the capture; its JSONL is at .tmp/e2e-web/logs/origin-wire.jsonl. E2E_ORIGIN_WIRE_LOG is exported to the Playwright pass ONLY (harness.mjs:1566), so this bun lane resolves the path itself and must assert the file exists in beforeAll rather than discovering it missing mid-assertion. The platform's HOLO_ORIGIN_REQUEST_LOG channel (.tmp/e2e-web/logs/origin-request-log.jsonl) records /article/:shareToken only and MUST NEVER be used to claim a zero here. A single documents.share may register more than one POST /mcp line because the per-request MCP client handshakes before tools/call — that is why the calibration asserts a delta of at least 1 and records the observed number verbatim instead of pinning an exact hop count.

- SUBJECT AND HYGIENE. The only row this lane mutates is document 19 (00000000-0000-4000-8000-b00000000013), the corpus's purpose-built sacrificial row (seed-e2e.ts:82), excluded from E2E_CIRCULATING_SHARE_TOKENS at :212-219 precisely so a lane stays free to revoke it. Gate step 7 leaves it at `f|NULL`; AC-4 case 3 puts it back there through the real documents.unshare wire so gate step 21's edge flow starts where it expects. Document 7 and document 12 are never touched — their committed tokens must still read share-e2e-legacy and share-e2e-figures when this lane exits. The database is named literally holocron_nonprod on a private cluster at port 55412; any other name makes every MCP tool, reads included, refuse.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "AUTH12-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "held_sprint12_world": {
   "description": "The gate-step-4 held stack: the built vinext Worker on real workerd at 127.0.0.1:8788, the real Hono origin at 127.0.0.1:14112, and a PRIVATE Postgres 18 cluster on port 55412 whose database is named literally `holocron_nonprod`, seeded by the real `holo seed:e2e --reset --json`",
   "seed_method": "cli",
   "records": [
    "`DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm e2e:web --no-playwright --hold` prints `\"documents\": 19`, `\"document_assets\": 6` and `\"seed_version\": 19`, then the Worker on `http://127.0.0.1:8788` and the origin on `http://127.0.0.1:14112`, then holds",
    "the database name is literally `holocron_nonprod` on port `55412` (sprint 11 holds `55411`): `assertHolocronNonprodDatabaseUrl` (packages/platform/src/db/connection.ts:122-140) refuses every other name for every MCP tool, reads included",
    "gate step 3 has applied `0001_auth_tables.sql` to this checkout's local D1 (`cd packages/web && npx wrangler d1 migrations apply DB --local`), and the harness bootstrapped the operator `operator@holocron.local` with password `holocron-e2e-operator` (scripts/lib/e2e-web/harness.mjs:168-169)",
    "the Worker's `BETTER_AUTH_URL` binding is `http://127.0.0.1:8788` (scripts/lib/e2e-web/devvars.mjs:74), so `useSecureCookies` resolves `false` (packages/web/lib/auth.ts:105-109) and the session cookie name carries no `__Secure-` prefix",
    "BFF12-002 has registered `documents.share` and `documents.unshare` on `appRouter`; before that every leg of this lane answers `404 \"No procedure found on path\"` instead of the asserted `405`/`415`/`401`"
   ]
  },
  "calibrated_wire_counter": {
   "description": "The harness-owned Worker-to-origin wire capture \u2014 the only calibrated device-hop channel for this lane, read as real JSONL and never as an in-process counter",
   "seed_method": "cli",
   "records": [
    "the held harness boots `node packages/web/e2e/fixtures/origin-wire-capture.mjs --listen 127.0.0.1:14113 --upstream 127.0.0.1:14112` and points the Worker's `ORIGIN_BASE_URL` at the capture (scripts/lib/e2e-web/harness.mjs:995-1042); the capture is a byte-for-byte TCP pass-through that records only the request line",
    "its JSONL lands at the deterministic path `.tmp/e2e-web/logs/origin-wire.jsonl` (`observationPath(repoRoot, \"originWireJsonl\")`, scripts/lib/e2e-web/logs.mjs:28-31), truncated at boot, one `{ts, seq, method, path}` line per request head forwarded upstream",
    "the lane resolves that path as `process.env.E2E_ORIGIN_WIRE_LOG ?? <repoRoot>/.tmp/e2e-web/logs/origin-wire.jsonl` \u2014 the harness exports `E2E_ORIGIN_WIRE_LOG` to the Playwright pass only (scripts/lib/e2e-web/harness.mjs:1566), never to a `bun test` terminal, so the lane must resolve and then PROVE the path",
    "the device hop this lane counts is `POST /mcp` (packages/web/server/device/mcp.ts:537); one `documents.share` may register more than one `/mcp` line (the per-request MCP client handshakes before `tools/call`), so the calibration asserts a delta of at least `1` and records the observed number verbatim",
    "the platform's `HOLO_ORIGIN_REQUEST_LOG` channel writes `.tmp/e2e-web/logs/origin-request-log.jsonl` and records `/article/:shareToken` only \u2014 it can never carry a `/mcp` line and is never read by this lane"
   ]
  },
  "real_operator_session": {
   "description": "A session minted through the REAL form endpoint on the held Worker, with its Set-Cookie bytes read rather than assumed",
   "seed_method": "public_api",
   "records": [
    "`POST http://127.0.0.1:8788/api/auth/sign-in/email` with header `origin: http://127.0.0.1:8788`, `content-type: application/json` and body `{\"email\":\"operator@holocron.local\",\"password\":\"holocron-e2e-operator\"}` answers `200`",
    "its `Set-Cookie` harvest (`response.headers.getSetCookie()`) carries a name ending `better-auth.session_token`; the jar this lane keeps is the `better-auth.`-prefixed pairs joined with `; `, exactly the landed shape at packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs:232-256",
    "`/sign-in/email` is rate limited at `window 60, max 10` in D1 (packages/web/lib/auth.ts rateLimit customRules), so the lane performs at most three sign-ins for the whole file",
    "no cookie is ever minted, hand-built or injected for a positive leg: every authenticated probe carries bytes this endpoint returned. The forged value `<minted-name>=forged.not-a-session` exists only to be refused"
   ]
  },
  "subject_document_19": {
   "description": "Document 19 \u2014 the corpus's designated sacrificial row, the only document this lane mutates, and only over the real /api/trpc wire",
   "seed_method": "cli",
   "records": [
    "document 19 is `00000000-0000-4000-8000-b00000000013`, documented as the sacrificial row at packages/platform/src/db/fixtures/seed-e2e.ts:82 and deliberately EXCLUDED from `E2E_CIRCULATING_SHARE_TOKENS` at :212-219 so a lane stays free to revoke it",
    "gate step 7 leaves it at `is_public = f` and `share_token = NULL` before this lane runs, confirmed there by `psql -Atc` printing exactly `f|NULL`",
    "every state change this lane makes travels `POST /api/trpc/documents.share` or `POST /api/trpc/documents.unshare` from a real signed-in session \u2014 no `INSERT`, no `UPDATE`, no psql write",
    "gate step 26's `holo.ts seed:e2e --reset` restores the committed literal `share-e2e-revoked` through the seed's own `ON CONFLICT (id) DO UPDATE` upsert (seed-e2e.ts:1488-1496); a re-share can only ever mint `mcp-<uuid>`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the held sprint-12 world from gate step 4, with the wire counter CALIBRATED \u2014 one known-good signed-in `documents.share` has moved `.tmp/e2e-web/logs/origin-wire.jsonl` by at least 1 `/mcp` line WHEN `GET /api/trpc/documents.share` and `GET /api/trpc/documents.unshare` are issued, and each procedure is POSTed with `content-type: text/plain` and again with `content-type: application/x-www-form-urlencoded` THEN the two GETs answer `405 METHOD_NOT_SUPPORTED` and the four non-JSON POSTs answer `415 UNSUPPORTED_MEDIA_TYPE`, every one carrying exactly one `cache-control: private, no-store`, no `Location`, no `set-cookie` and an error body whose `data` keys are a subset of code/httpStatus/path \u2014 and the `/mcp` wire delta across all six is exactly `0`",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs",
   "test_function": "AUTH12-001 AC-1 \u2014 a wrong method or a non-JSON content type is refused on both share and unshare at zero device cost",
   "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs -t \"AUTH12-001 AC-1\"",
   "test_tier": "integration",
   "verification_service": "the REAL held sprint-12 stack from gate step 4 \u2014 the built vinext Worker on real workerd at 127.0.0.1:8788 serving the REAL app/api/trpc/[trpc]/route.ts with its landed options (allowMethodOverride: true, responseMeta private/no-store) over the REAL appRouter, the real Hono origin at 127.0.0.1:14112 behind the harness-owned wire capture (packages/web/e2e/fixtures/origin-wire-capture.mjs, JSONL at .tmp/e2e-web/logs/origin-wire.jsonl), on a private Postgres 18 cluster named holocron_nonprod at port 55412 seeded by the real `holo seed:e2e --reset --json`",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the REAL held sprint-12 stack from gate step 4 \u2014 the built vinext Worker on real workerd at 127.0.0.1:8788 serving the REAL app/api/trpc/[trpc]/route.ts over the REAL appRouter, the real Hono origin at 127.0.0.1:14112 behind the harness-owned wire capture, on a private Postgres 18 cluster named holocron_nonprod at port 55412",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the wire counter is a stub or a mock in-process tally rather than the real `.tmp/e2e-web/logs/origin-wire.jsonl` the capture writes, so a zero means nothing",
      "the counter reads a path that does not exist and an empty or absent file is silently treated as `0` device hops",
      "`allowMethodOverride: true` is removed or the mutation method map is widened, so a top-level `GET` navigation reaches `documents.share` instead of `405`",
      "tRPC's content-type gate is disconnected (a custom handler accepts `text/plain`), so an HTML form POST reaches `createContext` and spends a device hop",
      "the probes run against a static shell or an undeployed router that answers `404 \"No procedure found on path\"` for every path, which a weaker assertion would read as a pass",
      "`responseMeta` is removed from route.ts, so a refusal ships with no `cache-control` or with a cacheable one"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "held_sprint12_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "calibrate first: sign in through the real `POST /api/auth/sign-in/email`, record the `/mcp` line count in `.tmp/e2e-web/logs/origin-wire.jsonl`, call `documents.share` for `00000000-0000-4000-8000-b00000000013` over the authed wire, and require the `/mcp` delta to be at least `1`",
        "`GET http://127.0.0.1:8788/api/trpc/documents.share` with no cookie and no body; the same `GET` for `documents.unshare`",
        "`POST` both procedures with `content-type: text/plain` and body `{\"json\":{\"id\":\"00000000-0000-4000-8000-b00000000013\"}}`",
        "`POST` both procedures with `content-type: application/x-www-form-urlencoded` and body `json=%7B%7D`",
        "re-read the `/mcp` line count after all six probes and write every observed status, header and body shape to `.tmp/AUTH12-001/cycle-1/green/ac1-method-and-media.json`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the calibration `documents.share` answered `200` and moved the `/mcp` counter by at least `1`, with the observed delta recorded verbatim in the evidence JSON",
        "both `GET` probes answer `405` with `error.json.data.code` equal to `\"METHOD_NOT_SUPPORTED\"` and `error.json.data.httpStatus` equal to `405`",
        "all four non-JSON `POST` probes answer `415` with `error.json.data.code` equal to `\"UNSUPPORTED_MEDIA_TYPE\"` and `error.json.data.httpStatus` equal to `415`",
        "every one of the six responses carries exactly `1` `cache-control` header whose value is the literal `private, no-store`",
        "each error body's `error.json.data` key set is a subset of `[\"code\", \"httpStatus\", \"path\"]`, at most `3` keys",
        "the `/mcp` wire delta across all six probes is exactly `0`"
       ],
       "must_not_observe": [
        "a `200`, a `204` or any procedure result on any of the six probes",
        "a `Location` header, a `302` or a `307` on any refusal",
        "any `set-cookie` header on a refusal (`0` expected on all six)",
        "a `404` carrying `No procedure found on path` \u2014 an unregistered procedure must never be read as a refused caller",
        "any new `/mcp` line in the wire log after the calibration line (`0` expected)",
        "the literals `at Object.`, `node_modules`, `.mjs:` or `stack` anywhere in a refusal body"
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
   "description": "GIVEN the held sprint-12 world with the wire counter re-calibrated by a known-good signed-in `documents.share` WHEN `documents.share` and `documents.unshare` are each POSTed as well-formed `application/json` three ways \u2014 with no cookie, with `x-holocron-inner-render: 1` and no cookie, and with `<minted-session-cookie-name>=forged.not-a-session` THEN all six answer `401 UNAUTHORIZED` with exactly one `cache-control: private, no-store`, no `Location`, no `set-cookie`, no leaked frame in the body, and the `/mcp` wire delta across all six is exactly `0`",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs",
   "test_function": "AUTH12-001 AC-2 \u2014 absent, forged and proxy-bypass sessions each get a 401 on share and unshare with zero device requests",
   "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs -t \"AUTH12-001 AC-2\"",
   "test_tier": "integration",
   "verification_service": "the REAL held sprint-12 stack from gate step 4 \u2014 the built vinext Worker on real workerd at 127.0.0.1:8788 serving the REAL app/api/trpc/[trpc]/route.ts and the REAL protectedProcedure guard (packages/web/server/trpc/trpc.ts:37-44), real better-auth on wrangler-local D1 (0001_auth_tables.sql), the real Hono origin at 127.0.0.1:14112 behind the harness-owned wire capture, on a private Postgres 18 cluster named holocron_nonprod at port 55412",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the REAL held sprint-12 stack \u2014 the built Worker on workerd at 127.0.0.1:8788, the REAL protectedProcedure guard, real better-auth on wrangler-local D1, the real origin at 127.0.0.1:14112 behind the harness-owned wire capture",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the guard checks cookie presence instead of resolving the session, so a forged token is accepted and a real publish happens",
      "the wire counter is a stub or a mock, or an absent log file is read as an empty list, so the zero-hop claim is fabricated",
      "`protectedProcedure` is bypassed on the mutation path (a `publicProcedure` is introduced), so an anonymous caller publishes a private document",
      "the handler redirects to `/sign-in` instead of refusing, handing a fetch client an HTML page",
      "the proxy's `x-holocron-inner-render` bypass is wired onto `/api/trpc/**`, so that header alone reaches the mutation with no session",
      "the error body is built by a static passthrough of the caught error rather than the errorFormatter, so a stack frame or the caller's own input is echoed back"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "held_sprint12_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "re-calibrate: record the `/mcp` line count, run one signed-in `documents.share` for `00000000-0000-4000-8000-b00000000013`, and require the delta to be at least `1`",
        "`POST /api/trpc/documents.share` and `POST /api/trpc/documents.unshare` with `content-type: application/json`, body `{\"json\":{\"id\":\"00000000-0000-4000-8000-b00000000013\"}}` and NO cookie",
        "repeat both with header `x-holocron-inner-render: 1` and still no cookie \u2014 one probe spent to retire the proxy-bypass question permanently, because `/api/trpc/**` is not in proxy.ts's matcher (`proxy.ts:172-174`)",
        "repeat both with cookie `<minted-session-cookie-name>=forged.not-a-session`",
        "re-read the `/mcp` line count and write every observed status, header and body to `.tmp/AUTH12-001/cycle-1/green/ac2-session-refusals.json`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the re-calibration `documents.share` answered `200` and moved the `/mcp` counter by at least `1`",
        "all `6` probes answer `401` with `error.json.data.code` equal to `\"UNAUTHORIZED\"` and `error.json.data.httpStatus` equal to `401`",
        "every one of the `6` responses carries exactly `1` `cache-control` header whose value is the literal `private, no-store`",
        "each `401` body's `error.json.data` key set is a subset of `[\"code\", \"httpStatus\", \"path\"]`, at most `3` keys",
        "the `/mcp` wire delta across all `6` probes is exactly `0`"
       ],
       "must_not_observe": [
        "a `200` or any `shareUrl` on any of the six probes",
        "a `302`, a `307` or any `Location` header pointing at `/sign-in`",
        "any `set-cookie` header on a refusal (`0` expected on all six)",
        "a `403` or a `500` where a `401` is contracted",
        "any new `/mcp` line after the calibration line (`0` expected)",
        "the caller's own input, a Postgres diagnostic such as `invalid input syntax for type uuid`, or the literals `stack`, `at Object.` or `node_modules` in a refusal body"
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
   "description": "GIVEN the held sprint-12 world and the harness-owned wire capture writing `.tmp/e2e-web/logs/origin-wire.jsonl` WHEN the lane resolves the wire-log path, runs one known-good signed-in `documents.share`, then one cookie-less `documents.share`, then calls its own reader against a path that does not exist THEN the resolved path is the capture's JSONL (never `origin-request-log.jsonl`), the known-good share moves the `/mcp` count by at least 1, the cookie-less one moves it by exactly 0, and the reader THROWS on the missing path rather than returning 0",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs",
   "test_function": "AUTH12-001 AC-3 \u2014 the device-hop counter is calibrated against a known-good hop and fails closed on a missing wire log",
   "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs -t \"AUTH12-001 AC-3\"",
   "test_tier": "integration",
   "verification_service": "the REAL harness-owned wire capture (packages/web/e2e/fixtures/origin-wire-capture.mjs) booted by gate step 4 at 127.0.0.1:14113 fronting the real Hono origin at 127.0.0.1:14112, its real JSONL at .tmp/e2e-web/logs/origin-wire.jsonl, read from disk against the built Worker on workerd at 127.0.0.1:8788 over a private Postgres 18 cluster named holocron_nonprod at port 55412",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the REAL harness-owned wire capture booted by gate step 4 at 127.0.0.1:14113 fronting the real origin at 127.0.0.1:14112, its real JSONL at .tmp/e2e-web/logs/origin-wire.jsonl, read from disk against the built Worker on workerd at 127.0.0.1:8788",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the counter is a mock or a stub tally incremented inside the lane instead of lines read from the capture's real JSONL",
      "an absent or empty log file is silently read as `0` hops, so every zero-hop claim in this task is fabricated",
      "the lane reads `.tmp/e2e-web/logs/origin-request-log.jsonl` (the `HOLO_ORIGIN_REQUEST_LOG` channel), which records `/article/:shareToken` only and can never carry a `/mcp` line",
      "the counter is static \u2014 it never moves for a known-good hop either, so a zero on a refusal proves nothing",
      "the path is hardcoded to a stale run directory that no longer receives lines"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "calibrated_wire_counter",
      "action": {
       "actor": "api_client",
       "steps": [
        "resolve the wire-log path as `process.env.E2E_ORIGIN_WIRE_LOG ?? <repoRoot>/.tmp/e2e-web/logs/origin-wire.jsonl` and assert the resolved string ends `origin-wire.jsonl`",
        "record the `/mcp` line count, then run one signed-in `documents.share` for `00000000-0000-4000-8000-b00000000013` over the authed wire and read the count again",
        "run one cookie-less `documents.share` for the same id immediately afterwards and read the count a third time",
        "write the resolved path and all three counts to `.tmp/AUTH12-001/cycle-1/green/ac3-counter-calibration.json`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the resolved wire-log path ends `.tmp/e2e-web/logs/origin-wire.jsonl` and the file exists with at least `1` line before any zero is asserted",
        "the signed-in `documents.share` answers `200` with `isPublic` `true`, a `shareToken` matching `^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$` and a `shareUrl` beginning with the literal `https://docs.holocrnlib.com/d/`",
        "the `/mcp` line delta for that one known-good share is at least `1`, and the observed delta is written verbatim into the evidence JSON",
        "the cookie-less `documents.share` answers `401` and moves the same counter by exactly `0`, so the counter demonstrably discriminates"
       ],
       "must_not_observe": [
        "a `/mcp` delta of `0` for the known-good share \u2014 an unmoving counter proves nothing",
        "`.tmp/e2e-web/logs/origin-request-log.jsonl` opened or read anywhere in the lane",
        "an in-process request tally, a hardcoded constant, or any count not parsed from the capture's real JSONL lines",
        "an empty array standing in for the channel when the file is unreadable"
       ]
      }
     },
     {
      "start_ref": "calibrated_wire_counter",
      "action": {
       "actor": "api_client",
       "steps": [
        "call the lane's own wire-entry reader with a path under the evidence directory that does not exist",
        "record the thrown message to `.tmp/AUTH12-001/cycle-1/green/ac3-fail-closed.json`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the reader throws, and its message contains the literal substring `origin-wire.jsonl` naming the missing wire-capture log path",
        "the real `.tmp/e2e-web/logs/origin-wire.jsonl` is left untouched by this case: `0` bytes written to it by the lane"
       ],
       "must_not_observe": [
        "a returned count of `0` from a missing file",
        "an empty array returned in place of a throw",
        "the missing-path case silently passing with no assertion at all"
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
   "description": "GIVEN a session minted by the REAL `POST /api/auth/sign-in/email` on the held Worker, with its `Set-Cookie` bytes read rather than assumed WHEN `documents.share` succeeds under that cookie, `POST /api/auth/sign-out` runs, and the SAME cookie replays both `documents.share` and `documents.unshare` THEN the cookie carries the literal attributes `HttpOnly`, `Path=/` and `SameSite=Lax`; the pre-sign-out share answered `200`; both replays answer `401 UNAUTHORIZED` with no `Location`; the replay `/mcp` delta is exactly `0`; and the lane leaves document 19 at `isPublic` `false`",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs",
   "test_function": "AUTH12-001 AC-4 \u2014 the session cookie attributes are pinned and a signed-out session replays share and unshare into a 401",
   "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs -t \"AUTH12-001 AC-4\"",
   "test_tier": "integration",
   "verification_service": "the REAL mounted app/api/auth/[...all]/route.ts on the held Worker at 127.0.0.1:8788 with real better-auth on wrangler-local D1 (0001_auth_tables.sql, real session rows), the REAL app/api/trpc/[trpc]/route.ts over the REAL appRouter, the real Hono origin at 127.0.0.1:14112 behind the harness-owned wire capture, on a private Postgres 18 cluster named holocron_nonprod at port 55412",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the REAL mounted app/api/auth/[...all]/route.ts on the held Worker at 127.0.0.1:8788 with real better-auth on wrangler-local D1 (real session rows), the REAL /api/trpc route over the REAL appRouter, the real origin at 127.0.0.1:14112 behind the harness-owned wire capture",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "`advanced.defaultCookieAttributes` or `advanced.cookies` is added to packages/web/lib/auth.ts, silently overwriting better-auth's `sameSite: 'lax'` default with `None` and removing the CSRF brake",
      "the `SameSite` attribute is asserted from the better-auth default in code rather than read off the real `Set-Cookie` bytes, so the assertion is a static restatement of the dependency and can never fail",
      "a module-level session memo, a stub session, or `caches.default` keeps honouring a token whose D1 session row was deleted, so the replay publishes",
      "sign-out is mocked or short-circuited so no session row is actually removed and the `401` is meaningless",
      "the replay answers `401` only because the procedure is absent (`404` mistaken for a refusal) rather than because the session was revoked",
      "the lane leaves document 19 public, so gate step 21's edge flow no longer starts from an unshared row"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "real_operator_session",
      "action": {
       "actor": "api_client",
       "steps": [
        "`POST http://127.0.0.1:8788/api/auth/sign-in/email` with `origin: http://127.0.0.1:8788` and `{\"email\":\"operator@holocron.local\",\"password\":\"holocron-e2e-operator\"}`",
        "harvest `response.headers.getSetCookie()` and select the header whose name ends `better-auth.session_token`",
        "assert the literal attribute substrings on those raw bytes and record them to `.tmp/AUTH12-001/cycle-1/green/ac4-cookie-attributes.json`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the sign-in answers `200`",
        "the harvested `Set-Cookie` for the name ending `better-auth.session_token` contains the literal `HttpOnly`",
        "the same header contains the literal `Path=/`",
        "the same header contains the literal `SameSite=Lax`, read off the response bytes and not from a default in code",
        "the cookie name carries no `__Secure-` prefix on this http harness, matching `useSecureCookies` resolving `false` for `BETTER_AUTH_URL` `http://127.0.0.1:8788`"
       ],
       "must_not_observe": [
        "`SameSite=None`, `SameSite=Strict`, or `0` occurrences of a `SameSite` attribute on the session cookie",
        "a missing `HttpOnly` attribute",
        "`0` `Set-Cookie` headers on a successful sign-in",
        "a `SameSite` value asserted from a constant in the lane rather than from the response bytes"
       ]
      }
     },
     {
      "start_ref": "subject_document_19",
      "action": {
       "actor": "api_client",
       "steps": [
        "record the `/mcp` line count, then `POST /api/trpc/documents.share` for `00000000-0000-4000-8000-b00000000013` with the harvested cookie jar",
        "`POST http://127.0.0.1:8788/api/auth/sign-out` with `origin: http://127.0.0.1:8788` and the same jar",
        "replay `POST /api/trpc/documents.share` with the SAME jar; then replay `POST /api/trpc/documents.unshare` with the SAME jar",
        "re-read the `/mcp` line count and record every status, header and delta to `.tmp/AUTH12-001/cycle-1/green/ac4-revoked-replay.json`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the pre-sign-out `documents.share` answers `200` with `isPublic` `true` and a `shareUrl` beginning `https://docs.holocrnlib.com/d/`, and moves the `/mcp` counter by at least `1` \u2014 the calibration that makes the later zero mean something",
        "`POST /api/auth/sign-out` answers `200`",
        "the replayed `documents.share` answers `401` with `error.json.data.code` equal to `\"UNAUTHORIZED\"`",
        "the replayed `documents.unshare` answers `401` with `error.json.data.code` equal to `\"UNAUTHORIZED\"`",
        "the `/mcp` delta across both replays is exactly `0`, and each replay carries exactly `1` `cache-control` header whose value is the literal `private, no-store`"
       ],
       "must_not_observe": [
        "a `200` on either replay \u2014 a memo or a cached session still authorising a publish",
        "any new `/mcp` line after sign-out (`0` expected)",
        "a `Location` header or a redirect to `/sign-in` on either replay",
        "no successful share before sign-out, which would make the `401` prove nothing",
        "a `404 \"No procedure found on path\"` standing in for the revocation `401`"
       ]
      }
     },
     {
      "start_ref": "subject_document_19",
      "action": {
       "actor": "api_client",
       "steps": [
        "sign in once more through the real `POST /api/auth/sign-in/email`",
        "`POST /api/trpc/documents.unshare` for `00000000-0000-4000-8000-b00000000013` over the authed wire",
        "read the row back with a signed-in `POST /api/trpc/documents.byId` for the same id and record it to `.tmp/AUTH12-001/cycle-1/green/ac4-world-restored.json`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`documents.unshare` answers `200` with `isPublic` `false`",
        "the signed-in `documents.byId` for `00000000-0000-4000-8000-b00000000013` answers `200` with `isPublic` `false`",
        "the lane performed at most `3` sign-ins for the whole file, staying inside the `/sign-in/email` limit of `10` per `60` seconds"
       ],
       "must_not_observe": [
        "`isPublic` `true` left behind on document 19 when the lane exits (`0` live tokens expected before gate step 21)",
        "any `INSERT`, `UPDATE` or psql write used to restore the row",
        "a restore performed by editing the seed or by re-running `seed:e2e` from inside this lane"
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
   "description": "The method map is pinned on BOTH procedures: a top-level GET to documents.share and to documents.unshare answers 405 METHOD_NOT_SUPPORTED, which is the regression pin on app/api/trpc/[trpc]/route.ts:26 \u2014 allowMethodOverride widens only query and subscription to also accept POST (resolveResponse:1796-1805) and is itself gated behind req.method === \"POST\" (:1881), so it can never widen anything a GET reaches.",
   "maps_to_ac": "AC-1",
   "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs -t \"AUTH12-001 AC-1\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The refusal precedes createContext: every 401 on share and unshare carries exactly one cache-control: private, no-store, zero set-cookie headers, no Location, an error data key set inside {code, httpStatus, path}, and a /mcp wire delta of exactly 0 \u2014 including the x-holocron-inner-render probe, which retires the proxy-bypass question because /api/trpc/** is not in proxy.ts's matcher (proxy.ts:172-174).",
   "maps_to_ac": "AC-2",
   "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs -t \"AUTH12-001 AC-2\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The device-hop channel is the wire capture's real JSONL and nothing else: the resolved path ends .tmp/e2e-web/logs/origin-wire.jsonl, a known-good hop moves the /mcp count by at least 1, a refused caller moves it by 0, a missing log throws instead of returning 0, and .tmp/e2e-web/logs/origin-request-log.jsonl is never opened.",
   "maps_to_ac": "AC-3",
   "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs -t \"AUTH12-001 AC-3\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The SameSite=Lax pin is read off the real Set-Cookie bytes, not restated from the better-auth default: adding advanced.defaultCookieAttributes or advanced.cookies to packages/web/lib/auth.ts (both of which spread AFTER the sameSite default at better-auth/dist/cookies/index.mjs:38-40) fails this lane, and a really signed-out session replays both share and unshare into a 401 at zero device cost.",
   "maps_to_ac": "AC-4",
   "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs -t \"AUTH12-001 AC-4\""
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The whole lane runs green in gate step 10's exact form against the held stack \u2014 exit code 0 and a summary line reading `0 fail` \u2014 with all four ACs in one file and no test skipped, quarantined or grep-excluded.",
   "maps_to_ac": "AC-1",
   "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "AUTH12-001",
  "commit_sha": "6216b77c157780e16a78cf03a578116a2fe32fe0",
  "done": "AUTH12-001 landed as one new Bun lane, packages/web/e2e/sprint-12/auth12-001-share-mutation-boundary.test.mjs, with RED and GREEN evidence under .tmp/AUTH12-001/cycle-1/, committed at 6216b77c157780e16a78cf03a578116a2fe32fe0 and merged to main as 5d12974cbef4846b2485e46b0990e12697f8bcf7. No product code changed. Against the held worker on 127.0.0.1:8788, origin 127.0.0.1:14112, and the wire capture at .tmp/e2e-web/logs/origin-wire.jsonl, the full file was 4 pass and 0 fail and each AC selector was 1 pass and 0 fail. documents.share and documents.unshare answered 405 on GET, 415 on text/plain and form posts, and 401 for a missing cookie, x-holocron-inner-render, a forged session, and a signed-out session_token replay, each with one cache-control: private, no-store and a /mcp delta of 0 after a calibrated signed-in share. SameSite=Lax, HttpOnly, and Path=/ were read off the real Set-Cookie. Document 19 exited f|NULL; documents 7 and 12 stayed share-e2e-legacy and share-e2e-figures.",
  "deviations": [
    "The live tRPC envelope is error.data and result.data, not error.json.data. This router has no superjson transformer. Authenticated calls send {id}. Refusal probes still send the task's literal bodies, including {\"json\":{\"id\":...}} and json=%7B%7D.",
    "AC-4 replays the harvested better-auth.session_token pair only, not the full jar. session_data is the 300s cookie cache; sending it after sign-out still authorizes a write, which this task must not claim to close.",
    "calibrate() unshares document 19 over the real /api/trpc wire before the counted share. An already-public row returns its current token, so a start state of t|share-e2e-revoked never mints mcp-<uuid>.",
    "bun test 1.4.2 does not print Cannot find module when the lane file is absent. RED-1 is exit 1 with 'The following filters did not match any test files', saved at .tmp/AUTH12-001/cycle-1/red/lane-absent.log.",
    "The orchestrator's hold died mid-lane (wrangler Network connection lost, then the harness tore the stack down). The proof was finished on pnpm e2e:web --no-playwright --no-seed --hold so the database was not reseeded."
  ],
  "concerns": [
    "The harness's own origin-boundary verify starts a second wrangler (service origin-boundary-harness) that sends reloadStart on the dev registry. That crashes the primary holocron-web worker with Network connection lost, and the hold then stops origin, wire capture, and the worker. Per-AC runs often died in the middle of a passing request burst.",
    "A log grep for the substring e2e-web: holding false-matches verify output that dumps the shell's own command line. Only a line that starts with e2e-web: holding means the stack is actually holding.",
    "415 responses omit path. data keys are code and httpStatus only. The message is truncated to Unsupported content-type \"text/plain with no closing quote, and the response content-type is text/plain;charset=UTF-8 even though the body is JSON.",
    "One documents.share registered 4 POST /mcp lines, not 1. The lane asserts a delta of at least 1 and records the observed number.",
    "Document 19 began this boot as t|share-e2e-revoked, not f|NULL. The lane left it f|NULL. Gate step 26's seed:e2e --reset is what puts share-e2e-revoked back."
  ],
  "findings": [
    "Production credential-free POST, captured in .tmp/AUTH12-001/cycle-1/red/404-vs-401-discriminator.json, was 404 for documents.share and 401 for documents.byId. Both bodies use error.data, not error.json.",
    "The session Set-Cookie tail on this http harness was ; Max-Age=604800; Path=/; HttpOnly; SameSite=Lax. The name was better-auth.session_token with no __Secure- prefix. Two Set-Cookie headers came back.",
    "A known-good share moved the wire log by 4 /mcp lines. Cookie-less, forged, inner-render, wrong-method, and wrong-content-type probes moved it by 0.",
    "Sign-in budget on a full-file run was 3 (one shared calibration session plus AC-4's attribute sign-in and restore sign-in). AC-4 alone used 2. /sign-in/email is still 10 per 60s in D1, and the harness bootstrap consumes one of those.",
    "select is_public, coalesce(share_token,'NULL') after the lane printed f|NULL. count(*) stayed 19. Document 7 stayed share-e2e-legacy and document 12 stayed share-e2e-figures.",
    "psql is_public || '|' || share_token prints true or false; the gate's t or f form is is_public, coalesce(share_token,'NULL')."
  ],
  "scope_impact": [
    {
      "target": "RED-1 expected text",
      "found": "bun test 1.4.2 exits 1 with 'The following filters did not match any test files' when the lane file is absent; it does not print 'Cannot find module'",
      "change": "Treat that non-zero exit, captured in .tmp/AUTH12-001/cycle-1/red/lane-absent.log, as the missing-lane RED."
    },
    {
      "target": "any assertion of error.json.data or a {\"json\":{id}} success body",
      "found": "the wire is error.data and result.data; {\"json\":{id}} is not the input zod accepts",
      "change": "Assert error.data.code and result.data. Send {id} on every call that must return 200."
    },
    {
      "target": "a replay that sends the full better-auth cookie jar after sign-out",
      "found": "session_data still authorizes a write for up to 300s after the D1 row is gone",
      "change": "Replay only the session_token pair to prove the row was deleted. Do not treat a 401 on a cleared jar with no cookie as revocation."
    },
    {
      "target": "gate step 21 or any lane that expects document 19 at share-e2e-revoked or f|NULL before its own reset",
      "found": "this lane shares then unshares 00000000-0000-4000-8000-b00000000013, so the committed token is dead and the row exits f|NULL",
      "change": "Leave the restore to holo.ts seed:e2e --reset. Do not expect share-e2e-revoked until that reset."
    },
    {
      "target": "a second local wrangler while the held worker is up",
      "found": "the harness verify origin-boundary worker, or any other wrangler on the same dev registry, answers Network connection lost and the hold then kills 8788, 14112, and 14113",
      "change": "Do not start another pnpm e2e:web hold or another holocron-web wrangler against this stack. A connection-refused failure is a dead worker, not a product RED."
    }
  ],
  "feedback": [
    "The plan's error.json.data path and {\"json\":{id}} success body do not match the landed fetch adapter. BFF12-002 already proved result.data with no json wrapper.",
    "The plan's SAME jar replay and the declared 300s session_data gap contradict each other. Replaying the full jar tests the gap the task says not to close; replaying session_token tests that sign-out deleted the row.",
    "The plan's Cannot find module RED does not match bun 1.4.2. The missing-file result is a filter miss.",
    "Gate step 7's f|NULL start was not what this boot had. Document 19 was t|share-e2e-revoked, and an idempotent share returns that token.",
    "The harness boot is not a stable hold for a multi-process lane. Its own second wrangler and a false holding match in the verify log both kill the worker under the test."
  ]
}
```
