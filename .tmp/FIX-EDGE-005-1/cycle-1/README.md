# FIX-EDGE-005-1 — cycle-1 evidence

Task: `FIX-EDGE-005-1-re-root-no-figure-unfurl-card-fetches-onto-the-serving-base.md`
Worktree: `.kb-run-sprint/worktrees/sprint-06-.../FIX-EDGE-005-1` (branch moved
to main tip `bd8fe09c7` before verification — the sprint base this worktree was
cut from predated EDGE-005's landing, so its harness did not yet bind
`PUBLIC_DOCS_ORIGIN`; the task's premise requires the bound harness).
Stacks: managed harness (`node scripts/e2e-web.mjs --hold`) on a private
Postgres 18 cluster at `127.0.0.1:5499/holocron_nonprod` (created fresh under
`.tmp/FIX-EDGE-005-1/pgdata/` because a sibling run held the exclusive advisory
lock on the shared nonprod; the origin refuses any database not named exactly
`holocron_nonprod`). Bound Worker = `127.0.0.1:8799` with
`PUBLIC_DOCS_ORIGIN=https://docs.holocrnlib.com` provisioned in the run-scoped
`.dev.vars` by the harness itself (see `green/harness-hold.log`).

## RED (pre-edit spec, bound harness)

| File | What it shows |
|---|---|
| `red/harness-hold.log` | First boot attempt against the shared nonprod — the log shows the binding ABSENT (pre-EDGE-005 harness); superseded by the branch move. |
| `red/no-figure-unfurl.preimpl.bound.log` | **RED on the bound harness.** The unmodified spec fails at gate step 15's head-derived fetch: `fetchCardPng(request, plainOgImageUrl)` fetches the head's og:image ABSOLUTELY — the head now names `https://docs.holocrnlib.com/...` (EDGE-005 binding) — and that absolute fetch answers **404, expected 200**. Exactly the red-herring the task describes. |

## GREEN (post-edit spec, same bound harness, same boot)

| File | What it shows |
|---|---|
| `green/harness-hold.log` | Bound boot: seed v19 (documents=19, document_assets=6), origin ready, worker ready; the provisioning line names `PUBLIC_DOCS_ORIGIN=https://docs.holocrnlib.com`. |
| `green/no-figure-unfurl.green.log` | **GREEN — 1 passed (1.1s), exit 0.** Same spec, only derivation changed: both card fetches re-rooted onto `BASE_URL` via `servingUrl()` (path+query preserved byte-for-byte). The real Worker served real PNG bytes; the 1200x630 IHDR contract and the byte-for-byte CARDS-DIFFER assertion all passed against real bytes. |
| `green/typecheck.log` | `pnpm typecheck` exit 0. |

## Gates

- AC-1: GREEN on the bound managed harness; `grep -c docs.holocrnlib.com` on the
  changed file = **0** — no expectation derives from anything but the serving
  base.
- AC-2: `pnpm typecheck` exit 0; scoped lint
  (`node_modules/.bin/biome check e2e/sprint-04/no-figure-unfurl.spec.ts` from
  `packages/web/`, the scope that owns its `biome.json`) exit 0; `git status`
  shows only the one spec file modified.
- Assertion strength unchanged: the diff is comment prose, one helper, and two
  call-site re-rootings. Zero expect() lines touched.
