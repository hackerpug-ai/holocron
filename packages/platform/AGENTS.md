# packages/platform — local notes

Where code goes in this repo: [`docs/code-quality/profile.md`](../../docs/code-quality/profile.md).
Read that table instead of guessing; this file only covers what is specific to this package.

## What lives here

`src/migrate/` is the `holo migrate` runner added by sprint 04. It reads the old system, snapshots
it, exports a bundle, and rehearses a load into the new archive. The live list of subcommands is
`MIGRATE_SUBCOMMANDS` in `src/cli/commands/migrate.ts`; read that table or run
`holo migrate --help`, which prints each entry's own sentence, rather than keeping a copy here. Its
integration tests are in `tests/integration/migrate/`.

## The first home: a stage

`STAGES` in `src/migrate/stage-list.ts` is the one place a stage registers. `src/migrate/stages.ts`
reads it as the default list and runs it sorted by `order`, so the order records land in never
decides the run order. A stage is `{ name, order, run(ctx), verify(ctx) }`; `verify` is the only
thing that decides whether a stage may be skipped.

## The second home: a subcommand

`MIGRATE_SUBCOMMANDS` in `src/cli/commands/migrate.ts` is the one place a subcommand registers.
`src/cli/holo.ts` hands `migrate …` off to `runMigrateGroup` before its global parser runs, so the
group owns its own flags and `holo.ts` never learns a subcommand's grammar.

## The rule that stops a repeat

A new stage or subcommand is one entry in that table — never a second registry. Run order and
`holo migrate`'s own help are both built from the table alone, so a second list would silently
disagree with the one the runner and the usage text read.

## Test lanes

The migrate integration tests in `tests/integration/migrate/` need `PLATFORM_IT=1` and live
services; without it each lane throws its named refusal rather than skipping. The unit lane covers
the pure helpers in `src/migrate/`: `tests/unit/migrate-proc.test.ts` pins `runProcess` and
`firstLine` from `source.ts`, and `tests/unit/migrate-count-format.test.ts` pins `formatCount` from
`export.ts`. The unit lane excludes `packages/platform/tests/integration/**`, which the integration
lane owns.
