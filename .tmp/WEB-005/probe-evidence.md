# WEB-005 Probe Evidence — dependency blockage (pre-implementation)

- **Task:** WEB-005 — Pin the sanitiser schema with a golden-file corpus
- **Worktree:** `/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/WEB-005`
- **Branch:** `kb-run-sprint/sprint-01-a-shared-document-renders-every-figure-it-carries/WEB-005`
- **Base SHA probed:** `3778cc4a71e4af1f134f584cb0caf33723daa180`
- **Date:** 2026-09-01 (dispatch attempt 1)
- **Outcome:** `blocked` — `recoverable_dependency_missing`. No production code was written; per
  supervisor ruling, this file is the only commit of this attempt. No implementation partial
  exists, so nothing here is stubbed or half-edited.

All probes were run by the dispatched implementer against the real services in this worktree.
No secret values are recorded in this file (an environment dump seen during process inspection
was deliberately excluded).

## Why every AC verify command is unrunnable at base 3778cc4a

All four scenario verify commands are of the form
`E2E_BASE_URL=…8788 E2E_ORIGIN_URL=…4111 pnpm --filter @holocron/web exec playwright test
e2e/document-body-golden.spec.ts --grep '<scenario>'` — i.e. they require, simultaneously:
a Playwright runner inside `packages/web`, a built Worker that renders the REAL seeded
documents, the real seeded corpus, and the token-scoped asset route. At this base, none of the
four exist. Probes per dependency follow.

### 1. Playwright surface absent (owned by WEB-008 — in flight at dispatch time)

```
$ E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:4111 \
    pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts \
    --grep 'preserves safe image metadata'
error: unknown command 'test'
ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command failed with exit code 1
```

- `ls packages/web/node_modules/.bin | grep -i playw` → no match; `@playwright/test` is not a
  dependency of `@holocron/web` at this base (it appears in `pnpm-lock.yaml` only as next's
  optional peer).
- No `playwright.config.ts` exists anywhere in the worktree.
- `packages/web/package.json` and `pnpm-lock.yaml` are WEB-008's WRITE-ALLOWED files and are
  WRITE-PROHIBITED to WEB-005 ("All files not explicitly listed").
- **Knock-on:** the already-merged DESIGN-002 spec cannot typecheck at this base, so the
  `web-typecheck` pre-commit gate (packages/web/lefthook.yml) rejects ANY commit staging web
  `.ts` files — including this task's own deliverables:

```
$ cd packages/web && pnpm typecheck
e2e/figure-treatment.spec.ts(5,62): error TS2307: Cannot find module '@playwright/test'
  or its corresponding type declarations.
e2e/figure-treatment.spec.ts(116,5): error TS7031: Binding element 'page' implicitly has an 'any' type.
… (13+ errors, all cascade from the missing module)
```

### 2. `/d/[token]` never fetches the origin (owned by WEB-004 — wave C, not dispatched)

```
$ curl -s http://127.0.0.1:8788/d/share-e2e-figures | grep -o '<article[^>]*>'
(no matches — zero article content)
$ grep -n "TODO(data-wiring)" 'packages/web/app/(public)/d/[token]/page.tsx'
 * TODO(data-wiring): no origin fetch exists yet (`hono-app.ts` origin proxy …)
```

The built Worker returns HTTP 200 but renders a hardcoded placeholder
(`"# Untitled\n\nThis document has no content yet."`), so no real document can reach
`DocumentBody` through the Worker — the exact path every WEB-005 scenario names
("built vinext Worker -> real Hono -> real Postgres"). `app/**` is WRITE-PROHIBITED to WEB-005.

### 3. Seed corpus absent (owned by PLAT-002 — in flight on unlanded branch 56d48a90)

```
$ psql postgres://127.0.0.1:5432/holocron_nonprod --tuples-only --no-align \
    --command "SELECT share_token, count(*) FROM documents WHERE share_token LIKE 'share-e2e%' GROUP BY 1"
share-e2e-figures|1
share-e2e-plain|1
$ psql … --command "SELECT length(content), left(content, 400) FROM documents WHERE share_token='share-e2e-figures'"
2557|# E2E Markdown Reading Fixture …      ← plain fixture; zero `![` figures, no #wide marker
$ git show 56d48a90:packages/platform/src/db/seed-e2e.ts | grep -c '!\['
2                                          ← PLAT-002's builder emits the 3 local + 2 remote figures
```

- The 5-figure corpus (3 local `assets/<id>` references, 2 remote URLs, `#wide` marker on
  `Seeded evaluation chart #wide`) exists only on PLAT-002's unlanded branch; the worktree seed
  writes plain content for document 12.
- **`golden_hostile_markdown` exists on NO branch** (searched `git grep 'onerror'` across 40
  branches; web-client PRD; platform seed sources). Provisioning it requires a `seed-e2e.ts`
  change — WRITE-PROHIBITED to WEB-005. Supervisor ruling: this becomes an orchestrator-granted
  scope addendum on re-dispatch.

### 4. Asset route absent (owned by WEB-006 — pending)

```
$ find packages/web/app -type f | grep -i assets
(no matches)
```

`/d/[token]/assets/[id]` does not exist, so AC-3's "token-scoped local request count equals 3"
cannot resolve even with the corpus seeded.

### 5. Environment: origin on :4111 is a stale primary-checkout process

```
$ curl -s -o /dev/null -w '%{http_code}' -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-figures
500          (same for share-e2e-plain and every other token; /health → 200)
$ lsof -i :4111 + ps -p $(lsof -ti :4111) -o command=
bun …/packages/platform/src/index.ts   PWD=/Users/justinrich/Projects/holocron  ← PRIMARY checkout
```

Recovery probe — a fresh origin booted FROM THIS WORKTREE against the same real nonprod
Postgres serves articles correctly, proving the platform code is healthy and only the
long-running 4111 process is stale (supervisor: WEB-007's implementer is authorized to
kill/replace it):

```
$ DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod PORT=4112 \
    bun packages/platform/src/index.ts &
$ curl -s -o /dev/null -w '%{http_code}' -H 'Accept: application/json' http://127.0.0.1:4112/article/share-e2e-figures
200
$ curl -s -H 'Accept: application/json' http://127.0.0.1:4112/article/share-e2e-figures | head -c 200
{"title":"E2E Document 12 (ai-roi)","content":"# E2E Markdown Reading Fixture …
```

## Sanitiser facts established by direct probe (input to the re-dispatch)

`rehype-sanitize@6` `defaultSchema` (hast-util-sanitize), probed through the exact
`remark-parse → remark-gfm → remark-rehype → rehype-sanitize(defaultSchema)` pipeline
`DocumentBody` uses:

- `attributes.img = ["ariaDescribedBy","ariaLabel","ariaLabelledBy","longDesc","src"]` —
  `alt`/`title`/`width`/`height` survive only via the global `attributes['*']` allowlist
  (`alt`, `height`, `title`, `width` are all present there), so markdown-authored figures
  render `src`, `alt`, `title` intact today; the explicit img-level pin is still warranted to
  survive upstream default churn (the task's production component, in WRITE-ALLOWED
  DocumentBody.tsx).
- `protocols: { src: ['http','https'], href: [http, https, irc, ircs, mailto, xmpp] }` —
  `javascript:` link URLs are dropped (link text kept); `/blobs/` never appears because
  `resolveAssetSrc` is the only rewriter (to be pinned, not duplicated).
- `strip: ['script']` — `<script>alert(1)</script>` renders as bare text `alert(1)`; the
  literal `<script` never reaches HTML. Raw-HTML `<img onerror=…>` / `<p onmouseover=…>` are
  dropped earlier by remark-rehype (no `allowDangerousHtml`), so the golden assertions
  (`<script`, `onerror=`, `javascript:` each 0 occurrences) have real discriminating power.

## Dependency table

| # | Missing dependency | Owner task | Status at dispatch | Recoverable by WEB-005 alone? |
|---|--------------------|-----------|--------------------|-------------------------------|
| 1 | `@playwright/test` devDep + `packages/web/playwright.config.ts` | WEB-008 | in flight (supervisor: merged on main after my base) | No — package.json/lockfile WRITE-PROHIBITED |
| 2 | Origin wiring in `app/(public)/d/[token]/page.tsx` | WEB-004 | pending | No — app/** WRITE-PROHIBITED |
| 3 | 5-figure document-12 seed | PLAT-002 | in flight (branch 56d48a90) | No — seed-e2e.ts WRITE-PROHIBITED |
| 4 | Hostile-markdown seed fixture | unowned | exists on no branch | No — seed-e2e.ts WRITE-PROHIBITED; re-dispatch carries an orchestrator-granted addendum |
| 5 | `/d/[token]/assets/[id]` route | WEB-006 | pending | No — app/** WRITE-PROHIBITED |
| 6 | Stale :4111 origin process (500 on /article/*) | operator / WEB-007 implementer | reaper authorized | Not mine to kill (primary-checkout process) |

## Pre-existing gate failure encountered at commit (resolved by provisioning)

The evidence-only commit initially tripped the `repo-test` pre-commit gate:
`packages/mobile/tests/components/improvements/preview-thumbnail.test.ts` (S-UPLOAD-01 AC-4)
failed with `missing fixture .tmp/S-UPLOAD-01/test-fixture.jpg`.

- **Pre-existence proof (per repo policy):** with this task's staged file stashed, the same
  test failed identically on the untouched base tree (`git stash` → rerun → same
  AssertionError → `git stash pop`). The failure is environmental: `.tmp/` is gitignored, so
  fresh worktrees lack the generated fixture the primary checkout produced during S-UPLOAD-01.
- **Resolution:** provisioned `.tmp/S-UPLOAD-01/test-fixture.jpg` from the COMMITTED bundled
  asset `packages/mobile/assets/e2e/test-fixture.jpg` (SHA-256 identical to the primary
  checkout's generated copy: `963d26ebe28dcc92225480f44d6ba79e4c6b099e`). No repo file was
  modified. After provisioning: `pnpm test:unit` → 89 files / 563 tests passed, 0 failed.
- No hooks were skipped (`LEFTHOOK=0` was never used).

## Probe commands index

1. `pnpm install --prefer-offline` (worktree) — exit 0
2. `E2E_BASE_URL=… E2E_ORIGIN_URL=… pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'preserves safe image metadata'` — fails: `error: unknown command 'test'`
3. `pnpm --filter @holocron/web typecheck` (base tree) — fails: TS2307 `@playwright/test` (pre-existing, from merged DESIGN-002 spec)
4. `pnpm --filter @holocron/web lint` — passes with 13 warnings
5. `pnpm typecheck` (root) — exit 0 (root tsconfig excludes packages/web)
6. `curl` Worker `http://127.0.0.1:8788/d/share-e2e-figures` — 200, placeholder body, no `<article>`
7. `curl` origin `http://127.0.0.1:4111/article/*` — 500 for all tokens; `/health` 200
8. `lsof -i :4111` / `ps` — origin process runs from the primary checkout
9. Fresh origin from worktree on :4112 vs real nonprod Postgres — 200 with real article JSON
10. `psql` nonprod — share tokens present; document 12 content is the plain fixture
11. `git show 56d48a90:packages/platform/src/db/seed-e2e.ts` — PLAT-002 corpus shape (3 local + 2 remote, `#wide` on first local title)
12. `node` unified/rehype probe (this directory) — defaultSchema attribute/protocol/strip facts above
13. `git grep 'onerror'` across branch heads + PRD tree — no hostile fixture anywhere
