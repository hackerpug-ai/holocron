# DOOR-012 — Serve `share_document` and `unshare_document` from D1 with the frozen URL shape

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: K
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: 34f42adf262d95a4e5867a561a215625c72268d7
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** After DOOR-019 the cloud door saves, reads, searches and lists, but it cannot make a document public or withdraw it. Admission already refuses a key without `share:manage`, yet no tool exists for that scope to guard.

**Why it matters.** T-CLIENT-005 needs a Fulcrum-scoped key to be refused on share and withdraw, and a refusal proves nothing until the tools exist. Gate steps 19 and 20 read `KEY_SCOPE_MISSING` naming `share:manage`, steps 22 and 23 share and unshare as `gate-a`, and step 24 shows the refused calls changed nothing. The PRD freezes public addresses: the URL shape must never change.

**Current.** At HEAD 4f6ff66ec the device serves both tools from Postgres: a first share mints `mcp-<uuid>`, a second share keeps it, an unshare clears `is_public` and the token, and an unknown id is `NOT_FOUND` (`packages/platform/src/mcp/executor.ts` lines 1936-2001). The URL is the public reader origin + `/d/` + the token (`packages/platform/src/public-docs.ts` lines 1-14). The archive has the columns (DOOR-003) and the `PUBLIC_DOCS_ORIGIN` var (DOOR-002), and no share tool.

**Desired.** Two catalog rows and two handlers that port that behavior to D1. Both need `share:manage` and both are marked as writing. Neither changes the creation writer. No reader serves these tokens in this sprint.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Register `share_document` and `unshare_document` as two new rows in `catalog.ts`: scope `share:manage` and `readOnlyHint: false` on both, with input schemas equal to their entries in `tests/harness/pre-split/tools.json`.
- MUST: On a share, run ONE `UPDATE … RETURNING` that sets `is_public` and keeps the stored token when the row is already public with a non-empty token, and otherwise stores a new token made of `mcp-` plus `crypto.randomUUID()`. Answer exactly the 4 keys `documentId`, `isPublic` `true`, `shareToken` and `shareUrl` in `structuredContent`.
- MUST: Build `shareUrl` as the Worker's `PUBLIC_DOCS_ORIGIN` var, then `/d/`, then the token. Read the var from `env`; DOOR-002 declares it.
- MUST: On an unshare, run ONE `UPDATE … RETURNING` that clears `is_public` and sets `share_token` to NULL, and answer exactly the 2 keys `documentId` and `isPublic` `false`.
- MUST: Answer an unknown document id with `isError` `true` and `code` `NOT_FOUND` from both tools, through the `isError` builder in `errors.ts`: no row returned by the `UPDATE` is the miss.
- NEVER: Reuse a token after an unshare, mint a static or guessable token, or build `shareUrl` from the request's own host.
- NEVER: Change `writer_client_id`, the title or the content in either tool, or let a key without `share:manage` reach either handler: admission (DOOR-006) refuses it with `KEY_SCOPE_MISSING` naming `share:manage`.
- NEVER: Edit `packages/archive/wrangler.jsonc` (ruling F6), `endpoint.ts`, `admission.ts`, the migration, `packages/web/**` or `packages/platform/src/mcp/**`.
- STRICTLY: The proof seeds only through the real CLI and `store_document`, each case saving its own `Share target`, and observes only through the door's own tools on the real Worker. No mock, no stub, no skipped case, no SQL write.
- STRICTLY: The test reads the expected origin from the top-level `PUBLIC_DOCS_ORIGIN` in `packages/archive/wrangler.jsonc`. It never hardcodes the URL and never opens the link: no reader serves cloud-archive tokens in this sprint.

## SPECIFICATION

**Objective:** Serve `share_document` and `unshare_document` from D1, so that a share makes a document public under one stable link built from the public reader origin, an unshare withdraws that link for good, and a key without `share:manage` changes nothing.

**Success state:** `pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE` exits 0. As `share-agent`, the first `share_document` answers exactly `documentId`, `isPublic` `true`, a non-empty `shareToken` and a `shareUrl` equal to the `PUBLIC_DOCS_ORIGIN` value + `/d/` + the token; a second share returns the same token and URL; `get_document` shows `isPublic` `true` with `writer` still `share-agent`. `unshare_document` answers exactly `documentId` and `isPublic` `false`; `get_document` then shows `shareToken` `null` and `shareUrl` `null`; a share after that returns a different token. As `share-fulcrum`, both tools answer `KEY_SCOPE_MISSING` naming `share:manage` and the document stays private. The id `00000000-0000-4000-8000-000000000000` answers `NOT_FOUND`. Gate steps 19 to 24 read the same answers on preview.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **share_world** (public_api): On a fresh archive from `startDoor()`, clients `share-agent` (archive:read,archive:write,share:manage,research:request) and `share-fulcrum` (archive:read,research:operate) issued with the real CLI. As `share-agent`, a private document `Share target` is saved through `store_document`; each case saves its own copy.
  - `Share target`: `isPublic` false, no share token
  - `share-fulcrum`: MAY `read, deliver research`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A share makes one stable public link, an unshare withdraws it for good, and a key without `share:manage` changes nothing

**GIVEN** a private document `Share target` saved through `store_document` as `share-agent`, and a second client `share-fulcrum` that holds `archive:read` and `research:operate` only  
**WHEN** `share-agent` calls `share_document` twice, `get_document`, `unshare_document`, `get_document` and `share_document` once more, `share-fulcrum` calls both tools on a private copy, and `share-agent` shares the unknown id `00000000-0000-4000-8000-000000000000`  
**THEN** the first share answers exactly the 4 keys `documentId`, `isPublic` `true`, a non-empty `shareToken` and a `shareUrl` equal to the `PUBLIC_DOCS_ORIGIN` value + `/d/` + that token; the second share returns the same `shareToken` and `shareUrl`; `get_document` shows `isPublic` `true`, the same token and URL, and `writer` `share-agent`; the unshare answers exactly the 2 keys `documentId` and `isPublic` `false`; `get_document` then shows `isPublic` `false` with `shareToken` `null` and `shareUrl` `null`; the share after the unshare returns a different `shareToken`; both `share-fulcrum` calls answer `isError` `true` with `code` `KEY_SCOPE_MISSING` naming `share:manage` and the copy still shows `isPublic` `false`; the unknown id answers `isError` `true` with `code` `NOT_FOUND`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door-share.test.ts` |
| Test function | `DOOR-012-SHARE-UNSHARE` |
| Tier | `integration` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI
- **negative control** — would fail if:
  - `share_document` returns a hardcoded URL and never writes D1, so `get_document` stays private
  - the share handler is a no-op stub
  - the scope check is removed for the share tools
  - the token is static, so a share after an unshare re-opens the old link
- **evidence**: api_response (capture required: True)
  - example: the share, unshare and `get_document` results in order
- **build proof** — anything that proves a share makes the document public under one stable link built from the public reader origin, an unshare withdraws that link for good, and a key without `share:manage` changes nothing
  - example: an `UPDATE documents SET is_public, share_token` and a URL built from the `PUBLIC_DOCS_ORIGIN` var
- **case 1** — start `share_world` · actor: api_client
  - step: as `share-agent`, call `share_document` with the document id
  - step: call `share_document` again
  - step: call `get_document`
  - must_observe: the first answer's `structuredContent` has exactly the 4 keys `documentId`, `isPublic` `true`, a non-empty `shareToken`, and `shareUrl`
  - must_observe: `shareUrl` equals the `PUBLIC_DOCS_ORIGIN` value in `packages/archive/wrangler.jsonc` + `/d/` + that token
  - must_observe: the second share returns the same `shareToken` and `shareUrl`
  - must_observe: `get_document` shows `isPublic` `true`, the same `shareToken` and `shareUrl`, and `writer` still `share-agent`
  - must_not_observe: `isPublic` `false` after the share
  - must_not_observe: an empty `shareToken`
  - must_not_observe: a `shareUrl` built from the door's own address
- **case 2** — start `share_world` · actor: api_client
  - step: as `share-agent`, call `share_document` and keep the token
  - step: call `unshare_document`
  - step: call `get_document`
  - step: call `share_document` once more
  - must_observe: the unshare answer's `structuredContent` has exactly the 2 keys `documentId` and `isPublic` `false`
  - must_observe: `get_document` after the unshare shows `isPublic` `false` with `shareToken` `null` and `shareUrl` `null`
  - must_observe: the share after the unshare returns a `shareToken` different from the first one
  - must_not_observe: the first token still on the document after the unshare
  - must_not_observe: a `shareToken` key in the unshare answer
  - must_not_observe: an empty `structuredContent`
- **case 3** — start `share_world` · actor: api_client
  - step: as `share-fulcrum`, call `share_document` on the private document
  - step: as `share-fulcrum`, call `unshare_document` on it
  - step: as `share-agent`, call `share_document` with the id `00000000-0000-4000-8000-000000000000`
  - step: as `share-agent`, call `get_document` on `Share target`
  - must_observe: both `share-fulcrum` calls answer `isError` `true` with `code` `KEY_SCOPE_MISSING` naming `share:manage`
  - must_observe: the unknown id answers `isError` `true` with `code` `NOT_FOUND`
  - must_observe: `Share target` still shows `isPublic` `false`, its saved title and content, and `writer` `share-agent`
  - must_not_observe: `isPublic` `true` after the refused share
  - must_not_observe: a `shareUrl` in any refusal
  - must_not_observe: an empty error text

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `shareUrl` equals the `PUBLIC_DOCS_ORIGIN` value followed by `/d/` and the returned `shareToken` when `share-agent` shares a private document. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE` |
| TC-2 | The second `share_document` answer carries the same `shareToken` as the first when the document is already public. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE` |
| TC-3 | `get_document` shows `shareToken` `null` when the document has been unshared. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE` |
| TC-4 | The `shareToken` returned by a share after an unshare differs from the first token when the same document is shared again. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE` |
| TC-5 | `share_document` answers `code` `KEY_SCOPE_MISSING` when the calling key holds no `share:manage` scope. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE` |
| TC-6 | `get_document` shows `isPublic` `false` when a key without `share:manage` has called `share_document` on the document. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE` |
| TC-7 | `share_document` answers `code` `NOT_FOUND` when the id is `00000000-0000-4000-8000-000000000000`. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE` |

## READING LIST (canonical pattern first)

- packages/platform/src/mcp/executor.ts :1936-2001 — today's share and unshare: a first share mints a token, a second share keeps it, unshare clears is_public and the token, NOT_FOUND for an unknown id
- packages/platform/src/public-docs.ts :1-14 — the frozen URL shape: origin + /d/ + token, and the tool description that promises it
- packages/platform/src/tools/schemas/documents.ts :40-70 — share and unshare input and output schemas
- packages/web/server/device/mcp.ts :664-735 — the cockpit's fail-closed parse of both answers: exact keys, shareUrl copied and never rebuilt

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/src/door/tools/share.ts (NEW)
- packages/archive/src/door/catalog.ts (MODIFY)
- packages/archive/tests/sprint-01/door-share.test.ts (NEW)

**Write scope** (what each allowed write may change)

- packages/archive/src/door/tools/share.ts: the `share_document` and `unshare_document` handlers
- packages/archive/src/door/catalog.ts: two new rows, `share_document` and `unshare_document`; every existing row stays byte-unchanged
- packages/archive/tests/sprint-01/door-share.test.ts: the one door-lane proof, `DOOR-012-SHARE-UNSHARE`

**WRITE-PROHIBITED**

- packages/web/** - the cockpit's parser is read, never edited; BFF-001 owns the contract lane
- packages/platform/src/mcp/** - the device handler is read, never edited
- packages/archive/wrangler.jsonc - ruling F6: DOOR-002 and DOOR-021 declare `PUBLIC_DOCS_ORIGIN`
- packages/archive/src/door/endpoint.ts and packages/archive/src/door/admission.ts - DOOR-004 to DOOR-006 and CFW-007 own them
- packages/archive/src/door/tools/documents.ts - DOOR-010 owns `get_document` and its `shareUrl`
- packages/archive/migrations/** - DOOR-003 owns the schema
- packages/archive/tests/harness/** - DOOR-016, CLI-102 and DOOR-001 own the harness and the capture

## CAPABILITY CHAIN

- **touches**: CAP-SHAR-01, CAP-KEY-01
- **provide**: share state and token in D1
- **provide**: shareUrl as {PUBLIC_DOCS_ORIGIN}/d/<token>
- **provide**: share and unshare results in `structuredContent`, with the `documentId` that was asked for
- **consume**: documents table (DOOR-003)
- **consume**: pre-split capture (DOOR-001)
- **consume**: BFF-001's contract lane, run for `share_document` and `unshare_document` against the archive under wrangler dev
- **consume**: tool catalog as left by DOOR-019
- **consume**: the `PUBLIC_DOCS_ORIGIN` var (DOOR-002) and admission by `share:manage` (DOOR-006)
- **consume**: `startDoor()` and `connectClient()` (DOOR-016), `holo()` (CLI-102)
- **boundary_contract**: the share URL shape never changes
- **boundary_contract**: the purge hop of CAP-SHAR-01 belongs to the sprint that attaches the public reader to the cloud archive; no reader serves these tokens in this sprint

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md (Tool contracts; Client identity and key lifecycle)
- .spec/prds/archive-fulcrum-split/01-scope.md (Constraints: public addresses are frozen)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md (documents: share_token kept verbatim)
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/SPRINT.md (gate steps 19 to 24)
- .tmp/kb-sprint-tasks-plan/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone-round/notes.md (rulings F6, F7; trpc-planner: the contract lane command)

**Interaction notes**

- READ FIRST, once the earlier waves have landed: `packages/archive/migrations/0001_door_v1.sql` for the `documents` columns, `src/door/tools/documents.ts` for how `get_document` builds `shareToken` and `shareUrl`, `src/door/errors.ts` for the `isError` builder, and `src/door/catalog.ts` for the row shape.
- TEST SHAPE: one `it()` whose title starts with `DOOR-012-SHARE-UNSHARE`. Boot one door and issue both clients with the real CLI. Each of the three cases saves its own `Share target` as `share-agent`, so no case depends on another. Call `stop()` in a `finally` block.
- ORIGIN: read `packages/archive/wrangler.jsonc` as text and take the first `PUBLIC_DOCS_ORIGIN` value, which is the top-level one that `wrangler dev` serves. Assert `shareUrl === origin + '/d/' + shareToken`.
- EXACT KEYS: compare the sorted `Object.keys(structuredContent)` with `['documentId', 'isPublic', 'shareToken', 'shareUrl']` for a share and `['documentId', 'isPublic']` for an unshare. The cockpit's parse is fail-closed on both (`packages/web/server/device/mcp.ts` lines 664-735).
- ONE STATEMENT: a single `UPDATE … RETURNING` decides and writes together, so two shares that race on a private document end with one token, and a miss is the absence of a returned row. In SQLite the right-hand side of `SET` reads the values from before the update.
- ONE URL BUILDER: if `documents.ts` exports the function that builds `shareUrl` for `get_document`, import it. Write a second builder only if none is exported, and say so in the commit body.
- DEPRECATED FLAG: the captured `share_document` schema still carries the optional `isPublic`. Keep the device's refusal for `isPublic` `false`, with its text `INVALID_ARGUMENT: revoke a public link with unshare_document`, and write nothing in that case.
- REFUSALS: read `code` from the `isError` result the way DOOR-006's test does, assert that the scope refusal names `share:manage`, and assert that no refusal text holds `shareUrl`.
- LOCK: both rows carry `readOnlyHint: false`, so CFW-007's production write lock covers them with no edit. The write-lock gate in the verification table re-proves it.
- REVIEW GATE: hold a door open by hand on a local archive that has one stored document, and run the cockpit contract lane command in the verification table.
- GATE: steps 19 and 20 are the Fulcrum refusals, steps 22 and 23 the share and the unshare as `gate-a`, and step 24 the read that shows nothing changed.

**Pattern:**

```ts
// packages/archive/src/door/tools/share.ts
// Column and helper names are illustrative: take them from migrations/0001_door_v1.sql and errors.ts.
export async function shareDocument(env: Env, input: { documentId: string; isPublic?: boolean }) {
  if (input.isPublic === false) return toolError('INVALID_ARGUMENT', 'revoke a public link with unshare_document');
  const row = await env.DB.prepare(
    `UPDATE documents SET is_public = 1,
       share_token = CASE WHEN is_public = 1 AND share_token IS NOT NULL AND share_token <> ''
                          THEN share_token ELSE ?2 END
     WHERE id = ?1 RETURNING share_token AS shareToken`,
  )
    .bind(input.documentId, `mcp-${crypto.randomUUID()}`) // used only when no live link exists
    .first<{ shareToken: string }>();
  if (!row) return toolError('NOT_FOUND', 'document does not exist');
  return {
    documentId: input.documentId,
    isPublic: true as const,
    shareToken: row.shareToken,
    shareUrl: `${env.PUBLIC_DOCS_ORIGIN}/d/${row.shareToken}`,
  };
}

export async function unshareDocument(env: Env, input: { documentId: string }) {
  const row = await env.DB.prepare(
    'UPDATE documents SET is_public = 0, share_token = NULL WHERE id = ?1 RETURNING id',
  )
    .bind(input.documentId)
    .first();
  if (!row) return toolError('NOT_FOUND', 'document does not exist');
  return { documentId: input.documentId, isPublic: false as const };
}
```

**Pattern source:** `packages/platform/src/mcp/executor.ts:1936-2001 (the device handlers this ports) and packages/platform/src/public-docs.ts:1-14 (the URL shape)`

**Anti-pattern:** A hardcoded origin or a URL built from `request.url`; a token derived from the document id; keeping the token on unshare; a read followed by a separate write, which lets two shares race; touching `writer_client_id`; a `shareToken` key in the unshare answer; a scope check written inside the handler in place of admission; an edit to `wrangler.jsonc`; a share state written by SQL in the test; opening the link to prove the share.

## AGENT INSTRUCTIONS (TDD Flow)

Read the migration, `documents.ts`, `errors.ts` and `catalog.ts` as the earlier waves left them. Write the test FIRST and run the verify command with no share rows in the catalog: it must fail at the first share, refused as an unknown tool. Save that RED output under `.tmp/DOOR-012/cycle-1/red/`. Then add the two handlers and the two catalog rows and turn the test GREEN; save the output under `.tmp/DOOR-012/cycle-1/green/`. Never write a handler before its RED is on disk. If the `get_document` read-back fails on `shareUrl`, stop and raise a fix task on DOOR-010: `documents.ts` is outside this task's write paths. Before review, run the write-lock gate and the cockpit contract lane gate.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (test written, no share rows) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE` | fails at the first share: `share_document` is not in the catalog, so the call is refused as an unknown tool; output saved under `.tmp/DOOR-012/cycle-1/red/` |
| GREEN (task-local proof) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE` | exit 0 and `1 passed`; output saved under `.tmp/DOOR-012/cycle-1/green/` |
| tool list still uniform | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE` | exit 0: every key sees the same tools and every tool carries a boolean `readOnlyHint` |
| production write lock covers the new rows | `pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK` | exit 0: under `DOOR_MODE` `read-only` both share tools are refused `ARCHIVE_READ_ONLY` |
| door lane | `pnpm -C packages/archive run test:door` | exit 0: every door contract file present at this wave still passes |
| cockpit contract lane (review gate, door held open by hand) | `ORIGIN_CONTRACT_URL=<door base URL> ORIGIN_CONTRACT_KEY=<door key> ORIGIN_CONTRACT_DOCUMENT_ID=<a stored id> bun test packages/web/e2e/contracts/origin-contract.test.mjs -t 'BFF-001/pins share_document unshare_document'` | exit 0: the key names and types of both answers are the ones the cockpit's parser accepts |
| origin read from the var | `grep -c 'holocrnlib.com' packages/archive/src/door/tools/share.ts` | prints `0` |
| wrangler config untouched | `git diff --name-only -- packages/archive/wrangler.jsonc` | prints nothing |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/door/tools/share.ts packages/archive/src/door/catalog.ts packages/archive/tests/sprint-01/door-share.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED (plus the `.tmp/DOOR-012/**` logs flagged in NOTES) |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: Owns tool handlers.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DOOR-012/cycle-N/`
- the GREEN log holds the share, unshare and `get_document` answers in order, and holds no key
- the write-lock gate output and the cockpit contract lane output for both tools
- every verification gate above run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- AC-1 proven against the real Worker on `wrangler dev` with local D1, with each negative control failing the stated way
- The `verify` command selects this task's own test file and exactly one test
- `shareUrl` is built only from the `PUBLIC_DOCS_ORIGIN` var; a token is never reused after an unshare; `writer_client_id` is never written
- Both rows need `share:manage` and carry `readOnlyHint: false`
- security-reviewer has reviewed the token minting and the token rule flagged in NOTES
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED, and `wrangler.jsonc` is unchanged

## DEPENDENCIES

- Depends on: DOOR-019
- Blocks: DOOR-014

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/mcp-rules/README.md
- ~/Projects/brain/docs/mcp-rules/tools.md
- ~/Projects/brain/docs/mcp-rules/security.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md

## NOTES

CATALOG CHAIN (ruling F7): `catalog.ts` has one writer per wave: DOOR-010, DOOR-006, DOOR-011, DOOR-019, this task, DOOR-014. This task adds two rows and changes no other. || RULING F6: this task no longer writes `packages/archive/wrangler.jsonc`. Its proof reads the top-level `PUBLIC_DOCS_ORIGIN` that DOOR-002 declares, and it has no edge to DOOR-021. || REVIEW: mcp-reviewer owns the review. The committed plan also asks security-reviewer to review this task, because it mints share tokens. The cockpit contract lane is a review gate and not this task's proof, because the file is BFF-001's; never print the door key when running it. || SEAM WITH DOOR-010: the proof reads `shareToken` and `shareUrl` back through `get_document`, which DOOR-010 wrote in `documents.ts`. If that read shows `shareUrl` `null` for a public row, or a URL from another builder, the fix is in DOOR-010's file, outside this task's write paths: raise a fix task. || TOKEN RULE, CHANGED FROM THE DEVICE AND FLAGGED FOR THE REVIEWER: the device keeps a token on a second share only when it has the `mcp-<uuid>` form, and mints over a seed token. The archive keeps any live token: imported production tokens stay verbatim (03-data-schema.md) and public addresses are frozen (01-scope.md). Every oracle in the record holds under both rules. || CAP-SHAR-01: first hop only, the share state and token in D1. The purge hop and the reader belong to the sprint that attaches the public reader to the cloud archive, so the link is never opened here. || WRITE-ALLOWED FLAG: the RED and GREEN logs under `.tmp/DOOR-012/**` are not in `write_allowed`; they are flagged for the orchestrator.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-012",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "share_world": {
   "description": "On a fresh archive from `startDoor()`, clients `share-agent` (archive:read,archive:write,share:manage,research:request) and `share-fulcrum` (archive:read,research:operate) issued with the real CLI. As `share-agent`, a private document `Share target` is saved through `store_document`; each case saves its own copy.",
   "seed_method": "public_api",
   "records": [
    "`Share target`: `isPublic` false, no share token",
    "`share-fulcrum`: MAY `read, deliver research`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a private document `Share target` saved through `store_document` as `share-agent`, and a second client `share-fulcrum` that holds `archive:read` and `research:operate` only WHEN `share-agent` calls `share_document` twice, `get_document`, `unshare_document`, `get_document` and `share_document` once more, `share-fulcrum` calls both tools on a private copy, and `share-agent` shares the unknown id `00000000-0000-4000-8000-000000000000` THEN the first share answers exactly the 4 keys `documentId`, `isPublic` `true`, a non-empty `shareToken` and a `shareUrl` equal to the `PUBLIC_DOCS_ORIGIN` value + `/d/` + that token; the second share returns the same `shareToken` and `shareUrl`; `get_document` shows `isPublic` `true`, the same token and URL, and `writer` `share-agent`; the unshare answers exactly the 2 keys `documentId` and `isPublic` `false`; `get_document` then shows `isPublic` `false` with `shareToken` `null` and `shareUrl` `null`; the share after the unshare returns a different `shareToken`; both `share-fulcrum` calls answer `isError` `true` with `code` `KEY_SCOPE_MISSING` naming `share:manage` and the copy still shows `isPublic` `false`; the unknown id answers `isError` `true` with `code` `NOT_FOUND`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door-share.test.ts",
   "test_function": "DOOR-012-SHARE-UNSHARE",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE",
   "test_tier": "integration",
   "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "`share_document` returns a hardcoded URL and never writes D1, so `get_document` stays private",
      "the share handler is a no-op stub",
      "the scope check is removed for the share tools",
      "the token is static, so a share after an unshare re-opens the old link"
     ]
    },
    "evidence": {
     "forms": [
      "api_response"
     ],
     "examples": [
      "the share, unshare and `get_document` results in order"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a share makes the document public under one stable link built from the public reader origin, an unshare withdraws that link for good, and a key without `share:manage` changes nothing",
     "examples": [
      "an `UPDATE documents SET is_public, share_token` and a URL built from the `PUBLIC_DOCS_ORIGIN` var"
     ]
    },
    "cases": [
     {
      "start_ref": "share_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `share-agent`, call `share_document` with the document id",
        "call `share_document` again",
        "call `get_document`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the first answer's `structuredContent` has exactly the 4 keys `documentId`, `isPublic` `true`, a non-empty `shareToken`, and `shareUrl`",
        "`shareUrl` equals the `PUBLIC_DOCS_ORIGIN` value in `packages/archive/wrangler.jsonc` + `/d/` + that token",
        "the second share returns the same `shareToken` and `shareUrl`",
        "`get_document` shows `isPublic` `true`, the same `shareToken` and `shareUrl`, and `writer` still `share-agent`"
       ],
       "must_not_observe": [
        "`isPublic` `false` after the share",
        "an empty `shareToken`",
        "a `shareUrl` built from the door's own address"
       ]
      }
     },
     {
      "start_ref": "share_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `share-agent`, call `share_document` and keep the token",
        "call `unshare_document`",
        "call `get_document`",
        "call `share_document` once more"
       ]
      },
      "end_state": {
       "must_observe": [
        "the unshare answer's `structuredContent` has exactly the 2 keys `documentId` and `isPublic` `false`",
        "`get_document` after the unshare shows `isPublic` `false` with `shareToken` `null` and `shareUrl` `null`",
        "the share after the unshare returns a `shareToken` different from the first one"
       ],
       "must_not_observe": [
        "the first token still on the document after the unshare",
        "a `shareToken` key in the unshare answer",
        "an empty `structuredContent`"
       ]
      }
     },
     {
      "start_ref": "share_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `share-fulcrum`, call `share_document` on the private document",
        "as `share-fulcrum`, call `unshare_document` on it",
        "as `share-agent`, call `share_document` with the id `00000000-0000-4000-8000-000000000000`",
        "as `share-agent`, call `get_document` on `Share target`"
       ]
      },
      "end_state": {
       "must_observe": [
        "both `share-fulcrum` calls answer `isError` `true` with `code` `KEY_SCOPE_MISSING` naming `share:manage`",
        "the unknown id answers `isError` `true` with `code` `NOT_FOUND`",
        "`Share target` still shows `isPublic` `false`, its saved title and content, and `writer` `share-agent`"
       ],
       "must_not_observe": [
        "`isPublic` `true` after the refused share",
        "a `shareUrl` in any refusal",
        "an empty error text"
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
   "description": "`shareUrl` equals the `PUBLIC_DOCS_ORIGIN` value followed by `/d/` and the returned `shareToken` when `share-agent` shares a private document.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The second `share_document` answer carries the same `shareToken` as the first when the document is already public.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "`get_document` shows `shareToken` `null` when the document has been unshared.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The `shareToken` returned by a share after an unshare differs from the first token when the same document is shared again.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "`share_document` answers `code` `KEY_SCOPE_MISSING` when the calling key holds no `share:manage` scope.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "`get_document` shows `isPublic` `false` when a key without `share:manage` has called `share_document` on the document.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "`share_document` answers `code` `NOT_FOUND` when the id is `00000000-0000-4000-8000-000000000000`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-share.test.ts -t DOOR-012-SHARE-UNSHARE"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/src/door/tools/share.ts",
   "packages/archive/src/door/catalog.ts",
   "packages/archive/tests/sprint-01/door-share.test.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-012",
  "commit_sha": "34f42adf262d95a4e5867a561a215625c72268d7",
  "done": "DOOR-012 landed: packages/archive/src/door/tools/share.ts adds shareDocument/unshareDocument on D1 — share runs ONE UPDATE…RETURNING whose CASE keeps a row's live token when already public and otherwise mints mcp-<uuid> (SQLite SET reads pre-update values, so racing shares converge on one token), answering exactly {documentId,isPublic:true,shareToken,shareUrl} with shareUrl built only from the PUBLIC_DOCS_ORIGIN var + /d/ + token; the deprecated isPublic:false input keeps the device's INVALID_ARGUMENT refusal and writes nothing; unshare runs ONE UPDATE…RETURNING clearing is_public and share_token, answering exactly {documentId,isPublic:false}; unknown ids answer NOT_FOUND via errors.ts; neither statement touches writer_client_id/title/content. catalog.ts gains DoorScope 'share:manage' plus exactly two rows (scope share:manage, readOnlyHint:false, descriptions verbatim from the DOOR-001 capture), every existing row byte-unchanged. door-share.test.ts proves AC-1's three cases RED-first against a real wrangler dev door on run-scoped local D1 with keys issued by the real holo CLI (RED: first share refused 'Tool share_document not found'; GREEN: exit 0 with stable-link, withdraw-for-good, re-share-new-token, KEY_SCOPE_MISSING and NOT_FOUND blocks, D1 row checks, and both inputSchemas deep-equal to tests/harness/pre-split/tools.json). Full door lane 10 files/18 tests green, DOOR-006 tools-list gate green, root typecheck, biome, fallow:boundaries and the commit hooks all exit 0; wrangler.jsonc untouched; worktree clean at b64f1bed7.",
  "deviations": [
    "Evidence location follows the orchestrator's .kb-run-sprint/.../evidence/implementer-cycle-1/ instead of the contract's .tmp/DOOR-012/cycle-N/ (orchestrator instruction overrides).",
    "GREEN console evidence required appending --disable-console-intercept AFTER the file filter: vitest otherwise suppresses console output for passing tests, and placing the flag before the path makes vitest treat the path as the flag's value and run the whole lane. Saved as door-share-green-answers.log alongside the verbatim-verify door-share-green.log (both exit 0).",
    "Cockpit contract lane review gate could not go green (see concerns): attempted with a hand-held real door and a real key, logged under green/cockpit-lane-*.log; the lane file is BFF-001's and outside this task's write paths.",
    "CFW-007 write-lock gate not run: tests/sprint-01/cfw007-write-lock.e2e.test.ts does not exist at this wave (file belongs to CFW-007). Both new rows carry readOnlyHint:false, which is exactly what that lock keys on."
  ],
  "concerns": [
    "Cockpit lane defect A: the gate's -t 'BFF-001/pins share_document unshare_document' matches 0 tests under bun 1.4.2 (regex semantics, space-joined string) — bun errors 'matched 0 tests'.",
    "Cockpit lane defect B: in ORIGIN_CONTRACT_URL mode the share/unshare pin tests hardcode DOC_LEGACY_SHARED (device-seed id 00000000-0000-4000-8000-b00000000013) and only get_document honors ORIGIN_CONTRACT_DOCUMENT_ID, so against a fresh archive both pins fail with the door's correct NOT_FOUND; no archive-side seeding exists before the import sprint, and hand-inserting the row would be a prohibited SQL write. A BFF-001 fix (honor ORIGIN_CONTRACT_DOCUMENT_ID in those two tests) is needed before the reviewer can run that gate against a hand-held door.",
    "The lane run did prove transport-level correctness end to end: mcpCallTool reached the real door with a real key and surfaced the door's isError NOT_FOUND, i.e. the door's refusal envelope parses through the cockpit's own helper."
  ],
  "findings": [
    "DoorScope needed 'share:manage' added in catalog.ts — the only non-row change; admission.ts needed no edit (it branches on policy.scope).",
    "Token rule implemented per task NOTES ruling: any non-empty live token is kept on a re-share (imported production tokens stay verbatim); fresh mints are always mcp-<uuid>, so the unique live-token index also guards collision.",
    "unshare_document runs its UPDATE unconditionally (idempotent) instead of the device's read-then-branch — the one-statement ruling, with identical observable answers.",
    "The capture's share_document description contains the frozen URL; it lives in catalog.ts (device-registry sentence), so the 'no holocrnlib.com in share.ts' gate still prints 0.",
    "No transport flakes were hit in any run; callToolWithRetry is present per lane convention but no retry was exercised or needed."
  ],
  "scope_impact": [
    {
      "target": "packages/archive/src/door/catalog.ts",
      "found": "DoorScope was 'archive:read'|'archive:write'; admission (DOOR-006) branches on policy.scope with no scope enumeration elsewhere",
      "change": "Added 'share:manage' to the DoorScope union plus the two new rows with scope share:manage and readOnlyHint:false; every existing row and the rest of the file byte-unchanged"
    },
    {
      "target": "packages/archive/src/door/tools/share.ts",
      "found": "NEW file; documents.ts exports no shareUrl builder (get_document inlines the same template), so the contract's one-URL-builder rule resolved to inlining the same one-expression builder here",
      "change": "Both handlers + zod input schemas + the two SQL constants; no origin hardcoded (gate grep -c holocrnlib.com prints 0)"
    },
    {
      "target": "packages/archive/tests/sprint-01/door-share.test.ts",
      "found": "NEW file; test:door glob 'tests/sprint-01/door-' picks it up (lane 9→10 files)",
      "change": "One integration it() DOOR-012-SHARE-UNSHARE covering AC-1/TC-1..TC-7; tools/list schema assertions placed after the behavioral calls so a row-less catalog fails at the first share (the RED)"
    },
    {
      "target": "evidence (not in repo)",
      "found": "Contract names .tmp/DOOR-012/cycle-N/ but the orchestrator instruction sets the run evidence root",
      "change": "RED/GREEN logs saved under .kb-run-sprint/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/DOOR-012/evidence/implementer-cycle-1/{red,green}/; nothing committed there, worktree scope is exactly the three WRITE-ALLOWED paths"
    }
  ],
  "feedback": [
    "Consider a BFF-001 task: make origin-contract's share/unshare pins read ORIGIN_CONTRACT_DOCUMENT_ID like get_document does, and fix the gate's -t filter (regex alternation or two invocations).",
    "Consider appending --disable-console-intercept after file filters in the verification-table commands whose evidence must contain api_response console blocks; vitest hides console output of passing tests otherwise."
  ]
}
```
