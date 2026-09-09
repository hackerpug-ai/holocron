# Task FIX-FUL-PLAT-028-2: Migration 0047 — byte-safe sources content-hash CHECK

> Sprint: [Sprint 04](./SPRINT.md)
> Status: ✅ Completed
> Commit: d85a61012076c0cf5ab57b40eeb557a5f1a68db3
> Type: FIX
> Priority: P0
> Points: 2
> Assignee: mastra-implementer
> Reviewer: mastra-reviewer
> Proposed By: kb-run-sprint driver (from FUL-PLAT-028 implementer blockers, probe-confirmed)
> Remediated By: mastra-implementer
> TDD Mode: red_first
> RED_GREEN_REQUIRED: yes

## What this does

Land migration `0046_fulcrum_sources_byte_safe_hash.sql` (authored as 0047 per the task file; see
Amendments) replacing migration 0042's `sources_content_hash_binds_text` CHECK with a byte-safe
UTF-8 formulation, so source text containing backslashes (markdown escaped-pipe `\|` sequences
inside table rows) can be imported.

## Why

`packages/platform/src/db/migrations/0042_fulcrum_evidence_immutability.sql` defines
`content_hash = encode(sha256(normalized_text::bytea), 'hex')`. Casting TEXT directly to BYTEA
invokes Postgres's legacy `escape` format parser and raises `22P02 invalid input syntax for type
bytea` on any text containing a backslash that is not a valid bytea escape sequence — reproduced
directly against an isolated Postgres. Two of FUL-PLAT-028's five REQUIRED fixture files
(`.spec/prds/fulcrum/05-uc-cyc.md`, `.spec/prds/fulcrum/10-e2e-testing-criteria.md`) contain `\|`
in table rows and fail the INSERT for real. 0042 is an already-applied historical migration and
must not be edited in place.

## How to verify

- RED: against a fresh isolated database migrated through the pre-fix state, inserting a source row whose
  `normalized_text` contains a literal backslash (e.g. a markdown table row with `\|`) fails with
  `22P02`. Capture the failing SQL + error.
- GREEN: after the new migration, the same INSERT succeeds with
  `content_hash = encode(sha256(convert_to(normalized_text, 'UTF8')), 'hex')`, rows imported
  before the fix keep validating (constraint is re-checked, not bypassed), and
  `pnpm vitest run --config tests/harness/fulcrum-vitest.config.ts tests/sprint-04/harness.test.ts -t "FUL-INFRA-012 isolated Postgres lifecycle is real"`
  still passes (real migration runner applies the new migration cleanly on a fresh database).
- `pnpm typecheck` and `pnpm biome check --no-errors-on-unmatched packages/platform/src/db` pass.

## Scope

- packages/platform/src/db/migrations/0046_fulcrum_sources_byte_safe_hash.sql (NEW)
- packages/platform/src/db/schema/evidence.ts (ONLY the documentation mirror of the CHECK, if present)
- tests/sprint-04/fulcrum-byte-safe-hash.test.ts (NEW — the RED/GREEN proof test, real isolated Postgres via the FUL-INFRA-012 harness)

## Critical constraints

- MUST NOT edit 0042 in place; MUST NOT drop/recreate the sources table; the new constraint must be
  a DROP CONSTRAINT + ADD CONSTRAINT pair (or equivalent) inside one migration.
- MUST use `convert_to(normalized_text, 'UTF8')` (byte-safe encoding), never a bare `::bytea` cast.
- MUST prove existing rows still satisfy the new constraint (the migration must fail loudly if any
  historical row would violate it — none should, since SHA-256 hex was already required).
- Real PostgreSQL only, via the FUL-INFRA-012 harness fixtures (createFulcrumTestContext). No
  shared-database writes. No mocks.

## Acceptance criteria

### AC-1: Backslash-bearing source text imports with a correct hash [PRIMARY]

GIVEN: a fresh isolated Postgres database migrated through the new migration.

WHEN: a source row with `normalized_text` containing a literal backslash is inserted with
`content_hash` computed as SHA-256 over its UTF-8 bytes.

THEN: the INSERT succeeds, the constraint holds, and the RED evidence (same insert failing on a
pre-fix database with 22P02) is retained under `.tmp/FIX-FUL-PLAT-028-2/cycle-1/red/`.

## Amendments

### Amendment 1 (cycle 1): migration ordinal 0047 → 0046

The task file named the migration `0047_fulcrum_sources_byte_safe_hash.sql` because FUL-PLAT-028's
lane held `0046_fulcrum_binding_capture.sql` at authoring time. Landing order inverted: this FIX
landed on main FIRST as `0046_fulcrum_sources_byte_safe_hash.sql`, and FUL-PLAT-028 renumbered its
own migration to `0047_fulcrum_binding_capture.sql` in its cycle-2 remediation. Contiguity and
uniqueness of migration ordinals 0000–0047 are verified by the real migration runner.

## Dependencies

```json
{
  "depends_on": [],
  "blocks": []
}
```
