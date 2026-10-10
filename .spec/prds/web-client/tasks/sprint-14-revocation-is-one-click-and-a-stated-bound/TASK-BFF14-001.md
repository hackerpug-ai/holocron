# BFF14-001 — The stated revocation bound is the TTL the Worker's public headers are built from, not a second literal

> Sprint: [`sprint-14-revocation-is-one-click-and-a-stated-bound`](./SPRINT.md) · Sequence: 14 · Wave: A
> AGENT: planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P0
> Status: Backlog
> PROPOSED-BY: trpc-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer

Proposed By: trpc-planner

## BACKGROUND

**Problem.** The bound the app states (documents.share/unshare `revocationSlaSeconds: 60`) is a literal, `const REVOCATION_SLA_SECONDS = 60` (documents.ts:79). It is tied only by a comment to the header strings proxy.ts sets (157-158), which have twins in the asset route (26-27), the OG route's un-versioned pair (62-63), next.config.ts (32-33) and the Document screen's `revocationBoundSeconds={60}` (DocumentShareBar.tsx:34).

**Why it matters.** UC-SHARE-03 AC-2 and T-SHARE-011: the number stated at the moment of unsharing must match the max-age actually set on the withdrawn response. The locked flow's negative control names `the bound is a static string unrelated to the deployed configuration`. Change one literal and the product would state a bound it does not keep.

**Current.** At HEAD d12eeddb9 the six copies agree only by hand. The only guard is sprint 12's bff-012-share-mutations.test.mjs:599-607, which regex-reads proxy.ts source text. The assets and OG routes are not guarded at all.

**Desired.** One module, lib/public-cache-policy.ts, holds the number and builds both header strings. Every emitter and the router read it, next.config.ts's copy is pinned equal, the device's agent-facing description is checked to name the same number, and a lane proves on the running Worker that the stated number equals the served max-age.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: create packages/web/lib/public-cache-policy.ts exporting PUBLIC_CACHE_TTL_SECONDS = 60 and the two header strings built from it by template literal (byte-identical to `public, max-age=60, s-maxage=60` / `max-age=60`), with no `server-only` import.
- MUST: make proxy.ts, the asset route, the OG route's un-versioned pair, documents.ts (`const REVOCATION_SLA_SECONDS = PUBLIC_CACHE_TTL_SECONDS`, both output schemas keeping `z.literal(REVOCATION_SLA_SECONDS)`) and DocumentShareBar.tsx read that one module.
- NEVER: edit next.config.ts, the OG route's IMMUTABLE_* 86400 pair, ShareControl.tsx, worker/**, useShareMutation.ts or packages/platform/**; never turn the TTL into an env var or config; never import proxy.ts into the router.
- NEVER: write a share column with SQL, touch any document but 200, or run the lane against a database other than holocron_test_s14_gate (it refuses holocron_nonprod and everything else).
- STRICTLY: the lane observes the live Worker with plain fetch (no mocks, no interception), reads psql SELECT-only, runs serially with every other document-200 lane, and ends document 200 at `f|NULL`; edits to bff-012-share-mutations.test.mjs stay inside lines 599-607.

## SPECIFICATION

**Objective:** Make the revocation bound the BFF states (revocationSlaSeconds) the same single number the Worker's public cache headers are built from, and prove on the running Worker that the stated number equals the served max-age.

**Success state:** `bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs` prints ` 5 pass` / ` 0 fail` on the held R5 world: documents.unshare's `60` equals `max-age=60, s-maxage=60` and the CDN `max-age=60` parsed from the live withdrawn 404 (MISS) and the live 200; a re-share mints a new token and the old link stays 404; a repeat unshare restates 60 and an absent uuid gets NOT_FOUND with no bound; every emitter and the router import lib/public-cache-policy.ts (next.config.ts equal byte for byte); tools/list's unshare_document names `60s`; document 200 ends `f|NULL`.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **r5_gate_world_held** (cli): The R5 search world held by the gate's boot steps 1-7: private Postgres 18 cluster 127.0.0.1:55414, database holocron_test_s14_gate, E2E_SEED_MODE=search, HOLO_DANGEROUS_ALLOW_PROD_DB=1, local inference fleet up, the built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112
  - `E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` (with step 1's exports) prints `e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6)` then `e2e-web: holding`
  - `psql -Atc "select count(*), count(*) filter (where is_public), count(*) filter (where not is_public) from documents"` prints exactly `200|26|174`
  - `psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"` prints exactly `f|NULL`
  - `psql -Atc "select count(*) filter (where share_token like 'mcp-%' and share_token not like 'mcp-00000000-0000-4000-8000-%') from documents"` prints exactly `0`
- **operator_session_sign_in_endpoint** (public_api): An operator session minted by BetterAuth's real email sign-in endpoint on the held Worker (the sprint-12 BFF lane's fetch sign-in), never an injected cookie
  - `POST http://127.0.0.1:8788/api/auth/sign-in/email` with `Origin: http://127.0.0.1:8788` and body `{"email":"operator@holocron.local","password":"holocron-e2e-operator"}` answers `200`
  - its `set-cookie` carries `better-auth.session_token`
  - a cookie-less `POST /api/trpc/documents.unshare` answers `401` (AUTH12-001), so every write in this lane rides that session
- **doc200_fresh_token_via_wire** (public_api): Document 200 given a never-fetched minted token through the real /api/trpc wire: documents.unshare (self-heal) then documents.share
  - `POST /api/trpc/documents.share` with `{"id":"00000000-0000-4000-8000-b000000000c8"}` answers `200` with `result.data.shareToken` matching `^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`
  - `psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"` then prints `t|mcp-` followed by that uuid
  - no request for `/d/<that token>` has been made yet, so no cache layer holds it
- **absent_document_uuid** (cli): A syntactically valid uuid that no document carries, used to prove an unshare that revokes nothing states no bound
  - `psql -Atc "select count(*) from documents where id='00000000-0000-4000-8000-ffffffffffff'"` prints `0`
  - `psql -Atc "select count(*) filter (where is_public), count(*) filter (where not is_public) from documents"` prints `26|174`
- **origin_mcp_endpoint** (public_api): The real device origin's MCP endpoint on 127.0.0.1:14112, reachable with the e2e web bearer key
  - `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:14112/health` prints `200`
  - `POST http://127.0.0.1:14112/mcp` with `Authorization: Bearer e2e-web-bff-key` answers JSON-RPC (sprint 13 gate step 7's wire)

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — the bound documents.unshare states equals the max-age the Worker serves on that token's withdrawn 404, and documents.share's equals the live 200's

**GIVEN** the held R5 world (`200|26|174`, document 200 at `f|NULL`), an operator session from the real sign-in endpoint, and PUBLIC_CACHE_TTL_SECONDS imported by the lane from packages/web/lib/public-cache-policy.ts  
**WHEN** the lane self-heals document 200 with documents.unshare, shares it (token T1, never fetched), unshares it and GETs `/d/T1` anonymously; then shares again (T2), GETs `/d/T2` and unshares  
**THEN** the unshare answer's keys are exactly `documentId,isPublic,revocationSlaSeconds` with `revocationSlaSeconds` `60`; `/d/T1` answers `404` with `x-holocron-cache: MISS`, `cache-control: public, max-age=60, s-maxage=60` and `cloudflare-cdn-cache-control: max-age=60`, and its parsed max-age, s-maxage and CDN max-age all equal that answer's number and PUBLIC_CACHE_TTL_SECONDS; documents.share's revocationSlaSeconds equals the same three directives on `/d/T2`'s `200`; psql ends `f|NULL`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs` |
| Test function | `BFF14-001 AC-1` |
| Tier | `integration` |
| Verification service | the held built Worker on 127.0.0.1:8788 (real /api/trpc mutations and real anonymous /d/<token> responses read with Node fetch), real BetterAuth sign-in over the Worker's local D1, the real device origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate |
| Surface policy | `None` |
| Verify | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t "BFF14-001 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the held built Worker on 127.0.0.1:8788 (real /api/trpc mutations and real anonymous /d/<token> responses read with Node fetch), real BetterAuth sign-in over the Worker's local D1, the real device origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate
- **negative control** — would fail if:
  - documents.ts keeps a hardcoded `60` while the headers are built from a different value (the TTL changed to 30 in the header module only): the answer states 60 while the live withdrawn 404 serves max-age=30, and the equality fails
  - the Worker omits `cloudflare-cdn-cache-control` (the zone-default-TTL trap, so revocation would inherit the zone TTL): the CDN max-age is absent and the lane fails
  - the unshare is a no-op or stubbed: `/d/T1` answers `200` with the document instead of `404` and psql still reads `t`
  - the 404 is read from a cached copy: `x-holocron-cache` reads `HIT` on the first fetch, so the served policy was never observed
- **evidence**: api_response (capture required: True)
- **case 1** — start `doc200_fresh_token_via_wire` · actor: operator (the lane, signed in through the real sign-in endpoint)
  - step: POST `${E2E_BASE_URL}/api/auth/sign-in/email` with header `Origin: ${E2E_BASE_URL}` and the seeded operator credentials (`operator@holocron.local` / `holocron-e2e-operator`); keep the session cookie from `set-cookie`
  - step: self-heal: POST `/api/trpc/documents.unshare` with body `{"id":"00000000-0000-4000-8000-b000000000c8"}` (idempotent), so a run that died holding `t|<token>` is withdrawn through the product first
  - step: POST `/api/trpc/documents.share`; record T1 = `result.data.shareToken` and the answer's `revocationSlaSeconds`
  - step: POST `/api/trpc/documents.unshare`; record the answer's key set and S = `result.data.revocationSlaSeconds`
  - step: GET `${E2E_BASE_URL}/d/${T1}` with no cookie and `redirect: 'manual'`; record status, `x-holocron-cache`, `cache-control`, `cloudflare-cdn-cache-control`, and parse `max-age` and `s-maxage` into integers
  - step: POST `/api/trpc/documents.share` (T2, S2), GET `/d/${T2}` the same way, POST `/api/trpc/documents.unshare`, then read `psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"`
  - must_observe: the unshare answer's keys are exactly `documentId,isPublic,revocationSlaSeconds` with `revocationSlaSeconds` `60` and `isPublic` `false`
  - must_observe: `/d/T1` answers status `404` with `x-holocron-cache: MISS`
  - must_observe: `cache-control` on `/d/T1` is exactly `public, max-age=60, s-maxage=60` and `cloudflare-cdn-cache-control` is exactly `max-age=60`
  - must_observe: parsed max-age `60` == parsed s-maxage `60` == parsed CDN max-age `60` == S == PUBLIC_CACHE_TTL_SECONDS
  - must_observe: `/d/T2` answers `200` and its three parsed directives each equal S2 `60`
  - must_observe: psql prints `f|NULL` after the final unshare
  - must_not_observe: no `cloudflare-cdn-cache-control` header on either response (missing, empty)
  - must_not_observe: `/d/T1` answering `200` after the unshare
  - must_not_observe: `x-holocron-cache: HIT` on the first fetch of `/d/T1`
  - must_not_observe: a revocationSlaSeconds that differs from any parsed max-age
  - must_not_observe: a revocationSlaSeconds of `0` or none at all

</details>

### AC-2 — revocation is permanent: a re-share mints a new token and the withdrawn one keeps answering the withdrawn page

**GIVEN** document 200 at `f|NULL` and an operator session from the real sign-in endpoint  
**WHEN** the lane shares document 200 (T1), unshares it, shares it again (T2), GETs `/d/T1` anonymously, reads psql, and unshares  
**THEN** T1 and T2 both match `^mcp-<uuid>$` and differ; `/d/T1` answers `404` with the heading `This document is no longer shared.` while psql reads `t|T2`; psql never shows T1 again; the final unshare leaves `f|NULL` and zero minted tokens

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs` |
| Test function | `BFF14-001 AC-2` |
| Tier | `integration` |
| Verification service | the held built Worker on 127.0.0.1:8788 (real /api/trpc mutations and real anonymous /d/<token> responses read with Node fetch), real BetterAuth sign-in over the Worker's local D1, the real device origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate |
| Surface policy | `None` |
| Verify | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t "BFF14-001 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the held built Worker on 127.0.0.1:8788 (real /api/trpc mutations and real anonymous /d/<token> responses read with Node fetch), real BetterAuth sign-in over the Worker's local D1, the real device origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate
- **negative control** — would fail if:
  - the re-share reuses the withdrawn token (a token-preserving share): T2 == T1 and `/d/T1` answers `200` again
  - unshare leaves share_token in place (not nulled): psql shows `f|T1` and the next share re-arms T1
  - share is stubbed to a static token: T1 and T2 are the same string
- **evidence**: api_response (capture required: True)
- **case 1** — start `doc200_fresh_token_via_wire` · actor: operator (the lane, signed in through the real sign-in endpoint)
  - step: POST `${E2E_BASE_URL}/api/auth/sign-in/email` with header `Origin: ${E2E_BASE_URL}` and the seeded operator credentials (`operator@holocron.local` / `holocron-e2e-operator`); keep the session cookie from `set-cookie`
  - step: self-heal: POST `/api/trpc/documents.unshare` with body `{"id":"00000000-0000-4000-8000-b000000000c8"}` (idempotent), so a run that died holding `t|<token>` is withdrawn through the product first
  - step: POST `/api/trpc/documents.share` (T1), POST `/api/trpc/documents.unshare`, POST `/api/trpc/documents.share` (T2)
  - step: GET `${E2E_BASE_URL}/d/${T1}` with no cookie; parse the first `<h1>` text
  - step: read `psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"`, then POST `/api/trpc/documents.unshare` and read it again, plus `psql -Atc "select count(*) filter (where share_token like 'mcp-%' and share_token not like 'mcp-00000000-0000-4000-8000-%') from documents"`
  - must_observe: T1 and T2 both match `^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`
  - must_observe: T2 != T1
  - must_observe: `/d/T1` answers `404` with h1 `This document is no longer shared.` while psql reads `t|` followed by T2
  - must_observe: after the final unshare psql prints `f|NULL` and the minted-token count prints `0`
  - must_not_observe: T2 equal to T1
  - must_not_observe: `/d/T1` answering `200` after T2 exists
  - must_not_observe: psql reading `t|` followed by T1 after the first unshare
  - must_not_observe: an empty shareToken (none minted)

</details>

### AC-3 — the bound is stated only for a real document: a repeat unshare restates it, and an absent document gets NOT_FOUND with no bound

**GIVEN** document 200 at `f|NULL` (already private) and the absent uuid `00000000-0000-4000-8000-ffffffffffff`  
**WHEN** the lane POSTs documents.unshare for document 200 a second time, then POSTs documents.unshare for the absent uuid  
**THEN** the repeat answers `200` with keys exactly `documentId,isPublic,revocationSlaSeconds` and `revocationSlaSeconds` `60`, psql stays `f|NULL`; the absent uuid answers HTTP `404` with `error.data.code` `NOT_FOUND` and `error.message` `This document is not in your archive`, the raw body carries no `revocationSlaSeconds`, and psql stays `26|174`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs` |
| Test function | `BFF14-001 AC-3` |
| Tier | `integration` |
| Verification service | the held built Worker on 127.0.0.1:8788 (real /api/trpc mutations and real anonymous /d/<token> responses read with Node fetch), real BetterAuth sign-in over the Worker's local D1, the real device origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate |
| Surface policy | `None` |
| Verify | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t "BFF14-001 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the held built Worker on 127.0.0.1:8788 (real /api/trpc mutations and real anonymous /d/<token> responses read with Node fetch), real BetterAuth sign-in over the Worker's local D1, the real device origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate
- **negative control** — would fail if:
  - unshare of an already-private document throws or answers BAD_GATEWAY instead of the idempotent answer
  - a hardcoded success returns `{isPublic:false, revocationSlaSeconds:60}` for any id, so the absent uuid answers `200` with a bound for a revocation that never happened
  - the device NOT_FOUND is collapsed into BAD_GATEWAY or the device's raw diagnostic reaches the body
- **evidence**: api_response (capture required: True)
- **case 1** — start `doc200_fresh_token_via_wire` · actor: operator (the lane, signed in through the real sign-in endpoint)
  - step: POST `${E2E_BASE_URL}/api/auth/sign-in/email` with header `Origin: ${E2E_BASE_URL}` and the seeded operator credentials (`operator@holocron.local` / `holocron-e2e-operator`); keep the session cookie from `set-cookie`
  - step: self-heal: POST `/api/trpc/documents.unshare` with body `{"id":"00000000-0000-4000-8000-b000000000c8"}` (idempotent), so a run that died holding `t|<token>` is withdrawn through the product first
  - step: POST `/api/trpc/documents.unshare` with `{"id":"00000000-0000-4000-8000-b000000000c8"}` again; record status and body
  - step: read `psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"` and `psql -Atc "select count(*) filter (where is_public), count(*) filter (where not is_public) from documents"`
  - must_observe: HTTP `200` with keys exactly `documentId,isPublic,revocationSlaSeconds` and `revocationSlaSeconds` `60`
  - must_observe: psql prints `f|NULL` then `26|174`
  - must_not_observe: an error body or `BAD_GATEWAY` for the repeat
  - must_not_observe: a `shareToken` key in the answer
  - must_not_observe: `0` seconds or no revocationSlaSeconds
- **case 2** — start `absent_document_uuid` · actor: operator (the lane, signed in through the real sign-in endpoint)
  - step: POST `${E2E_BASE_URL}/api/auth/sign-in/email` with header `Origin: ${E2E_BASE_URL}` and the seeded operator credentials (`operator@holocron.local` / `holocron-e2e-operator`); keep the session cookie from `set-cookie`
  - step: POST `/api/trpc/documents.unshare` with `{"id":"00000000-0000-4000-8000-ffffffffffff"}`; record status and the raw body
  - step: read `psql -Atc "select count(*) filter (where is_public), count(*) filter (where not is_public) from documents"`
  - must_observe: HTTP `404` with `error.data.code` `NOT_FOUND` and `error.message` `This document is not in your archive`
  - must_observe: psql prints `26|174` before and after
  - must_not_observe: `revocationSlaSeconds` anywhere in the raw body
  - must_not_observe: HTTP `200` (no error for an id that does not exist)
  - must_not_observe: `BAD_GATEWAY` or `INTERNAL_SERVER_ERROR`

</details>

### AC-4 — one number: every emitter of the public pair and the router read one module, and the live asset and card routes serve it

**GIVEN** BFF14-001 landed and a token T minted and withdrawn for document 200 in this test  
**WHEN** the lane reads documents.ts, proxy.ts, the asset route, the OG route and DocumentShareBar.tsx with comments stripped, parses next.config.ts's /d/:token header values, and GETs `/d/T/assets/00000000-0000-4000-8000-000000000000` and `/d/T/opengraph-image` anonymously  
**THEN** documents.ts imports PUBLIC_CACHE_TTL_SECONDS from `public-cache-policy` and holds no `= 60`; proxy.ts, the asset route and the OG route import PUBLIC_CACHE_CONTROL and PUBLIC_CDN_CACHE_CONTROL from it and hold no `max-age=60` string; DocumentShareBar.tsx passes `revocationBoundSeconds={PUBLIC_CACHE_TTL_SECONDS}`; next.config.ts's two values equal the module's strings byte for byte; live, the asset route answers `404` and the card route `200`, each with exactly `public, max-age=60, s-maxage=60` and `max-age=60`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs` |
| Test function | `BFF14-001 AC-4` |
| Tier | `integration` |
| Verification service | the held built Worker on 127.0.0.1:8788 (real /api/trpc mutations and real anonymous /d/<token> responses read with Node fetch), real BetterAuth sign-in over the Worker's local D1, the real device origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate |
| Surface policy | `None` |
| Verify | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t "BFF14-001 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the held built Worker on 127.0.0.1:8788 (real /api/trpc mutations and real anonymous /d/<token> responses read with Node fetch), real BetterAuth sign-in over the Worker's local D1, the real device origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate
- **negative control** — would fail if:
  - an emitter keeps its own hardcoded literal (a second source), so a TTL change in the module would leave that route at 60: the source check finds `max-age=60`
  - documents.ts keeps `const REVOCATION_SLA_SECONDS = 60` (today's code, documents.ts:79)
  - DocumentShareBar keeps the static `{60}`
  - an import that breaks a route at runtime: the card route answers `500` or the asset route a no-store `502`
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `doc200_fresh_token_via_wire` · actor: operator (the lane, signed in through the real sign-in endpoint)
  - step: POST `${E2E_BASE_URL}/api/auth/sign-in/email` with header `Origin: ${E2E_BASE_URL}` and the seeded operator credentials (`operator@holocron.local` / `holocron-e2e-operator`); keep the session cookie from `set-cookie`
  - step: self-heal: POST `/api/trpc/documents.unshare` with body `{"id":"00000000-0000-4000-8000-b000000000c8"}` (idempotent), so a run that died holding `t|<token>` is withdrawn through the product first
  - step: POST `/api/trpc/documents.share` (T) then `/api/trpc/documents.unshare`
  - step: read the five files, strip `/* */` and `//` comments, and search: `PUBLIC_CACHE_TTL_SECONDS` import and `= 60` in documents.ts; `PUBLIC_CACHE_CONTROL` / `PUBLIC_CDN_CACHE_CONTROL` imports and `max-age=60` in proxy.ts, `app/(public)/d/[token]/assets/[id]/route.ts` and `app/(public)/d/[token]/opengraph-image/route.ts`; `revocationBoundSeconds={...}` in DocumentShareBar.tsx
  - step: parse next.config.ts for `key: "Cache-Control", value: "..."` and `key: "Cloudflare-CDN-Cache-Control", value: "..."` under `source: "/d/:token"`
  - step: GET `/d/${T}/assets/00000000-0000-4000-8000-000000000000` and `/d/${T}/opengraph-image` with no cookie; record status and both cache headers
  - must_observe: documents.ts imports `PUBLIC_CACHE_TTL_SECONDS` from `public-cache-policy` and has `0` matches of `= 60` outside comments
  - must_observe: proxy.ts, assets/[id]/route.ts and opengraph-image/route.ts each import `PUBLIC_CACHE_CONTROL` and `PUBLIC_CDN_CACHE_CONTROL` from `public-cache-policy`
  - must_observe: DocumentShareBar.tsx contains `revocationBoundSeconds={PUBLIC_CACHE_TTL_SECONDS}`
  - must_observe: next.config.ts's `Cache-Control` value == PUBLIC_CACHE_CONTROL (`public, max-age=60, s-maxage=60`) and its `Cloudflare-CDN-Cache-Control` value == PUBLIC_CDN_CACHE_CONTROL (`max-age=60`)
  - must_observe: `/d/T/assets/00000000-0000-4000-8000-000000000000` answers `404` with exactly `public, max-age=60, s-maxage=60` and `max-age=60`
  - must_observe: `/d/T/opengraph-image` answers `200` with exactly `public, max-age=60, s-maxage=60` and `max-age=60`
  - must_not_observe: `const REVOCATION_SLA_SECONDS = 60` in documents.ts
  - must_not_observe: a `max-age=60` string literal in any of the three emitters
  - must_not_observe: `revocationBoundSeconds={60}` in DocumentShareBar.tsx
  - must_not_observe: a `500` or `502` from either live route
  - must_not_observe: an empty or missing cache header on either live route

</details>

### AC-5 — the agent-facing description names the same bound the Worker serves

**GIVEN** the real origin on 127.0.0.1:14112 answering MCP over POST /mcp  
**WHEN** the lane POSTs a JSON-RPC `tools/list` with `Authorization: Bearer e2e-web-bff-key` and `Accept: application/json, text/event-stream`, and parses the result (an SSE `data:` line or bare JSON)  
**THEN** the tools list includes `unshare_document` and `share_document`, `unshare_document`'s description contains `${PUBLIC_CACHE_TTL_SECONDS}s` (`60s`), and the description is recorded verbatim in the evidence file

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs` |
| Test function | `BFF14-001 AC-5` |
| Tier | `integration` |
| Verification service | the real device origin on 127.0.0.1:14112 answering MCP tools/list over POST /mcp with the e2e web bearer key |
| Surface policy | `None` |
| Verify | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t "BFF14-001 AC-5"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real device origin on 127.0.0.1:14112 answering MCP tools/list over POST /mcp with the e2e web bearer key
- **negative control** — would fail if:
  - the TTL module changes (to 30, say) while the device description still says `~60s`: the check fails naming the drift
  - the origin is unreachable or answers an empty tools list: no `unshare_document` entry
  - a stub answers a static list without descriptions
- **evidence**: api_response (capture required: True)
- **case 1** — start `origin_mcp_endpoint` · actor: operator (the lane, bearer-key MCP client)
  - step: POST `${E2E_ORIGIN_URL}/mcp` with body `{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}`
  - step: take the JSON from the first `data: ` line (or the bare body), then find the tools named `unshare_document` and `share_document`
  - must_observe: `result.tools` includes `unshare_document` and `share_document`
  - must_observe: `unshare_document`'s description contains `60s`
  - must_observe: the description string is written to `BFF14-001.json` as `unshare_document_description`
  - must_not_observe: no `unshare_document` in the tools list
  - must_not_observe: an empty tools array
  - must_not_observe: a description without `60s`

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The parsed max-age of `cache-control` on a freshly withdrawn /d/<token> 404 equals the documents.unshare answer's revocationSlaSeconds. | AC-1 | happy_path | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t "BFF14-001 AC-1"` |
| TC-2 | The parsed max-age of `cloudflare-cdn-cache-control` on a live /d/<token> 200 equals the documents.share answer's revocationSlaSeconds. | AC-1 | happy_path | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t "BFF14-001 AC-1"` |
| TC-3 | The first minted token answers 404 when a second minted token exists for document 200. | AC-2 | edge_case | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t "BFF14-001 AC-2"` |
| TC-4 | documents.unshare answers revocationSlaSeconds 60 when document 200 is already private. | AC-3 | edge_case | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t "BFF14-001 AC-3"` |
| TC-5 | documents.unshare answers error code NOT_FOUND when the uuid is absent from the archive. | AC-3 | error | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t "BFF14-001 AC-3"` |
| TC-6 | packages/web/server/trpc/routers/documents.ts contains zero `= 60` assignments when comments are stripped. | AC-4 | edge_case | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t "BFF14-001 AC-4"` |
| TC-7 | The unshare_document description returned by tools/list contains `60s` when PUBLIC_CACHE_TTL_SECONDS is 60. | AC-5 | edge_case | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t "BFF14-001 AC-5"` |

## READING LIST (canonical pattern first)

- packages/web/server/trpc/routers/documents.ts :73-81, 127-155 — the REVOCATION_SLA_SECONDS literal and the two output schemas that keep z.literal of it
- packages/web/proxy.ts :150-160, 375-395 — PUBLIC_CACHE_CONTROL / PUBLIC_CDN_CACHE_CONTROL literals and the 200/404 fill branch that stamps them
- packages/web/app/(public)/d/[token]/assets/[id]/route.ts :17-43 — the route-owned 60 s pair (its own literals) and the cacheable 404
- packages/web/app/(public)/d/[token]/opengraph-image/route.ts :30-66, 355-395 — the un-versioned 60 s pair (moves) beside the IMMUTABLE 86400 pair (stays); the withdrawn-neutral 200 card
- packages/web/next.config.ts :26-35 — the /d/:token pair the lane pins equal instead of editing
- packages/web/components/library/DocumentShareBar.tsx :26-38 — the hardcoded revocationBoundSeconds={60}
- packages/web/lib/device-status-copy.ts — canonical pattern: the one-definition-site module every surface imports
- packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs :143-191, 518-560, 569-608 — fetch sign-in, trpcPost/readTrpc, the fail-closed beforeAll, and the AC-1 tail this task supersedes
- packages/platform/src/tools/registry.ts :201-206 — unshare_document's `~60s` description AC-5 reads over tools/list
- .tmp/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/e2e-evidence/FLOW-READ05-EDGE-CACHE.json — real-zone HITs carry `age` (2, 14, 24): why 60 is the end-to-end bound, not 120
- .tmp/kb-sprint-tasks-plan/sprint-14-revocation-is-one-click-and-a-stated-bound/SPRINT.candidate.md — gate steps 10 and 11 (this lane's run and the human wire check)

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/lib/public-cache-policy.ts (NEW)
- packages/web/proxy.ts (MODIFY)
- packages/web/app/(public)/d/[token]/assets/[id]/route.ts (MODIFY)
- packages/web/app/(public)/d/[token]/opengraph-image/route.ts (MODIFY)
- packages/web/server/trpc/routers/documents.ts (MODIFY)
- packages/web/components/library/DocumentShareBar.tsx (MODIFY)
- packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs (MODIFY)
- packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs (NEW)

**Write scope** (what each allowed write may change)

- packages/web/lib/public-cache-policy.ts: new module holding PUBLIC_CACHE_TTL_SECONDS and the two header strings built from it
- packages/web/proxy.ts: import the pair; delete only the two literals at lines 157-158
- packages/web/app/(public)/d/[token]/assets/[id]/route.ts: import the pair; delete only the two literals at lines 26-27
- packages/web/app/(public)/d/[token]/opengraph-image/route.ts: import the un-versioned pair; delete only the two literals at lines 62-63; the IMMUTABLE_* pair at 60-61 stays
- packages/web/server/trpc/routers/documents.ts: REVOCATION_SLA_SECONDS derives from PUBLIC_CACHE_TTL_SECONDS (and its comment is rewritten)
- packages/web/components/library/DocumentShareBar.tsx: line 34 passes PUBLIC_CACHE_TTL_SECONDS instead of {60}
- packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs: supersedes lines 599-607 only (see NOTES)
- packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs: this task's lane

**WRITE-PROHIBITED**

- packages/web/next.config.ts — pinned equal by AC-4, never edited (ruling F)
- packages/web/components/molecules/** — ShareControl.tsx's default stays; RevocationStatement.tsx is DESIGN14-001's
- packages/web/components/library/useShareMutation.ts — BFF14-002 is its only writer
- packages/web/worker/** — worker/document-response.test.ts literals stay as an independent oracle
- packages/web/scripts/verify-auth-deployed.mjs — EDGE14-001's independent literal oracle
- packages/platform/** — no device release this sprint
- packages/web/playwright.config.ts and packages/web/e2e/sprint-14/revocation-world.ts — E2E14-001's
- packages/web/e2e/sprint-04/**, packages/web/e2e/sprint-05/**, packages/web/e2e/sprint-13/**, packages/web/e2e/public-asset-route.spec.ts — earlier pins stay unmodified
- .spec/e2e-policy/**

**SUPERSEDES**

- packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04, CAP-EDGE-01
- **provide**: packages/web/lib/public-cache-policy.ts: PUBLIC_CACHE_TTL_SECONDS, plus PUBLIC_CACHE_CONTROL and PUBLIC_CDN_CACHE_CONTROL built from it (byte-identical to today); consumed by proxy.ts, the asset route, the OG route's un-versioned pair, documents.ts and DocumentShareBar.tsx
- **provide**: documents.share and documents.unshare revocationSlaSeconds === PUBLIC_CACHE_TTL_SECONDS (derived, not literal)
- **consume**: ruling D's held R5 world: holocron_test_s14_gate on 127.0.0.1:55414, worker 127.0.0.1:8788, origin 127.0.0.1:14112
- **consume**: unshare_document nulls share_token, and share_document mints a new mcp-<uuid> when none exists (executor.ts:1958, :1997), unchanged
- **consume**: unshare_document's registered description (packages/platform/src/tools/registry.ts:203), unchanged
- **boundary_contract**: revocationSlaSeconds == PUBLIC_CACHE_TTL_SECONDS == the max-age and s-maxage of cache-control == the max-age of cloudflare-cdn-cache-control on every cacheable /d/<token> response (200 and 404)
- **boundary_contract**: the header pair stays byte-identical to sprint 05's pinned strings `public, max-age=60, s-maxage=60` / `max-age=60`
- **boundary_contract**: no second numeric source of the bound in web code: next.config.ts's copy is pinned equal, and the OG route's 86400 versioned pair is the one declared exception
- **boundary_contract**: a documents.unshare that revokes nothing (absent document) states no bound

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/07-uc-share.md (UC-SHARE-03 AC-2, AC-3)
- .spec/prds/web-client/10-technical-requirements/04-api-design.md (documents.unshare)
- .spec/prds/web-client/10-technical-requirements/09-capability-chains.md (CAP-BFF-04, CAP-EDGE-01)
- .spec/prds/web-client/11-e2e-testing-criteria.md (T-SHARE-011, T-SHARE-015)
- .tmp/kb-sprint-tasks-plan/sprint-14-revocation-is-one-click-and-a-stated-bound/FUSION-R2.md (ruling F)

**Interaction notes**

- WHY 60 IS HONEST END TO END: the edge HIT carries `Age`, so a browser's freshness is 60 minus age and the edge and browser layers never stack to 120 s. Put that in the rewritten documents.ts comment.
- WIRE: non-batched `POST /api/trpc/<path>` with `content-type: application/json` and the bare input as the body answers `{"result":{"data":...}}`, or `{"error":{...}}` with the HTTP status (404 for NOT_FOUND). This is the sprint-12 lane's shape; the browser's httpBatchStreamLink is not used here.
- FRESH TOKEN FOR THE 404: probe `/d/T1` only after unsharing a token that was never fetched, so the 404 is a MISS (the served policy) and never a cached 200.
- SELF-HEAL: every test opens with a real documents.unshare of document 200 and the file's afterAll ends with one. That is the bun-lane equivalent of E2E14-001's ensureDoc200Private(page), which needs a Playwright page.
- COMMENT STRIPPING: AC-4 searches the sources with `/* */` and `//` comments removed, so proxy.ts's doc comment may keep describing the header pair.

**Pattern:**

```ts
// packages/web/lib/public-cache-policy.ts
/**
 * The public TTL of every /d/<token> response and its assets, in seconds.
 * It is also the revocation bound documents.unshare states: an unshared
 * link can be served from cache for at most this long.
 */
export const PUBLIC_CACHE_TTL_SECONDS = 60;
export const PUBLIC_CACHE_CONTROL = `public, max-age=${PUBLIC_CACHE_TTL_SECONDS}, s-maxage=${PUBLIC_CACHE_TTL_SECONDS}`;
export const PUBLIC_CDN_CACHE_CONTROL = `max-age=${PUBLIC_CACHE_TTL_SECONDS}`;

// packages/web/server/trpc/routers/documents.ts
import { PUBLIC_CACHE_TTL_SECONDS } from "../../../lib/public-cache-policy";
const REVOCATION_SLA_SECONDS = PUBLIC_CACHE_TTL_SECONDS;
```

**Pattern source:** `packages/web/lib/device-status-copy.ts (one definition site); packages/web/proxy.ts:157-158 and documents.ts:73-79 (the literals it replaces)`

**Anti-pattern:** A second numeric literal anywhere (a `60` in the router, a copied header string in a route); parsing header strings at runtime to recover the number; making the TTL an env var or config for a value that never changes; importing proxy.ts into the router; editing next.config.ts; adding `server-only` to the module (the Document screen's client island imports it).

## AGENT INSTRUCTIONS (TDD Flow)

Write the lane FIRST. Legs AC-1, AC-2, AC-3 and AC-5 pass on today's code (they pin behaviour this task must keep), and AC-4 is the RED: run it and capture the failure under `.tmp/BFF14-001/cycle-1/red/`. Then add the module, repoint the five files, supersede bff-012's AC-1 tail, and turn AC-4 GREEN with the whole file at ` 5 pass`. Never write production code before AC-4's RED is on disk. Build on private ports and a private cluster if a sibling lane holds 8788/14112/55414; E2E_BASE_URL, E2E_ORIGIN_URL and DATABASE_URL are parameters.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (the literal is still in place) | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t "BFF14-001 AC-4"` | fails on `const REVOCATION_SLA_SECONDS = 60;` (documents.ts:79) and on proxy.ts / the two routes holding their own literals; output captured under .tmp/BFF14-001/cycle-1/red/ |
| RED context (whole lane on today's code) | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs` | ` 4 pass` and ` 1 fail` (AC-4): the numbers agree today only because they were kept equal by hand |
| GREEN (lane, gate step 10) | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs` | exit 0 with ` 5 pass` and ` 0 fail`; .tmp/sprint-14-revocation-is-one-click-and-a-stated-bound/e2e-evidence/BFF14-001.json holds the observed header pairs, the stated numbers and the tools/list description |
| human wire check (gate step 11) | `B=http://127.0.0.1:8788; D=00000000-0000-4000-8000-b000000000c8; J=/tmp/s14-bff.jar; curl -sS -c $J -o /dev/null -w 'sign-in %{http_code}\n' -X POST $B/api/auth/sign-in/email -H 'Content-Type: application/json' -H "Origin: $B" -d '{"email":"operator@holocron.local","password":"holocron-e2e-operator"}'; call() { curl -sS -b $J -X POST $B/api/trpc/documents.$1 -H 'Content-Type: application/json' -d "{\"id\":\"$D\"}"; }; call unshare >/dev/null; T=$(call share \| jq -r .result.data.shareToken); echo "token $T"; call unshare \| jq -c .result.data; curl -sS -o /dev/null -D /tmp/s14-withdrawn-h.txt -w 'status %{http_code}\n' $B/d/$T; tr -d '\r' </tmp/s14-withdrawn-h.txt \| grep -i -E '^(cache-control\|cloudflare-cdn-cache-control):' \| tr 'A-Z' 'a-z'` | exactly six lines: `sign-in 200`; `token mcp-<uuid>`; `{"documentId":"00000000-0000-4000-8000-b000000000c8","isPublic":false,"revocationSlaSeconds":60}`; `status 404`; `cache-control: public, max-age=60, s-maxage=60`; `cloudflare-cdn-cache-control: max-age=60` |
| superseded lane (sprint 12's own private world) | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod bun test packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs` | exit 0 and `0 fail`, run with the stack held on sprint 12's private 19-document world (cluster 127.0.0.1:55412, database holocron_nonprod; never the shared :5432) |
| header-byte regression (run once before handoff, default 19-document world) | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium` | exit 0: the un-versioned and withdrawn card pairs are still byte-exact |
| header-byte regression (asset route) | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-asset-route.spec.ts --project=chromium` | exit 0 |
| header-byte regression (sprint 05 withdrawn edge cache; needs a fresh seed, it revokes a seeded token) | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium` | exit 0 |
| world restored | `"$PG18/psql" "$DATABASE_URL" -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"; "$PG18/psql" "$DATABASE_URL" -Atc "select count(*) filter (where is_public), count(*) filter (where not is_public), count(*) filter (where share_token like 'mcp-%' and share_token not like 'mcp-00000000-0000-4000-8000-%') from documents"` | exactly `f\|NULL` then `26\|174\|0` |
| lint (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error lib/public-cache-policy.ts proxy.ts 'app/(public)/d/[token]/assets/[id]/route.ts' 'app/(public)/d/[token]/opengraph-image/route.ts' server/trpc/routers/documents.ts components/library/DocumentShareBar.tsx e2e/sprint-12/bff-012-share-mutations.test.mjs e2e/sprint-14/bff14-001-revocation-bound.test.mjs` | exit 0 |
| typecheck (web) | `pnpm --filter @holocron/web typecheck` | exit 0 |
| boundaries (web) | `pnpm --filter @holocron/web fallow:boundaries` | exit 0 (lib/ is importable from proxy, routes, server/trpc and components) |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED (plus the .tmp evidence flagged in NOTES) |

## AGENT ASSIGNMENT

- planner `trpc-planner` / implementer `trpc-implementer` / reviewer `trpc-reviewer`
- Rationale: The number is CAP-BFF-04's boundary fact (documents.share/unshare revocationSlaSeconds). The trpc lens owns that procedure contract and proved, in fusion round 1 (ruling F), that today it is a hand-kept twin of four header literals.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/BFF14-001/cycle-N/`
- `.tmp/sprint-14-revocation-is-one-click-and-a-stated-bound/e2e-evidence/BFF14-001.json` from the GREEN run
- every verification gate above run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against the real Worker, origin and Postgres, with its negative control demonstrably failing the stated way (AC-4 RED on today's code)
- Every `verify` selects this task's own test file
- The header strings are byte-identical to today's (earlier sprints' pins still pass)
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED; bff-012 changed only inside lines 599-607
- No contradiction with rulings D, F or G in FUSION-R2.md

## DEPENDENCIES

- Depends on: none
- Blocks: E2E14-002, E2E14-004, EDGE14-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/nextjs-testing-rules/README.md

## NOTES

WRITE SCOPE (moved out of write_allowed, which now carries bare `(NEW)` / `(MODIFY)` entries only): packages/web/lib/public-cache-policy.ts: new module holding PUBLIC_CACHE_TTL_SECONDS and the two header strings built from it; packages/web/proxy.ts: import the pair; delete only the two literals at lines 157-158; packages/web/app/(public)/d/[token]/assets/[id]/route.ts: import the pair; delete only the two literals at lines 26-27; packages/web/app/(public)/d/[token]/opengraph-image/route.ts: import the un-versioned pair; delete only the two literals at lines 62-63; the IMMUTABLE_* pair at 60-61 stays; packages/web/server/trpc/routers/documents.ts: REVOCATION_SLA_SECONDS derives from PUBLIC_CACHE_TTL_SECONDS (and its comment is rewritten); packages/web/components/library/DocumentShareBar.tsx: line 34 passes PUBLIC_CACHE_TTL_SECONDS instead of {60}; packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs: supersedes lines 599-607 only (see NOTES); packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs: this task's lane. || SUPERSEDES packages/web/e2e/sprint-12/bff-012-share-mutations.test.mjs. BFF12-002 AC-1's tail (lines 599-607) regex-reads `const PUBLIC_CACHE_CONTROL = "..."` out of proxy.ts, and that literal moves to lib/public-cache-policy.ts. The replacement, inside the same lines, imports PUBLIC_CACHE_TTL_SECONDS / PUBLIC_CACHE_CONTROL / PUBLIC_CDN_CACHE_CONTROL from `../../lib/public-cache-policy.ts` (bun resolves the .ts import). It asserts the two strings are exactly `public, max-age=60, s-maxage=60` / `max-age=60` and that data.revocationSlaSeconds equals PUBLIC_CACHE_TTL_SECONDS. It keeps `proxyPath` in use by asserting proxy.ts imports from `public-cache-policy`, so no unused binding appears outside those lines. Every other assertion in that file is untouched. That lane runs on sprint 12's own private world (127.0.0.1:55412/holocron_nonprod, 19 documents), never on this gate's R5 world. || SELF-HEALING WITHOUT A PAGE: this is a bun lane, so it cannot call E2E14-001's ensureDoc200Private(page). It performs the same heal over the same wire: every test opens with a real documents.unshare of document 200 (idempotent), and afterAll ends with one, then asserts psql `f|NULL`. || Each test mints its own tokens, so `-t "BFF14-001 AC-N"` runs any one alone. The whole file is gate step 10's ` 5 pass`. || The ERROR path is AC-3's second case (an absent uuid gets NOT_FOUND `This document is not in your archive` and no revocationSlaSeconds). It lives inside AC-3's test so step 10's count stays at 5. || AC-4 is behavioural as well as structural. Besides the comment-stripped source checks, it GETs the asset route and the OG route for a withdrawn token live, so a broken import shows as a 500/502 and a stray literal as a wrong header. That also covers the byte-identity the earlier sprints' specs pin; those specs remain listed as one-time regression gates. || Step 10's prose says the lane `refuses a DATABASE_URL naming holocron_nonprod`. The lane is stricter: it refuses anything but holocron_test_s14_gate on the given port, which includes that case. || tdd_mode is red_first although task_type is INFRA: the task has TC criteria and real behaviour, and AC-4 is RED today. || WRITE-ALLOWED FLAG: the evidence file `.tmp/sprint-14-revocation-is-one-click-and-a-stated-bound/e2e-evidence/BFF14-001.json` and the RED/GREEN logs under `.tmp/BFF14-001/**` are not listed in CONSOLIDATED.json's write_allowed. They are kept exact here and flagged for the orchestrator to add (BFF13-002 precedent). || Out of scope by ruling F: next.config.ts (pinned equal), the OG route's IMMUTABLE 86400 pair (a deliberate 24 h exception; a preview card is not the link), ShareControl.tsx's `= 60` default (no production call site reaches it after this change), and the device's `~60s` wording (mcp-planner defers the PATCH to the next device release; AC-5 ties the number).

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "BFF14-001", "tdd_mode": "red_first", "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true}, "fixtures": {"r5_gate_world_held": {"description": "The R5 search world held by the gate's boot steps 1-7: private Postgres 18 cluster 127.0.0.1:55414, database holocron_test_s14_gate, E2E_SEED_MODE=search, HOLO_DANGEROUS_ALLOW_PROD_DB=1, local inference fleet up, the built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112", "seed_method": "cli", "records": ["`E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` (with step 1's exports) prints `e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6)` then `e2e-web: holding`", "`psql -Atc \"select count(*), count(*) filter (where is_public), count(*) filter (where not is_public) from documents\"` prints exactly `200|26|174`", "`psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\"` prints exactly `f|NULL`", "`psql -Atc \"select count(*) filter (where share_token like 'mcp-%' and share_token not like 'mcp-00000000-0000-4000-8000-%') from documents\"` prints exactly `0`"]}, "operator_session_sign_in_endpoint": {"description": "An operator session minted by BetterAuth's real email sign-in endpoint on the held Worker (the sprint-12 BFF lane's fetch sign-in), never an injected cookie", "seed_method": "public_api", "records": ["`POST http://127.0.0.1:8788/api/auth/sign-in/email` with `Origin: http://127.0.0.1:8788` and body `{\"email\":\"operator@holocron.local\",\"password\":\"holocron-e2e-operator\"}` answers `200`", "its `set-cookie` carries `better-auth.session_token`", "a cookie-less `POST /api/trpc/documents.unshare` answers `401` (AUTH12-001), so every write in this lane rides that session"]}, "doc200_fresh_token_via_wire": {"description": "Document 200 given a never-fetched minted token through the real /api/trpc wire: documents.unshare (self-heal) then documents.share", "seed_method": "public_api", "records": ["`POST /api/trpc/documents.share` with `{\"id\":\"00000000-0000-4000-8000-b000000000c8\"}` answers `200` with `result.data.shareToken` matching `^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`", "`psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\"` then prints `t|mcp-` followed by that uuid", "no request for `/d/<that token>` has been made yet, so no cache layer holds it"]}, "absent_document_uuid": {"description": "A syntactically valid uuid that no document carries, used to prove an unshare that revokes nothing states no bound", "seed_method": "cli", "records": ["`psql -Atc \"select count(*) from documents where id='00000000-0000-4000-8000-ffffffffffff'\"` prints `0`", "`psql -Atc \"select count(*) filter (where is_public), count(*) filter (where not is_public) from documents\"` prints `26|174`"]}, "origin_mcp_endpoint": {"description": "The real device origin's MCP endpoint on 127.0.0.1:14112, reachable with the e2e web bearer key", "seed_method": "public_api", "records": ["`curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:14112/health` prints `200`", "`POST http://127.0.0.1:14112/mcp` with `Authorization: Bearer e2e-web-bff-key` answers JSON-RPC (sprint 13 gate step 7's wire)"]}}, "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN the held R5 world (`200|26|174`, document 200 at `f|NULL`), an operator session from the real sign-in endpoint, and PUBLIC_CACHE_TTL_SECONDS imported by the lane from packages/web/lib/public-cache-policy.ts WHEN the lane self-heals document 200 with documents.unshare, shares it (token T1, never fetched), unshares it and GETs `/d/T1` anonymously; then shares again (T2), GETs `/d/T2` and unshares THEN the unshare answer's keys are exactly `documentId,isPublic,revocationSlaSeconds` with `revocationSlaSeconds` `60`; `/d/T1` answers `404` with `x-holocron-cache: MISS`, `cache-control: public, max-age=60, s-maxage=60` and `cloudflare-cdn-cache-control: max-age=60`, and its parsed max-age, s-maxage and CDN max-age all equal that answer's number and PUBLIC_CACHE_TTL_SECONDS; documents.share's revocationSlaSeconds equals the same three directives on `/d/T2`'s `200`; psql ends `f|NULL`", "flow_ref": null, "test_file": "packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs", "test_function": "BFF14-001 AC-1", "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t \"BFF14-001 AC-1\"", "test_tier": "integration", "verification_service": "the held built Worker on 127.0.0.1:8788 (real /api/trpc mutations and real anonymous /d/<token> responses read with Node fetch), real BetterAuth sign-in over the Worker's local D1, the real device origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "unit_test_justified": null, "surface_policy": null, "scenario": {"primary": true, "tier": "visible", "test_tier": "integration", "verification_service": "the held built Worker on 127.0.0.1:8788 (real /api/trpc mutations and real anonymous /d/<token> responses read with Node fetch), real BetterAuth sign-in over the Worker's local D1, the real device origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "topology": "single-node", "negative_control": {"would_fail_if": ["documents.ts keeps a hardcoded `60` while the headers are built from a different value (the TTL changed to 30 in the header module only): the answer states 60 while the live withdrawn 404 serves max-age=30, and the equality fails", "the Worker omits `cloudflare-cdn-cache-control` (the zone-default-TTL trap, so revocation would inherit the zone TTL): the CDN max-age is absent and the lane fails", "the unshare is a no-op or stubbed: `/d/T1` answers `200` with the document instead of `404` and psql still reads `t`", "the 404 is read from a cached copy: `x-holocron-cache` reads `HIT` on the first fetch, so the served policy was never observed"]}, "evidence": {"artifact_type": "api_response", "required_capture": true}, "cases": [{"start_ref": "doc200_fresh_token_via_wire", "action": {"actor": "operator (the lane, signed in through the real sign-in endpoint)", "steps": ["POST `${E2E_BASE_URL}/api/auth/sign-in/email` with header `Origin: ${E2E_BASE_URL}` and the seeded operator credentials (`operator@holocron.local` / `holocron-e2e-operator`); keep the session cookie from `set-cookie`", "self-heal: POST `/api/trpc/documents.unshare` with body `{\"id\":\"00000000-0000-4000-8000-b000000000c8\"}` (idempotent), so a run that died holding `t|<token>` is withdrawn through the product first", "POST `/api/trpc/documents.share`; record T1 = `result.data.shareToken` and the answer's `revocationSlaSeconds`", "POST `/api/trpc/documents.unshare`; record the answer's key set and S = `result.data.revocationSlaSeconds`", "GET `${E2E_BASE_URL}/d/${T1}` with no cookie and `redirect: 'manual'`; record status, `x-holocron-cache`, `cache-control`, `cloudflare-cdn-cache-control`, and parse `max-age` and `s-maxage` into integers", "POST `/api/trpc/documents.share` (T2, S2), GET `/d/${T2}` the same way, POST `/api/trpc/documents.unshare`, then read `psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\"`"]}, "end_state": {"must_observe": ["the unshare answer's keys are exactly `documentId,isPublic,revocationSlaSeconds` with `revocationSlaSeconds` `60` and `isPublic` `false`", "`/d/T1` answers status `404` with `x-holocron-cache: MISS`", "`cache-control` on `/d/T1` is exactly `public, max-age=60, s-maxage=60` and `cloudflare-cdn-cache-control` is exactly `max-age=60`", "parsed max-age `60` == parsed s-maxage `60` == parsed CDN max-age `60` == S == PUBLIC_CACHE_TTL_SECONDS", "`/d/T2` answers `200` and its three parsed directives each equal S2 `60`", "psql prints `f|NULL` after the final unshare"], "must_not_observe": ["no `cloudflare-cdn-cache-control` header on either response (missing, empty)", "`/d/T1` answering `200` after the unshare", "`x-holocron-cache: HIT` on the first fetch of `/d/T1`", "a revocationSlaSeconds that differs from any parsed max-age", "a revocationSlaSeconds of `0` or none at all"]}}]}, "maps_to_ac": null}, {"id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN document 200 at `f|NULL` and an operator session from the real sign-in endpoint WHEN the lane shares document 200 (T1), unshares it, shares it again (T2), GETs `/d/T1` anonymously, reads psql, and unshares THEN T1 and T2 both match `^mcp-<uuid>$` and differ; `/d/T1` answers `404` with the heading `This document is no longer shared.` while psql reads `t|T2`; psql never shows T1 again; the final unshare leaves `f|NULL` and zero minted tokens", "flow_ref": null, "test_file": "packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs", "test_function": "BFF14-001 AC-2", "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t \"BFF14-001 AC-2\"", "test_tier": "integration", "verification_service": "the held built Worker on 127.0.0.1:8788 (real /api/trpc mutations and real anonymous /d/<token> responses read with Node fetch), real BetterAuth sign-in over the Worker's local D1, the real device origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "unit_test_justified": null, "surface_policy": null, "scenario": {"primary": false, "tier": "visible", "test_tier": "integration", "verification_service": "the held built Worker on 127.0.0.1:8788 (real /api/trpc mutations and real anonymous /d/<token> responses read with Node fetch), real BetterAuth sign-in over the Worker's local D1, the real device origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "topology": "single-node", "negative_control": {"would_fail_if": ["the re-share reuses the withdrawn token (a token-preserving share): T2 == T1 and `/d/T1` answers `200` again", "unshare leaves share_token in place (not nulled): psql shows `f|T1` and the next share re-arms T1", "share is stubbed to a static token: T1 and T2 are the same string"]}, "evidence": {"artifact_type": "api_response", "required_capture": true}, "cases": [{"start_ref": "doc200_fresh_token_via_wire", "action": {"actor": "operator (the lane, signed in through the real sign-in endpoint)", "steps": ["POST `${E2E_BASE_URL}/api/auth/sign-in/email` with header `Origin: ${E2E_BASE_URL}` and the seeded operator credentials (`operator@holocron.local` / `holocron-e2e-operator`); keep the session cookie from `set-cookie`", "self-heal: POST `/api/trpc/documents.unshare` with body `{\"id\":\"00000000-0000-4000-8000-b000000000c8\"}` (idempotent), so a run that died holding `t|<token>` is withdrawn through the product first", "POST `/api/trpc/documents.share` (T1), POST `/api/trpc/documents.unshare`, POST `/api/trpc/documents.share` (T2)", "GET `${E2E_BASE_URL}/d/${T1}` with no cookie; parse the first `<h1>` text", "read `psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\"`, then POST `/api/trpc/documents.unshare` and read it again, plus `psql -Atc \"select count(*) filter (where share_token like 'mcp-%' and share_token not like 'mcp-00000000-0000-4000-8000-%') from documents\"`"]}, "end_state": {"must_observe": ["T1 and T2 both match `^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`", "T2 != T1", "`/d/T1` answers `404` with h1 `This document is no longer shared.` while psql reads `t|` followed by T2", "after the final unshare psql prints `f|NULL` and the minted-token count prints `0`"], "must_not_observe": ["T2 equal to T1", "`/d/T1` answering `200` after T2 exists", "psql reading `t|` followed by T1 after the first unshare", "an empty shareToken (none minted)"]}}]}, "maps_to_ac": null}, {"id": "AC-3", "type": "acceptance_criterion", "primary": false, "description": "GIVEN document 200 at `f|NULL` (already private) and the absent uuid `00000000-0000-4000-8000-ffffffffffff` WHEN the lane POSTs documents.unshare for document 200 a second time, then POSTs documents.unshare for the absent uuid THEN the repeat answers `200` with keys exactly `documentId,isPublic,revocationSlaSeconds` and `revocationSlaSeconds` `60`, psql stays `f|NULL`; the absent uuid answers HTTP `404` with `error.data.code` `NOT_FOUND` and `error.message` `This document is not in your archive`, the raw body carries no `revocationSlaSeconds`, and psql stays `26|174`", "flow_ref": null, "test_file": "packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs", "test_function": "BFF14-001 AC-3", "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t \"BFF14-001 AC-3\"", "test_tier": "integration", "verification_service": "the held built Worker on 127.0.0.1:8788 (real /api/trpc mutations and real anonymous /d/<token> responses read with Node fetch), real BetterAuth sign-in over the Worker's local D1, the real device origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "unit_test_justified": null, "surface_policy": null, "scenario": {"primary": false, "tier": "visible", "test_tier": "integration", "verification_service": "the held built Worker on 127.0.0.1:8788 (real /api/trpc mutations and real anonymous /d/<token> responses read with Node fetch), real BetterAuth sign-in over the Worker's local D1, the real device origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "topology": "single-node", "negative_control": {"would_fail_if": ["unshare of an already-private document throws or answers BAD_GATEWAY instead of the idempotent answer", "a hardcoded success returns `{isPublic:false, revocationSlaSeconds:60}` for any id, so the absent uuid answers `200` with a bound for a revocation that never happened", "the device NOT_FOUND is collapsed into BAD_GATEWAY or the device's raw diagnostic reaches the body"]}, "evidence": {"artifact_type": "api_response", "required_capture": true}, "cases": [{"start_ref": "doc200_fresh_token_via_wire", "action": {"actor": "operator (the lane, signed in through the real sign-in endpoint)", "steps": ["POST `${E2E_BASE_URL}/api/auth/sign-in/email` with header `Origin: ${E2E_BASE_URL}` and the seeded operator credentials (`operator@holocron.local` / `holocron-e2e-operator`); keep the session cookie from `set-cookie`", "self-heal: POST `/api/trpc/documents.unshare` with body `{\"id\":\"00000000-0000-4000-8000-b000000000c8\"}` (idempotent), so a run that died holding `t|<token>` is withdrawn through the product first", "POST `/api/trpc/documents.unshare` with `{\"id\":\"00000000-0000-4000-8000-b000000000c8\"}` again; record status and body", "read `psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\"` and `psql -Atc \"select count(*) filter (where is_public), count(*) filter (where not is_public) from documents\"`"]}, "end_state": {"must_observe": ["HTTP `200` with keys exactly `documentId,isPublic,revocationSlaSeconds` and `revocationSlaSeconds` `60`", "psql prints `f|NULL` then `26|174`"], "must_not_observe": ["an error body or `BAD_GATEWAY` for the repeat", "a `shareToken` key in the answer", "`0` seconds or no revocationSlaSeconds"]}}, {"start_ref": "absent_document_uuid", "action": {"actor": "operator (the lane, signed in through the real sign-in endpoint)", "steps": ["POST `${E2E_BASE_URL}/api/auth/sign-in/email` with header `Origin: ${E2E_BASE_URL}` and the seeded operator credentials (`operator@holocron.local` / `holocron-e2e-operator`); keep the session cookie from `set-cookie`", "POST `/api/trpc/documents.unshare` with `{\"id\":\"00000000-0000-4000-8000-ffffffffffff\"}`; record status and the raw body", "read `psql -Atc \"select count(*) filter (where is_public), count(*) filter (where not is_public) from documents\"`"]}, "end_state": {"must_observe": ["HTTP `404` with `error.data.code` `NOT_FOUND` and `error.message` `This document is not in your archive`", "psql prints `26|174` before and after"], "must_not_observe": ["`revocationSlaSeconds` anywhere in the raw body", "HTTP `200` (no error for an id that does not exist)", "`BAD_GATEWAY` or `INTERNAL_SERVER_ERROR`"]}}]}, "maps_to_ac": null}, {"id": "AC-4", "type": "acceptance_criterion", "primary": false, "description": "GIVEN BFF14-001 landed and a token T minted and withdrawn for document 200 in this test WHEN the lane reads documents.ts, proxy.ts, the asset route, the OG route and DocumentShareBar.tsx with comments stripped, parses next.config.ts's /d/:token header values, and GETs `/d/T/assets/00000000-0000-4000-8000-000000000000` and `/d/T/opengraph-image` anonymously THEN documents.ts imports PUBLIC_CACHE_TTL_SECONDS from `public-cache-policy` and holds no `= 60`; proxy.ts, the asset route and the OG route import PUBLIC_CACHE_CONTROL and PUBLIC_CDN_CACHE_CONTROL from it and hold no `max-age=60` string; DocumentShareBar.tsx passes `revocationBoundSeconds={PUBLIC_CACHE_TTL_SECONDS}`; next.config.ts's two values equal the module's strings byte for byte; live, the asset route answers `404` and the card route `200`, each with exactly `public, max-age=60, s-maxage=60` and `max-age=60`", "flow_ref": null, "test_file": "packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs", "test_function": "BFF14-001 AC-4", "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t \"BFF14-001 AC-4\"", "test_tier": "integration", "verification_service": "the held built Worker on 127.0.0.1:8788 (real /api/trpc mutations and real anonymous /d/<token> responses read with Node fetch), real BetterAuth sign-in over the Worker's local D1, the real device origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "unit_test_justified": null, "surface_policy": null, "scenario": {"primary": false, "tier": "visible", "test_tier": "integration", "verification_service": "the held built Worker on 127.0.0.1:8788 (real /api/trpc mutations and real anonymous /d/<token> responses read with Node fetch), real BetterAuth sign-in over the Worker's local D1, the real device origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "topology": "single-node", "negative_control": {"would_fail_if": ["an emitter keeps its own hardcoded literal (a second source), so a TTL change in the module would leave that route at 60: the source check finds `max-age=60`", "documents.ts keeps `const REVOCATION_SLA_SECONDS = 60` (today's code, documents.ts:79)", "DocumentShareBar keeps the static `{60}`", "an import that breaks a route at runtime: the card route answers `500` or the asset route a no-store `502`"]}, "evidence": {"artifact_type": "file_artifact", "required_capture": true}, "cases": [{"start_ref": "doc200_fresh_token_via_wire", "action": {"actor": "operator (the lane, signed in through the real sign-in endpoint)", "steps": ["POST `${E2E_BASE_URL}/api/auth/sign-in/email` with header `Origin: ${E2E_BASE_URL}` and the seeded operator credentials (`operator@holocron.local` / `holocron-e2e-operator`); keep the session cookie from `set-cookie`", "self-heal: POST `/api/trpc/documents.unshare` with body `{\"id\":\"00000000-0000-4000-8000-b000000000c8\"}` (idempotent), so a run that died holding `t|<token>` is withdrawn through the product first", "POST `/api/trpc/documents.share` (T) then `/api/trpc/documents.unshare`", "read the five files, strip `/* */` and `//` comments, and search: `PUBLIC_CACHE_TTL_SECONDS` import and `= 60` in documents.ts; `PUBLIC_CACHE_CONTROL` / `PUBLIC_CDN_CACHE_CONTROL` imports and `max-age=60` in proxy.ts, `app/(public)/d/[token]/assets/[id]/route.ts` and `app/(public)/d/[token]/opengraph-image/route.ts`; `revocationBoundSeconds={...}` in DocumentShareBar.tsx", "parse next.config.ts for `key: \"Cache-Control\", value: \"...\"` and `key: \"Cloudflare-CDN-Cache-Control\", value: \"...\"` under `source: \"/d/:token\"`", "GET `/d/${T}/assets/00000000-0000-4000-8000-000000000000` and `/d/${T}/opengraph-image` with no cookie; record status and both cache headers"]}, "end_state": {"must_observe": ["documents.ts imports `PUBLIC_CACHE_TTL_SECONDS` from `public-cache-policy` and has `0` matches of `= 60` outside comments", "proxy.ts, assets/[id]/route.ts and opengraph-image/route.ts each import `PUBLIC_CACHE_CONTROL` and `PUBLIC_CDN_CACHE_CONTROL` from `public-cache-policy`", "DocumentShareBar.tsx contains `revocationBoundSeconds={PUBLIC_CACHE_TTL_SECONDS}`", "next.config.ts's `Cache-Control` value == PUBLIC_CACHE_CONTROL (`public, max-age=60, s-maxage=60`) and its `Cloudflare-CDN-Cache-Control` value == PUBLIC_CDN_CACHE_CONTROL (`max-age=60`)", "`/d/T/assets/00000000-0000-4000-8000-000000000000` answers `404` with exactly `public, max-age=60, s-maxage=60` and `max-age=60`", "`/d/T/opengraph-image` answers `200` with exactly `public, max-age=60, s-maxage=60` and `max-age=60`"], "must_not_observe": ["`const REVOCATION_SLA_SECONDS = 60` in documents.ts", "a `max-age=60` string literal in any of the three emitters", "`revocationBoundSeconds={60}` in DocumentShareBar.tsx", "a `500` or `502` from either live route", "an empty or missing cache header on either live route"]}}]}, "maps_to_ac": null}, {"id": "AC-5", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the real origin on 127.0.0.1:14112 answering MCP over POST /mcp WHEN the lane POSTs a JSON-RPC `tools/list` with `Authorization: Bearer e2e-web-bff-key` and `Accept: application/json, text/event-stream`, and parses the result (an SSE `data:` line or bare JSON) THEN the tools list includes `unshare_document` and `share_document`, `unshare_document`'s description contains `${PUBLIC_CACHE_TTL_SECONDS}s` (`60s`), and the description is recorded verbatim in the evidence file", "flow_ref": null, "test_file": "packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs", "test_function": "BFF14-001 AC-5", "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t \"BFF14-001 AC-5\"", "test_tier": "integration", "verification_service": "the real device origin on 127.0.0.1:14112 answering MCP tools/list over POST /mcp with the e2e web bearer key", "unit_test_justified": null, "surface_policy": null, "scenario": {"primary": false, "tier": "visible", "test_tier": "integration", "verification_service": "the real device origin on 127.0.0.1:14112 answering MCP tools/list over POST /mcp with the e2e web bearer key", "topology": "single-node", "negative_control": {"would_fail_if": ["the TTL module changes (to 30, say) while the device description still says `~60s`: the check fails naming the drift", "the origin is unreachable or answers an empty tools list: no `unshare_document` entry", "a stub answers a static list without descriptions"]}, "evidence": {"artifact_type": "api_response", "required_capture": true}, "cases": [{"start_ref": "origin_mcp_endpoint", "action": {"actor": "operator (the lane, bearer-key MCP client)", "steps": ["POST `${E2E_ORIGIN_URL}/mcp` with body `{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\",\"params\":{}}`", "take the JSON from the first `data: ` line (or the bare body), then find the tools named `unshare_document` and `share_document`"]}, "end_state": {"must_observe": ["`result.tools` includes `unshare_document` and `share_document`", "`unshare_document`'s description contains `60s`", "the description string is written to `BFF14-001.json` as `unshare_document_description`"], "must_not_observe": ["no `unshare_document` in the tools list", "an empty tools array", "a description without `60s`"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "The parsed max-age of `cache-control` on a freshly withdrawn /d/<token> 404 equals the documents.unshare answer's revocationSlaSeconds.", "maps_to_ac": "AC-1", "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t \"BFF14-001 AC-1\""}, {"id": "TC-2", "type": "test_criterion", "description": "The parsed max-age of `cloudflare-cdn-cache-control` on a live /d/<token> 200 equals the documents.share answer's revocationSlaSeconds.", "maps_to_ac": "AC-1", "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t \"BFF14-001 AC-1\""}, {"id": "TC-3", "type": "test_criterion", "description": "The first minted token answers 404 when a second minted token exists for document 200.", "maps_to_ac": "AC-2", "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t \"BFF14-001 AC-2\""}, {"id": "TC-4", "type": "test_criterion", "description": "documents.unshare answers revocationSlaSeconds 60 when document 200 is already private.", "maps_to_ac": "AC-3", "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t \"BFF14-001 AC-3\""}, {"id": "TC-5", "type": "test_criterion", "description": "documents.unshare answers error code NOT_FOUND when the uuid is absent from the archive.", "maps_to_ac": "AC-3", "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t \"BFF14-001 AC-3\""}, {"id": "TC-6", "type": "test_criterion", "description": "packages/web/server/trpc/routers/documents.ts contains zero `= 60` assignments when comments are stripped.", "maps_to_ac": "AC-4", "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t \"BFF14-001 AC-4\""}, {"id": "TC-7", "type": "test_criterion", "description": "The unshare_document description returned by tools/list contains `60s` when PUBLIC_CACHE_TTL_SECONDS is 60.", "maps_to_ac": "AC-5", "verify": "E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" bun test packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs -t \"BFF14-001 AC-5\""}]}
-->

## Recovery instructions — 2026-10-10

### `s14v3-bff-001` — `trpc-implementer`; review `trpc-reviewer`

Retain `/Users/justinrich/Projects/holocron-state/clones/d-17` and commit `58ad81c1efbd1b95267bdd363e48b10a44ed0e21`. Repair the existing `packages/web/e2e/sprint-14/bff14-001-revocation-bound.test.mjs` only within the task's allowed scope.

- Change the current assertion-only `afterAll` into failure-safe restoration through the real authenticated `documents.unshare` wire. Use async `try`/`finally` so the independent SELECT-only database check still runs when restoration itself fails; report both cleanup and database failures without discarding the original lane failure.
- Restore after each test that may mint a token, including focused `-t` runs, and retain final lane cleanup. Only attempt writes after successful database identity validation and real sign-in. Do not connect to a different database or fall back to shared `:5432` when setup is missing.
- Independently assert document 200 `f|NULL`, world counts `26|174`, and minted-token count `0`. A successful HTTP response or locally remembered state is insufficient.
- Demonstrate an assertion failure after sharing on an owner-supplied isolated real fixture, then observe cleanup and the independent database results. Do not inject that failure into the existing shared row. Preserve five original test/AC cases and the existing strict database name/port checks.


The assigned contributor ports retained work into a fresh driver-dispatched clone.
Keep historical clones and handoffs unchanged. Run implementation → mounted
`check` → commit/strict handoff → driver-owned land. A clone commit does not
mean the task landed. Never merge a candidate into main manually. Fixture
verification leaves all 44 operator gate steps and mission acceptance to the
operator. Three implementation attempts remain; the recovery driver may make
at most two documented product-verb recoveries per task, never an unchanged
retry of deterministic setup failure.
