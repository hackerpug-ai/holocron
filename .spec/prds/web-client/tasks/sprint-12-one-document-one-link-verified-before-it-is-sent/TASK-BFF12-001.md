# BFF12-001 — Two device write hops through the one callDeviceTool, and stop the hop turning the device's NOT_FOUND into a device fault

> Sprint: [`sprint-12-one-document-one-link-verified-before-it-is-sent`](./SPRINT.md) · Sequence: 12 · Wave: A
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: c9815336d7a08083b361bcd5fb14bb39ebfa38e0
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 · validate_scenario zero violations · projection invariant PASS

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

## BACKGROUND

**Problem.** The BFF can read the device but cannot write to it, and the one function every device call routes through flattens every semantic refusal into a device fault. packages/web/server/device/mcp.ts exports three read hops (fetchDocumentList, fetchDocumentSearch, fetchDocumentById) and no write hop at all, so there is nothing for documents.share / documents.unshare to call. Separately, mcp.ts:554 reads `if (result.isError === true) throw deviceError({ kind: 'bad_response' })` — one line that turns EVERY device refusal into BAD_GATEWAY 502 'The device sent a response we could not read'. That is correct for a broken device and wrong for a document that simply is not there: the device answers an unknown uuid with isError:true and content[0].text `{"code":"NOT_FOUND","message":"NOT_FOUND: document does not exist"}`, which the operator would meet as a 502 instead of a 404.

**Why it matters.** Sprint 12 is the sprint the BFF stops being read-only. Gate step 8 requires that a signed-in documents.share on a uuid that does not exist answers code NOT_FOUND — 'never BAD_GATEWAY and never a 502' — and gate step 7 requires that the URL the operator is asked to verify is the DEVICE's URL, byte for byte, not one the web app assembled. The discard half is a live-observed containment: mcp-planner probed the device and got, for a non-uuid documentId, `{code:'INTERNAL_SERVER_ERROR', message:'invalid input syntax for type uuid: "not-a-uuid"'}` — a raw Postgres diagnostic echoing the caller's own input — and for isPublic:false a non-JSON SDK string `MCP error -32602: Input validation error: ... at isPublic`. Today neither leaks, only because callDeviceTool throws the whole isError body away. Any classifier that starts reading that body must read the code and nothing else, or sprint 12 ships a mutation that hands Postgres internals to a browser.

**Current.** packages/web/server/device/mcp.ts:526-575 holds callDeviceTool — the one transport construction, the one place the web bearer and the Cloudflare Access pair are attached — and collapses every isError at :554. Its three callers are fetchDocumentById (:491, get_document), fetchDocumentList (:595, list_documents) and fetchDocumentSearch (:619, hybrid_search); sprint 11's landed lane packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs:871-905 is a fourth, direct caller that PINS today's BAD_GATEWAY literal. There is no shareDocumentOnDevice and no unshareDocumentOnDevice. The device side is already complete and correct: executor.ts:1880-1938 mints `mcp-<uuid>` or returns the existing token idempotently and unshares by NULLing the column, and buildPublicShareUrl (packages/platform/src/public-docs.ts:2,13) emits the literal production host from a hardcoded module constant even on a local stack.

**Desired.** Two exported write hops, each ONE tools/call through the unchanged callDeviceTool, parsed fail-closed off structuredContent, with shareUrl returned as the exact bytes the device put on the wire — and a device-error classifier at the shared collapse that reads only the device's `code`, maps NOT_FOUND to a calm BFF-owned 404 and leaves every other isError at BAD_GATEWAY. The four inherited read paths answer exactly what they answered before, for every shape the device actually produces today.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST route both hops through the existing callDeviceTool so the web bearer and the Cloudflare Access pair keep riding together — exactly ONE transport construction stays in the file.
- MUST: MUST send share_document with exactly `{documentId}` and unshare_document with exactly `{documentId}`; the deprecated isPublic key is never sent in either direction.
- MUST: MUST parse both answers off `structuredContent` with parseDeviceRecord's separate fail-closed checks: documentId is a string AND equals the requested id, isPublic is the literal true (share) / false (unshare), shareToken and shareUrl are non-empty strings. Anything else is deviceError({kind:'bad_response'}).
- MUST: MUST read ONLY `code` from the device's isError body, and only when content[0] is a text item whose text parses as JSON. The JSON.parse is guarded — the device's -32602 Zod text is not JSON.
- MUST: MUST keep the isError classification INSIDE callDeviceTool, before any caller touches structuredContent, so all callers inherit one rule at one site.
- NEVER: NEVER let the device's `message` reach the client, a log, or an evidence file — it can carry `invalid input syntax for type uuid: "not-a-uuid"` (a raw Postgres diagnostic echoing the caller's input) and the SDK's `MCP error -32602: Input validation error:` string.
- NEVER: NEVER construct, rewrite, trim, normalise or re-derive shareUrl. This module must contain no `holocrnlib` literal, no getPublicDocsOrigin call, and no `/d/` URL builder.
- NEVER: NEVER implement unshare as share_document with isPublic:false; NEVER pad the unshare result with shareToken/shareUrl to make the two shapes match.
- NEVER: NEVER default a missing key: no `?? null`, no `?? ''`, no URL rebuilt from the token, no fallback to content[0].text when structuredContent is absent on a WRITE answer.
- NEVER: NEVER add a BFF-side idempotence, re-mint or caching guard — idempotence is the device's (executor.ts:1895-1902), proved live at one token across two shares.
- NEVER: NEVER classify by the device's message substring (`does not exist` is also emitted by update_document at executor.ts:1859) and never classify every isError as NOT_FOUND.
- NEVER: NEVER produce revocationSlaSeconds here; the device returns no such field.
- STRICTLY: STRICTLY one new leg on DeviceFailureFacts (`{kind:'not_found'}`) and one new case in classifyDeviceFailure returning `{code:'NOT_FOUND', message:'This document is not in your archive'}` — byte-identical to the literal documents.ts:101-104 already shows for the same condition, so the operator meets one sentence whichever leg produced it.
- STRICTLY: STRICTLY prove against a REAL Hono origin and a REAL Postgres 18 cluster whose DATABASE is named literally `holocron_nonprod` — assertHolocronNonprodDatabaseUrl (packages/platform/src/db/connection.ts:122-140) refuses any other name for EVERY MCP tool, reads included, and the refusal arrives as isError:true, which reads like a device fault rather than a configuration error. A mocked transport proves nothing and fails review.
- STRICTLY: STRICTLY a lane-private cluster on a lane-ALLOCATED free port — never the shared :5432, and never :55412, which terminal 1 holds for the length of the human gate.

## SPECIFICATION

**Objective:** Give the BFF its two device write hops and fix the shared error collapse they would otherwise inherit: shareDocumentOnDevice and unshareDocumentOnDevice each perform ONE tools/call through the existing callDeviceTool, parse the device's structuredContent fail-closed, and return the device's shareUrl byte for byte; and callDeviceTool's single isError branch reads the device's error CODE, turning NOT_FOUND into a calm BFF-owned 404 while every other refusal stays BAD_GATEWAY and every device message is discarded.

**Success state:** packages/web/server/device/mcp.ts exports shareDocumentOnDevice and unshareDocumentOnDevice; against a real origin on a real holocron_nonprod cluster, a share answers exactly {documentId, isPublic:true, shareToken:/^mcp-<uuid>$/, shareUrl} whose shareUrl is byte-identical to the bytes the device put on the wire under a canonical, a decoy AND a deleted PUBLIC_DOCS_ORIGIN binding; an unshare answers exactly {documentId, isPublic:false} and psql reads `f|NULL`; an absent uuid rejects with TRPCError NOT_FOUND 'This document is not in your archive' while a non-uuid and a Zod -32602 both stay BAD_GATEWAY 'The device sent a response we could not read' with no device text anywhere; and fetchDocumentList, fetchDocumentSearch and both fetchDocumentById paths answer exactly what they answered before — sprint 11's mcp-011 and bff-011 lanes still report 0 fail. Gate steps 7, 8, 9 and 11 become runnable; BFF12-002 has something to call.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **share_hop_lane** (cli): The mcp-011 private-stack boot (packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs:120-460), re-provisioned run-scoped for this lane with a BODY-reading pass-through tap: a lane-private Postgres 18 cluster on a lane-ALLOCATED free port (never the shared :5432, never the gate's :55412) whose DATABASE is named literally holocron_nonprod, seeded by the REAL `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` entrypoint; the REAL Hono origin (packages/platform/src/index.ts) under the lane web key, with HOLO_DANGEROUS_ALLOW_PROD_DB UNSET because the database name is legitimately holocron_nonprod; a lane-local pass-through tap in front of it (BFF -> tap -> origin) that forwards every request and response byte unchanged and records, per POST /mcp, the method, the path, the lowercase NAMES of the request headers (never a value), the JSON-RPC `method` and `params.name` / `params.arguments` from the request body, and the RAW response body bytes; and wrangler's local platform (getPlatformProxy) whose proxy.env binds ORIGIN_BASE_URL to the tap, HOLO_KEY_WEB to the lane key, CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET to lane placeholders and PUBLIC_DOCS_ORIGIN to the canonical https://docs.holocrnlib.com. The module under test is driven by `await import('../../server/device/mcp.ts')` — the real module, never a re-implementation.
  - the seed CLI's own JSON line reports `"ok": true`, `"seed_version": 19`, `"documents": 19`, `"document_assets": 6`
  - `select current_database() || ':' || current_setting('port')` prints `holocron_nonprod:<lane-allocated port>`
  - document 19 `00000000-0000-4000-8000-b00000000013` titled `E2E Document 19 (general)`, committed token `share-e2e-revoked` — the corpus's designated sacrificial row (seed-e2e.ts:82, excluded from E2E_CIRCULATING_SHARE_TOKENS at :212-219); it is this lane's write subject
  - document 12 `00000000-0000-4000-8000-b0000000000c` titled `Edge Inference Cost Curves`, committed token `share-e2e-figures` — this lane's READ-ONLY subject; it is never shared or unshared here
  - the absent id `00000000-0000-4000-8000-b000000000ff` matches no row (mcp-011's ABSENT_DOCUMENT_ID)
  - lane secrets are lane-scoped literals and never product values: web key `bff12-001-lane-web-key-not-a-product-secret`, Access placeholders `bff12-001-lane-access-id-not-a-product-secret` / `bff12-001-lane-access-secret-not-a-product-secret`; the lane FAILS if any of those VALUES appears in any file under .tmp/BFF12-001/
  - tap log `.tmp/BFF12-001/tap.jsonl` holds one entry per POST /mcp with header NAMES only, the JSON-RPC method, params.name, params.arguments and the raw response bytes
- **decoy_public_docs_origin** (cli): The same booted stack with proxy.env.PUBLIC_DOCS_ORIGIN changed between legs and restored in `finally` — the bff-010 setOriginBaseUrl / mcp-011 AC-4 precedent for mutating the live Worker env, and the sprint-06 canonical-origin.spec.ts precedent for booting the same build with the binding NEUTERED. Three legs over the same real device, the same real cluster and the same real token mint: (1) canonical `https://docs.holocrnlib.com`; (2) decoy `https://decoy-bff12-001-must-never-appear.invalid`; (3) the binding DELETED outright, so getPublicDocsOrigin() returns null and there is no env left for a constructing BFF to derive from. The seeded world is unchanged; no request or response is intercepted or rewritten on any leg.
  - leg 1: proxy.env.PUBLIC_DOCS_ORIGIN === `https://docs.holocrnlib.com`
  - leg 2: proxy.env.PUBLIC_DOCS_ORIGIN === `https://decoy-bff12-001-must-never-appear.invalid` — a host that resolves nowhere and shares no bytes with the canonical one
  - leg 3: `Object.hasOwn(proxy.env, 'PUBLIC_DOCS_ORIGIN') === false`; getPublicDocsOrigin() returns null
  - restore leg: the canonical value is put back in `finally` and a fourth calibration share answers the same four-key shape
  - the device's buildPublicShareUrl is a hardcoded module constant (packages/platform/src/public-docs.ts:2,13) and reads none of these bindings, so the device's own bytes are identical across all three legs
- **shape_fault_tap** (cli): The same lane whose pass-through tap is ARMED, for one designated leg at a time, to damage exactly one field of the device's JSON-RPC response body before forwarding it: delete `result.structuredContent.shareUrl`; delete `result.structuredContent.documentId`; delete `result.structuredContent` entirely; or rewrite `result.structuredContent.documentId` to a different seeded uuid. The device, the Postgres cluster, the token mint and the transport are all real and the real write still lands — only the answer bytes are damaged, because share_document cannot be made to emit a half-shape by any legitimate input (its executor always returns the full object and the gateway always attaches it, packages/platform/src/mcp/gateway.ts:48-52). Every armed leg is bracketed by a DISARMED calibration call through the same tap, so a tap that silently stopped working cannot be mistaken for a passing test.
  - disarmed calibration: shareDocumentOnDevice resolves with `typeof shareUrl === 'string'` and host `https://docs.holocrnlib.com`
  - armed legs available: `drop-shareUrl`, `drop-documentId`, `drop-structuredContent`, `swap-documentId`
  - on every armed leg psql still shows the real write landed (`is_public = true` and a non-null share_token), proving the failure is the BFF's parse and not a device no-op
  - the tap rewrites only the designated field; header names, status, content-type and every other byte are forwarded unchanged

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — One share_document tools/call through callDeviceTool answers the four-key share result

**GIVEN** share_hop_lane is booted and document 19 has been brought to is_public = false / share_token IS NULL through a real unshare_document tools/call  
**WHEN** shareDocumentOnDevice('00000000-0000-4000-8000-b00000000013') is called on the real module, then called a second time with no intervening unshare  
**THEN** each call resolves exactly {documentId, isPublic: true, shareToken, shareUrl} and nothing else, each hop puts exactly ONE tools/call named share_document on the wire carrying arguments {documentId} with no isPublic key, both calls return a byte-identical token (idempotence is the device's), and psql reads that same token back off the row

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs` |
| Test function | `BFF12-001 AC-1 one share_document tools/call answers the four-key result with the device's own shareUrl` |
| Tier | `integration` |
| Verification service | real Hono origin + real Postgres over the real MCP SDK client — packages/platform/src/index.ts on a lane-private Postgres 18 cluster named holocron_nonprod, seeded by the real holo seed:e2e CLI, behind a byte-recording pass-through tap, with the real server/device/mcp.ts module driven under getPlatformProxy's workerd env |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t "BFF12-001 AC-1 one share_document tools/call answers the four-key result with the device's own shareUrl"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Hono origin + real Postgres over the real MCP SDK client (lane-private holocron_nonprod cluster, byte-recording tap, real getPlatformProxy workerd env)
- **negative control** — would fail if:
  - the hop builds its own StreamableHTTPClientTransport instead of routing through callDeviceTool — the Cloudflare Access pair stops riding and no tap entry carries cf-access-client-id
  - the BFF adds its own re-mint or caching guard, so the second share never reaches the device — a static cached token stands in for the hop and that hop records `0` tools/call messages
  - share_document is called with `isPublic: true` 'for clarity', widening the wire shape past {documentId}
  - the result is a stub assembled from the request rather than from the device answer — shareToken then fails to match the token psql reads off the row
  - the parser tolerates a documentId other than the one asked for, so a record about another document passes as an answer
- **evidence**: stdout (capture required: True)
- **case 1** — start `share_hop_lane` · actor: bff
  - step: call unshareDocumentOnDevice('00000000-0000-4000-8000-b00000000013') to reach the start state, and confirm with psql that the row reads `f|NULL`
  - step: record the tap's POST /mcp entry count, then call shareDocumentOnDevice('00000000-0000-4000-8000-b00000000013')
  - step: read the tap entries added by that hop and psql `select is_public, share_token from documents where id='00000000-0000-4000-8000-b00000000013'`
  - step: call shareDocumentOnDevice on the same id again with no intervening unshare and read the new tap entries
  - must_observe: `Object.keys(result).sort()` deep-equals `["documentId","isPublic","shareToken","shareUrl"]`
  - must_observe: `result.documentId === "00000000-0000-4000-8000-b00000000013"` and `result.isPublic === true`
  - must_observe: `result.shareToken` matches `^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`
  - must_observe: across the first hop exactly `1` JSON-RPC message with `method === "tools/call"`, its `params.name === "share_document"`, its `params.arguments` deep-equal to `{"documentId":"00000000-0000-4000-8000-b00000000013"}`
  - must_observe: psql prints exactly `t|` followed by `result.shareToken`
  - must_observe: the second call returns `shareToken` and `shareUrl` byte-identical to the first, and `select count(*) from documents where share_token = '<token>'` prints exactly `1`
  - must_observe: the second hop also records exactly `1` `tools/call` message named `share_document` — the BFF short-circuits nothing
  - must_observe: every POST /mcp tap entry across both hops carries the header names `authorization`, `cf-access-client-id` and `cf-access-client-secret`
  - must_not_observe: an `isPublic` key in either hop's `params.arguments`
  - must_not_observe: more than one `tools/call` message in a single hop
  - must_not_observe: a `revocationSlaSeconds`, `content`, `structuredContent` or `isError` key on the returned object
  - must_not_observe: a second hop with `0` tools/call messages (a BFF-side idempotence guard)
  - must_not_observe: the lane web key or either Access placeholder VALUE in any file under `.tmp/BFF12-001/`

</details>

### AC-2 — Unshare goes through unshare_document and answers two keys, never share_document with isPublic false

**GIVEN** share_hop_lane with document 19 left public by AC-1's leg (psql reads `t|mcp-<uuid>`)  
**WHEN** unshareDocumentOnDevice('00000000-0000-4000-8000-b00000000013') is called, then called a second time on the now-unshared document  
**THEN** each call resolves exactly {documentId, isPublic: false} and nothing else, each hop puts exactly ONE tools/call named unshare_document on the wire, zero tools/call messages named share_document appear anywhere in the hop, and psql reads exactly `f|NULL`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs` |
| Test function | `BFF12-001 AC-2 unshare goes through unshare_document and answers two keys, never share_document with isPublic false` |
| Tier | `integration` |
| Verification service | real Hono origin + real Postgres over the real MCP SDK client — the same lane-private holocron_nonprod cluster and byte-recording tap, with psql as the read-only oracle on the real column |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t "BFF12-001 AC-2 unshare goes through unshare_document and answers two keys, never share_document with isPublic false"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Hono origin + real Postgres over the real MCP SDK client (lane-private holocron_nonprod cluster, byte-recording tap, read-only psql oracle)
- **negative control** — would fail if:
  - unshare is implemented as share_document with isPublic:false — the device's Zod superRefine (packages/platform/src/tools/schemas/documents.ts:46-54) refuses it with a non-JSON -32602 text and the hop 502s instead of unsharing
  - the unshare result is padded with `shareToken: null, shareUrl: null` to make the two shapes symmetrical — a fabrication of fields the device never sent
  - the write is a no-op or is only applied to is_public, leaving share_token populated, so a withdrawn document still authorises a stranger through selectPublicArticle (packages/platform/src/http/article.ts:41-45)
  - the second unshare on an already-unshared document rejects instead of resolving the device's own already-unshared branch (executor.ts:1932-1934)
- **evidence**: stdout (capture required: True)
- **case 1** — start `share_hop_lane` · actor: bff
  - step: confirm with psql that document 19 reads `t|mcp-<uuid>`
  - step: record the tap entry count, then call unshareDocumentOnDevice('00000000-0000-4000-8000-b00000000013')
  - step: read the tap entries added by that hop and psql `select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000013'`
  - step: call unshareDocumentOnDevice on the same id again, now already unshared
  - must_observe: `Object.keys(result).sort()` deep-equals `["documentId","isPublic"]`
  - must_observe: `result.documentId === "00000000-0000-4000-8000-b00000000013"` and `result.isPublic === false`
  - must_observe: across the hop exactly `1` `tools/call` message, `params.name === "unshare_document"`, `params.arguments` deep-equal to `{"documentId":"00000000-0000-4000-8000-b00000000013"}`
  - must_observe: psql prints exactly `f|NULL`
  - must_observe: `0` tools/call messages named `share_document` anywhere in this AC's tap slice
  - must_observe: the second unshare resolves the same two-key shape and psql still prints exactly `f|NULL`
  - must_observe: every POST /mcp entry carries the header names `authorization`, `cf-access-client-id` and `cf-access-client-secret`
  - must_not_observe: a tools/call named `share_document` carrying `isPublic: false`
  - must_not_observe: a `shareToken` or `shareUrl` key on either unshare result
  - must_not_observe: psql reporting `t`, or a non-NULL share_token after the hop
  - must_not_observe: a count other than `0` from `select count(*) from documents where id='00000000-0000-4000-8000-b00000000013' and share_token is not null`
  - must_not_observe: a rejection on the second, already-unshared call

</details>

### AC-3 — shareUrl is the device's own bytes under a canonical, a decoy and a deleted PUBLIC_DOCS_ORIGIN

**GIVEN** decoy_public_docs_origin — the same real device, cluster and token mint, run three times with the Worker's PUBLIC_DOCS_ORIGIN binding set canonical, set to a decoy host, and deleted outright  
**WHEN** shareDocumentOnDevice runs once under each binding and the tap's recorded response bytes are read for each hop  
**THEN** all three return a shareUrl byte-identical to the shareUrl the device put on the wire, always `https://docs.holocrnlib.com/d/<token>`; the decoy host appears nowhere; leg 3 still returns a complete URL rather than a broken or thrown one; and the module source contains no string that could build that address

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs` |
| Test function | `BFF12-001 AC-3 shareUrl is the device's bytes under a canonical, a decoy and a deleted PUBLIC_DOCS_ORIGIN` |
| Tier | `integration` |
| Verification service | real Hono origin + real Postgres over the real MCP SDK client — the same lane, with proxy.env mutated between legs (the bff-010 / mcp-011 AC-4 precedent) and no request or response intercepted on any leg |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t "BFF12-001 AC-3 shareUrl is the device's bytes under a canonical, a decoy and a deleted PUBLIC_DOCS_ORIGIN"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Hono origin + real Postgres over the real MCP SDK client, with the Worker's PUBLIC_DOCS_ORIGIN binding swapped and deleted between legs
- **negative control** — would fail if:
  - the hop builds the URL from getPublicDocsOrigin() — leg 2 then returns the decoy host `https://decoy-bff12-001-must-never-appear.invalid/d/<token>`
  - the hop builds the URL from an env that HAPPENS to match the device's constant — leg 3 deletes the binding entirely, so there is no matching env left and a constructing BFF returns `null/d/<token>`, `undefined/d/<token>`, a bare token, or throws
  - the hop hardcodes `https://docs.holocrnlib.com/d/${token}` — the source-text check finds `holocrnlib` or `/d/` in packages/web/server/device/mcp.ts
  - the hop re-derives the URL from the token it read and it coincidentally matches — the byte comparison is against the DEVICE's own recorded response bytes, not against a reconstruction, and legs 2 and 3 remove every source the BFF could derive from
  - the hop normalises, trims or lowercases the URL, so the bytes differ from the wire by one character
- **evidence**: stdout (capture required: True)
- **case 1** — start `decoy_public_docs_origin` · actor: bff
  - step: leg 1: with proxy.env.PUBLIC_DOCS_ORIGIN === 'https://docs.holocrnlib.com', unshare then share document 19 and read the tap's recorded response bytes for that hop
  - step: leg 2: set proxy.env.PUBLIC_DOCS_ORIGIN = 'https://decoy-bff12-001-must-never-appear.invalid', unshare then share again, and read the tap bytes
  - step: leg 3: `delete proxy.env.PUBLIC_DOCS_ORIGIN` (getPublicDocsOrigin() now returns null), unshare then share again, and read the tap bytes
  - step: restore the canonical value in `finally` and run a fourth calibration share
  - step: read packages/web/server/device/mcp.ts with readFileSync and count the forbidden literals
  - must_observe: leg 1: `Buffer.compare(Buffer.from(result.shareUrl,'utf8'), Buffer.from(tappedShareUrl,'utf8')) === 0`
  - must_observe: leg 2: `result.shareUrl` still starts `https://docs.holocrnlib.com/d/mcp-` and is byte-equal to that leg's tapped shareUrl
  - must_observe: leg 3: `result.shareUrl` is the complete `https://docs.holocrnlib.com/d/` + `result.shareToken`, byte-equal to that leg's tapped shareUrl, with no throw
  - must_observe: all three legs: `result.shareUrl === 'https://docs.holocrnlib.com/d/' + result.shareToken` and `result.shareUrl.length === 70`
  - must_observe: `readFileSync('packages/web/server/device/mcp.ts','utf8')` contains `0` occurrences of `holocrnlib`, `0` of `getPublicDocsOrigin` and `0` of the literal `/d/`
  - must_observe: the restore leg: `proxy.env.PUBLIC_DOCS_ORIGIN === 'https://docs.holocrnlib.com'` again, and a fourth share answers `Object.keys(result).sort()` deep-equal to `["documentId","isPublic","shareToken","shareUrl"]` with `result.shareUrl` starting `https://docs.holocrnlib.com/d/mcp-` and `result.shareUrl.length === 70`
  - must_not_observe: `decoy-bff12-001-must-never-appear.invalid` in any returned object, any thrown message, or any file under `.tmp/BFF12-001/`
  - must_not_observe: a shareUrl of `null/d/<token>`, `undefined/d/<token>`, `/d/<token>` or a bare token on leg 3
  - must_not_observe: any rejection on leg 2 or leg 3
  - must_not_observe: a non-`0` `Buffer.compare` between `result.shareUrl` and the device's recorded shareUrl on any leg

</details>

### AC-4 — A device NOT_FOUND code becomes TRPCError NOT_FOUND, every other isError stays BAD_GATEWAY, and the device's message never escapes

**GIVEN** share_hop_lane and four refusals the REAL device actually produces today  
**WHEN** share on an absent uuid, unshare on an absent uuid, share on the non-uuid string 'not-a-uuid', and a raw callDeviceTool('share_document', {}) are each driven to rejection  
**THEN** the two absent-uuid legs reject with TRPCError code NOT_FOUND carrying 'This document is not in your archive'; the non-uuid and the Zod -32602 legs reject with BAD_GATEWAY carrying 'The device sent a response we could not read'; and none of the four carries the device's message, its Postgres diagnostic, or an echo of the caller's input

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs` |
| Test function | `BFF12-001 AC-4 a device NOT_FOUND code becomes TRPCError NOT_FOUND and every other isError stays BAD_GATEWAY` |
| Tier | `integration` |
| Verification service | real Hono origin + real Postgres over the real MCP SDK client — every refusal is the device's own, produced by real input against a real cluster; the tap records the device's raw isError body so the classifier's input is on the record |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t "BFF12-001 AC-4 a device NOT_FOUND code becomes TRPCError NOT_FOUND and every other isError stays BAD_GATEWAY"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Hono origin + real Postgres over the real MCP SDK client, with the device's raw isError bodies captured by the byte-recording tap
- **negative control** — would fail if:
  - the classifier passes the device's message through — leg (c) then carries `invalid input syntax for type uuid: "not-a-uuid"`, a raw Postgres diagnostic echoing the caller's own input, to the browser
  - the classifier treats EVERY isError as NOT_FOUND — legs (c) and (d) become 404s, so a disconnected or broken device and a rejected input both read to the operator as a missing document
  - the JSON.parse of content[0].text is unguarded — leg (d)'s non-JSON `MCP error -32602: Input validation error:` text throws inside the classifier and the hop answers 500 instead of 502
  - the classifier keys on the device's message substring `does not exist` instead of its `code` — update_document emits the same words at executor.ts:1859, so an unrelated tool's failure would silently become a 404
  - the BFF pre-checks the uuid and never hops, so the device never refused at all — a static BFF-side 404 with the tap recording `0` tools/call messages for that leg
- **evidence**: stdout (capture required: True)
- **case 1** — start `share_hop_lane` · actor: bff
  - step: (a) call shareDocumentOnDevice('00000000-0000-4000-8000-b000000000ff') and capture the rejection
  - step: (b) call unshareDocumentOnDevice('00000000-0000-4000-8000-b000000000ff') and capture the rejection
  - step: (c) call shareDocumentOnDevice('not-a-uuid') and capture the rejection
  - step: (d) call callDeviceTool('share_document', {}) and capture the rejection
  - step: read the tap's recorded response body for leg (a) and the tools/call counts for all four
  - must_observe: (a) `error instanceof TRPCError`, `error.code === "NOT_FOUND"`, `error.message === "This document is not in your archive"`
  - must_observe: (b) `error.code === "NOT_FOUND"` and `error.message === "This document is not in your archive"`
  - must_observe: (c) `error.code === "BAD_GATEWAY"` and `error.message === "The device sent a response we could not read"`
  - must_observe: (d) `error.code === "BAD_GATEWAY"` and `error.message === "The device sent a response we could not read"`
  - must_observe: leg (a)'s tapped device body carries `content[0].text` byte-exactly `{"code":"NOT_FOUND","message":"NOT_FOUND: document does not exist"}` with `isError: true` and no `structuredContent` key — so the classifier read `code` from that exact text and discarded `message`
  - must_observe: each of the four legs records at least `1` `tools/call` message on the wire: the refusal came from the device, not from a BFF pre-check
  - must_observe: for all four: `error.message` contains none of `NOT_FOUND:`, `does not exist`, `invalid input syntax`, `not-a-uuid`, `Input validation error`, `-32602`, `b000000000ff`
  - must_not_observe: BAD_GATEWAY on leg (a) or leg (b) — today's shared collapse
  - must_not_observe: NOT_FOUND on leg (c) or leg (d)
  - must_not_observe: the literal `invalid input syntax for type uuid` or `not-a-uuid` in any thrown message or any file under `.tmp/BFF12-001/`
  - must_not_observe: a `cause` on any of the four TRPCErrors carrying the device body
  - must_not_observe: a rejection whose code is `INTERNAL_SERVER_ERROR` (an unguarded JSON.parse throwing inside the classifier)
  - must_not_observe: `0` `tools/call` messages on any of the four legs — a BFF-side pre-check answering in the device's place

</details>

### AC-5 — The inherited read paths answer exactly what they answered before, for every shape the device produces today

**GIVEN** share_hop_lane with the classifier change landed in callDeviceTool  
**WHEN** every read path that routes through callDeviceTool is exercised over every answer shape the device actually produces on seed:e2e 19: list_documents, hybrid_search for `inference`, get_document found, get_document's bare-null not-found for an absent uuid, get_document's bare-null resolution for a non-uuid, and the raw callDeviceTool('get_document', {}) refusal sprint 11's landed lane pins  
**THEN** each answers exactly what it answered before the classifier existed — on seed:e2e 19 the list is 19 with totalCount 19 and nextCursor null, facets.category is a non-empty array of strings, facets.researchType is `[]`, and facets.status is `["published"]`; search.results.length and search.totalResults are `0` with row ids in the device's order; fetchDocumentById on an absent id still resolves `null` rather than throwing NOT_FOUND, so documents.byId keeps owning that mapping; callDeviceTool('get_document', {}) still rejects BAD_GATEWAY with the same calm literal; and callDeviceTool('get_document', {documentId:'not-a-uuid'}) resolves the same bare-null content as an absent id, with no isError, and does not reject

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs` |
| Test function | `BFF12-001 AC-5 the inherited read paths answer exactly what they answered before` |
| Tier | `integration` |
| Verification service | real Hono origin + real Postgres over the real MCP SDK client — the same 19-document seeded world (seed:e2e 19), with the device's real list, zero-hit search, found-record, bare-null answers for an absent id and a non-uuid, and the empty-args isError answer, all exercised through the unchanged exported read functions |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t "BFF12-001 AC-5 the inherited read paths answer exactly what they answered before"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Hono origin + real Postgres over the real MCP SDK client on the seeded 19-document world
- **negative control** — would fail if:
  - the classifier is applied to get_document's bare `content:[{type:'text',text:'null'}]` answer, turning a not-found read into a thrown NOT_FOUND and moving the mapping out of documents.byId (packages/web/server/trpc/routers/documents.ts:99-105)
  - the isError check is moved after the structuredContent read, so a read caller parses an error body as a record
  - the unguarded JSON.parse makes callDeviceTool('get_document', {}) reject INTERNAL_SERVER_ERROR instead of BAD_GATEWAY, breaking sprint 11's landed mcp-011 AC-5 assertion at mcp-011-device-hop.test.mjs:893-901
  - NOT_FOUND is keyed on the message substring `does not exist`, so a future read tool's unrelated failure silently becomes a 404
  - the list or search parsers gain a static default while the file is open — an empty `facets: []` in place of the device's facet object, a non-empty researchType in place of the device's `[]`, a fabricated search hit in place of `results` length `0` and `totalResults` `0`, or a `totalCount` derived from `rows.length` instead of the device's own count
  - callDeviceTool throws BAD_GATEWAY for get_document on 'not-a-uuid', instead of resolving the device's bare content text `null` with no isError
- **evidence**: stdout (capture required: True)
- **case 1** — start `share_hop_lane` · actor: bff
  - step: call fetchDocumentList({limit: 20, cursor: null, filters: {}})
  - step: call fetchDocumentSearch({query: 'inference', limit: 10, filters: {}})
  - step: call fetchDocumentById('00000000-0000-4000-8000-b0000000000c') — document 12, read only, never shared or unshared by this lane
  - step: call fetchDocumentById('00000000-0000-4000-8000-b000000000ff') — the absent id
  - step: call callDeviceTool('get_document', {}) and capture the rejection
  - step: call callDeviceTool('get_document', {documentId: 'not-a-uuid'}) and inspect the resolved value
  - step: call callDeviceTool('get_document', {documentId: '00000000-0000-4000-8000-b000000000ff'}) and inspect the resolved value
  - must_observe: `list.documents.length === 19`, `list.totalCount === 19`, `list.nextCursor === null`, `list.facets.category` is a non-empty array of strings and deep-equals the device's own `structuredContent.facets.category`, `list.facets.researchType` deep-equals `[]` and deep-equals the device's own `structuredContent.facets.researchType`, and `list.facets.status` deep-equals `["published"]` and deep-equals the device's own `structuredContent.facets.status`
  - must_observe: `search.results.length === 0`, `search.totalResults === 0`, `typeof search.searchMethod === 'string'`, and the returned row ids in order deep-equal the device's own `structuredContent.results` ids in order, read from the tap
  - must_observe: `byId.id === '00000000-0000-4000-8000-b0000000000c'` and `byId.title === 'Edge Inference Cost Curves'`, with `shareToken === 'share-e2e-figures'` and `shareUrl === 'https://docs.holocrnlib.com/d/share-e2e-figures'`
  - must_observe: `fetchDocumentById('00000000-0000-4000-8000-b000000000ff')` resolves the value `null` — it does not throw
  - must_observe: `callDeviceTool('get_document', {})` rejects `TRPCError` `BAD_GATEWAY` `The device sent a response we could not read`, and the message contains no `Input validation error`
  - must_observe: `callDeviceTool('get_document', {documentId:'not-a-uuid'})` resolves and does not reject, with `content` deep-equal to `[{"type":"text","text":"null"}]`, `Object.hasOwn(result,'structuredContent') === false`, and `result.isError !== true`
  - must_observe: `callDeviceTool('get_document', {documentId: ABSENT})` resolves with `content` deep-equal to `[{"type":"text","text":"null"}]` and `Object.hasOwn(result,'structuredContent') === false`
  - must_not_observe: `fetchDocumentById` on the absent id throwing anything at all, and in particular a NOT_FOUND
  - must_not_observe: `callDeviceTool('get_document', {})` rejecting any code other than `BAD_GATEWAY`, or `callDeviceTool('get_document', {documentId:'not-a-uuid'})` rejecting
  - must_not_observe: `INTERNAL_SERVER_ERROR` from any read leg
  - must_not_observe: `list.documents.length` other than 19, a `totalCount` derived from `documents.length`, `list.facets.category` or `list.facets.status` defaulted to the empty `[]`, or `list.facets.researchType` equal to anything but the device's own `[]`
  - must_not_observe: a re-ordered, re-ranked or filtered search result set

</details>

### AC-6 — A damaged device answer is BAD_GATEWAY, never a guessed default

**GIVEN** shape_fault_tap — the same real device, cluster and token mint, whose pass-through tap damages exactly one field of the device's response on one designated leg at a time, each armed leg bracketed by a disarmed calibration call  
**WHEN** shareDocumentOnDevice runs disarmed, then once with shareUrl dropped, once with documentId dropped, once with structuredContent dropped entirely, and once with documentId rewritten to a different seeded uuid  
**THEN** the disarmed calls resolve the four-key result and every armed call rejects with BAD_GATEWAY 'The device sent a response we could not read' — never a null, an empty string, or a URL rebuilt from the token

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs` |
| Test function | `BFF12-001 AC-6 a damaged device answer is BAD_GATEWAY, never a guessed default` |
| Tier | `integration` |
| Verification service | real Hono origin + real Postgres over the real MCP SDK client — the device, the cluster, the token mint and the transport are all real and the write really lands on every armed leg; only one named field of the answer bytes is damaged in flight, because share_document cannot be made to emit a half-shape by any legitimate input |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t "BFF12-001 AC-6 a damaged device answer is BAD_GATEWAY, never a guessed default"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Hono origin + real Postgres over the real MCP SDK client, with a single named field damaged in flight by the lane's own pass-through tap and a disarmed calibration bracketing every armed leg
- **negative control** — would fail if:
  - the parser uses a static `?? null` or `?? ''` default for shareUrl, so a damaged answer resolves as an empty or broken link the operator copies and sends to a recipient
  - the parser rebuilds the URL from shareToken when shareUrl is missing — the one thing the shareUrl-verbatim contract forbids
  - the parser falls back to `content[0].text` when structuredContent is absent, reading a write answer out of the canonical text blob
  - the parser accepts a documentId other than the one asked for, so a record about a different document passes as this document's share result
  - the tap is armed for every leg, so the calibration is vacuous and a stub tap that stopped working reads as a pass
- **evidence**: stdout (capture required: True)
- **case 1** — start `shape_fault_tap` · actor: bff
  - step: disarmed calibration: unshare then share document 19 through the tap and keep the resolved result
  - step: arm `drop-shareUrl`, unshare then share, and capture the rejection
  - step: arm `drop-documentId`, unshare then share, and capture the rejection
  - step: arm `drop-structuredContent`, unshare then share, and capture the rejection
  - step: arm `swap-documentId` to '00000000-0000-4000-8000-b0000000000c', unshare then share, and capture the rejection
  - step: after each armed leg, read psql `select is_public, share_token from documents where id='00000000-0000-4000-8000-b00000000013'`
  - step: disarm and run a closing calibration share
  - must_observe: both calibration calls resolve with `Object.keys(result).sort()` deep-equal to `["documentId","isPublic","shareToken","shareUrl"]` and `result.shareUrl` starting `https://docs.holocrnlib.com/d/mcp-`
  - must_observe: `drop-shareUrl`: `error instanceof TRPCError`, `error.code === "BAD_GATEWAY"`, `error.message === "The device sent a response we could not read"`
  - must_observe: `drop-documentId`: the same code and the same literal
  - must_observe: `drop-structuredContent`: the same code and the same literal
  - must_observe: `swap-documentId`: the same code and the same literal
  - must_observe: after every armed leg psql prints `t|mcp-` followed by a uuid — the real write landed, so the failure is the BFF's parse and not a device no-op
  - must_observe: the closing calibration, tap disarmed, resolves `Object.keys(result).sort()` deep-equal to `["documentId","isPublic","shareToken","shareUrl"]` with `result.shareUrl.length === 70`, and psql prints `t|mcp-` followed by a uuid
  - must_not_observe: any armed leg RESOLVING
  - must_not_observe: a result carrying an empty or defaulted shareUrl (`shareUrl: null`, `shareUrl: ""`), or a shareUrl equal to `'https://docs.holocrnlib.com/d/' + shareToken` assembled by the BFF on the `drop-shareUrl` leg
  - must_not_observe: a `NOT_FOUND` code on any armed leg
  - must_not_observe: a resolved result on `swap-documentId` carrying document 12's id

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | One shareDocumentOnDevice call puts exactly one tools/call named share_document on the wire with arguments {documentId} and no isPublic key, and returns exactly the four keys documentId/isPublic/shareToken/shareUrl. | AC-1 | happy_path | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t "BFF12-001 AC-1 one share_document tools/call answers the four-key result with the device's own shareUrl"` |
| TC-2 | Two consecutive shares with no intervening unshare return a byte-identical shareToken and shareUrl, psql counts exactly one row holding that token, and the second hop still records one tools/call — the device owns idempotence and the BFF adds no guard. | AC-1 | edge_case | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t "BFF12-001 AC-1 one share_document tools/call answers the four-key result with the device's own shareUrl"` |
| TC-3 | unshareDocumentOnDevice calls the unshare_document tool, returns exactly {documentId, isPublic:false}, leaves psql reading f|NULL, and records zero tools/call messages named share_document. | AC-2 | happy_path | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t "BFF12-001 AC-2 unshare goes through unshare_document and answers two keys, never share_document with isPublic false"` |
| TC-4 | Under a decoy PUBLIC_DOCS_ORIGIN and under no PUBLIC_DOCS_ORIGIN at all, shareUrl is still byte-identical to the device's recorded response bytes and still reads https://docs.holocrnlib.com/d/<token>; the decoy host appears in no returned object and no evidence file. | AC-3 | negative | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t "BFF12-001 AC-3 shareUrl is the device's bytes under a canonical, a decoy and a deleted PUBLIC_DOCS_ORIGIN"` |
| TC-5 | packages/web/server/device/mcp.ts, read from disk by the lane, contains zero occurrences of holocrnlib, zero of getPublicDocsOrigin and zero of the literal /d/. | AC-3 | negative | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t "BFF12-001 AC-3 shareUrl is the device's bytes under a canonical, a decoy and a deleted PUBLIC_DOCS_ORIGIN"` |
| TC-6 | An absent uuid through share and through unshare each reject TRPCError NOT_FOUND 'This document is not in your archive', while a non-uuid and a Zod -32602 each reject BAD_GATEWAY 'The device sent a response we could not read'; no leg's message carries NOT_FOUND:, invalid input syntax, not-a-uuid, Input validation error or -32602. | AC-4 | negative | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t "BFF12-001 AC-4 a device NOT_FOUND code becomes TRPCError NOT_FOUND and every other isError stays BAD_GATEWAY"` |
| TC-7 | fetchDocumentList answers 19 rows with totalCount 19 and nextCursor null, facets.category a non-empty array of strings, facets.researchType [], and facets.status ["published"]; fetchDocumentSearch for inference returns results length 0 and totalResults 0 with row ids in the device's order; fetchDocumentById returns document 12's record; fetchDocumentById on the absent id still resolves null rather than throwing; callDeviceTool('get_document', {}) still rejects BAD_GATEWAY with sprint 11's exact literal; and callDeviceTool('get_document', {documentId:'not-a-uuid'}) resolves content [{"type":"text","text":"null"}] with no isError and no structuredContent, and does not reject. | AC-5 | regression | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t "BFF12-001 AC-5 the inherited read paths answer exactly what they answered before"` |
| TC-8 | With a disarmed calibration on both sides, a device answer missing shareUrl, missing documentId, missing structuredContent, or carrying another document's id each rejects BAD_GATEWAY, while psql shows the real write landed — no default, no rebuilt URL, no fallback to content[0].text. | AC-6 | edge_case | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t "BFF12-001 AC-6 a damaged device answer is BAD_GATEWAY, never a guessed default"` |

## READING LIST (canonical pattern first)

- `packages/web/server/device/mcp.ts` :157-192, 483-520, 526-575 — [PRIMARY] the failure taxonomy, fetchDocumentById's exact-bare-null rule, and callDeviceTool with the one-line collapse at :554 this task replaces
- `packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs` :1-460 (the private-stack boot and the tap), 869-910 (AC-5, the direct callDeviceTool caller whose BAD_GATEWAY literal must not move) — [PRIMARY PATTERN] for this lane
- `packages/platform/src/mcp/gateway.ts` :24-70 — the device's exact answer envelope: structuredContent when the result is an object, and on a throw `content:[{type:'text',text:JSON.stringify({code,message})}]` with `isError:true` and NO structuredContent; the code is the ALL-CAPS prefix before the first colon, else INTERNAL_SERVER_ERROR
- `packages/platform/src/mcp/executor.ts` :1880-1938 — share_document mints or returns the existing token idempotently and throws `NOT_FOUND: document does not exist`; unshare_document NULLs the column and returns two keys
- `packages/platform/src/tools/schemas/documents.ts` :40-70 — shareDocumentInputSchema's superRefine rejecting isPublic:false (the non-JSON -32602 leg) and the two output schemas
- `packages/platform/src/public-docs.ts` :1-14 — buildPublicShareUrl and the hardcoded PUBLIC_DOCS_ORIGIN constant: the device emits the production host even on a local stack, which is why the gate's literal URL holds with no deploy
- `packages/web/server/trpc/routers/documents.ts` :96-106 — documents.byId's existing NOT_FOUND literal `This document is not in your archive`, the one this task reuses so the operator meets one sentence
- `packages/web/lib/env.server.ts` :38-120 — getPublicDocsOrigin (what this module must NEVER call), getOriginBaseUrl and getDeviceMcpHeaders
- `packages/web/e2e/sprint-06/canonical-origin.spec.ts` :12-60, 355-370 — the neutered-binding precedent: the same built Worker booted WITHOUT PUBLIC_DOCS_ORIGIN, which AC-3 leg 3 reuses
- `packages/web/e2e/sprint-10/bff-010-filters.test.mjs` :225-240, 540-642 — swapping proxy.env between legs and the pass-through tap shape
- `packages/platform/src/db/connection.ts` :122-140 — assertHolocronNonprodDatabaseUrl: any database not named literally holocron_nonprod refuses EVERY MCP tool, reads included, and the refusal arrives as isError
- `.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/SPRINT.md` :gate steps 7, 8, 9, 11 — the gate steps this task makes runnable
- `.spec/prds/web-client/10-technical-requirements/04-api-design.md` :whole file — the share/unshare contract this hop feeds

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/server/device/mcp.ts (MODIFY — two new exported hops, two new fail-closed parsers, one new DeviceFailureFacts leg, and the isError branch at :554)
- packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs (NEW)
- .tmp/BFF12-001/** (NEW — RED/GREEN evidence and the tap log)

**WRITE-PROHIBITED**

- packages/platform/** (the device half is already correct; a device change forces the redeploy sprint 11 left unverified)
- packages/web/server/trpc/routers/documents.ts (BFF12-002 owns the mutations)
- packages/web/lib/env.server.ts
- packages/web/scripts/revoke-e2e-shared-document.mjs
- packages/web/e2e/sprint-11/** (sprint 11's landed lanes are the regression oracle and must run UNMODIFIED)
- packages/platform/src/db/fixtures/**, packages/platform/src/db/seed-e2e.ts (no seed change; E2E_SEED_VERSION stays 19)

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: shareDocumentOnDevice(id): Promise<{documentId: string, isPublic: true, shareToken: string, shareUrl: string}> — ONE share_document tools/call through callDeviceTool; shareUrl is the device's own bytes
- **provide**: unshareDocumentOnDevice(id): Promise<{documentId: string, isPublic: false}> — ONE unshare_document tools/call through callDeviceTool; exactly two keys, no fabricated shareToken/shareUrl
- **provide**: callDeviceTool now classifies a device isError whose content[0].text parses as JSON with code === 'NOT_FOUND' into TRPCError({code:'NOT_FOUND', message:'This document is not in your archive'}); every other isError keeps bad_response / BAD_GATEWAY
- **provide**: classifyDeviceFailure gains one leg: {kind:'not_found'} → {code:'NOT_FOUND', message:'This document is not in your archive'} — the calm literal documents.byId already shows for the same condition
- **consume**: callDeviceTool and the single StreamableHTTPClientTransport construction (LIB11-007, packages/web/server/device/mcp.ts:526-575) — the web bearer plus the Cloudflare Access pair ride together only because every hop routes through it
- **consume**: getDeviceMcpHeaders / getOriginBaseUrl (packages/web/lib/env.server.ts:64-120) — the credential tuple is consumed there and never returned as a value
- **consume**: classifyDeviceFailure / deviceError (SHELL08-001, mcp.ts:157-192) — the calm-literal taxonomy this task extends by exactly one leg
- **consume**: the device's share_document and unshare_document tools, already reachable by the web-scoped key today (live-probed 2026-09-19: tools/list under a web bearer returns 49 tools, both present, share_document's description byte-identical to the frozen promise) — this task needs NO device-side change
- **boundary_contract**: shareUrl is passed through VERBATIM — this module never constructs, rewrites, trims or re-derives a public URL, and contains no string that builds a docs.holocrnlib.com address
- **boundary_contract**: Unshare uses the unshare_document tool; share_document with isPublic:false is NEVER sent (the device's Zod superRefine rejects it at packages/platform/src/tools/schemas/documents.ts:46-54 with a non-JSON -32602 text)
- **boundary_contract**: share_document is called with exactly {documentId} — the deprecated isPublic key is never sent, not even as true
- **boundary_contract**: Only the device's error CODE is read. Its message, the origin URL, any Postgres diagnostic and any echo of the caller's input never reach the client and never reach an evidence file
- **boundary_contract**: Exactly ONE transport construction stays in the file; both new hops route through callDeviceTool so the Access pair keeps riding
- **boundary_contract**: revocationSlaSeconds is NOT produced here — the device returns no such field, and the constant is BFF12-002's, held in lockstep with packages/web/proxy.ts:157-158
- **boundary_contract**: Idempotence lives at the device (executor.ts:1895-1902 returns the existing token). The BFF adds no re-mint guard, no cache and no short-circuit: every call hops
- **boundary_contract**: structuredContent parsing is fail-closed in the parseDeviceRecord style — a missing, extra-typed or mismatched key is BAD_GATEWAY, never a `?? null`, never a `?? ''`, never a URL rebuilt from the token, never a fallback to content[0].text

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/SPRINT.md (steps 7, 8, 9, 11)
- .spec/prds/web-client/10-technical-requirements/04-api-design.md
- .spec/prds/web-client/07-uc-share.md (UC-SHARE-01)
- .spec/prds/web-client/11-e2e-testing-criteria.md (T-SHARE-001, T-SHARE-005)
- ~/Projects/brain/docs/mcp-rules/README.md

**Interaction notes**

- TAXONOMY: add `| { kind: "not_found" }` to DeviceFailureFacts, add `"NOT_FOUND"` to classifyDeviceFailure's code union, and add `case "not_found": return { code: "NOT_FOUND", message: "This document is not in your archive" };` — byte-identical to documents.ts:103.
- CLASSIFIER: `function deviceErrorFromResult(result: { content?: unknown }): TRPCError { const first = Array.isArray(result.content) ? result.content[0] : undefined; if (isRecord(first) && first.type === "text" && typeof first.text === "string") { try { const body: unknown = JSON.parse(first.text); if (isRecord(body) && body.code === "NOT_FOUND") return deviceError({ kind: "not_found" }); } catch { /* the SDK's -32602 text is not JSON — stays bad_response */ } } return deviceError({ kind: "bad_response" }); }` — ONLY `code` is read; `body.message` is never touched.
- COLLAPSE SITE: mcp.ts:554 becomes `if (result.isError === true) throw deviceErrorFromResult(result);` — same position, before any caller sees structuredContent, so all callers inherit one rule at one site. Nothing else in callDeviceTool moves.
- HOPS: `export async function shareDocumentOnDevice(id: string): Promise<DocumentShareResult> { const result = await callDeviceTool("share_document", { documentId: id }); return parseDeviceShare(result.structuredContent, id); }` and the unshare twin with `"unshare_document"` and parseDeviceUnshare. No isPublic key in either argument object.
- PARSERS (parseDeviceRecord discipline, separate checks so each miss fails on its own): parseDeviceShare refuses a non-record (which covers `structuredContent === undefined`), a documentId that is not a string or not === requestedId, an isPublic that is not the literal true, and a shareToken or shareUrl that is not a non-empty string. parseDeviceUnshare refuses a non-record, a mismatched documentId, and an isPublic that is not the literal false; it returns exactly two keys and copies nothing else.
- TYPES: `export type DocumentShareResult = { documentId: string; isPublic: true; shareToken: string; shareUrl: string };` and `export type DocumentUnshareResult = { documentId: string; isPublic: false };` — the literal-typed isPublic is what stops a padded or inverted shape compiling.
- LANE: follow mcp-011's boot verbatim, changed in two places — the tap also records the JSON-RPC request `method` / `params.name` / `params.arguments` and the RAW response bytes (request bodies carry only {documentId}; header VALUES are still never recorded), and it accepts a per-leg `arm` flag for AC-6. Drive the module with `await import('../../server/device/mcp.ts')` under getPlatformProxy, mutate and restore proxy.env in `finally` for AC-3.
- RED: write the lane first. AC-1, AC-2, AC-3 and AC-6 fail with `shareDocumentOnDevice is not a function`; AC-4's legs (a) and (b) fail with the observed BAD_GATEWAY instead of NOT_FOUND; AC-5 PASSES as a guard in RED, which is correct and expected — it pins today's behaviour so the GREEN step cannot move it. Capture all of it under .tmp/BFF12-001/cycle-1/red/.

**Pattern:** Fail-closed structuredContent parsing behind a single shared device-call helper, with the device's error taxonomy read by CODE only

**Pattern source:** `packages/web/server/device/mcp.ts:428-509 (parseDeviceRecord's separate checks and fetchDocumentById's exact-shape rule) and :157-192 (classifyDeviceFailure's one calm literal per leg)`

**Anti-pattern:** A second transport construction for the write path; building or re-deriving shareUrl from getPublicDocsOrigin, from a hardcoded host, or from the token; `?? null` / `?? ''` defaults on a missing device field; classifying on the device's message text instead of its code; passing the device's message, cause or Postgres diagnostic to the client; a BFF-side idempotence or re-mint guard; adding the deprecated isPublic key to either tools/call; unsharing via share_document with isPublic:false.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture its RED output under `.tmp/BFF12-001/cycle-1/red/`, then the minimum code to turn it GREEN, then refactor. Never write implementation before its RED is on disk.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (hops absent, collapse unfixed) | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs 2>&1 | tee .tmp/BFF12-001/cycle-1/red/lane.log` | AC-1, AC-2, AC-3 and AC-6 fail with `shareDocumentOnDevice is not a function`; AC-4 fails with code BAD_GATEWAY where NOT_FOUND is required; AC-5 passes as a guard. The log is committed under .tmp/BFF12-001/cycle-1/red/. |
| GREEN (lane) | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs` | exit code 0 and a summary line reading `0 fail` with 6 tests passing |
| Sprint 11 device-hop regression (the fourth, direct callDeviceTool caller) | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs` | exit code 0 and `0 fail` — in particular AC-5 (:871-905) still sees BAD_GATEWAY `The device sent a response we could not read` for callDeviceTool('get_document', {}) and the untouched bare-null shape for the absent id |
| Sprint 11 documents.byId regression (the read caller that owns the NOT_FOUND mapping) | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs` | exit code 0 and `0 fail` — documents.byId still answers NOT_FOUND from the router's own null mapping, not from the device hop |
| No URL construction in the module | `cd /Users/justinrich/Projects/holocron && grep -c 'holocrnlib' packages/web/server/device/mcp.ts; grep -c 'getPublicDocsOrigin' packages/web/server/device/mcp.ts; grep -c '/d/' packages/web/server/device/mcp.ts` | three lines reading exactly `0`, `0`, `0` |
| Credential rule | `cd /Users/justinrich/Projects/holocron && grep -rl 'bff12-001-lane-web-key-not-a-product-secret\|bff12-001-lane-access-id-not-a-product-secret\|bff12-001-lane-access-secret-not-a-product-secret' .tmp/BFF12-001/ | wc -l` | exactly `0` — no evidence file holds a lane credential VALUE |
| Web lint / typecheck / boundaries | `cd /Users/justinrich/Projects/holocron && pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/web/server/device/mcp.ts packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs && pnpm --filter @holocron/web typecheck && pnpm --filter @holocron/web fallow:boundaries` | exit code 0 from all three |
| Public-tree guard | `cd /Users/justinrich/Projects/holocron && pnpm --filter @holocron/web verify:public-tree` | exit code 0 — a server-only device module change adds nothing to the public tree |
| Scope | `cd /Users/justinrich/Projects/holocron && git diff --name-only` | a subset of WRITE-ALLOWED: packages/web/server/device/mcp.ts, packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs and paths under .tmp/BFF12-001/ — nothing under packages/platform/, nothing under packages/web/e2e/sprint-11/ |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: The whole change lives inside the BFF's MCP device client (packages/web/server/device/mcp.ts): two new tools/call hops through the one existing callDeviceTool, and a fix to that function's shared isError collapse. It is MCP protocol work — CallToolResult shapes, structuredContent parsing discipline, the device's own error envelope, and the web-scoped bearer riding beside the Cloudflare Access pair — not tRPC surface work (that is BFF12-002) and not UI work. mcp-planner live-probed every shape this task classifies against a real origin on a real Postgres.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/BFF12-001/cycle-N/`
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against REAL services, with its negative control demonstrably failing the stated way
- Every `verify` command selects this task's own test file
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED
- No contradiction with any settled sprint ruling in `SPRINT.md`'s Deferred section

## DEPENDENCIES

- Depends on: —
- Blocks: BFF12-002, EDGE12-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/mcp-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

human_test_hook: two-device-write-hops-and-the-not-found-classification (gate steps 7, 8, 9, 11).

CORRECTION TO THE BRIEF'S COUNT, stated rather than papered over: `packages/web/server/device/mcp.ts` has THREE exported read functions that call callDeviceTool — fetchDocumentById (:494), fetchDocumentList (:595), fetchDocumentSearch (:619) — over FOUR distinct answer shapes the device produces today (list structuredContent, search structuredContent, get_document's found record, and get_document's bare `content:[{type:'text',text:'null'}]`). The fourth CALLER is sprint 11's landed lane, which calls callDeviceTool directly at mcp-011-device-hop.test.mjs:871-905 and PINS the BAD_GATEWAY literal this task must not move. AC-5 covers all four shapes; the two sprint-11 lanes are run as verification gates rather than as AC verifies, because every AC verify must select this task's own file.

WHY THE NOT_FOUND LITERAL IS REUSED: documents.byId already answers `This document is not in your archive` for the same condition (packages/web/server/trpc/routers/documents.ts:103). Minting a second sentence for the device leg would show the operator two different messages for one fact, and a literal echoing the device's own `NOT_FOUND: document does not exist` would be hard to distinguish from a leak. One sentence, BFF-owned, asserted byte-exactly.

WHY AC-3 NEEDS THREE LEGS: a byte comparison against the device alone is weak — the harness binds PUBLIC_DOCS_ORIGIN to the same host the device's hardcoded constant emits, so a BFF that built the URL from env would produce matching bytes by accident. Leg 2 (decoy host) and leg 3 (binding deleted, the sprint-06 canonical-origin.spec.ts neutered-boot precedent) remove every env a constructing BFF could derive from; the source-text check closes the hardcoded-literal path. All three legs run against the real device with no request or response intercepted.

WHY AC-6 USES A DAMAGING TAP AND WHY THAT IS NOT A MOCK: share_document cannot be made to emit a half-shape by any legitimate input — its executor always returns the full object and the gateway always attaches it (packages/platform/src/mcp/gateway.ts:48-52) — so fail-closed parsing has no real input that exercises it. The device, the Postgres cluster, the token mint and the transport stay real and the real write still lands on every armed leg (asserted in psql); one named field of the answer bytes is damaged in flight, and a disarmed calibration brackets every armed leg so a broken tap cannot read as a pass. If the reviewer rejects the tap, the honest fallback is to DELETE AC-6 and record the fail-closed parsing as reviewer-read-only — not to replace it with a mocked transport.

SETTLED RULINGS CARRIED, NOT RE-OPENED: idempotence lives at the device (two shares, one token, one row — live-proved), so the BFF adds no guard; revocationSlaSeconds is BFF12-002's constant held in lockstep with packages/web/proxy.ts:157-158, never produced here; list_documents does not gain share fields; the seed is not changed and E2E_SEED_VERSION stays 19; risk 22 (the web key reaching all 49 device tools) is DEFERRED to security-reviewer and this task files nothing for it.

THE DATABASE NAME IS A TRAP WORTH REPEATING: the cluster is private and on a lane-allocated port, but the DATABASE is named literally `holocron_nonprod`. assertHolocronNonprodDatabaseUrl (packages/platform/src/db/connection.ts:122-140) refuses any other name for EVERY MCP tool, reads included, and returns the refusal as `isError: true` — which, under this task's own classifier, reads as a device fault rather than a misconfigured lane. Never :55412: terminal 1 holds that port for the length of the human gate.

## Amendments

- **Revise — ask-bff12-001-ac5 (2026-09-24).** Source: blocked report cycle 2 at checkpoint commit `c9815336d7a08083b361bcd5fb14bb39ebfa38e0`. AC-5 and TC-7 now pin the shapes a live lane observed on seed:e2e 19. No other acceptance criterion, test criterion, or verify command changes, and no locked gate step in SPRINT.md changes.
  - Documents 1-19 store `research_type` NULL and the seed writes no passages. `list_documents` returns `facets.researchType` `[]` while `facets.category` stays a non-empty array of strings and `facets.status` is `["published"]`, because `readDocumentFacets` drops nulls. `hybrid_search` for `inference` returns `results` `[]` and `totalResults` `0`, because `rrfHybridDocumentSearch` reads passages only; returned row ids stay in the device's order. `get_document` on `not-a-uuid` resolves `content` `[{"type":"text","text":"null"}]` with no `isError` and no `structuredContent`, the same bare null as an absent id, and does not reject, because `resolveDocumentUuid` returns null without a uuid cast.
  - Still required inside AC-5: the list is 19 with `totalCount` 19 and `nextCursor` null; category and status stay non-empty; document 12's record is unchanged; an absent id still resolves `null`; `callDeviceTool('get_document', {})` still rejects `BAD_GATEWAY` `The device sent a response we could not read`.
  - Not required: a non-empty `researchType`, a search hit, or `BAD_GATEWAY` from `get_document` on a non-uuid. AC-4 is unchanged: share and unshare on a non-uuid still reject `BAD_GATEWAY`.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "BFF12-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "share_hop_lane": {
   "description": "The mcp-011 private-stack boot (packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs:120-460), re-provisioned run-scoped for this lane with a BODY-reading pass-through tap: a lane-private Postgres 18 cluster on a lane-ALLOCATED free port (never the shared :5432, never the gate's :55412) whose DATABASE is named literally holocron_nonprod, seeded by the REAL `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` entrypoint; the REAL Hono origin (packages/platform/src/index.ts) under the lane web key, with HOLO_DANGEROUS_ALLOW_PROD_DB UNSET because the database name is legitimately holocron_nonprod; a lane-local pass-through tap in front of it (BFF -> tap -> origin) that forwards every request and response byte unchanged and records, per POST /mcp, the method, the path, the lowercase NAMES of the request headers (never a value), the JSON-RPC `method` and `params.name` / `params.arguments` from the request body, and the RAW response body bytes; and wrangler's local platform (getPlatformProxy) whose proxy.env binds ORIGIN_BASE_URL to the tap, HOLO_KEY_WEB to the lane key, CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET to lane placeholders and PUBLIC_DOCS_ORIGIN to the canonical https://docs.holocrnlib.com. The module under test is driven by `await import('../../server/device/mcp.ts')` \u2014 the real module, never a re-implementation.",
   "seed_method": "cli",
   "records": [
    "the seed CLI's own JSON line reports `\"ok\": true`, `\"seed_version\": 19`, `\"documents\": 19`, `\"document_assets\": 6`",
    "`select current_database() || ':' || current_setting('port')` prints `holocron_nonprod:<lane-allocated port>`",
    "document 19 `00000000-0000-4000-8000-b00000000013` titled `E2E Document 19 (general)`, committed token `share-e2e-revoked` \u2014 the corpus's designated sacrificial row (seed-e2e.ts:82, excluded from E2E_CIRCULATING_SHARE_TOKENS at :212-219); it is this lane's write subject",
    "document 12 `00000000-0000-4000-8000-b0000000000c` titled `Edge Inference Cost Curves`, committed token `share-e2e-figures` \u2014 this lane's READ-ONLY subject; it is never shared or unshared here",
    "the absent id `00000000-0000-4000-8000-b000000000ff` matches no row (mcp-011's ABSENT_DOCUMENT_ID)",
    "lane secrets are lane-scoped literals and never product values: web key `bff12-001-lane-web-key-not-a-product-secret`, Access placeholders `bff12-001-lane-access-id-not-a-product-secret` / `bff12-001-lane-access-secret-not-a-product-secret`; the lane FAILS if any of those VALUES appears in any file under .tmp/BFF12-001/",
    "tap log `.tmp/BFF12-001/tap.jsonl` holds one entry per POST /mcp with header NAMES only, the JSON-RPC method, params.name, params.arguments and the raw response bytes"
   ]
  },
  "decoy_public_docs_origin": {
   "description": "The same booted stack with proxy.env.PUBLIC_DOCS_ORIGIN changed between legs and restored in `finally` \u2014 the bff-010 setOriginBaseUrl / mcp-011 AC-4 precedent for mutating the live Worker env, and the sprint-06 canonical-origin.spec.ts precedent for booting the same build with the binding NEUTERED. Three legs over the same real device, the same real cluster and the same real token mint: (1) canonical `https://docs.holocrnlib.com`; (2) decoy `https://decoy-bff12-001-must-never-appear.invalid`; (3) the binding DELETED outright, so getPublicDocsOrigin() returns null and there is no env left for a constructing BFF to derive from. The seeded world is unchanged; no request or response is intercepted or rewritten on any leg.",
   "seed_method": "cli",
   "records": [
    "leg 1: proxy.env.PUBLIC_DOCS_ORIGIN === `https://docs.holocrnlib.com`",
    "leg 2: proxy.env.PUBLIC_DOCS_ORIGIN === `https://decoy-bff12-001-must-never-appear.invalid` \u2014 a host that resolves nowhere and shares no bytes with the canonical one",
    "leg 3: `Object.hasOwn(proxy.env, 'PUBLIC_DOCS_ORIGIN') === false`; getPublicDocsOrigin() returns null",
    "restore leg: the canonical value is put back in `finally` and a fourth calibration share answers the same four-key shape",
    "the device's buildPublicShareUrl is a hardcoded module constant (packages/platform/src/public-docs.ts:2,13) and reads none of these bindings, so the device's own bytes are identical across all three legs"
   ]
  },
  "shape_fault_tap": {
   "description": "The same lane whose pass-through tap is ARMED, for one designated leg at a time, to damage exactly one field of the device's JSON-RPC response body before forwarding it: delete `result.structuredContent.shareUrl`; delete `result.structuredContent.documentId`; delete `result.structuredContent` entirely; or rewrite `result.structuredContent.documentId` to a different seeded uuid. The device, the Postgres cluster, the token mint and the transport are all real and the real write still lands \u2014 only the answer bytes are damaged, because share_document cannot be made to emit a half-shape by any legitimate input (its executor always returns the full object and the gateway always attaches it, packages/platform/src/mcp/gateway.ts:48-52). Every armed leg is bracketed by a DISARMED calibration call through the same tap, so a tap that silently stopped working cannot be mistaken for a passing test.",
   "seed_method": "cli",
   "records": [
    "disarmed calibration: shareDocumentOnDevice resolves with `typeof shareUrl === 'string'` and host `https://docs.holocrnlib.com`",
    "armed legs available: `drop-shareUrl`, `drop-documentId`, `drop-structuredContent`, `swap-documentId`",
    "on every armed leg psql still shows the real write landed (`is_public = true` and a non-null share_token), proving the failure is the BFF's parse and not a device no-op",
    "the tap rewrites only the designated field; header names, status, content-type and every other byte are forwarded unchanged"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN share_hop_lane is booted and document 19 has been brought to is_public = false / share_token IS NULL through a real unshare_document tools/call WHEN shareDocumentOnDevice('00000000-0000-4000-8000-b00000000013') is called on the real module, then called a second time with no intervening unshare THEN each call resolves exactly {documentId, isPublic: true, shareToken, shareUrl} and nothing else, each hop puts exactly ONE tools/call named share_document on the wire carrying arguments {documentId} with no isPublic key, both calls return a byte-identical token (idempotence is the device's), and psql reads that same token back off the row",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs",
   "test_function": "BFF12-001 AC-1 one share_document tools/call answers the four-key result with the device's own shareUrl",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t \"BFF12-001 AC-1 one share_document tools/call answers the four-key result with the device's own shareUrl\"",
   "test_tier": "integration",
   "verification_service": "real Hono origin + real Postgres over the real MCP SDK client \u2014 packages/platform/src/index.ts on a lane-private Postgres 18 cluster named holocron_nonprod, seeded by the real holo seed:e2e CLI, behind a byte-recording pass-through tap, with the real server/device/mcp.ts module driven under getPlatformProxy's workerd env",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "topology": "single-node",
    "test_tier": "integration",
    "verification_service": "real Hono origin + real Postgres over the real MCP SDK client (lane-private holocron_nonprod cluster, byte-recording tap, real getPlatformProxy workerd env)",
    "negative_control": {
     "would_fail_if": [
      "the hop builds its own StreamableHTTPClientTransport instead of routing through callDeviceTool \u2014 the Cloudflare Access pair stops riding and no tap entry carries cf-access-client-id",
      "the BFF adds its own re-mint or caching guard, so the second share never reaches the device \u2014 a static cached token stands in for the hop and that hop records `0` tools/call messages",
      "share_document is called with `isPublic: true` 'for clarity', widening the wire shape past {documentId}",
      "the result is a stub assembled from the request rather than from the device answer \u2014 shareToken then fails to match the token psql reads off the row",
      "the parser tolerates a documentId other than the one asked for, so a record about another document passes as an answer"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "share_hop_lane",
      "action": {
       "actor": "bff",
       "steps": [
        "call unshareDocumentOnDevice('00000000-0000-4000-8000-b00000000013') to reach the start state, and confirm with psql that the row reads `f|NULL`",
        "record the tap's POST /mcp entry count, then call shareDocumentOnDevice('00000000-0000-4000-8000-b00000000013')",
        "read the tap entries added by that hop and psql `select is_public, share_token from documents where id='00000000-0000-4000-8000-b00000000013'`",
        "call shareDocumentOnDevice on the same id again with no intervening unshare and read the new tap entries"
       ]
      },
      "end_state": {
       "must_observe": [
        "`Object.keys(result).sort()` deep-equals `[\"documentId\",\"isPublic\",\"shareToken\",\"shareUrl\"]`",
        "`result.documentId === \"00000000-0000-4000-8000-b00000000013\"` and `result.isPublic === true`",
        "`result.shareToken` matches `^mcp-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`",
        "across the first hop exactly `1` JSON-RPC message with `method === \"tools/call\"`, its `params.name === \"share_document\"`, its `params.arguments` deep-equal to `{\"documentId\":\"00000000-0000-4000-8000-b00000000013\"}`",
        "psql prints exactly `t|` followed by `result.shareToken`",
        "the second call returns `shareToken` and `shareUrl` byte-identical to the first, and `select count(*) from documents where share_token = '<token>'` prints exactly `1`",
        "the second hop also records exactly `1` `tools/call` message named `share_document` \u2014 the BFF short-circuits nothing",
        "every POST /mcp tap entry across both hops carries the header names `authorization`, `cf-access-client-id` and `cf-access-client-secret`"
       ],
       "must_not_observe": [
        "an `isPublic` key in either hop's `params.arguments`",
        "more than one `tools/call` message in a single hop",
        "a `revocationSlaSeconds`, `content`, `structuredContent` or `isError` key on the returned object",
        "a second hop with `0` tools/call messages (a BFF-side idempotence guard)",
        "the lane web key or either Access placeholder VALUE in any file under `.tmp/BFF12-001/`"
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
   "description": "GIVEN share_hop_lane with document 19 left public by AC-1's leg (psql reads `t|mcp-<uuid>`) WHEN unshareDocumentOnDevice('00000000-0000-4000-8000-b00000000013') is called, then called a second time on the now-unshared document THEN each call resolves exactly {documentId, isPublic: false} and nothing else, each hop puts exactly ONE tools/call named unshare_document on the wire, zero tools/call messages named share_document appear anywhere in the hop, and psql reads exactly `f|NULL`",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs",
   "test_function": "BFF12-001 AC-2 unshare goes through unshare_document and answers two keys, never share_document with isPublic false",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t \"BFF12-001 AC-2 unshare goes through unshare_document and answers two keys, never share_document with isPublic false\"",
   "test_tier": "integration",
   "verification_service": "real Hono origin + real Postgres over the real MCP SDK client \u2014 the same lane-private holocron_nonprod cluster and byte-recording tap, with psql as the read-only oracle on the real column",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "topology": "single-node",
    "test_tier": "integration",
    "verification_service": "real Hono origin + real Postgres over the real MCP SDK client (lane-private holocron_nonprod cluster, byte-recording tap, read-only psql oracle)",
    "negative_control": {
     "would_fail_if": [
      "unshare is implemented as share_document with isPublic:false \u2014 the device's Zod superRefine (packages/platform/src/tools/schemas/documents.ts:46-54) refuses it with a non-JSON -32602 text and the hop 502s instead of unsharing",
      "the unshare result is padded with `shareToken: null, shareUrl: null` to make the two shapes symmetrical \u2014 a fabrication of fields the device never sent",
      "the write is a no-op or is only applied to is_public, leaving share_token populated, so a withdrawn document still authorises a stranger through selectPublicArticle (packages/platform/src/http/article.ts:41-45)",
      "the second unshare on an already-unshared document rejects instead of resolving the device's own already-unshared branch (executor.ts:1932-1934)"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "share_hop_lane",
      "action": {
       "actor": "bff",
       "steps": [
        "confirm with psql that document 19 reads `t|mcp-<uuid>`",
        "record the tap entry count, then call unshareDocumentOnDevice('00000000-0000-4000-8000-b00000000013')",
        "read the tap entries added by that hop and psql `select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000013'`",
        "call unshareDocumentOnDevice on the same id again, now already unshared"
       ]
      },
      "end_state": {
       "must_observe": [
        "`Object.keys(result).sort()` deep-equals `[\"documentId\",\"isPublic\"]`",
        "`result.documentId === \"00000000-0000-4000-8000-b00000000013\"` and `result.isPublic === false`",
        "across the hop exactly `1` `tools/call` message, `params.name === \"unshare_document\"`, `params.arguments` deep-equal to `{\"documentId\":\"00000000-0000-4000-8000-b00000000013\"}`",
        "psql prints exactly `f|NULL`",
        "`0` tools/call messages named `share_document` anywhere in this AC's tap slice",
        "the second unshare resolves the same two-key shape and psql still prints exactly `f|NULL`",
        "every POST /mcp entry carries the header names `authorization`, `cf-access-client-id` and `cf-access-client-secret`"
       ],
       "must_not_observe": [
        "a tools/call named `share_document` carrying `isPublic: false`",
        "a `shareToken` or `shareUrl` key on either unshare result",
        "psql reporting `t`, or a non-NULL share_token after the hop",
        "a count other than `0` from `select count(*) from documents where id='00000000-0000-4000-8000-b00000000013' and share_token is not null`",
        "a rejection on the second, already-unshared call"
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
   "description": "GIVEN decoy_public_docs_origin \u2014 the same real device, cluster and token mint, run three times with the Worker's PUBLIC_DOCS_ORIGIN binding set canonical, set to a decoy host, and deleted outright WHEN shareDocumentOnDevice runs once under each binding and the tap's recorded response bytes are read for each hop THEN all three return a shareUrl byte-identical to the shareUrl the device put on the wire, always `https://docs.holocrnlib.com/d/<token>`; the decoy host appears nowhere; leg 3 still returns a complete URL rather than a broken or thrown one; and the module source contains no string that could build that address",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs",
   "test_function": "BFF12-001 AC-3 shareUrl is the device's bytes under a canonical, a decoy and a deleted PUBLIC_DOCS_ORIGIN",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t \"BFF12-001 AC-3 shareUrl is the device's bytes under a canonical, a decoy and a deleted PUBLIC_DOCS_ORIGIN\"",
   "test_tier": "integration",
   "verification_service": "real Hono origin + real Postgres over the real MCP SDK client \u2014 the same lane, with proxy.env mutated between legs (the bff-010 / mcp-011 AC-4 precedent) and no request or response intercepted on any leg",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "topology": "single-node",
    "test_tier": "integration",
    "verification_service": "real Hono origin + real Postgres over the real MCP SDK client, with the Worker's PUBLIC_DOCS_ORIGIN binding swapped and deleted between legs",
    "negative_control": {
     "would_fail_if": [
      "the hop builds the URL from getPublicDocsOrigin() \u2014 leg 2 then returns the decoy host `https://decoy-bff12-001-must-never-appear.invalid/d/<token>`",
      "the hop builds the URL from an env that HAPPENS to match the device's constant \u2014 leg 3 deletes the binding entirely, so there is no matching env left and a constructing BFF returns `null/d/<token>`, `undefined/d/<token>`, a bare token, or throws",
      "the hop hardcodes `https://docs.holocrnlib.com/d/${token}` \u2014 the source-text check finds `holocrnlib` or `/d/` in packages/web/server/device/mcp.ts",
      "the hop re-derives the URL from the token it read and it coincidentally matches \u2014 the byte comparison is against the DEVICE's own recorded response bytes, not against a reconstruction, and legs 2 and 3 remove every source the BFF could derive from",
      "the hop normalises, trims or lowercases the URL, so the bytes differ from the wire by one character"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "decoy_public_docs_origin",
      "action": {
       "actor": "bff",
       "steps": [
        "leg 1: with proxy.env.PUBLIC_DOCS_ORIGIN === 'https://docs.holocrnlib.com', unshare then share document 19 and read the tap's recorded response bytes for that hop",
        "leg 2: set proxy.env.PUBLIC_DOCS_ORIGIN = 'https://decoy-bff12-001-must-never-appear.invalid', unshare then share again, and read the tap bytes",
        "leg 3: `delete proxy.env.PUBLIC_DOCS_ORIGIN` (getPublicDocsOrigin() now returns null), unshare then share again, and read the tap bytes",
        "restore the canonical value in `finally` and run a fourth calibration share",
        "read packages/web/server/device/mcp.ts with readFileSync and count the forbidden literals"
       ]
      },
      "end_state": {
       "must_observe": [
        "leg 1: `Buffer.compare(Buffer.from(result.shareUrl,'utf8'), Buffer.from(tappedShareUrl,'utf8')) === 0`",
        "leg 2: `result.shareUrl` still starts `https://docs.holocrnlib.com/d/mcp-` and is byte-equal to that leg's tapped shareUrl",
        "leg 3: `result.shareUrl` is the complete `https://docs.holocrnlib.com/d/` + `result.shareToken`, byte-equal to that leg's tapped shareUrl, with no throw",
        "all three legs: `result.shareUrl === 'https://docs.holocrnlib.com/d/' + result.shareToken` and `result.shareUrl.length === 70`",
        "`readFileSync('packages/web/server/device/mcp.ts','utf8')` contains `0` occurrences of `holocrnlib`, `0` of `getPublicDocsOrigin` and `0` of the literal `/d/`",
        "the restore leg: `proxy.env.PUBLIC_DOCS_ORIGIN === 'https://docs.holocrnlib.com'` again, and a fourth share answers `Object.keys(result).sort()` deep-equal to `[\"documentId\",\"isPublic\",\"shareToken\",\"shareUrl\"]` with `result.shareUrl` starting `https://docs.holocrnlib.com/d/mcp-` and `result.shareUrl.length === 70`"
       ],
       "must_not_observe": [
        "`decoy-bff12-001-must-never-appear.invalid` in any returned object, any thrown message, or any file under `.tmp/BFF12-001/`",
        "a shareUrl of `null/d/<token>`, `undefined/d/<token>`, `/d/<token>` or a bare token on leg 3",
        "any rejection on leg 2 or leg 3",
        "a non-`0` `Buffer.compare` between `result.shareUrl` and the device's recorded shareUrl on any leg"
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
   "description": "GIVEN share_hop_lane and four refusals the REAL device actually produces today WHEN share on an absent uuid, unshare on an absent uuid, share on the non-uuid string 'not-a-uuid', and a raw callDeviceTool('share_document', {}) are each driven to rejection THEN the two absent-uuid legs reject with TRPCError code NOT_FOUND carrying 'This document is not in your archive'; the non-uuid and the Zod -32602 legs reject with BAD_GATEWAY carrying 'The device sent a response we could not read'; and none of the four carries the device's message, its Postgres diagnostic, or an echo of the caller's input",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs",
   "test_function": "BFF12-001 AC-4 a device NOT_FOUND code becomes TRPCError NOT_FOUND and every other isError stays BAD_GATEWAY",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t \"BFF12-001 AC-4 a device NOT_FOUND code becomes TRPCError NOT_FOUND and every other isError stays BAD_GATEWAY\"",
   "test_tier": "integration",
   "verification_service": "real Hono origin + real Postgres over the real MCP SDK client \u2014 every refusal is the device's own, produced by real input against a real cluster; the tap records the device's raw isError body so the classifier's input is on the record",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "topology": "single-node",
    "test_tier": "integration",
    "verification_service": "real Hono origin + real Postgres over the real MCP SDK client, with the device's raw isError bodies captured by the byte-recording tap",
    "negative_control": {
     "would_fail_if": [
      "the classifier passes the device's message through \u2014 leg (c) then carries `invalid input syntax for type uuid: \"not-a-uuid\"`, a raw Postgres diagnostic echoing the caller's own input, to the browser",
      "the classifier treats EVERY isError as NOT_FOUND \u2014 legs (c) and (d) become 404s, so a disconnected or broken device and a rejected input both read to the operator as a missing document",
      "the JSON.parse of content[0].text is unguarded \u2014 leg (d)'s non-JSON `MCP error -32602: Input validation error:` text throws inside the classifier and the hop answers 500 instead of 502",
      "the classifier keys on the device's message substring `does not exist` instead of its `code` \u2014 update_document emits the same words at executor.ts:1859, so an unrelated tool's failure would silently become a 404",
      "the BFF pre-checks the uuid and never hops, so the device never refused at all \u2014 a static BFF-side 404 with the tap recording `0` tools/call messages for that leg"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "share_hop_lane",
      "action": {
       "actor": "bff",
       "steps": [
        "(a) call shareDocumentOnDevice('00000000-0000-4000-8000-b000000000ff') and capture the rejection",
        "(b) call unshareDocumentOnDevice('00000000-0000-4000-8000-b000000000ff') and capture the rejection",
        "(c) call shareDocumentOnDevice('not-a-uuid') and capture the rejection",
        "(d) call callDeviceTool('share_document', {}) and capture the rejection",
        "read the tap's recorded response body for leg (a) and the tools/call counts for all four"
       ]
      },
      "end_state": {
       "must_observe": [
        "(a) `error instanceof TRPCError`, `error.code === \"NOT_FOUND\"`, `error.message === \"This document is not in your archive\"`",
        "(b) `error.code === \"NOT_FOUND\"` and `error.message === \"This document is not in your archive\"`",
        "(c) `error.code === \"BAD_GATEWAY\"` and `error.message === \"The device sent a response we could not read\"`",
        "(d) `error.code === \"BAD_GATEWAY\"` and `error.message === \"The device sent a response we could not read\"`",
        "leg (a)'s tapped device body carries `content[0].text` byte-exactly `{\"code\":\"NOT_FOUND\",\"message\":\"NOT_FOUND: document does not exist\"}` with `isError: true` and no `structuredContent` key \u2014 so the classifier read `code` from that exact text and discarded `message`",
        "each of the four legs records at least `1` `tools/call` message on the wire: the refusal came from the device, not from a BFF pre-check",
        "for all four: `error.message` contains none of `NOT_FOUND:`, `does not exist`, `invalid input syntax`, `not-a-uuid`, `Input validation error`, `-32602`, `b000000000ff`"
       ],
       "must_not_observe": [
        "BAD_GATEWAY on leg (a) or leg (b) \u2014 today's shared collapse",
        "NOT_FOUND on leg (c) or leg (d)",
        "the literal `invalid input syntax for type uuid` or `not-a-uuid` in any thrown message or any file under `.tmp/BFF12-001/`",
        "a `cause` on any of the four TRPCErrors carrying the device body",
        "a rejection whose code is `INTERNAL_SERVER_ERROR` (an unguarded JSON.parse throwing inside the classifier)",
        "`0` `tools/call` messages on any of the four legs \u2014 a BFF-side pre-check answering in the device's place"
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
   "description": "GIVEN share_hop_lane with the classifier change landed in callDeviceTool WHEN every read path that routes through callDeviceTool is exercised over every answer shape the device actually produces on seed:e2e 19: list_documents, hybrid_search for `inference`, get_document found, get_document's bare-null not-found for an absent uuid, get_document's bare-null resolution for a non-uuid, and the raw callDeviceTool('get_document', {}) refusal sprint 11's landed lane pins THEN each answers exactly what it answered before the classifier existed \u2014 on seed:e2e 19 the list is 19 with totalCount 19 and nextCursor null, facets.category is a non-empty array of strings, facets.researchType is `[]`, and facets.status is `[\"published\"]`; search.results.length and search.totalResults are `0` with row ids in the device's order; fetchDocumentById on an absent id still resolves `null` rather than throwing NOT_FOUND, so documents.byId keeps owning that mapping; callDeviceTool('get_document', {}) still rejects BAD_GATEWAY with the same calm literal; and callDeviceTool('get_document', {documentId:'not-a-uuid'}) resolves the same bare-null content as an absent id, with no isError, and does not reject",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs",
   "test_function": "BFF12-001 AC-5 the inherited read paths answer exactly what they answered before",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t \"BFF12-001 AC-5 the inherited read paths answer exactly what they answered before\"",
   "test_tier": "integration",
   "verification_service": "real Hono origin + real Postgres over the real MCP SDK client \u2014 the same 19-document seeded world (seed:e2e 19), with the device's real list, zero-hit search, found-record, bare-null answers for an absent id and a non-uuid, and the empty-args isError answer, all exercised through the unchanged exported read functions",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "topology": "single-node",
    "test_tier": "integration",
    "verification_service": "real Hono origin + real Postgres over the real MCP SDK client on the seeded 19-document world",
    "negative_control": {
     "would_fail_if": [
      "the classifier is applied to get_document's bare `content:[{type:'text',text:'null'}]` answer, turning a not-found read into a thrown NOT_FOUND and moving the mapping out of documents.byId (packages/web/server/trpc/routers/documents.ts:99-105)",
      "the isError check is moved after the structuredContent read, so a read caller parses an error body as a record",
      "the unguarded JSON.parse makes callDeviceTool('get_document', {}) reject INTERNAL_SERVER_ERROR instead of BAD_GATEWAY, breaking sprint 11's landed mcp-011 AC-5 assertion at mcp-011-device-hop.test.mjs:893-901",
      "NOT_FOUND is keyed on the message substring `does not exist`, so a future read tool's unrelated failure silently becomes a 404",
      "the list or search parsers gain a static default while the file is open \u2014 an empty `facets: []` in place of the device's facet object, a non-empty researchType in place of the device's `[]`, a fabricated search hit in place of `results` length `0` and `totalResults` `0`, or a `totalCount` derived from `rows.length` instead of the device's own count",
      "callDeviceTool throws BAD_GATEWAY for get_document on 'not-a-uuid', instead of resolving the device's bare content text `null` with no isError"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "share_hop_lane",
      "action": {
       "actor": "bff",
       "steps": [
        "call fetchDocumentList({limit: 20, cursor: null, filters: {}})",
        "call fetchDocumentSearch({query: 'inference', limit: 10, filters: {}})",
        "call fetchDocumentById('00000000-0000-4000-8000-b0000000000c') \u2014 document 12, read only, never shared or unshared by this lane",
        "call fetchDocumentById('00000000-0000-4000-8000-b000000000ff') \u2014 the absent id",
        "call callDeviceTool('get_document', {}) and capture the rejection",
        "call callDeviceTool('get_document', {documentId: 'not-a-uuid'}) and inspect the resolved value",
        "call callDeviceTool('get_document', {documentId: '00000000-0000-4000-8000-b000000000ff'}) and inspect the resolved value"
       ]
      },
      "end_state": {
       "must_observe": [
        "`list.documents.length === 19`, `list.totalCount === 19`, `list.nextCursor === null`, `list.facets.category` is a non-empty array of strings and deep-equals the device's own `structuredContent.facets.category`, `list.facets.researchType` deep-equals `[]` and deep-equals the device's own `structuredContent.facets.researchType`, and `list.facets.status` deep-equals `[\"published\"]` and deep-equals the device's own `structuredContent.facets.status`",
        "`search.results.length === 0`, `search.totalResults === 0`, `typeof search.searchMethod === 'string'`, and the returned row ids in order deep-equal the device's own `structuredContent.results` ids in order, read from the tap",
        "`byId.id === '00000000-0000-4000-8000-b0000000000c'` and `byId.title === 'Edge Inference Cost Curves'`, with `shareToken === 'share-e2e-figures'` and `shareUrl === 'https://docs.holocrnlib.com/d/share-e2e-figures'`",
        "`fetchDocumentById('00000000-0000-4000-8000-b000000000ff')` resolves the value `null` \u2014 it does not throw",
        "`callDeviceTool('get_document', {})` rejects `TRPCError` `BAD_GATEWAY` `The device sent a response we could not read`, and the message contains no `Input validation error`",
        "`callDeviceTool('get_document', {documentId:'not-a-uuid'})` resolves and does not reject, with `content` deep-equal to `[{\"type\":\"text\",\"text\":\"null\"}]`, `Object.hasOwn(result,'structuredContent') === false`, and `result.isError !== true`",
        "`callDeviceTool('get_document', {documentId: ABSENT})` resolves with `content` deep-equal to `[{\"type\":\"text\",\"text\":\"null\"}]` and `Object.hasOwn(result,'structuredContent') === false`"
       ],
       "must_not_observe": [
        "`fetchDocumentById` on the absent id throwing anything at all, and in particular a NOT_FOUND",
        "`callDeviceTool('get_document', {})` rejecting any code other than `BAD_GATEWAY`, or `callDeviceTool('get_document', {documentId:'not-a-uuid'})` rejecting",
        "`INTERNAL_SERVER_ERROR` from any read leg",
        "`list.documents.length` other than 19, a `totalCount` derived from `documents.length`, `list.facets.category` or `list.facets.status` defaulted to the empty `[]`, or `list.facets.researchType` equal to anything but the device's own `[]`",
        "a re-ordered, re-ranked or filtered search result set"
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
   "description": "GIVEN shape_fault_tap \u2014 the same real device, cluster and token mint, whose pass-through tap damages exactly one field of the device's response on one designated leg at a time, each armed leg bracketed by a disarmed calibration call WHEN shareDocumentOnDevice runs disarmed, then once with shareUrl dropped, once with documentId dropped, once with structuredContent dropped entirely, and once with documentId rewritten to a different seeded uuid THEN the disarmed calls resolve the four-key result and every armed call rejects with BAD_GATEWAY 'The device sent a response we could not read' \u2014 never a null, an empty string, or a URL rebuilt from the token",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs",
   "test_function": "BFF12-001 AC-6 a damaged device answer is BAD_GATEWAY, never a guessed default",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t \"BFF12-001 AC-6 a damaged device answer is BAD_GATEWAY, never a guessed default\"",
   "test_tier": "integration",
   "verification_service": "real Hono origin + real Postgres over the real MCP SDK client \u2014 the device, the cluster, the token mint and the transport are all real and the write really lands on every armed leg; only one named field of the answer bytes is damaged in flight, because share_document cannot be made to emit a half-shape by any legitimate input",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "topology": "single-node",
    "test_tier": "integration",
    "verification_service": "real Hono origin + real Postgres over the real MCP SDK client, with a single named field damaged in flight by the lane's own pass-through tap and a disarmed calibration bracketing every armed leg",
    "negative_control": {
     "would_fail_if": [
      "the parser uses a static `?? null` or `?? ''` default for shareUrl, so a damaged answer resolves as an empty or broken link the operator copies and sends to a recipient",
      "the parser rebuilds the URL from shareToken when shareUrl is missing \u2014 the one thing the shareUrl-verbatim contract forbids",
      "the parser falls back to `content[0].text` when structuredContent is absent, reading a write answer out of the canonical text blob",
      "the parser accepts a documentId other than the one asked for, so a record about a different document passes as this document's share result",
      "the tap is armed for every leg, so the calibration is vacuous and a stub tap that stopped working reads as a pass"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "shape_fault_tap",
      "action": {
       "actor": "bff",
       "steps": [
        "disarmed calibration: unshare then share document 19 through the tap and keep the resolved result",
        "arm `drop-shareUrl`, unshare then share, and capture the rejection",
        "arm `drop-documentId`, unshare then share, and capture the rejection",
        "arm `drop-structuredContent`, unshare then share, and capture the rejection",
        "arm `swap-documentId` to '00000000-0000-4000-8000-b0000000000c', unshare then share, and capture the rejection",
        "after each armed leg, read psql `select is_public, share_token from documents where id='00000000-0000-4000-8000-b00000000013'`",
        "disarm and run a closing calibration share"
       ]
      },
      "end_state": {
       "must_observe": [
        "both calibration calls resolve with `Object.keys(result).sort()` deep-equal to `[\"documentId\",\"isPublic\",\"shareToken\",\"shareUrl\"]` and `result.shareUrl` starting `https://docs.holocrnlib.com/d/mcp-`",
        "`drop-shareUrl`: `error instanceof TRPCError`, `error.code === \"BAD_GATEWAY\"`, `error.message === \"The device sent a response we could not read\"`",
        "`drop-documentId`: the same code and the same literal",
        "`drop-structuredContent`: the same code and the same literal",
        "`swap-documentId`: the same code and the same literal",
        "after every armed leg psql prints `t|mcp-` followed by a uuid \u2014 the real write landed, so the failure is the BFF's parse and not a device no-op",
        "the closing calibration, tap disarmed, resolves `Object.keys(result).sort()` deep-equal to `[\"documentId\",\"isPublic\",\"shareToken\",\"shareUrl\"]` with `result.shareUrl.length === 70`, and psql prints `t|mcp-` followed by a uuid"
       ],
       "must_not_observe": [
        "any armed leg RESOLVING",
        "a result carrying an empty or defaulted shareUrl (`shareUrl: null`, `shareUrl: \"\"`), or a shareUrl equal to `'https://docs.holocrnlib.com/d/' + shareToken` assembled by the BFF on the `drop-shareUrl` leg",
        "a `NOT_FOUND` code on any armed leg",
        "a resolved result on `swap-documentId` carrying document 12's id"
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
   "description": "One shareDocumentOnDevice call puts exactly one tools/call named share_document on the wire with arguments {documentId} and no isPublic key, and returns exactly the four keys documentId/isPublic/shareToken/shareUrl.",
   "maps_to_ac": "AC-1",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t \"BFF12-001 AC-1 one share_document tools/call answers the four-key result with the device's own shareUrl\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "Two consecutive shares with no intervening unshare return a byte-identical shareToken and shareUrl, psql counts exactly one row holding that token, and the second hop still records one tools/call \u2014 the device owns idempotence and the BFF adds no guard.",
   "maps_to_ac": "AC-1",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t \"BFF12-001 AC-1 one share_document tools/call answers the four-key result with the device's own shareUrl\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "unshareDocumentOnDevice calls the unshare_document tool, returns exactly {documentId, isPublic:false}, leaves psql reading f|NULL, and records zero tools/call messages named share_document.",
   "maps_to_ac": "AC-2",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t \"BFF12-001 AC-2 unshare goes through unshare_document and answers two keys, never share_document with isPublic false\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "Under a decoy PUBLIC_DOCS_ORIGIN and under no PUBLIC_DOCS_ORIGIN at all, shareUrl is still byte-identical to the device's recorded response bytes and still reads https://docs.holocrnlib.com/d/<token>; the decoy host appears in no returned object and no evidence file.",
   "maps_to_ac": "AC-3",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t \"BFF12-001 AC-3 shareUrl is the device's bytes under a canonical, a decoy and a deleted PUBLIC_DOCS_ORIGIN\""
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "packages/web/server/device/mcp.ts, read from disk by the lane, contains zero occurrences of holocrnlib, zero of getPublicDocsOrigin and zero of the literal /d/.",
   "maps_to_ac": "AC-3",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t \"BFF12-001 AC-3 shareUrl is the device's bytes under a canonical, a decoy and a deleted PUBLIC_DOCS_ORIGIN\""
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "An absent uuid through share and through unshare each reject TRPCError NOT_FOUND 'This document is not in your archive', while a non-uuid and a Zod -32602 each reject BAD_GATEWAY 'The device sent a response we could not read'; no leg's message carries NOT_FOUND:, invalid input syntax, not-a-uuid, Input validation error or -32602.",
   "maps_to_ac": "AC-4",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t \"BFF12-001 AC-4 a device NOT_FOUND code becomes TRPCError NOT_FOUND and every other isError stays BAD_GATEWAY\""
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "fetchDocumentList answers 19 rows with totalCount 19 and nextCursor null, facets.category a non-empty array of strings, facets.researchType [], and facets.status [\"published\"]; fetchDocumentSearch for inference returns results length 0 and totalResults 0 with row ids in the device's order; fetchDocumentById returns document 12's record; fetchDocumentById on the absent id still resolves null rather than throwing; callDeviceTool('get_document', {}) still rejects BAD_GATEWAY with sprint 11's exact literal; and callDeviceTool('get_document', {documentId:'not-a-uuid'}) resolves content [{\"type\":\"text\",\"text\":\"null\"}] with no isError and no structuredContent, and does not reject.",
   "maps_to_ac": "AC-5",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t \"BFF12-001 AC-5 the inherited read paths answer exactly what they answered before\""
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "With a disarmed calibration on both sides, a device answer missing shareUrl, missing documentId, missing structuredContent, or carrying another document's id each rejects BAD_GATEWAY, while psql shows the real write landed \u2014 no default, no rebuilt URL, no fallback to content[0].text.",
   "maps_to_ac": "AC-6",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs -t \"BFF12-001 AC-6 a damaged device answer is BAD_GATEWAY, never a guessed default\""
  }
 ]
}
-->

## Handoff

```json
{
  "task": "BFF12-001",
  "commit_sha": "c9815336d7a08083b361bcd5fb14bb39ebfa38e0",
  "done": "Landed in packages/web/server/device/mcp.ts on c9815336d7a08083b361bcd5fb14bb39ebfa38e0, merged to main as 60719a9219a06eeb3efe4a2a6aa8b5d538f8e35d: shareDocumentOnDevice and unshareDocumentOnDevice each make one tools/call through callDeviceTool, and a device NOT_FOUND code becomes the archive 404 while every other isError stays BAD_GATEWAY. The lane is packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs. The plan did not know seed 19's real shapes: documents 1-19 store research_type NULL so list_documents facets.researchType is [] (readDocumentFacets drops nulls) while category has strings and status is [\"published\"]; the default path writes no passages so hybrid_search for inference returns results [] and totalResults 0; get_document on a non-uuid resolves content [{\"type\":\"text\",\"text\":\"null\"}] with no isError because resolveDocumentUuid returns null without a uuid cast. callDeviceTool('get_document', {}) still rejects BAD_GATEWAY. AC-5 and TC-7 were revised after this commit to pin those shapes, and the reviewer approved c9815336 against that revised contract.",
  "deviations": [],
  "concerns": [],
  "findings": [],
  "scope_impact": [],
  "feedback": []
}
```
