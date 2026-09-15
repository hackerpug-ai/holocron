# cycle-3 — lockfile audit correction (SHELL07-006 / FIX-SHELL07-006-1)

Date: 2026-09-14 · Branch: kb-run-sprint/sprint-07-.../SHELL07-006 · Base for diffs: trunk `010c72ed0`

## What review found in cycle-2's commit (c5b82d0f)

Beyond the two named deviations (bun-types dev-types drift; addon-mcp specifier pin), the
cycle-2 lockfile silently re-resolved the **valibot graph** in the storybook/MCP dev closure:

1. `@storybook/addon-mcp@0.7.0` snapshot: `@tmcp/adapter-valibot` peer suffix and `valibot`
   dep re-pointed valibot **1.5.0 -> 1.2.0**;
2. `@storybook/mcp@0.8.0` snapshot: same **1.5.0 -> 1.2.0**;
3. `@valibot/to-json-schema@1.6.0(valibot@1.5.0(typescript@5.9.3))` snapshot **deleted**;
4. `tmcp@1.19.3` snapshot's `valibot` dep moved **1.3.1 -> 1.5.0**;
5. (cosmetic churn riding the same re-resolution) `picoquery@2.5.0` packages entry moved
   alphabetical position; blank-line placement moved around the `@storybook/mcp@0.8.0`
   entries.

The cycle-2 claim that the addon-mcp pin produced "zero resolution change" was **false** for
the entries above. cycle-2/summary.json has been corrected in place.

## What cycle-3 did

Rebuilt `pnpm-lock.yaml` deterministically from **trunk bytes** (`git show main:pnpm-lock.yaml`)
plus exactly three intended patch groups (script: assertions on every anchor occurrence count;
no blind global edits — the `latest`-tag drift that caused the churn cannot recur because the
file is not re-resolved):

- `@trpc/server` closure: importer entry (packages/web deps, `^11.18.0`), packages entry
  (`@trpc/server@11.18.0`, integrity `sha512-JAvXOuNTxgXjIDfQaOvDq1j66LMNfDJUH1IU7Slfn8EvRv2EkH6ehu3A7zpYhjO0syHHiYg77v2lG2JFJgvw7Q==`),
  snapshot entry (`@trpc/server@11.18.0(typescript@5.9.3)`);
- `@types/bun` + `bun-types` 1.4.0 -> 1.4.2 (the already-named dev-types drift from the
  `latest` tags in packages/mcp + packages/platform — outside this FIX's write set): 2 importer
  version lines, 2 packages entries with swapped integrity hashes, 2 snapshot-dep lines,
  2 drizzle-orm snapshot dep lines, and all `bun-types@1.4.x` peer-suffix strings;
- `@storybook/addon-mcp` specifier pin `latest` -> `0.7.0` (the version trunk was locked to;
  prevents the 0.7.0 -> 10.6.0 dist-tag drift a bare add re-introduces).

Everything else — the entire valibot graph, picoquery position, blank placement — is
byte-identical to trunk by construction.

## Proof

- `pnpm install --frozen-lockfile` → exit 0 (lock internally consistent and installs).
- `bun test packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs` → 3 pass / 0 fail,
  exit 0, no test-file edits (log: `lane-output.log`).
- `pnpm run typecheck` (root tsgo --noEmit) → exit 0.
- Final diff vs trunk preserved verbatim: `lock-vs-trunk-final.diff` (19 hunks, enumerated):
  - importers: @46, @67 (drizzle suffix strings, bun-types drift), @188, @514 (@types/bun
    importer version lines, bun-types drift), @539 (+3: the @trpc/server importer entry),
    @646 (addon-mcp specifier pin latest -> 0.7.0);
  - packages: @6134 (+5: @trpc/server entry), @6161 (@types/bun 1.4.2 entry), @7053
    (bun-types 1.4.2 entry);
  - snapshots: @13899 (@better-auth/drizzle-adapter suffix + dep, bun-types), @18699,
    @18751 (@rocicorp/zero suffix/dep, bun-types), @19603 (+4: @trpc/server snapshot),
    @19643 (@types/bun snapshot 1.4.2), @20507, @20528 (better-auth snapshot suffix + deps,
    bun-types), @20642 (bun-types snapshot 1.4.2), @21471 (two drizzle-orm snapshots'
    suffixes + bun-types dep lines).
  Zero valibot/tmcp/picoquery lines remain (grep count 0).
