# Human-gate findings — sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone

Run: 2026-11-03, `holo` installed from this repo, gate steps 1–36 driven against the deployed
preview door `https://holocron-archive-preview.justin-d51.workers.dev/mcp` and the deployed
production door `https://holocron-archive.justin-d51.workers.dev/mcp`.

## G-1 (blocking, fixed) — neither deployed D1 had migration 0002

Step 15 sent the first `research_deliver` and the live door answered:

```
SAVE_FAILED — the delivery attempt could not be registered, so no bytes were staged:
D1_ERROR: no such table: delivery_staging_attempts: SQLITE_ERROR
```

`d1_migrations` on BOTH remote databases held only `0001_door_v1.sql`. The workerd lane applies
migrations itself and the node lane uses a run-scoped `--persist-to`, so no automated proof ever
exercised `research_deliver` against a deployed database. DOOR-018 deployed the Worker and verified
the reference flow (7 tools, save, search, 401, 404, production read-only) — none of which touches
the delivery tables.

**This was a contract requirement, not an optional step.** `TASK-DOOR-014.md:357` says: apply
forward migration 0002 "in both exact environments, retain each real exit, then deploy the same
committed candidate … A missing remote migration or missing actual scheduled invocation leaves
deployment/runtime proof pending." `TASK-DOOR-003.md:139` states the same procedure. No
remote-apply artefact exists in DOOR-014's evidence, yet DOOR-014 was recorded `completed`
(merge `fe5874b1`). The per-task review could not catch it: both local lanes apply migrations
themselves, so every in-repo proof stayed green.

Repair applied and verified:

```
npx wrangler d1 migrations apply holocron-archive-preview --env preview --remote   → 0002 ✅
npx wrangler d1 migrations apply holocron-archive --remote                        → 0002 ✅
production counts after migration: documents 0, delivery_staging_attempts 0, sources 0
```

After the repair, step 15 delivered a document, a source and the 70-byte figure.

## G-2 (blocking, fixed) — a second delivery of the same figure bytes could never land

After G-1, step 15 failed a second time, on a fresh run:

```
SAVE_FAILED — the delivery batch did not commit … D1_ERROR: UNIQUE constraint failed:
file_objects.content_hash: SQLITE_CONSTRAINT (extended: SQLITE_CONSTRAINT_UNIQUE)
```

`file_objects.content_hash` carries a UNIQUE index (`migrations/0001_door_v1.sql:178`) and
`document_assets` is the `(document_id, file_object_id)` join, so the schema is content-addressed.
`contentCommitStatements()` inserted a NEW `file_objects` row per delivery, so any second delivery
whose figure bytes were already archived aborted the whole single batch. Two research reports that
share an image can never both be delivered.

Gate step 15 re-runs per run with a fixed PNG literal, so the step itself demonstrates the defect on
its second run against the same database.

Fix (branch `fix/door-014-duplicate-figure`, commit `dbf266810`):

- `contentCommitStatements` reuses the archived `file_objects` row for a hash it already holds, and
  collapses a repeated hash inside one payload (the `document_assets` primary key is
  `(document_id, file_object_id)`).
- `researchDeliver` reads the archived ids before the batch and deletes the redundant staged R2
  copy after a successful commit.
- New proof `DOOR-014-DUPLICATE-FIGURE`: two deliveries, identical bytes, one object row, two joins,
  both documents readable.

RED proof: with only the two source files reverted, the new test fails with exactly the live
message.

## G-3 (gate-step defect, not a product defect) — step 25's payload is below the door's own cap

Step 25 sends `content` of 8,000,000 characters and expects `PAYLOAD_TOO_LARGE`. The door's cap is
`MAX_ROW_BYTES = 8_323_072` (`packages/archive/src/door/limits.ts:57`), so 8,000,000 is 323,072
bytes UNDER the cap and the save is correctly accepted (a document was stored on preview).

The product is right and the step's number is wrong. Verified at 9,000,000 bytes:

```
PAYLOAD_TOO_LARGE — content is 9000000 bytes; the door's document cap is 8323072 bytes
(limits.ts MAX_ROW_BYTES)
```

The step needs a payload above the cap (9,000,000 works) before it can test what it says it tests.
This is a planner correction to `SPRINT.md`; an agent must not quietly re-word a gate.

## G-4 (advisory, from the red-hat review, still open)

- The `KEY_REVOKED` 401 action text still suggests `holo clients issue agents (shared key)`, which
  `issue` refuses for a spaced name. Recorded in `docs/code-quality/known-problems.md`.
- `DOOR-018`'s e2e issues a write-scoped preview client per run and never revokes it; preview now
  holds 9 `door018-*` clients and 4 `gate-*` clients from this gate.
