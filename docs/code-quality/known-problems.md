# Known problems — holocron

Defects and smells found by a cleanup run or a quality review and not yet fixed. Each line names
its area, what is wrong, and the next command that would show it.

## Recorded 2026-11-03 (sprint-01 cleanup)

- **RESOLVED 2026-11-03 — production shared key can be revoked** — `revoke` now uses `requireStoredName`; `issue` keeps `NAME_PATTERN`; the import→revoke→401 `KEY_REVOKED` crossing test passes. Landed `e8531dae8` (review APPROVED).
- **Tombstone rescan never advances** — `packages/archive/src/door/tools/delivery-cleanup.ts:562-568,617-636`. `lastObservationAt` is written only on collect/reopen, so every sweep takes the same oldest 100 tombstone rows; a late-completing put against a newer attempt is never observed or deleted while its tombstone says `collected`. Next: `/kb-improvement-plan "tombstone rescan window never advances, packages/archive/src/door/tools/delivery-cleanup.ts:562"`.
- **KEY_REVOKED's action suggests an unrunnable issue command** — `packages/archive/src/door/auth.ts:147`. For an imported name with spaces the 401 body says `holo clients issue agents (shared key) --scopes …`, which `issue` still refuses via `NAME_PATTERN`. The operator can mint a pattern-valid new name, but the named action cannot be run. Next: `/kb-improvement-plan "KEY_REVOKED action names an issue command the CLI refuses, packages/archive/src/door/auth.ts:147"`.
- **Request-body cap claimed, not enforced** — `packages/archive/src/door/limits.ts`. `MAX_REQUEST_BODY_BYTES` records the measured ceiling; the door enforces only `MAX_ROW_BYTES` on `document.content`. Comment corrected; the missing guard is a functional change with its own owner.
- **`parseAnswers` has two implementations with different edges** — `packages/platform/src/cli/commands/clients.ts:813-834` vs `packages/archive/tests/harness/holo-cli.ts:196-214`. A decorative `[` line makes the CLI throw a raw `SyntaxError`; the harness raises a named error.
- **`holo.ts` is 9,300 lines** — pre-existing; keep handing each new command group its own module under `packages/platform/src/cli/commands/`.
- **Node lane collects workerd-only files** — `packages/archive/vitest.config.ts:20` includes `tests/sprint-*/**/*.test.ts`, which matches two `cloudflare:test` files. CI hides it; the package's default lane cannot run green.

## Added 2026-11-06 (sprint-02 cleanup, advisory)

- `packages/archive/src/door/tools/deliver.ts:184` keeps a fifth byte-identical `namedRefusal` copy; import the shared one from `../errors`.
- `packages/archive/src/door/tools/hybrid.ts` exports `textOrNull` and `embeddingEnvOf` only because `vector.ts` borrows them; a shared `door/tools/context.ts` would keep each module's surface its own.
- `packages/archive/src/door/errors.ts` `namedRefusal` returns `unknown` beside `toolFailure(): DoorToolFailure`.
- `packages/archive/tests/sprint-02/emb002-embedding-worker.test.ts` topK-floor pin is enforced by an `until` predicate, so a regression reports the timeout rather than the floor.


## Added 2026-11-08 (sprint-02 cleanup re-run after FIX-GATE-23-1)

- **The exact-cosine rescore rule has two copies** — `packages/archive/src/embedding/query.ts` `queryVectorsExact` and `packages/archive/src/door/tools/hybrid.ts` `readMeaningCandidates` each implement "read the page's vectors, replace the score whose vector came back, keep the index's number when it did not, sort by score with the page order on a tie". Next: `/clean-code-plan change queryVectorsExact` (deferred from this run: medium risk in the fused order the gate exercises).
- **`isRoleUnavailable` is written three times** — `embedding/space.ts` (in `embedQuery`'s catch), `door/tools/hybrid.ts` (private helper), `door/tools/vector.ts` (inline). Next: `/clean-code-plan change packages/archive/src/door/tools/vector.ts`.
- **`chunk` (split a list into runs of N) is a named helper in `embedding/worker.ts` and hand-rolled in four more places** — `door/tools/hybrid.ts`, `door/tools/vector.ts`, `embedding/query.ts`, `embedding/space.ts`. Next: `/clean-code-plan change packages/archive/src/embedding/space.ts`.
- **Nullable D1 column reads are hand-rolled in four modules** — `door/tools/documents.ts` (`countOf`), `door/tools/research.ts` (`nonNegativeInt`/`parseObject`), `door/tools/research-control.ts` (inline copies), `door/tools/hybrid.ts` (`readLivePassageCount`). `appliesAtRound` is the value a replay reads, so pin the malformed-JSON branches first.
- **`hybrid_search`'s document filter fragment and its four bound values are written three times** with manual `?N` numbering — `door/tools/hybrid.ts:265-268,314-317,425-435,503-511,523-532`; adding a filter column means three edits no type checks.
- **The public share URL is built in two modules** — `door/tools/documents.ts:359-365` and `door/tools/share.ts:118-123`; the spec freezes the `/d/<token>` shape so a second template literal is how it drifts.
- **`documents.ts` exports `EMBEDDING_SPACE_ID` (null) and `EMBEDDING_SPACE_REVISION` ('unassigned') under the same names `embedding/space.ts` exports the live space's identity** — a wrong import binds null where the index needs a name. Renaming reaches `door/tools/delivery-cleanup.ts`. Next: `/clean-code-plan repo`.
- **Two refusal helpers duplicate one envelope rule** — `door/tools/hybrid.ts` `providerRefusal` and `door/tools/vector.ts` `readRefusal`; unifying picks one caller-visible sentence, so it is a product decision. Same for the two `NOT_FOUND` research sentences (`research.ts:535-541`, `research-control.ts:263-269`).
- **Two prose nits from the 2026-11-08 closing review** — `packages/archive/tests/sprint-02/door-search-vector.e2e.test.ts:329` (`documentSearch`'s comment says the readiness poll reads it; it no longer does) and `packages/archive/src/embedding/query.ts:5-8` (the header says `queryVectorsExact` rescores every row; a row whose vector the read cannot return keeps the index's number).
