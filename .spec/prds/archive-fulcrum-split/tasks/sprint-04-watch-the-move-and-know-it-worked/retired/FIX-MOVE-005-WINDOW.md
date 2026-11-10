# FIX-MOVE-005-WINDOW — the export window must carry a document and its passages together

> Sprint: [`sprint-04-watch-the-move-and-know-it-worked`](./SPRINT.md) · Type: FIX · Priority: P0
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

## BACKGROUND

**Problem.** `packages/platform/src/migrate/export.ts` defined one `WINDOW_COLUMN =
'created_at'` and `statementFor()` applied it to all five moving tables. But `documents` is
mutated in place: its mutation instant is `updated_at`, bumped by the
`documents_touch_updated_at` trigger added in `packages/platform/src/db/migrations/0048_documents_updated_at.sql`.
`document_assets`, `sources`, `passages` and `file_objects` are append-only and are genuinely
windowed by `created_at`.

**Why it matters.** A window is the whole input to Sprint 07's cutover measurement: MOVE-008 reads
`[watermark − 7 days, watermark]` and replays exactly those rows. A window that returns passages
without their documents does not merely mis-count — it tears the archive. The replayed passages
carry no document, so no embedding job is queued for them, no vector is ever made, and
`bin/holo migrate parity` then reports `search vectors source 220, destination 219; 1 passages have
no vector`. On the production corpus (1,886 documents, most created more than 7 days before the
watermark) the catch-up copy would replay a minority of document rows against nearly every passage,
so the 10-minute cutover number cannot come from this command until the selector is right.

**Measured, on the fixture world's own snapshot** (`bin/holo migrate snapshot` of
`bin/holo db:migrate` + `bin/holo seed:e2e --reset --search-corpus`, window
`since 2026-11-02T18:31:50.095Z until 2026-11-09T11:31:50.095946-07:00`):

| Selector | documents | passages | passages with no document in the window |
|---|---|---|---|
| `created_at` everywhere (before) | 199 | 220 | 1 (`019ce1eb-01e8-76fe-9a60-f4ad641b75c3` → document `…b00000000001`) |
| the row's own mutation instant (after) | 200 | 220 | 0 |

The cluster says why: over that window `documents_created = 199`, `documents_updated = 200`,
`passages_created = 220`, and exactly one document's `updated_at` is inside the window while its
`created_at` is not. The orphan passage id is the same one MOVE-008's rehearsal reported, which
makes this defect the cause of that failure rather than a correlation with it.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: give each moving table its own window column — `documents` → `updated_at`;
  `document_assets`, `sources`, `passages`, `file_objects` → `created_at` — as a per-table map read
  by `statementFor()`.
- MUST: keep `--since` / `--until` semantics (`since` inclusive, `until` exclusive), the SQL shape
  (validated literals, parameters, ordering, the read-only transaction) and every column list
  unchanged.
- MUST: accept an optional `bundleDir` on `ExportOptions`, defaulting to the snapshot's own
  `<snapshot>/bundle`, so a caller can write its window elsewhere without building a
  snapshot-shaped view.
- NEVER: change MOVE-008, MOVE-006, MOVE-011, `stage-list.ts`, or any test beyond what `export.ts`
  needs.
- STRICTLY: WRITE-ALLOWED = `packages/platform/src/migrate/export.ts` only.

## THE FIX

1. `WINDOW_COLUMN: string` → `WINDOW_COLUMNS: Readonly<Record<MovingTable, string>>`, with the
   reason each table's column is that column written above it; `statementFor()` reads
   `WINDOW_COLUMNS[table]`.
2. `ExportOptions.bundleDir?: string`; `exportSnapshot` resolves it once
   (`path.resolve(options.bundleDir)`, `paths.bundle` when absent) and uses it for the bundle
   parts, the file-object byte copies and `ExportReport.bundleDir`.

## VERIFY

```sh
PLATFORM_IT=1 pnpm vitest run --project integration \
  packages/platform/tests/integration/migrate/export.test.ts
```

and, against a real snapshot of the fixture world, a windowed export at
`[watermark − 7 days, watermark]` that must print `documents 200` beside `passages 220` with zero
passages whose `document_id` is absent from the same window. `pnpm typecheck`, `pnpm lint`,
`tsgo -p packages/platform/tsconfig.src.json` and `pnpm fallow:boundaries` each exit 0.

**Known pre-existing failure in that lane.** `AC-1: the matching dataset runs the export stage …`
fails on `expected [ 'export', 'd1-import', …(2) ] to deeply equal [ 'export' ]`: the checkpoint
records the four stages now registered by LOAD-002/LOAD-004/LOAD-005, and that assertion predates
them. It fails identically with this fix stashed. It is out of this task's write scope, so it is
recorded, not repaired here.
