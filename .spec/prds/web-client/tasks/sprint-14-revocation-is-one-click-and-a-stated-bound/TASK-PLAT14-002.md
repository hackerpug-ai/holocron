# PLAT14-002 — Give the real-zone revocation lane its world: one reusable production canary document, created once and read by status, that EDGE14-002 shares and unshares over the host, never a document the operator gave out

> Sprint: [`sprint-14-revocation-is-one-click-and-a-stated-bound`](./SPRINT.md) · Sequence: 14 · Wave: A
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P0
> Status: ⬜ Pending
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
Proposed By: mastra-planner

## BACKGROUND

**Problem.** EDGE14-002 must measure the 60-second bound on docs.holocrnlib.com with a REAL revocation (T-SHARE-012), and a real revocation is permanent: whatever document it unshares loses its link for good. No production document exists that is safe to unshare, and the production keys live only on the holocron host (PLAT13-002: only fingerprints leave it).

**Why it matters.** Without a purpose-made canary, the only real-zone proof would publish a document the operator did not choose (nextjs's rejected option b), or it would never run. CAP-EDGE-01's own real-service proof says 'publish a canary document'. Permanent revocation is what makes one canary enough: unshare nulls the token (executor.ts:1996-1999), so every share after an unshare mints a never-used mcp-<uuid>.

**Current.** `node packages/web/scripts/revocation-canary.mjs create` prints `Error: Cannot find module '/Users/justinrich/Projects/holocron/packages/web/scripts/revocation-canary.mjs'` (gate step 38 RED). .tmp/PLAT14-002/canary.json is absent, so gate steps 39 and 42 end with `ERROR:  invalid input syntax for type uuid: ""`. Production (read-only, 2026-09-30): 1803 documents, 66 public, 0 private rows holding a token, 0 documents with the canary title.

**Desired.** One script with four one-line subcommands. Every device call runs on the host. There is one private canary, forever, which EDGE14-002 and gate steps 38-43 reuse, and a production-opt-in lane that proves the script without warming the zone.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST make every production call ON the holocron host: pipe the host payload over `ssh -o BatchMode=yes holocron` to /Users/holocron/.bun/bin/bun inside the running release tree (container label io.holocron.source-revision → /Users/holocron/Projects/holocron/.tmp/releases/<rev>/src), reading HOLO_KEY_WEB from HOLO_SECRETS_PATH=/Users/holocron/Projects/holocron/services/platform/config/secrets.yaml inside the payload; the key never reaches this Mac, and at most a keyFingerprint is printed.
- NEVER: NEVER act on any document other than the one recorded in .tmp/PLAT14-002/canary.json, and only after get_document returns that id with exactly the title `Holocron revocation canary (safe to ignore)`. Never test the guard with an operator document: a broken guard would publish it. The foreign-record case uses a random v4 uuid.
- NEVER: NEVER fetch the canary's public URL, warm or poll the zone, or re-share for timing in this task: that is EDGE14-002's lane (ruling E). Never run this lane while EDGE14-002's lane runs, because both toggle the one canary.
- STRICTLY: STRICTLY gate the lane: the first statement of every test throws `set HOLO_REVOCATION_LIVE=1 to run this lane against production` unless HOLO_REVOCATION_LIVE is `1` and CI is not `true`; no test.skip, it.skip or .todo anywhere.
- STRICTLY: STRICTLY print exactly one stdout line per subcommand, with the pinned keys in the pinned order; every refusal goes to stderr with exit 1 and an empty stdout.

## SPECIFICATION

**Objective:** Give EDGE14-002 and gate steps 38-43 one reusable, private production canary, with a four-command script that creates it once, reads it, shares it and unshares it on the holocron host, so the 60-second bound can be measured on docs.holocrnlib.com without ever revoking a link the operator gave out.

**Success state:** Gate step 38 prints `{"documentId":"<id>","created":true|false}` then exactly `{"documentId":"<id>","created":false}` then `<id>`; gate step 39 prints `{"documentId":"<id>","title":"Holocron revocation canary (safe to ignore)","isPublic":false,"link":null}` then `f|NULL`; gate step 42 prints `{"documentId":"<id>","isPublic":false,"wasPublic":false}`, the same status line, then `0|1`; `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs` prints `6 pass` and `0 fail`; production holds exactly 1 document titled `Holocron revocation canary (safe to ignore)`; and .tmp/PLAT14-002/canary.json is committed so EDGE14-002's worktree can read it.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **production_archive** (recorded_external): The operator's production device on the holocron host, release `199515f3ba430d3183deac243bb3a7f2c3e3c3f3` (container label io.holocron.source-revision; .tmp/PLAT13-002/deploy.json), reached by `ssh -o BatchMode=yes holocron`. Measured read-only on 2026-09-30.
  - `select count(*), count(*) filter (where is_public) from documents` printed `1803|66`
  - `select count(*) filter (where not coalesce(is_public,false) and share_token is not null) from documents` printed `0`
  - `select count(*) from documents where title = 'Holocron revocation canary (safe to ignore)'` printed `0` (no canary yet)
- **canary_recorded** (public_api): The one canary, created by `node packages/web/scripts/revocation-canary.mjs create` through the real store_document on the production /mcp, and recorded in .tmp/PLAT14-002/canary.json as {documentId,title,createdAt}. At rest it is private with no token. Its body contains `This page exists only to prove that unsharing takes effect within sixty seconds.`.
  - `jq -r .documentId .tmp/PLAT14-002/canary.json` prints a uuid
  - psql `select is_public, coalesce(share_token,'NULL') from documents where id = '<canary id>'` prints `f|NULL`
  - psql `select count(*) from documents where title = 'Holocron revocation canary (safe to ignore)'` prints `1`
- **absent_record** (cli): REVOCATION_CANARY_RECORD points at `absent.json` inside a fresh mkdtemp directory, where no file exists.
  - `test -e "$REVOCATION_CANARY_RECORD"` exits `1`
- **foreign_record** (cli): REVOCATION_CANARY_RECORD points at a temp record naming a random v4 uuid, with the canary title copied in, that no production document holds. It is never an operator document. The guard must trust the host's get_document answer, not the record's title.
  - psql `select count(*) from documents where id = '<random uuid>'` prints `0`
  - the temp record's title field reads `Holocron revocation canary (safe to ignore)`
- **ungated_children** (cli): Two `bun test` children of this lane: one with HOLO_REVOCATION_LIVE removed from its env, and one with HOLO_REVOCATION_LIVE=1 and CI=true.
  - child (a) env lacks HOLO_REVOCATION_LIVE
  - child (b) env has `HOLO_REVOCATION_LIVE=1` and `CI=true`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — create makes exactly one canary on production and is idempotent

**GIVEN** production_archive, holding either no canary record (the first run ever) or canary_recorded; if status shows the canary public (a crashed earlier run), the lane unshares it first  
**WHEN** the lane runs `node packages/web/scripts/revocation-canary.mjs create` twice as node children  
**THEN** each run prints exactly one JSON line with the same documentId, the second is exactly `{"documentId":"<id>","created":false}`, .tmp/PLAT14-002/canary.json holds that id and the title `Holocron revocation canary (safe to ignore)`, production psql counts exactly 1 document with that title, and its row reads `f|NULL`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs` |
| Test function | `PLAT14-002 AC-1` |
| Tier | `integration` |
| Verification service | real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs |
| Surface policy | `None` |
| Verify | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t "PLAT14-002 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs
- **negative control** — would fail if:
  - create ignores the record and calls store_document every run (the idempotent branch removed), so the title count reads `2`
  - create is a stub that prints a static uuid without calling store_document, so psql finds `0` rows
  - the record write is omitted, so the second run stores a second canary
- **evidence**: db_query (capture required: True)
- **case 1** — start `production_archive` · actor: api_client
  - step: `node packages/web/scripts/revocation-canary.mjs create` (first child)
  - step: `node packages/web/scripts/revocation-canary.mjs create` (second child)
  - step: `jq -r .documentId,.title .tmp/PLAT14-002/canary.json`
  - step: psql over ssh: `select count(*) from documents where title = 'Holocron revocation canary (safe to ignore)'`
  - step: psql over ssh: `select is_public, coalesce(share_token,'NULL') from documents where id = '<canary id>'`
  - must_observe: second line exactly `{"documentId":"<id>","created":false}` with the first line's id
  - must_observe: record documentId `===` the printed id and record title `Holocron revocation canary (safe to ignore)`
  - must_observe: psql title count `1`
  - must_observe: psql canary row `f|NULL`
  - must_not_observe: title count `2` or more
  - must_not_observe: title count `0` (nothing was stored)
  - must_not_observe: two different documentIds
  - must_not_observe: an empty stdout line

</details>

### AC-2 — status reads the canary at rest from the production host

**GIVEN** canary_recorded, private with no link  
**WHEN** the lane runs `node packages/web/scripts/revocation-canary.mjs status` and reads the canary's row with SELECT-only psql over ssh  
**THEN** stdout is exactly `{"documentId":"<id>","title":"Holocron revocation canary (safe to ignore)","isPublic":false,"link":null}` on one line with exit 0, and psql prints `f|NULL` (gate step 39)

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs` |
| Test function | `PLAT14-002 AC-2` |
| Tier | `integration` |
| Verification service | real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs |
| Surface policy | `None` |
| Verify | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t "PLAT14-002 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs
- **negative control** — would fail if:
  - status prints a hardcoded object without calling get_document, so it disagrees with psql after a share
  - the title guard is removed, so status answers for a record that is not the canary
  - stdout carries a second line (a debug log), which EDGE14-002's one-line parser rejects
- **evidence**: stdout (capture required: True)
- **case 1** — start `canary_recorded` · actor: api_client
  - step: `node packages/web/scripts/revocation-canary.mjs status`
  - step: psql over ssh: `select is_public, coalesce(share_token,'NULL') from documents where id = '<canary id>'`
  - must_observe: stdout exactly `{"documentId":"<id>","title":"Holocron revocation canary (safe to ignore)","isPublic":false,"link":null}`
  - must_observe: exit `0` and exactly `1` stdout line
  - must_observe: psql `f|NULL`
  - must_not_observe: `"isPublic":true`
  - must_not_observe: a `link` other than `null`
  - must_not_observe: an empty stdout
  - must_not_observe: a `Bearer ` string or a key value in stdout or stderr

</details>

### AC-3 — share and unshare act on the canary alone: a fresh mcp link, then withdrawn, then a no-op

**GIVEN** canary_recorded at `f|NULL`  
**WHEN** the lane runs `node packages/web/scripts/revocation-canary.mjs share`, reads psql, then runs `unshare` twice, reading psql after each; it never fetches the link and never touches the zone, and a finally block runs `unshare` again  
**THEN** share prints exactly one line matching `^https://docs\.holocrnlib\.com/d/mcp-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$` whose token equals psql's share_token (`t|<token>`); the first unshare prints `{"documentId":"<id>","isPublic":false,"wasPublic":true}` and psql reads `f|NULL`; the second prints `{"documentId":"<id>","isPublic":false,"wasPublic":false}` with exit 0 (gate step 42's first line)

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs` |
| Test function | `PLAT14-002 AC-3` |
| Tier | `integration` |
| Verification service | real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs |
| Surface policy | `None` |
| Verify | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t "PLAT14-002 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs
- **negative control** — would fail if:
  - share prints a static or rebuilt URL instead of the device's shareUrl, so the printed token and psql disagree
  - unshare is a no-op, so psql stays `t|<token>` after it
  - an already-private unshare exits 1 (the idempotent branch removed)
  - wasPublic is hardcoded `true`
- **evidence**: db_query (capture required: True)
- **case 1** — start `canary_recorded` · actor: api_client
  - step: `node packages/web/scripts/revocation-canary.mjs share`
  - step: psql over ssh: `select is_public, coalesce(share_token,'NULL') from documents where id = '<canary id>'`
  - step: `node packages/web/scripts/revocation-canary.mjs unshare`, then psql again
  - step: `node packages/web/scripts/revocation-canary.mjs unshare` again
  - step: finally: `unshare` (idempotent) and `status` shows `"isPublic":false`
  - must_observe: share line matches `^https://docs\.holocrnlib\.com/d/mcp-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`
  - must_observe: psql `t|<the printed token>` between share and unshare
  - must_observe: first unshare `"wasPublic":true`, then psql `f|NULL`
  - must_observe: second unshare `"wasPublic":false` with exit `0`
  - must_not_observe: psql `t|` after the first unshare
  - must_not_observe: exit `1` on the already-private unshare
  - must_not_observe: a second stdout line from share
  - must_not_observe: no token on the row between share and unshare (`f|NULL` there)

</details>

### AC-4 — permanent revocation leaves no dormant link anywhere on the production host

**GIVEN** production_archive after AC-3's round trip left the canary private  
**WHEN** the lane runs the read-only invariant query of gate step 42 over ssh  
**THEN** psql prints exactly `0|1`: 0 private documents hold a share token, and the recorded canary is 1 private row with no token

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs` |
| Test function | `PLAT14-002 AC-4` |
| Tier | `integration` |
| Verification service | real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs |
| Surface policy | `None` |
| Verify | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t "PLAT14-002 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs
- **negative control** — would fail if:
  - unshare omits `share_token = null`, so the canary stays private while holding its token and the query reads `1|0`
  - the record names a document that is absent, so the second number is `0`
  - a stub returns a static string instead of querying Postgres
- **evidence**: db_query (capture required: True)
- **case 1** — start `production_archive` · actor: api_client
  - step: psql over ssh: `select count(*) filter (where not coalesce(is_public,false) and share_token is not null), count(*) filter (where id = '<canary id>' and not is_public and share_token is null) from documents`
  - must_observe: psql exactly `0|1`
  - must_not_observe: `1|0`
  - must_not_observe: a first number other than `0`
  - must_not_observe: an empty psql result

</details>

### AC-5 — the guards refuse before any write when there is no record, or when the record is not the canary

**GIVEN** absent_record, then foreign_record  
**WHEN** the lane runs `status`, `share` and `unshare` with REVOCATION_CANARY_RECORD at the absent path, then `share` with it at the foreign record  
**THEN** each absent-record run exits 1 with an empty stdout and a stderr containing `run: node packages/web/scripts/revocation-canary.mjs create`; the foreign run exits 1 with a stderr containing `is not the revocation canary`; psql counts 0 rows for the random uuid, and the real canary still reads `f|NULL`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs` |
| Test function | `PLAT14-002 AC-5` |
| Tier | `integration` |
| Verification service | real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs |
| Surface policy | `None` |
| Verify | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t "PLAT14-002 AC-5"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs
- **negative control** — would fail if:
  - the absent-record guard is removed, so share reaches the host with an empty id
  - the title guard is removed, so a recorded id that is not the canary would be shared (which is why it is never tested against an operator document)
  - the refusal is swallowed and the script exits 0 with empty output
- **evidence**: stdout (capture required: True)
- **case 1** — start `absent_record` · actor: api_client
  - step: `REVOCATION_CANARY_RECORD=<tmp>/absent.json node packages/web/scripts/revocation-canary.mjs status`, then `share`, then `unshare`
  - step: `REVOCATION_CANARY_RECORD=<tmp>/foreign.json node packages/web/scripts/revocation-canary.mjs share`
  - step: psql over ssh: `select count(*) from documents where id = '<random uuid>'` and the canary row
  - must_observe: absent-record runs: exit `1` three times, and stderr contains `run: node packages/web/scripts/revocation-canary.mjs create`
  - must_observe: foreign run: exit `1`, and stderr contains `is not the revocation canary`
  - must_observe: psql random-uuid count `0`; canary row `f|NULL`
  - must_not_observe: exit `0` from any guarded run
  - must_not_observe: any stdout line from a refused run (stdout must be empty)
  - must_not_observe: the canary row `t|` after the refused share

</details>

### AC-6 — the lane never touches production without its flag, and never in CI

**GIVEN** ungated_children  
**WHEN** the lane spawns itself over the whole file (a) with HOLO_REVOCATION_LIVE removed and (b) with HOLO_REVOCATION_LIVE=1 and CI=true  
**THEN** both children exit non-zero with `0 pass` and `6 fail`, each printing `set HOLO_REVOCATION_LIVE=1 to run this lane against production` 6 times, with no `(skip)` or `(todo)` and no revocation-canary.mjs output line

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs` |
| Test function | `PLAT14-002 AC-6` |
| Tier | `integration` |
| Verification service | real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs |
| Surface policy | `None` |
| Verify | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t "PLAT14-002 AC-6"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs
- **negative control** — would fail if:
  - the first-statement gate is removed, so an ungated run spawns ssh before throwing
  - the gate ignores CI, so a CI runner with a leaked flag touches production
  - tests are skipped (test.skip) instead of failing, so an ungated run reports green
- **evidence**: stdout (capture required: True)
- **case 1** — start `ungated_children` · actor: api_client
  - step: spawn `bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs` with HOLO_REVOCATION_LIVE removed
  - step: spawn `bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs` with HOLO_REVOCATION_LIVE=1 and CI=true
  - step: read the lane source for skip and todo calls
  - must_observe: child (a): `0 pass`, `6 fail`, refusal count `6`
  - must_observe: child (b) with `CI=true`: `0 pass`, `6 fail`, refusal count `6`
  - must_observe: the lane source holds `0` occurrences of `test.skip`, `it.skip` and `.todo`
  - must_not_observe: `(skip)` or `(todo)` in either child
  - must_not_observe: exit `0` from either child
  - must_not_observe: a `{"documentId"` line in either child's output
  - must_not_observe: an empty child output

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The second create prints created false with the documentId the first create printed. | AC-1 | happy_path | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t "PLAT14-002 AC-1"` |
| TC-2 | Production holds exactly 1 document titled 'Holocron revocation canary (safe to ignore)' after two creates. | AC-1 | happy_path | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t "PLAT14-002 AC-1"` |
| TC-3 | status prints isPublic false and link null when the canary is private. | AC-2 | happy_path | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t "PLAT14-002 AC-2"` |
| TC-4 | The production row for the recorded canary reads f\|NULL at rest. | AC-2 | happy_path | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t "PLAT14-002 AC-2"` |
| TC-5 | share prints exactly one line matching the docs.holocrnlib.com mcp-<uuid v4> link shape. | AC-3 | edge_case | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t "PLAT14-002 AC-3"` |
| TC-6 | The production row's share_token equals the token share printed. | AC-3 | edge_case | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t "PLAT14-002 AC-3"` |
| TC-7 | unshare prints wasPublic true when the canary was public. | AC-3 | edge_case | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t "PLAT14-002 AC-3"` |
| TC-8 | unshare prints wasPublic false with exit 0 when the canary is already private. | AC-3 | edge_case | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t "PLAT14-002 AC-3"` |
| TC-9 | Production counts 0 private documents holding a share token after the canary round trip. | AC-4 | edge_case | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t "PLAT14-002 AC-4"` |
| TC-10 | status exits 1 with a stderr naming create when the record file is absent. | AC-5 | error | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t "PLAT14-002 AC-5"` |
| TC-11 | share exits 1 when the record names a uuid that is not the canary. | AC-5 | error | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t "PLAT14-002 AC-5"` |
| TC-12 | Every lane test throws 'set HOLO_REVOCATION_LIVE=1 to run this lane against production' when HOLO_REVOCATION_LIVE is unset. | AC-6 | error | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t "PLAT14-002 AC-6"` |
| TC-13 | Every lane test throws the same refusal when CI is true with HOLO_REVOCATION_LIVE set. | AC-6 | error | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t "PLAT14-002 AC-6"` |

## READING LIST (canonical pattern first)

- `.tmp/PLAT13-002/host-probe.mjs` :1-60 — the host payload pattern: ssh BatchMode, `bun -e "$(cat)"` inside the release tree, keys read from the host store, fingerprints only, /usr/local/bin/docker by absolute path
- `packages/platform/tests/integration/sprint-13/device-release-live.test.ts` :60-110, 225-245 — runSsh/pipeSsh wrappers and the host-store parser (HOLO_KEY_WEB / HOLO_KEY_MCP)
- `packages/web/scripts/lib/platform-mcp-call.mjs` :1-200 — mcpCallTool / keyFingerprint with throwOnError: dependency-free and present in the release tree at 199515f3b, so the host payload imports it by absolute path instead of a third copy
- `packages/web/scripts/mint-e2e-share-link.mjs` :1-70 — the sibling driver's honesty contract and its stated one-throwaway-per-run residue (this task leaves one ever)
- `packages/web/e2e/sprint-13/edge13-deploy-live.test.mjs` :1-84, 386-420 — the bun production lane shape: gate as the first statement of every test, and the ungated self-run AC
- `packages/platform/src/mcp/executor.ts` :1683-1712, 1936-1999 — get_document's shape (title, isPublic, shareUrl only when public) and share/unshare
- `packages/platform/src/tools/schemas/documents.ts` :9-22 — store_document input {title, content, metadata?} and output {documentId, title, ...}

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/scripts/revocation-canary.mjs (NEW)
- .tmp/PLAT14-002/ (NEW)
- packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs (NEW)

**WRITE-PROHIBITED**

- packages/platform/** (no device change and no device release)
- packages/web/scripts/lib/platform-mcp-call.mjs, mint-e2e-share-link.mjs and revoke-e2e-shared-document.mjs (reused, never edited)
- packages/web/e2e/sprint-14/edge14-002-real-zone-revocation-live.test.mjs (EDGE14-002's lane)
- any production document other than the recorded canary
- the holocron host's release tree and secret store (read over ssh only)

## CAPABILITY CHAIN

- **touches**: CAP-EDGE-01
- **provide**: production-revocation-canary: revocation-canary.mjs create|status|share|unshare (one-line outputs pinned for EDGE14-002); one private canary document on the production device; a fresh public link per share after an unshare
- **consume**: production device /mcp store_document, get_document, share_document, unshare_document (release 199515f3b) over ssh holocron
- **boundary_contract**: stdout is exactly one line per subcommand and is the interface EDGE14-002 parses: `share` prints only the device's shareUrl; `create` prints `{"documentId","created"}`; `status` prints `{"documentId","title","isPublic","link"}`; `unshare` prints `{"documentId","isPublic":false,"wasPublic"}`; every refusal goes to stderr with exit 1 and an empty stdout
- **boundary_contract**: the production web key never leaves the holocron host: the host payload reads it from the host store and at most a keyFingerprint is printed
- **boundary_contract**: status, share and unshare act only on the documentId recorded in .tmp/PLAT14-002/canary.json, and only after get_document on the host returns that id with exactly the title `Holocron revocation canary (safe to ignore)`
- **boundary_contract**: share and unshare go through the same share_document / unshare_document executors the BFF's Library row calls (web key class), so an unshare nulls the token and the next share mints a never-used mcp-<uuid>

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/10-technical-requirements/09-capability-chains.md (CAP-EDGE-01 real-service proof)
- .spec/prds/web-client/07-uc-share.md (UC-SHARE-03 AC-3; operator decision 2026-09-30)
- .spec/prds/web-client/tasks/sprint-14-revocation-is-one-click-and-a-stated-bound/SPRINT.md (gate steps 38-43; rulings D and E)

**Interaction notes**

- CLI: `node packages/web/scripts/revocation-canary.mjs <create|status|share|unshare>`; any other argument prints usage to stderr and exits 2. The record path defaults to `<repo>/.tmp/PLAT14-002/canary.json`; REVOCATION_CANARY_RECORD overrides it (used only by AC-5).
- HOST CALL: `spawnSync('ssh', ['-o','BatchMode=yes','holocron', remote], {input: HOST_PAYLOAD})`, where remote resolves the running revision with `/usr/local/bin/docker inspect holocron-production-mastra-1` (label io.holocron.source-revision), cds into `/Users/holocron/Projects/holocron/.tmp/releases/<rev>/src`, and runs `CANARY_ACTION=<a> CANARY_DOCUMENT_ID=<uuid or empty> HOLO_SECRETS_PATH=... /Users/holocron/.bun/bin/bun -e "$(cat)"`. Validate the uuid against a strict regex on the Mac before it enters the remote string.
- HOST PAYLOAD: parse the store (device-release-live.test.ts:234-244 regex), then `await import(process.cwd() + '/packages/web/scripts/lib/platform-mcp-call.mjs')` and call mcpCallTool({originUrl:'https://holocron.tail011a51.ts.net:44111', mcpKey: HOLO_KEY_WEB, name, args, throwOnError:true}). Print ONE JSON line `{ok, action, documentId, title, isPublic, shareUrl, wasPublic, created, keyFingerprint}` or `{ok:false, reason}`; the Mac maps it to the pinned one-line output.
- CREATE: record present and get_document returns the canary title → created:false and no write. Record present but the document is absent or its title differs → exit 1 (`recorded canary <id> is not the revocation canary on production — refusing to create a second`). Record absent → store_document({title:'Holocron revocation canary (safe to ignore)', content:'# Holocron revocation canary (safe to ignore)\n\nThis page exists only to prove that unsharing takes effect within sixty seconds. It is safe to ignore.'}) → write {documentId,title,createdAt} → created:true.
- GUARD for status/share/unshare: no record → exit 1 with stderr `no canary recorded at <path> — run: node packages/web/scripts/revocation-canary.mjs create`; get_document null or title not exactly `Holocron revocation canary (safe to ignore)` → exit 1 with stderr `<id> is not the revocation canary — refusing`. Both before any share_document or unshare_document call.
- UNSHARE: wasPublic comes from get_document.isPublic read just before unshare_document; the device's own idempotent branch answers the already-private case.
- LANE PSQL: `ssh -o BatchMode=yes holocron "/usr/local/bin/docker exec holocron-production-postgres-1 psql -U holocron -d holocron -tAc \"<sql>\""`, SELECT only, with the uuid regex-validated before interpolation. Evidence under .tmp/PLAT14-002/green/AC-N.json carries ids, statuses, booleans and token SHAPES only, never a token or key value.

**Pattern:** A host-side production driver: a Mac wrapper pipes a small payload over BatchMode ssh to the host's own bun, which reads the key from the host store and calls the device's /mcp. It acts on one recorded, title-checked document only, with a one-line stdout contract for its consumer lane.

**Pattern source:** `.tmp/PLAT13-002/host-probe.mjs:1-60 and packages/platform/tests/integration/sprint-13/device-release-live.test.ts:60-110`

**Anti-pattern:** Copying HOLO_KEY_WEB or HOLO_KEY_MCP to the Mac or printing it. Picking a production document by recency or by search (nextjs's rejected option b). Creating a throwaway per run (one residue per run). Testing the title guard with a real operator document. Fetching or warming the canary link here (EDGE14-002's job). Multi-line stdout or JSON pretty-printing (EDGE14-002 parses one line). A local-origin fallback when ssh fails: fail closed, never substitute.

## AGENT INSTRUCTIONS (TDD Flow)

Write the lane FIRST (gate as the first statement of every test), then capture RED 1 and RED 2 under `.tmp/PLAT14-002/cycle-1/red/`. Then write the script. The first GREEN run of AC-1 performs the ONE intended production write that creates the canary. Run it once, confirm psql's title count is `1`, and commit .tmp/PLAT14-002/canary.json with `git add -f` in the same commit as the script (EDGE14-002 runs in its own worktree and reads that file). Every later run reuses the canary. If `ssh -o BatchMode=yes holocron` fails (tailnet down, host asleep), STOP and report BLOCKED with the ssh stderr. Never point the script at a local origin to get green. Never run this lane while EDGE14-002's lane runs.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED 1 (the script does not exist) | `node packages/web/scripts/revocation-canary.mjs create` | `Error: Cannot find module '<repo>/packages/web/scripts/revocation-canary.mjs'`, exit 1 (gate step 38's TODAY); saved to .tmp/PLAT14-002/cycle-1/red/script-absent.log |
| RED 2 (the lane before the script) | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs` | exit 1 with AC-1..AC-5 failing on the missing script; saved to .tmp/PLAT14-002/cycle-1/red/lane-before-script.log |
| GREEN ungated (never touches production) | `env -u HOLO_REVOCATION_LIVE bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs` | exit 1 with `0 pass`, `6 fail` and `set HOLO_REVOCATION_LIVE=1 to run this lane against production` printed 6 times |
| GREEN live | `HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs` | `6 pass` and `0 fail` |
| gate step 38 | `node packages/web/scripts/revocation-canary.mjs create; node packages/web/scripts/revocation-canary.mjs create; jq -r .documentId .tmp/PLAT14-002/canary.json` | `{"documentId":"<id>","created":true\|false}`, then exactly `{"documentId":"<id>","created":false}`, then `<id>` |
| gate step 39 | `node packages/web/scripts/revocation-canary.mjs status; ssh -o BatchMode=yes holocron "/usr/local/bin/docker exec holocron-production-postgres-1 psql -U holocron -d holocron -tAc \"select is_public, coalesce(share_token,'NULL') from documents where id = '$(jq -r .documentId .tmp/PLAT14-002/canary.json)'\""` | `{"documentId":"<id>","title":"Holocron revocation canary (safe to ignore)","isPublic":false,"link":null}` then `f\|NULL` |
| gate step 42 (run after EDGE14-002's lane when both have landed) | `node packages/web/scripts/revocation-canary.mjs unshare; node packages/web/scripts/revocation-canary.mjs status; ssh -o BatchMode=yes holocron "/usr/local/bin/docker exec holocron-production-postgres-1 psql -U holocron -d holocron -tAc \"select count(*) filter (where not coalesce(is_public,false) and share_token is not null), count(*) filter (where id = '$(jq -r .documentId .tmp/PLAT14-002/canary.json)' and not is_public and share_token is null) from documents\""` | `{"documentId":"<id>","isPublic":false,"wasPublic":false}`, the status line, then `0\|1` |
| canary record committed (EDGE14-002's worktree needs it) | `git ls-files .tmp/PLAT14-002/canary.json` | prints `.tmp/PLAT14-002/canary.json` (force-added; .tmp is gitignored) |
| no key in evidence | `grep -rElI 'Bearer [A-Za-z0-9]' .tmp/PLAT14-002` | no output |
| lint + typecheck + boundaries (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error scripts/revocation-canary.mjs e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs && pnpm --filter @holocron/web typecheck && pnpm --filter @holocron/web fallow:boundaries` | exit 0 |
| scope | `git diff --name-only main...` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The canary is a production-device world object reached over the holocron host's own /mcp, the mastra suite's surface (PLAT13-002 host-probe and device-release-live precedent: every production call runs on the host and only fingerprints leave it). INFRA supporting task: no locked flow replays it, so every AC is task-local on its own production-opt-in lane (flow_ref null); it has TC-N criteria and real behaviour, so tdd_mode is red_first.

## EVIDENCE GATES

- RED 1 and RED 2 logs under `.tmp/PLAT14-002/cycle-1/red/`; the GREEN ungated and live logs and per-AC JSON under `.tmp/PLAT14-002/green/`
- .tmp/PLAT14-002/canary.json committed (force-added) with {documentId,title,createdAt}
- Gate steps 38, 39 and 42 run verbatim with their outputs captured
- No key value, no Bearer string, no stub, no mock and no skipped test anywhere in the diff or the evidence

## REVIEW CRITERIA

- The script cannot reach share_document or unshare_document for any id other than the recorded canary: the reviewer reads the guard order and re-runs AC-5
- No production key reaches the Mac: the reviewer greps the script for key reads outside the host payload, and the evidence for Bearer strings
- stdout is exactly one line per subcommand (EDGE14-002's parser contract)
- Production holds exactly 1 document titled `Holocron revocation canary (safe to ignore)` after the reviewer's own AC-1 re-run
- Scope held: `git diff --name-only main...` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: none
- Blocks: EDGE14-002

## CODING STANDARDS

- AGENTS.md
- packages/web/AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/RED-FIRST-TEST-GATE.md

## NOTES

WRITE_ALLOWED_ADDED: packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs — the task's own production-opt-in proof lane (TASK-LOCAL PROOF rule): the consolidated write_allowed carried no test file. It is gated by `set HOLO_REVOCATION_LIVE=1 to run this lane against production` as the first statement of every test, like EDGE14-002, and it also refuses when CI is `true`. No CI workflow runs `bun test` over packages/web/e2e (ci-fast runs `pnpm test:unit`; e2e-web runs Playwright `*.spec.ts` only), so it never runs in CI. || OWNERSHIP (ruling E): EDGE14-002 owns share → warm → unshare → poll → re-share → finally-unshare, and the canary's gate steps here never share. This lane's AC-3 does ONE share → unshare → unshare round trip with no GET of the link and no zone contact, only to prove the script's two write subcommands before EDGE14-002 depends on them. The minted token lives for seconds, is never fetched, and is withdrawn permanently. || WORLD: one private production document, `Holocron revocation canary (safe to ignore)`, is the only residue, ever. It is visible in the operator's /library as an unshared row. Gate step 43 (person-only) uses it for the real-zone UI unshare. || PRODUCTION WRITES: create (once ever) and the AC-3 round trip, all on the canary. No other production document is read beyond a title check of the recorded id, and none is written. || LATENT: the device's reuse branch (executor.ts:1955-1966) does not check is_public; AC-4's `0|1` and gate step 42 pin the invariant that keeps it unreachable in production. || human_test_hook: canary-link-dies-on-real-zone

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version":"1","task_id":"PLAT14-002","tdd_mode":"red_first","verification_policy":{"requires_tests":true,"requires_red_evidence":true,"requires_seeded_evidence":true},"fixtures":{"production_archive":{"description":"The operator's production device on the holocron host, release `199515f3ba430d3183deac243bb3a7f2c3e3c3f3` (container label io.holocron.source-revision; .tmp/PLAT13-002/deploy.json), reached by `ssh -o BatchMode=yes holocron`. Measured read-only on 2026-09-30.","seed_method":"recorded_external","records":["`select count(*), count(*) filter (where is_public) from documents` printed `1803|66`","`select count(*) filter (where not coalesce(is_public,false) and share_token is not null) from documents` printed `0`","`select count(*) from documents where title = 'Holocron revocation canary (safe to ignore)'` printed `0` (no canary yet)"]},"canary_recorded":{"description":"The one canary, created by `node packages/web/scripts/revocation-canary.mjs create` through the real store_document on the production /mcp, and recorded in .tmp/PLAT14-002/canary.json as {documentId,title,createdAt}. At rest it is private with no token. Its body contains `This page exists only to prove that unsharing takes effect within sixty seconds.`.","seed_method":"public_api","records":["`jq -r .documentId .tmp/PLAT14-002/canary.json` prints a uuid","psql `select is_public, coalesce(share_token,'NULL') from documents where id = '<canary id>'` prints `f|NULL`","psql `select count(*) from documents where title = 'Holocron revocation canary (safe to ignore)'` prints `1`"]},"absent_record":{"description":"REVOCATION_CANARY_RECORD points at `absent.json` inside a fresh mkdtemp directory, where no file exists.","seed_method":"cli","records":["`test -e \"$REVOCATION_CANARY_RECORD\"` exits `1`"]},"foreign_record":{"description":"REVOCATION_CANARY_RECORD points at a temp record naming a random v4 uuid, with the canary title copied in, that no production document holds. It is never an operator document. The guard must trust the host's get_document answer, not the record's title.","seed_method":"cli","records":["psql `select count(*) from documents where id = '<random uuid>'` prints `0`","the temp record's title field reads `Holocron revocation canary (safe to ignore)`"]},"ungated_children":{"description":"Two `bun test` children of this lane: one with HOLO_REVOCATION_LIVE removed from its env, and one with HOLO_REVOCATION_LIVE=1 and CI=true.","seed_method":"cli","records":["child (a) env lacks HOLO_REVOCATION_LIVE","child (b) env has `HOLO_REVOCATION_LIVE=1` and `CI=true`"]}},"requirements":[{"id":"AC-1","type":"acceptance_criterion","primary":true,"description":"GIVEN production_archive, holding either no canary record (the first run ever) or canary_recorded; if status shows the canary public (a crashed earlier run), the lane unshares it first WHEN the lane runs `node packages/web/scripts/revocation-canary.mjs create` twice as node children THEN each run prints exactly one JSON line with the same documentId, the second is exactly `{\"documentId\":\"<id>\",\"created\":false}`, .tmp/PLAT14-002/canary.json holds that id and the title `Holocron revocation canary (safe to ignore)`, production psql counts exactly 1 document with that title, and its row reads `f|NULL`","flow_ref":null,"test_file":"packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs","test_function":"PLAT14-002 AC-1","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t \"PLAT14-002 AC-1\"","test_tier":"integration","verification_service":"real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs","unit_test_justified":null,"surface_policy":null,"scenario":{"primary":true,"tier":"visible","test_tier":"integration","verification_service":"real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs","topology":"single-node","negative_control":{"would_fail_if":["create ignores the record and calls store_document every run (the idempotent branch removed), so the title count reads `2`","create is a stub that prints a static uuid without calling store_document, so psql finds `0` rows","the record write is omitted, so the second run stores a second canary"]},"evidence":{"artifact_type":"db_query","required_capture":true},"cases":[{"start_ref":"production_archive","action":{"actor":"api_client","steps":["`node packages/web/scripts/revocation-canary.mjs create` (first child)","`node packages/web/scripts/revocation-canary.mjs create` (second child)","`jq -r .documentId,.title .tmp/PLAT14-002/canary.json`","psql over ssh: `select count(*) from documents where title = 'Holocron revocation canary (safe to ignore)'`","psql over ssh: `select is_public, coalesce(share_token,'NULL') from documents where id = '<canary id>'`"]},"end_state":{"must_observe":["second line exactly `{\"documentId\":\"<id>\",\"created\":false}` with the first line's id","record documentId `===` the printed id and record title `Holocron revocation canary (safe to ignore)`","psql title count `1`","psql canary row `f|NULL`"],"must_not_observe":["title count `2` or more","title count `0` (nothing was stored)","two different documentIds","an empty stdout line"]}}]},"maps_to_ac":null},{"id":"AC-2","type":"acceptance_criterion","primary":false,"description":"GIVEN canary_recorded, private with no link WHEN the lane runs `node packages/web/scripts/revocation-canary.mjs status` and reads the canary's row with SELECT-only psql over ssh THEN stdout is exactly `{\"documentId\":\"<id>\",\"title\":\"Holocron revocation canary (safe to ignore)\",\"isPublic\":false,\"link\":null}` on one line with exit 0, and psql prints `f|NULL` (gate step 39)","flow_ref":null,"test_file":"packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs","test_function":"PLAT14-002 AC-2","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t \"PLAT14-002 AC-2\"","test_tier":"integration","verification_service":"real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs","unit_test_justified":null,"surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"integration","verification_service":"real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs","topology":"single-node","negative_control":{"would_fail_if":["status prints a hardcoded object without calling get_document, so it disagrees with psql after a share","the title guard is removed, so status answers for a record that is not the canary","stdout carries a second line (a debug log), which EDGE14-002's one-line parser rejects"]},"evidence":{"artifact_type":"stdout","required_capture":true},"cases":[{"start_ref":"canary_recorded","action":{"actor":"api_client","steps":["`node packages/web/scripts/revocation-canary.mjs status`","psql over ssh: `select is_public, coalesce(share_token,'NULL') from documents where id = '<canary id>'`"]},"end_state":{"must_observe":["stdout exactly `{\"documentId\":\"<id>\",\"title\":\"Holocron revocation canary (safe to ignore)\",\"isPublic\":false,\"link\":null}`","exit `0` and exactly `1` stdout line","psql `f|NULL`"],"must_not_observe":["`\"isPublic\":true`","a `link` other than `null`","an empty stdout","a `Bearer ` string or a key value in stdout or stderr"]}}]},"maps_to_ac":null},{"id":"AC-3","type":"acceptance_criterion","primary":false,"description":"GIVEN canary_recorded at `f|NULL` WHEN the lane runs `node packages/web/scripts/revocation-canary.mjs share`, reads psql, then runs `unshare` twice, reading psql after each; it never fetches the link and never touches the zone, and a finally block runs `unshare` again THEN share prints exactly one line matching `^https://docs\\.holocrnlib\\.com/d/mcp-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$` whose token equals psql's share_token (`t|<token>`); the first unshare prints `{\"documentId\":\"<id>\",\"isPublic\":false,\"wasPublic\":true}` and psql reads `f|NULL`; the second prints `{\"documentId\":\"<id>\",\"isPublic\":false,\"wasPublic\":false}` with exit 0 (gate step 42's first line)","flow_ref":null,"test_file":"packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs","test_function":"PLAT14-002 AC-3","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t \"PLAT14-002 AC-3\"","test_tier":"integration","verification_service":"real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs","unit_test_justified":null,"surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"integration","verification_service":"real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs","topology":"single-node","negative_control":{"would_fail_if":["share prints a static or rebuilt URL instead of the device's shareUrl, so the printed token and psql disagree","unshare is a no-op, so psql stays `t|<token>` after it","an already-private unshare exits 1 (the idempotent branch removed)","wasPublic is hardcoded `true`"]},"evidence":{"artifact_type":"db_query","required_capture":true},"cases":[{"start_ref":"canary_recorded","action":{"actor":"api_client","steps":["`node packages/web/scripts/revocation-canary.mjs share`","psql over ssh: `select is_public, coalesce(share_token,'NULL') from documents where id = '<canary id>'`","`node packages/web/scripts/revocation-canary.mjs unshare`, then psql again","`node packages/web/scripts/revocation-canary.mjs unshare` again","finally: `unshare` (idempotent) and `status` shows `\"isPublic\":false`"]},"end_state":{"must_observe":["share line matches `^https://docs\\.holocrnlib\\.com/d/mcp-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`","psql `t|<the printed token>` between share and unshare","first unshare `\"wasPublic\":true`, then psql `f|NULL`","second unshare `\"wasPublic\":false` with exit `0`"],"must_not_observe":["psql `t|` after the first unshare","exit `1` on the already-private unshare","a second stdout line from share","no token on the row between share and unshare (`f|NULL` there)"]}}]},"maps_to_ac":null},{"id":"AC-4","type":"acceptance_criterion","primary":false,"description":"GIVEN production_archive after AC-3's round trip left the canary private WHEN the lane runs the read-only invariant query of gate step 42 over ssh THEN psql prints exactly `0|1`: 0 private documents hold a share token, and the recorded canary is 1 private row with no token","flow_ref":null,"test_file":"packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs","test_function":"PLAT14-002 AC-4","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t \"PLAT14-002 AC-4\"","test_tier":"integration","verification_service":"real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs","unit_test_justified":null,"surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"integration","verification_service":"real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs","topology":"single-node","negative_control":{"would_fail_if":["unshare omits `share_token = null`, so the canary stays private while holding its token and the query reads `1|0`","the record names a document that is absent, so the second number is `0`","a stub returns a static string instead of querying Postgres"]},"evidence":{"artifact_type":"db_query","required_capture":true},"cases":[{"start_ref":"production_archive","action":{"actor":"api_client","steps":["psql over ssh: `select count(*) filter (where not coalesce(is_public,false) and share_token is not null), count(*) filter (where id = '<canary id>' and not is_public and share_token is null) from documents`"]},"end_state":{"must_observe":["psql exactly `0|1`"],"must_not_observe":["`1|0`","a first number other than `0`","an empty psql result"]}}]},"maps_to_ac":null},{"id":"AC-5","type":"acceptance_criterion","primary":false,"description":"GIVEN absent_record, then foreign_record WHEN the lane runs `status`, `share` and `unshare` with REVOCATION_CANARY_RECORD at the absent path, then `share` with it at the foreign record THEN each absent-record run exits 1 with an empty stdout and a stderr containing `run: node packages/web/scripts/revocation-canary.mjs create`; the foreign run exits 1 with a stderr containing `is not the revocation canary`; psql counts 0 rows for the random uuid, and the real canary still reads `f|NULL`","flow_ref":null,"test_file":"packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs","test_function":"PLAT14-002 AC-5","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t \"PLAT14-002 AC-5\"","test_tier":"integration","verification_service":"real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs","unit_test_justified":null,"surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"integration","verification_service":"real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs","topology":"single-node","negative_control":{"would_fail_if":["the absent-record guard is removed, so share reaches the host with an empty id","the title guard is removed, so a recorded id that is not the canary would be shared (which is why it is never tested against an operator document)","the refusal is swallowed and the script exits 0 with empty output"]},"evidence":{"artifact_type":"stdout","required_capture":true},"cases":[{"start_ref":"absent_record","action":{"actor":"api_client","steps":["`REVOCATION_CANARY_RECORD=<tmp>/absent.json node packages/web/scripts/revocation-canary.mjs status`, then `share`, then `unshare`","`REVOCATION_CANARY_RECORD=<tmp>/foreign.json node packages/web/scripts/revocation-canary.mjs share`","psql over ssh: `select count(*) from documents where id = '<random uuid>'` and the canary row"]},"end_state":{"must_observe":["absent-record runs: exit `1` three times, and stderr contains `run: node packages/web/scripts/revocation-canary.mjs create`","foreign run: exit `1`, and stderr contains `is not the revocation canary`","psql random-uuid count `0`; canary row `f|NULL`"],"must_not_observe":["exit `0` from any guarded run","any stdout line from a refused run (stdout must be empty)","the canary row `t|` after the refused share"]}}]},"maps_to_ac":null},{"id":"AC-6","type":"acceptance_criterion","primary":false,"description":"GIVEN ungated_children WHEN the lane spawns itself over the whole file (a) with HOLO_REVOCATION_LIVE removed and (b) with HOLO_REVOCATION_LIVE=1 and CI=true THEN both children exit non-zero with `0 pass` and `6 fail`, each printing `set HOLO_REVOCATION_LIVE=1 to run this lane against production` 6 times, with no `(skip)` or `(todo)` and no revocation-canary.mjs output line","flow_ref":null,"test_file":"packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs","test_function":"PLAT14-002 AC-6","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t \"PLAT14-002 AC-6\"","test_tier":"integration","verification_service":"real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs","unit_test_justified":null,"surface_policy":null,"scenario":{"primary":false,"tier":"visible","test_tier":"integration","verification_service":"real production holocron host (release 199515f3b) via `ssh -o BatchMode=yes holocron`: its /mcp under the host-held web key and SELECT-only psql, driven through revocation-canary.mjs","topology":"single-node","negative_control":{"would_fail_if":["the first-statement gate is removed, so an ungated run spawns ssh before throwing","the gate ignores CI, so a CI runner with a leaked flag touches production","tests are skipped (test.skip) instead of failing, so an ungated run reports green"]},"evidence":{"artifact_type":"stdout","required_capture":true},"cases":[{"start_ref":"ungated_children","action":{"actor":"api_client","steps":["spawn `bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs` with HOLO_REVOCATION_LIVE removed","spawn `bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs` with HOLO_REVOCATION_LIVE=1 and CI=true","read the lane source for skip and todo calls"]},"end_state":{"must_observe":["child (a): `0 pass`, `6 fail`, refusal count `6`","child (b) with `CI=true`: `0 pass`, `6 fail`, refusal count `6`","the lane source holds `0` occurrences of `test.skip`, `it.skip` and `.todo`"],"must_not_observe":["`(skip)` or `(todo)` in either child","exit `0` from either child","a `{\"documentId\"` line in either child's output","an empty child output"]}}]},"maps_to_ac":null},{"id":"TC-1","type":"test_criterion","description":"The second create prints created false with the documentId the first create printed.","maps_to_ac":"AC-1","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t \"PLAT14-002 AC-1\""},{"id":"TC-2","type":"test_criterion","description":"Production holds exactly 1 document titled 'Holocron revocation canary (safe to ignore)' after two creates.","maps_to_ac":"AC-1","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t \"PLAT14-002 AC-1\""},{"id":"TC-3","type":"test_criterion","description":"status prints isPublic false and link null when the canary is private.","maps_to_ac":"AC-2","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t \"PLAT14-002 AC-2\""},{"id":"TC-4","type":"test_criterion","description":"The production row for the recorded canary reads f|NULL at rest.","maps_to_ac":"AC-2","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t \"PLAT14-002 AC-2\""},{"id":"TC-5","type":"test_criterion","description":"share prints exactly one line matching the docs.holocrnlib.com mcp-<uuid v4> link shape.","maps_to_ac":"AC-3","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t \"PLAT14-002 AC-3\""},{"id":"TC-6","type":"test_criterion","description":"The production row's share_token equals the token share printed.","maps_to_ac":"AC-3","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t \"PLAT14-002 AC-3\""},{"id":"TC-7","type":"test_criterion","description":"unshare prints wasPublic true when the canary was public.","maps_to_ac":"AC-3","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t \"PLAT14-002 AC-3\""},{"id":"TC-8","type":"test_criterion","description":"unshare prints wasPublic false with exit 0 when the canary is already private.","maps_to_ac":"AC-3","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t \"PLAT14-002 AC-3\""},{"id":"TC-9","type":"test_criterion","description":"Production counts 0 private documents holding a share token after the canary round trip.","maps_to_ac":"AC-4","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t \"PLAT14-002 AC-4\""},{"id":"TC-10","type":"test_criterion","description":"status exits 1 with a stderr naming create when the record file is absent.","maps_to_ac":"AC-5","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t \"PLAT14-002 AC-5\""},{"id":"TC-11","type":"test_criterion","description":"share exits 1 when the record names a uuid that is not the canary.","maps_to_ac":"AC-5","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t \"PLAT14-002 AC-5\""},{"id":"TC-12","type":"test_criterion","description":"Every lane test throws 'set HOLO_REVOCATION_LIVE=1 to run this lane against production' when HOLO_REVOCATION_LIVE is unset.","maps_to_ac":"AC-6","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t \"PLAT14-002 AC-6\""},{"id":"TC-13","type":"test_criterion","description":"Every lane test throws the same refusal when CI is true with HOLO_REVOCATION_LIVE set.","maps_to_ac":"AC-6","verify":"HOLO_REVOCATION_LIVE=1 bun test packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs -t \"PLAT14-002 AC-6\""}]}
-->

## Recovery instructions — 2026-10-10

### `s14v3-plat-002` — `mastra-implementer`; review `mastra-reviewer`

Retain `/Users/justinrich/Projects/holocron-state/clones/d-21` and commit `3f42a9cf0b80ac941ada7841da8a90582d652f1d`. The existing candidate owns `packages/web/scripts/revocation-canary.mjs`, `packages/web/e2e/sprint-14/plat14-002-revocation-canary-live.test.mjs`, and its declared evidence paths. Do not introduce infrastructure or change other tasks' code.

- Guard the real `get_document` result before property access. Null, arrays, nonobjects, wrong/missing ID, and wrong title must produce the existing named `is not the revocation canary` refusal, empty stdout, exit 1, before any write. Keep the random UUID negative case and the exact canary identity; never use an operator document as the hostile record.
- Restore the payload's missing `CANARY_CONTENT` declaration. Resolve release-path absence by failing with the missing exact revision path; do not select an arbitrary release or weaken identity checks.
- Replace AC-6's raw substring scan with an abstract syntax tree walk using the already installed `typescript` package (`node_modules/typescript/lib/typescript.js` resolves in d-21). Parse this existing `.mjs` lane with `ts.createSourceFile(..., ts.ScriptKind.JS)`, fail on parse diagnostics, and examine executable `CallExpression` callee chains for `.skip`/`.todo`, including literal bracket access and call chains. Comments and string literals mentioning `test.skip` must not count; actual `test.skip`, `it.skip`, `.todo`, and chained call forms must be rejected. Do not add a dependency or a new test lane. The existing two spawned children must still prove six named refusals each with no opt-in and with `CI=true` despite opt-in.
- Keep each production test's first statement as its opt-in/CI guard. Full gated result must be `6 pass`, `0 fail`; absence/foreign guard cases must independently read database state. A smaller selected success is not this lane's success.
- Keep canary record provenance and original identity. Serial owner releases it only after a fresh real status and independent host database read show `f|NULL`, then global private-token invariant `0|1` as specified.


The assigned contributor ports retained work into a fresh driver-dispatched clone.
Keep historical clones and handoffs unchanged. Run implementation → mounted
`check` → commit/strict handoff → driver-owned land. A clone commit does not
mean the task landed. Never merge a candidate into main manually. Fixture
verification leaves all 44 operator gate steps and mission acceptance to the
operator. Three implementation attempts remain; the recovery driver may make
at most two documented product-verb recoveries per task, never an unchanged
retry of deterministic setup failure.
