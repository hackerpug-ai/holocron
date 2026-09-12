# Gate amendment WEB01-STEPS: steps 9, 32 and 33 observe the product

**Date:** 2026-09-12
**Branch:** `task/WEB01-STEPS`
**Scope:** `SPRINT.md` Human Test Deliverable steps 9, 26, 32 and 33, mirrored in the sprint-01 block of `.spec/prds/web-client/ROADMAP.md`. Step 26 was added in a follow-up on the same day.

## Why

The gate run of 2026-09-03T19:07:41Z ended `blocked`. It passed 30 of 33 steps, and `gate-verification.json` recomputed all 33 with 0 discrepancies. Steps 9, 32 and 33 never ran. Each one told the tester to run a test suite and trust its exit code, and `/kb-run-human-tests` forbids that (rule D7). A human gate has to drive the real product and look at what it does.

Each rewritten step keeps its functional claim and its `exercises:` tags. Only the way the claim is observed changed. Step 33 made three claims, so it is now three steps (33, 34 and 35), each with one observable. No step followed 33, so no later step was renumbered. The step count is now 35.

## Summary

| Step | Claim | New observable | Proven here |
|---|---|---|---|
| 9 | The incumbent HTML article for the frozen comparator token is byte-identical to the immutable pre-freeze baseline | `bin/holo cutover:verify-article` against the running origin | Yes: `ok: true`, `match: true`, 4026 bytes, exit 0 |
| 26 | Every figure on `/d/share-e2e-figures` carries the golden file's caption, sanitised `src`/`alt` and intrinsic dimensions, and no img `width`/`height`/`title` | `curl` of the served page, `diff`ed against the committed golden file; `file` on each served image | Yes: `figures identical to golden: 5`, `intrinsic dimensions identical to golden: 2400x1600 1200x800 1200x800 1200x800 1200x800`, 0 of 10 imgs with those attributes; altered golden and doctored page both fail |
| 32 | A stranger cold-boots the whole stack with one command | `node scripts/e2e-web.mjs --hold`, then `curl` on the booted page | Yes: page 200, 5 figures, clean exit 0, ports freed |
| 33 | A plain static target is refused in under 10 s, with zero specs run | Harness pointed at `python3 -m http.server` | Yes: exit 2, 1.67 s, `specs run: 0` |
| 34 | With the origin down, the harness names the remedy, not a stack trace | Harness in external-origin mode against a closed port | Yes: exit 3, named remedy, 0 stack frames |
| 35 | The GitHub Actions `e2e-web` job passes from a cold install | `gh run list` / `gh run view` for the current `main` sha | No: cannot pass until the operator pushes (see below) |

## How the proof was run

Nothing shared was touched: no shared port, no shared database, and no process I did not start. Everything I started was stopped at the end.

| Resource | Used for the proof | Why |
|---|---|---|
| Postgres | A private PostgreSQL 18.4 cluster on `127.0.0.1:55439`, database `holocron_nonprod`, TCP only | Other lanes share `127.0.0.1:5432/holocron_nonprod`. The platform refuses any database not named `holocron_nonprod`, so the private copy uses a separate cluster with the same name. |
| Schema | `bin/holo db:migrate`: 50 migrations applied, 84/84 domain tables, 0 errors | |
| Seed | `bin/holo seed:e2e --reset --json`, then the harness reseeded the same private database (documents=19, document_assets=6) | |
| Origin (step 9) | `bun packages/platform/src/index.ts` with `PORT=14111` | `:4111` belongs to other lanes |
| Ports (steps 32–34) | Worker `18788`, origin `14111`, wire capture `14112`, static server `19999` | A foreign `python3 -m http.server` has been listening on `:9999` for 11 days. It is not mine, so I left it alone. |
| Checkout | This worktree after `pnpm install --frozen-lockfile` | Its old `node_modules` was stale: the first `bin/holo` run failed with `Export named 'serializeModelOptions' not found` |

### Where the proven command differs from the step text

| Step | Step text | Proof run | Effect on the claim |
|---|---|---|---|
| 9 | `http://127.0.0.1:4111` (the step-7 origin) | `http://127.0.0.1:14111` | None. The URL only selects which running origin is compared. |
| 32(b) | `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod` | `DATABASE_URL=postgres://127.0.0.1:55439/holocron_nonprod`, plus `/usr/bin/time -p` in front of `node` | None. It is the same schema and seed, on a private cluster. |
| 32(e) | Press Ctrl-D in the harness terminal | Stdin was a pipe from `tail -f /dev/null`; killing `tail` closed it | None. Both raise the same stdin `end` event, which the harness handles as a clean stop. |
| 33 | `curl … -w '%{http_code}\n' http://127.0.0.1:19999/` | `curl … -w 'static server http=%{http_code}\n' …` | None. Only the label on the printed line differs. |

All other commands ran exactly as written.

---

## Step 9

### Old text

> 9. Run `pnpm test:integration` filtered to the mk6 cutover article baseline — it passes.   `exercises: PLAT-001, PLAT-003`

### New text

> 9. With the origin from step 7 still running on :4111, run `HOLO_VERIFY_BASE_URL=http://127.0.0.1:4111 bin/holo cutover:verify-article --baseline packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json --base-url http://127.0.0.1:4111 --json` — it exits 0 and prints `"ok": true`, `"match": true`, `"status": 200` and `"byteLength": 4026`, with `"sha256"` equal to `"baselineSha256"` (`8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9`). This proves the incumbent HTML article for the frozen comparator token `e2e-share-token-00000000-0000-4000-8000-000000000001` is still byte-identical to the immutable pre-freeze baseline. `HOLO_VERIFY_BASE_URL` is required: without it the CLI refuses with `MISSING_DEPLOYMENT_ENV`.   `exercises: PLAT-001, PLAT-003`

### Why this observable

`cutover:verify-article` (`packages/platform/src/cli/holo.ts:4198`, `runVerifyArticle` in `packages/platform/src/cutover/soak-fence.ts:3345`) does over the network what the integration suite does in-process. It sends a real `GET /article/<token>` to a server that is already running, hashes the bytes it gets back, and compares the hash and length with the committed baseline. It also reads the server's `pid` from `/health`, so it cannot be satisfied by a server it started itself. The suite calls this same function (`sprint29-soak-flip.test.ts:1914`).

It works against a local seeded origin:

- **Deployment env:** the check requires `HOLO_VERIFY_BASE_URL`, `HOLO_SOAK_BASE_URL` or `PLATFORM_URL` in the environment. `--base-url` alone is not enough. The step sets the variable inline.
- **Health identity:** a local origin's `/health` reports `pid` and `deployment: {"ready": true, "required": false, "identity": null}`. That passes, because the container-runtime check applies only when a deployment identity exists.
- **Fence:** `runVerifyArticle` does not require the migration fence to be armed.
- **Byte stability:** the seed pins document 1's `created_at` to `2026-08-02T00:00:00.000Z` (`E2E_FROZEN_COMPARATOR_CREATED_AT`, `seed-e2e.ts:245`), so any seeded database reproduces the committed hash on any day. Step 2 seeds the database first.

### Real output

```
$ curl -s http://127.0.0.1:14111/health | jq -c '{status, pid, db: .db.ready, deployment}'
{"status":"degraded","pid":75570,"db":true,"deployment":{"ready":true,"required":false,"identity":null}}

$ HOLO_VERIFY_BASE_URL=http://127.0.0.1:14111 bin/holo cutover:verify-article --baseline packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json --base-url http://127.0.0.1:14111 --json
{
  "ok": true,
  "status": 200,
  "sha256": "8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9",
  "byteLength": 4026,
  "baselineSha256": "8774761a66d76b01f8f38470a09a5781a1e7a9b88253847e10eef44d1e7912b9",
  "baselineByteLength": 4026,
  "shareToken": "e2e-share-token-00000000-0000-4000-8000-000000000001",
  "match": true,
  "transport": "network",
  "base_url": "http://127.0.0.1:14111",
  "target_identity": {
    "host": "127.0.0.1",
    "port": 14111,
    "service_label": "pid:75570",
    "pid": 75570,
    "identity_source": "health",
    "observed_at_ms": 1789244403956,
    "uptime_ms": 32162
  }
}
exit=0
```

### It fails when it should

The observable is not a constant `true`. Against the same running origin:

```
== tampered baseline (first hex digit of sha256 changed in a scratch copy)
{"ok":false,"match":false,"status":200,"sha256":"8774761a66d7","baselineSha256":"0774761a66d7"}
exit=1
== no deployment env
{"ok":false,"match":false,"error":"MISSING_DEPLOYMENT_ENV: set HOLO_VERIFY_BASE_URL (or HOLO_SOAK_BASE_URL / PLATFORM_URL) to a pre-existing listening stack before verify"}
exit=1
```

---

## Step 26 (follow-up, 2026-09-12)

### Old text

> 26. Run `pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'preserves safe image metadata'` against the Worker from step 11 — the golden-file corpus passes. The snapshot pins caption text, sanitised `src`/`alt`, and intrinsic decode dimensions (`width:match` / `height:match`) for every figure. The golden file does not emit img `width`, `height`, or `title` attributes.   `exercises: WEB-005`

The ROADMAP mirror carried an older, contradicting version: `pnpm --filter @holocron/web test -- document-body-golden`, claiming the sanitiser *preserved* `width`, `height` and `title`. Both are replaced by the text below.

### New text

> 26. Against the Worker from step 11, compare every figure on `/d/share-e2e-figures` with the committed golden file `packages/web/e2e/golden/document-body/share-e2e-figures.html`, from the repo root with `DATABASE_URL` still pointing at the database seeded in step 2. (a) Run `curl -s -o .tmp/share-e2e-figures.html -w '%{http_code}\n' http://127.0.0.1:8788/d/share-e2e-figures` — prints 200. (b) Run `perl -0ne 'print "$1\n" while /(<figure\b.*?<\/figure>)/gs' .tmp/share-e2e-figures.html | perl -pe 's/ ([A-Za-z][A-Za-z-]*)="/ \L$1\E="/g; s#"/>#">#g; s#http://127\.0\.0\.1:4111#{{originBase}}#g' | sed -f <(psql "$DATABASE_URL" -Atc "SELECT 's#' || f.id || '#{{asset' || (row_number() OVER (ORDER BY f.original_name) - 1) || '}}#g' FROM document_assets a JOIN documents d ON d.id::text = a.document_id JOIN file_objects f ON f.id::text = a.file_object_id WHERE d.share_token = 'share-e2e-figures'") | diff - <(grep '^<figure' packages/web/e2e/golden/document-body/share-e2e-figures.html) && echo "figures identical to golden: $(grep -c '^<figure' packages/web/e2e/golden/document-body/share-e2e-figures.html)"` — prints only `figures identical to golden: 5`. This compares each served figure's caption text, sanitised `src` and `alt`, and full markup with the golden. The seeded asset ids and origin base become the golden's `{{assetN}}` and `{{originBase}}` placeholders, and attribute names are lowercased and `<img …/>` loses its slash, which is how a browser serialises the same HTML. Any difference prints a `diff` and exits 1. (c) Run `diff <(perl -0ne 'print "$1\n" while /<button[^>]*><img [^>]*src="([^"]+)"/g' .tmp/share-e2e-figures.html | while read -r src; do case "$src" in http*) url="$src" ;; *) url="http://127.0.0.1:8788$src" ;; esac; curl -s -o .tmp/figure.bin "$url"; file -b .tmp/figure.bin | grep -oE '[0-9]+ x [0-9]+' | tr -d ' '; done) <(grep -oE 'golden-intrinsic: [0-9]+x[0-9]+' packages/web/e2e/golden/document-body/share-e2e-figures.html | cut -d' ' -f2) && echo "intrinsic dimensions identical to golden: $(grep -oE 'golden-intrinsic: [0-9]+x[0-9]+' packages/web/e2e/golden/document-body/share-e2e-figures.html | cut -d' ' -f2 | paste -sd' ' -)"` — prints only `intrinsic dimensions identical to golden: 2400x1600 1200x800 1200x800 1200x800 1200x800`, the pixel sizes `file` reads from the image bytes each figure actually serves. (d) Run `perl -0ne 'print "$1\n" while /(<img\b[^>]*>)/g' .tmp/share-e2e-figures.html | awk '/ (width|height|title)=/{n++} END{print "img tags: " NR ", with width/height/title: " n+0}'` — prints `img tags: 10, with width/height/title: 0`.   `exercises: WEB-005`

### Why the old step passed without checking anything

On 2026-09-03 the runner could not execute the old command (D7 forbids it), so it recorded step 26 as a UI step. The only UI assertion `run-ui-step.mjs` supports is `locator_text_regex`. The plan (`gate-plan.json` step 26) opened `/d/share-e2e-figures` and passed because the page body contained the text `Seeded evaluation chart`. It compared nothing against the golden file. Steps 13 and 16, which are DevTools-console expressions, were graded the same shallow way. That is why this rewrite is a terminal step: its exit code and printed lines are what the verifier recomputes (D3), rather than a console expression the UI driver cannot run.

### Why this observable

The spec (`packages/web/e2e/document-body-golden.spec.ts`, test `preserves safe image metadata …`) proves the claim in two ways:

- **Markup:** it compares each rendered `<figure>` with the golden figure line, after putting placeholders in place of the live asset ids and origin base (`substitutionMap`, `compareWithGolden`).
- **Pixel size:** it compares each image's decoded `naturalWidth`×`naturalHeight` with the golden's `golden-intrinsic` comment.

The new step makes the same two observations on the bytes the running Worker actually serves:

- **(b) Markup against the golden.** The golden file stores each figure on one line with every attribute, so an exact `diff` pins caption text, sanitised `src` and `alt`, and the absence of `width`/`height`/`title` together. The asset ids come from the same `document_assets` → `file_objects` query the spec uses, ordered by file name (chart, figure-a, figure-b are `asset0`–`asset2`). The only normalisation is HTML serialisation. React writes `popoverTarget` and `fetchPriority` and self-closes `<img …/>`, while the golden was captured from the browser's `outerHTML`, which lowercases attribute names and drops the slash. Nothing about content is normalised away.
- **(c) Pixel size.** `file` reads the width and height from each PNG's header. For a PNG, that is exactly what a browser reports as `naturalWidth`/`naturalHeight`. Both token-route figures (fetched through the Worker) and the two absolute origin-route figures (fetched as served) are checked.
- **(d) Forbidden attributes.** This makes "no img `width`/`height`/`title`" an explicit count across all 10 `<img>` tags: 5 inline plus 5 popover clones. It exits 0 either way; the step is judged by the printed count.

The origin base `http://127.0.0.1:4111` in (b) is what step 2's `pnpm seed:e2e` bakes into the document body (`HOLO_E2E_ORIGIN_BASE_URL` default).

### Real output

The proof ran on a private stack booted with `node scripts/e2e-web.mjs --hold` (step 32's command) against the private Postgres cluster. The step commands were stored in a file and run via `bash -c` and `zsh -c`, so no shell hook rewrote them. The only substitutions were `127.0.0.1:8788` → `127.0.0.1:18788` and `127.0.0.1:4111` → `127.0.0.1:14111` (also in its escaped form `127\.0\.0\.1:4111`), with `DATABASE_URL=postgres://127.0.0.1:55439/holocron_nonprod`.

Before any comparison, the served HTML looked like this (figure 0, ids from this seed):

```
<figure class="my-[var(--flow-figure)] [grid-column:full]" data-full-bleed="true"><button class="block w-full cursor-zoom-in border-0 bg-transparent p-0 text-left" popoverTarget="fig-0" type="button"><img alt="Research pipeline throughput across the seeded evaluation window" class="doc-figure-img w-full border border-paper-rule object-contain rounded-[var(--radius-bleed-phone)]" decoding="sync" fetchPriority="high" loading="eager" src="/d/share-e2e-figures/assets/00000000-0000-77cf-a990-297acca9f8ce"/></button>…<figcaption class="mt-2 text-paper-ink-muted px-[var(--gutter)]">Seeded evaluation chart</figcaption></figure>
```

Positive, under bash (zsh printed the same four results, each with exit 0):

```
[bash 26(a)] $ curl -s -o .tmp/share-e2e-figures.html -w '%{http_code}\n' http://127.0.0.1:18788/d/share-e2e-figures
200
[bash 26(a)] exit=0

[bash 26(b)] $ perl -0ne 'print "$1\n" while /(<figure\b.*?<\/figure>)/gs' .tmp/share-e2e-figures.html | perl -pe 's/ ([A-Za-z][A-Za-z-]*)="/ \L$1\E="/g; s#"/>#">#g; s#http://127\.0\.0\.1:14111#{{originBase}}#g' | sed -f <(psql "$DATABASE_URL" -Atc "SELECT 's#' || f.id || '#{{asset' || (row_number() OVER (ORDER BY f.original_name) - 1) || '}}#g' FROM document_assets a JOIN documents d ON d.id::text = a.document_id JOIN file_objects f ON f.id::text = a.file_object_id WHERE d.share_token = 'share-e2e-figures'") | diff - <(grep '^<figure' packages/web/e2e/golden/document-body/share-e2e-figures.html) && echo "figures identical to golden: $(grep -c '^<figure' packages/web/e2e/golden/document-body/share-e2e-figures.html)"
figures identical to golden: 5
[bash 26(b)] exit=0

[bash 26(c)] $ diff <(perl -0ne 'print "$1\n" while /<button[^>]*><img [^>]*src="([^"]+)"/g' .tmp/share-e2e-figures.html | while read -r src; do case "$src" in http*) url="$src" ;; *) url="http://127.0.0.1:18788$src" ;; esac; curl -s -o .tmp/figure.bin "$url"; file -b .tmp/figure.bin | grep -oE '[0-9]+ x [0-9]+' | tr -d ' '; done) <(grep -oE 'golden-intrinsic: [0-9]+x[0-9]+' packages/web/e2e/golden/document-body/share-e2e-figures.html | cut -d' ' -f2) && echo "intrinsic dimensions identical to golden: $(grep -oE 'golden-intrinsic: [0-9]+x[0-9]+' packages/web/e2e/golden/document-body/share-e2e-figures.html | cut -d' ' -f2 | paste -sd' ' -)"
intrinsic dimensions identical to golden: 2400x1600 1200x800 1200x800 1200x800 1200x800
[bash 26(c)] exit=0

[bash 26(d)] $ perl -0ne 'print "$1\n" while /(<img\b[^>]*>)/g' .tmp/share-e2e-figures.html | awk '/ (width|height|title)=/{n++} END{print "img tags: " NR ", with width/height/title: " n+0}'
img tags: 10, with width/height/title: 0
[bash 26(d)] exit=0
```

### It fails when it should

**N1: a deliberately altered copy of the golden file.** In a scratch copy, one caption changed from `Replica fan-out` to `Replica fan-in`, and the first intrinsic size from `2400x1600` to `2400x1601` ("altered golden differs from committed golden in 2 lines"). Actions (b) and (c) were then pointed at that copy:

```
[N1 (b) vs altered golden]
3c3
< <figure class="my-[var(--flow-figure)] [grid-column:measure]">…<figcaption class="mt-2 text-paper-ink-muted">Replica fan-out</figcaption></figure>
---
> <figure class="my-[var(--flow-figure)] [grid-column:measure]">…<figcaption class="mt-2 text-paper-ink-muted">Replica fan-in</figcaption></figure>
[N1 (b) vs altered golden] exit=1

[N1 (c) vs altered golden]
1c1
< 2400x1600
---
> 2400x1601
[N1 (c) vs altered golden] exit=1
```

**N2: a doctored copy of the served page.** In a scratch copy, `width="640"` was injected into the first `<img>`:

```
[N2 (b) doctored page]
1c1
< <figure class="my-[var(--flow-figure)] [grid-column:full]" data-full-bleed="true"><button …><img width="640" alt="Research pipeline throughput across the seeded evaluation window" …
---
> <figure class="my-[var(--flow-figure)] [grid-column:full]" data-full-bleed="true"><button …><img alt="Research pipeline throughput across the seeded evaluation window" …
[N2 (b) doctored page] exit=1

[N2 (d) doctored page]
img tags: 10, with width/height/title: 1
[N2 (d) doctored page] exit=0
```

In every negative, neither `figures identical to golden` nor `intrinsic dimensions identical to golden` was printed. The long `diff` lines above are shortened with `…` only where they repeat attributes already shown in full.

After the proof, closing stdin stopped the stack (`e2e-web: exit 0 — hold released (stdin closed)`), and the private Postgres was stopped.

---

## Step 32

### Old text

> 32. From a clean checkout with only Postgres running, run `pnpm install` then `pnpm e2e:web` from the repo root with no servers started by hand — it exits 0 and its summary reports 0 failed and 0 skipped.   `exercises: WEB-009, WEB-010, SEC-001, UI-003, WEB-008`

### New text

> 32. Cold-boot the whole stack with one command and no servers started by hand. (a) From the repo root run `pnpm install --frozen-lockfile` — exits 0. (b) In a separate terminal run `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod E2E_BASE_URL=http://127.0.0.1:18788 E2E_ORIGIN_URL=http://127.0.0.1:14111 node scripts/e2e-web.mjs --hold` — it seeds the database, builds the Worker, starts its own origin and Worker, and within about five minutes prints `e2e-web: services ready — origin http://127.0.0.1:14111 …, worker http://127.0.0.1:18788 …` followed by `e2e-web: holding — close stdin for a clean stop (exit 0)`. Hold mode runs no Playwright spec. The private ports keep the page you observe separate from the hand-started servers of steps 7 and 11. (c) In the step shell run `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:18788/d/share-e2e-figures` — prints 200. (d) Run `curl -s http://127.0.0.1:18788/d/share-e2e-figures | grep -o '<figure' | wc -l` — prints 5. (e) Press Ctrl-D in the harness terminal — it prints `e2e-web: exit 0 — hold released (stdin closed)` and exits 0; then `lsof -nP -iTCP:18788 -sTCP:LISTEN | wc -l` prints 0.   `exercises: WEB-009, WEB-010, SEC-001, UI-003, WEB-008`

### Why this observable

The claim is a turnkey cold boot: one command brings up the whole stack. "0 failed / 0 skipped" describes a test suite, not what a person sees, so the new step checks what a stranger would check after booting: the page answers 200 and carries its five figures.

`--hold` (`scripts/lib/e2e-web/harness.mjs:88`, hold block at `:1319`) runs the same boot sequence as a full run, then stops before Gate 8, the Playwright pass. The sequence covers the early target gate, the database lock, the seed, the Worker build, the origin, the wire capture, the Worker, the late identity gate, and the unbound Worker. The harness prints `e2e-web: holding — …` as its ready line and waits on stdin.

Two notes on what hold mode does:

- Before holding, it runs the harness's seven wired verify scripts (Gate 7.5). Examples are `verify:public-tree` and `verify-public-cache.mjs --case document-200`. These are boot gates the harness owns, not Playwright specs. The step is judged by the stranger's `curl`s, not by those scripts.
- The step pins `E2E_BASE_URL` and `E2E_ORIGIN_URL` to private ports on purpose. Step 11's hand-started Worker holds `:8788`, and step 7's origin holds `:4111`. On the default ports, either gate 1 would refuse the run, or the `curl` might hit the hand-started Worker instead of the one the harness booted.

### Real output

Harness terminal (the `verify` progress lines are omitted; every one printed `passed`):

```
e2e-web: cold-boot harness starting
e2e-web: repo root /Users/justinrich/Projects/holocron/.claude/worktrees/WEB01-STEPS
e2e-web: target http://127.0.0.1:18788; resolved worker port 18788; origin http://127.0.0.1:14111 (mode: boot)
e2e-web: early target gate passed (requested base URL port is free)
e2e-web: exclusive nonprod database lock acquired (advisory key 736251480912; released on every terminal path; auto-released on crash when the session dies)
e2e-web: start-of-run stale-lock sweep (exclusive nonprod lock held) — no blob-mutex lock state present (/Users/justinrich/Projects/holocron/.claude/worktrees/WEB01-STEPS/.tmp/e2e-web/locks)
e2e-web: provisioned run-scoped worker bindings (/Users/justinrich/Projects/holocron/.claude/worktrees/WEB01-STEPS/packages/web/.dev.vars; ORIGIN_BASE_URL=http://127.0.0.1:14112 (wire capture → http://127.0.0.1:14111), PUBLIC_DOCS_ORIGIN=https://docs.holocrnlib.com, CF_ACCESS tuple=local placeholders; 0600; removed on exit)
e2e-web: seeding real database (entrypoint: holo seed:e2e --reset --json)
e2e-web: seed gate passed in 7.0s (documents=19 document_assets=6)
e2e-web: cleared persisted worker cache (.wrangler/state/v3/cache) for run scope
e2e-web: building the vinext Worker (pnpm --filter @holocron/web run build:worker)
e2e-web: build gate passed (dist/client bundle present)
e2e-web: starting the Hono origin (bun packages/platform/src/index.ts; port 14111)
e2e-web: origin ready (HTTP 200; db.ready=true)
e2e-web: starting the Worker→origin wire capture (node packages/web/e2e/fixtures/origin-wire-capture.mjs; http://127.0.0.1:14112 → http://127.0.0.1:14111)
e2e-web: wire capture ready (http://127.0.0.1:14112 → http://127.0.0.1:14111; JSONL: /Users/justinrich/Projects/holocron/.claude/worktrees/WEB01-STEPS/.tmp/e2e-web/logs/origin-wire.jsonl)
e2e-web: starting the built Worker (pnpm --filter @holocron/web run dev:worker; port 18788)
e2e-web: worker ready (listener: pid 35403: /Users/justinrich/Projects/holocron/.claude/worktrees/WEB01-STEPS/node_modules/@cloudflare/workerd-darwin-arm64/bin/workerd serve --binary --experimental --sock…; http: HTTP 307)
e2e-web: late target gate passed (wrangler-local workerd serving the built bundle)
e2e-web: starting the unbound canonical Worker (dev:worker bundle; routes-free derived config; --var PUBLIC_DOCS_ORIGIN: + --var SELF:; port 57848)
e2e-web: unbound canonical Worker ready (http://127.0.0.1:57848); E2E_UNBOUND_BASE_URL exported to the Playwright pass
e2e-web: services ready — origin http://127.0.0.1:14111 (pid 31831), worker http://127.0.0.1:18788 (pid 33373), unbound canonical worker http://127.0.0.1:57848 (pid 41249)
e2e-web: owned pids: hono-origin=31831 origin-wire-capture=33268 vinext-worker=33373 vinext-worker-unbound=41249
e2e-web: holding — close stdin for a clean stop (exit 0); SIGINT/SIGTERM stop cleanly (exit 130/143)
```

Step shell while holding:

```
$ curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:18788/d/share-e2e-figures
200
$ curl -s http://127.0.0.1:18788/d/share-e2e-figures | grep -o '<figure' | wc -l
       5
```

For context (not asserted by the step), the same page carried 10 `<img` (5 inline plus 5 popover clones, matching step 24), 5 `<figcaption`, and 6 `data-full-bleed` occurrences.

Stdin closed:

```
e2e-web: stopped hono-origin (pid 31831)
e2e-web: stopped origin-wire-capture (pid 33268)
e2e-web: stopped vinext-worker (pid 33373)
e2e-web: stopped vinext-worker-unbound (pid 41249)
e2e-web: cleanup verified (owned descendants=4/4; origin port free=true; wire port free=true; worker port free=true; unbound worker port free=true; service logs retained at /Users/justinrich/Projects/holocron/.claude/worktrees/WEB01-STEPS/.tmp/e2e-web/logs)
e2e-web: removed run-scoped worker bindings (/Users/justinrich/Projects/holocron/.claude/worktrees/WEB01-STEPS/packages/web/.dev.vars)
e2e-web: released the exclusive nonprod database lock (advisory key 736251480912)
e2e-web: cleanup — no blob-mutex lock state present (/Users/justinrich/Projects/holocron/.claude/worktrees/WEB01-STEPS/.tmp/e2e-web/locks)
e2e-web: exit 0 — hold released (stdin closed)
real 265.81
harness exit=0

$ lsof -nP -iTCP:18788 -sTCP:LISTEN | wc -l
       0
```

### Action (a): `pnpm install` exits 1 on this machine today

```
. prepare$ lefthook install
. prepare: │  Error: core.hooksPath is set locally to '--worktree'
. prepare: Failed
 ELIFECYCLE  Command failed with exit code 1.
pnpm install exit=1
```

Every package was linked ("added 2499, done"), and the boot above ran on that install. The exit code is 1 because the root `prepare` script runs `lefthook install`, and lefthook refuses because the shared repository git config has `core.hooksPath = --worktree` (`git config --local --get-all core.hooksPath` prints `--worktree`). That is a machine setting, not product code. A fresh clone does not have it. I did not change it, because it controls hook enforcement. Until the operator fixes it, action 32(a) fails on this machine, and so does step 1. Operator fix, from lefthook's own hint: `git config --unset-all --local core.hooksPath`, then `lefthook install`.

---

## Step 33 (was the first claim of old step 33)

### Old text

> 33. Point the harness at a plain static server instead of the built worker: `E2E_BASE_URL=http://127.0.0.1:9999 pnpm e2e:web` with `python3 -m http.server 9999` running — it exits non-zero within 10 seconds printing that the target is not a Next-on-Workers build, and runs zero specs. Then kill the origin process and run `pnpm e2e:web` again — it exits non-zero printing a named preflight remedy naming the unreachable origin and the command to start it, not a stack trace. Finally push the branch and open the GitHub Actions run for `e2e-web` — the job installs browsers from cold, runs the same `pnpm e2e:web`, and reports 0 failed and 0 skipped.   `exercises: WEB-009`

### New text

> 33. Point the harness at a plain static server instead of the built worker. In a separate terminal run `python3 -m http.server 19999 --bind 127.0.0.1`, and confirm `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:19999/` prints 200. Then run `E2E_BASE_URL=http://127.0.0.1:19999 /usr/bin/time -p node scripts/e2e-web.mjs; echo "exit=$?"` — it prints `e2e-web: FAILED — the requested base URL is already served by something that is not a Next-on-Workers build` and `specs run: 0 (playwright not invoked)`, then a `real` time under 10 seconds and `exit=2`. Stop the static server with Ctrl-C.   `exercises: WEB-009`

### Why this observable

This follows the contract in `scripts/lib/e2e-web/negative-target.mjs`. The early target gate (`harness.mjs:540`) runs before the database lock, the seed or the build. When the requested port is served by anything other than a wrangler-local workerd, it exits 2. `/usr/bin/time -p` shows the elapsed time, and `echo "exit=$?"` shows the exit code, so the tester sees all three claims directly. The port moved from 9999 to 19999 because a foreign static server has held `:9999` on this machine for 11 days. Starting a second one there would fail with "Address already in use". The python server's startup banner is buffered, so the step confirms the server is up with `curl` instead.

### Real output

```
$ curl -s -o /dev/null -w 'static server http=%{http_code}\n' http://127.0.0.1:19999/
static server http=200

$ E2E_BASE_URL=http://127.0.0.1:19999 /usr/bin/time -p node scripts/e2e-web.mjs; echo "exit=$?"
e2e-web: cold-boot harness starting
e2e-web: repo root /Users/justinrich/Projects/holocron/.claude/worktrees/WEB01-STEPS
e2e-web: target http://127.0.0.1:19999; resolved worker port 19999; origin http://127.0.0.1:4111 (mode: boot)
e2e-web: FAILED — the requested base URL is already served by something that is not a Next-on-Workers build
  target: http://127.0.0.1:19999
  listener: pid 59248: /opt/homebrew/Cellar/python@3.14/3.14.7/Frameworks/Python.framework/Versions/3.14/Resources/Python.app/Contents/MacOS/Python -m http.server 19999 --bind 127.0.0…
  log path: /Users/justinrich/Projects/holocron/.claude/worktrees/WEB01-STEPS/.tmp/e2e-web/logs/worker.log
  detail: not a Next-on-Workers build: pid 59248: /opt/homebrew/Cellar/python@3.14/3.14.7/Frameworks/Python.framework/Versions/3.14/Resources/Python.app/Contents/MacOS/Python -m http.server 19999 --bind 127.0.0…. A reachable port alone never proves Worker identity.
specs run: 0 (playwright not invoked)
e2e-web: cleanup — blob-mutex lock sweep skipped (exclusive lock never held; next run's start-of-run sweep owns stale state)
e2e-web: exit 2 — the requested base URL is already served by something that is not a Next-on-Workers build
real 1.67
user 0.40
sys 0.33
exit=2
```

After I killed the static server I had started: `port 19999 listeners after cleanup: 0`.

---

## Step 34 (was the second claim of old step 33)

### New text

> 34. Stage a stopped origin. Confirm `lsof -nP -iTCP:14111 -sTCP:LISTEN | wc -l` prints 0, then run `env -u DATABASE_URL E2E_ORIGIN_MODE=external E2E_ORIGIN_URL=http://127.0.0.1:14111 E2E_BASE_URL=http://127.0.0.1:18788 node scripts/e2e-web.mjs > .tmp/origin-down.log 2>&1; echo "exit=$?"; cat .tmp/origin-down.log; awk '/^[[:space:]]+at /{n++} END{print "stack-frame lines: " n+0}' .tmp/origin-down.log` — it prints `exit=3`, then `e2e-web: FAILED — the Hono origin is not ready` with the lines `service: Hono origin`, `url: http://127.0.0.1:14111` and `start command: bun packages/platform/src/index.ts`, then `specs run: 0 (playwright not invoked)`, and finally `stack-frame lines: 0` — a named preflight remedy, not a stack trace.   `exercises: WEB-009`

### Why this observable

This follows the contract in `scripts/lib/e2e-web/negative-origin.mjs`. In the default boot mode the harness starts its own origin, so "the origin is down" can only be staged in external mode (`E2E_ORIGIN_MODE=external`), where the harness expects an operator-started origin and only checks it. The step makes three choices on purpose:

- **Closed private port:** `E2E_ORIGIN_URL` points at a private port confirmed closed first, so the result does not depend on whether step 7's origin is still up.
- **No database lock:** `env -u DATABASE_URL` skips the exclusive nonprod database lock, which is unrelated to this claim. Without it, a concurrent `e2e-web` run elsewhere would fail this step with exit 4 for a different reason.
- **Stack-frame count:** the `awk` count turns "not a stack trace" into a number the tester can read. It exits 0 even when the count is 0.

### Real output

```
$ lsof -nP -iTCP:14111 -sTCP:LISTEN | wc -l
       0
$ env -u DATABASE_URL E2E_ORIGIN_MODE=external E2E_ORIGIN_URL=http://127.0.0.1:14111 E2E_BASE_URL=http://127.0.0.1:18788 node scripts/e2e-web.mjs > .tmp/origin-down.log 2>&1; echo "exit=$?"; cat .tmp/origin-down.log; awk '/^[[:space:]]+at /{n++} END{print "stack-frame lines: " n+0}' .tmp/origin-down.log
exit=3
e2e-web: cold-boot harness starting
e2e-web: repo root /Users/justinrich/Projects/holocron/.claude/worktrees/WEB01-STEPS
e2e-web: target http://127.0.0.1:18788; resolved worker port 18788; origin http://127.0.0.1:14111 (mode: external)
e2e-web: early target gate passed (requested base URL port is free)
e2e-web: exclusive nonprod database lock skipped (no DATABASE_URL)
e2e-web: provisioned run-scoped worker bindings (/Users/justinrich/Projects/holocron/.claude/worktrees/WEB01-STEPS/packages/web/.dev.vars; ORIGIN_BASE_URL=http://127.0.0.1:14112 (wire capture → http://127.0.0.1:14111), PUBLIC_DOCS_ORIGIN=https://docs.holocrnlib.com, CF_ACCESS tuple=local placeholders; 0600; removed on exit)
e2e-web: FAILED — the Hono origin is not ready
  service: Hono origin
  url: http://127.0.0.1:14111
  log path: /Users/justinrich/Projects/holocron/.claude/worktrees/WEB01-STEPS/.tmp/e2e-web/logs/hono-origin.log
  start command: bun packages/platform/src/index.ts
  detail: fetch failed (cause: connect ECONNREFUSED 127.0.0.1:14111)
specs run: 0 (playwright not invoked)
e2e-web: removed run-scoped worker bindings (/Users/justinrich/Projects/holocron/.claude/worktrees/WEB01-STEPS/packages/web/.dev.vars)
e2e-web: cleanup — blob-mutex lock sweep skipped (exclusive lock never held; next run's start-of-run sweep owns stale state)
e2e-web: exit 3 — the Hono origin is not ready
stack-frame lines: 0
```

---

## Step 35 (was the third claim of old step 33)

### New text

> 35. After the operator has pushed `main` to GitHub, run `gh run list --workflow e2e-web.yml --commit "$(git rev-parse main)" --limit 1 --json conclusion,headSha,url --jq '.[0] | "\(.conclusion) \(.headSha) \(.url)"'` — it prints `success`, the same sha that `git rev-parse main` prints, and the run URL. Then run `gh run view "$(gh run list --workflow e2e-web.yml --commit "$(git rev-parse main)" --limit 1 --json databaseId --jq '.[0].databaseId')" --json jobs --jq '.jobs[].steps[] | "\(.conclusion) \(.name)"'` — every line begins `success` except `skipped Upload Playwright artifacts on failure`, and the list includes `success Install Chromium and WebKit` and `success Run the cold-boot e2e suite`, proving the job installed browsers from cold and passed. If `gh run list` prints nothing because the push did not touch the workflow's paths, dispatch it first with `gh workflow run e2e-web.yml --ref main`. Before any push, the first command fails with `HTTP 404: workflow e2e-web.yml not found on the default branch`.   `exercises: WEB-009`

### Why this observable

The claim is about a GitHub-hosted job, so the only real observation is GitHub's own record of that job for the exact commit on `main`. The step reads that record and runs nothing itself. It checks the job as a whole and the two steps that carry the claim: the cold browser install and the cold-boot run. The workflow uploads artifacts only when a run fails (`if: failure()`), so on a passing run that step is `skipped`. The expected output allows for that.

**This step can pass only after the operator pushes `main`.** Today GitHub has no `e2e-web.yml` on the default branch. Local `main` (`ad73d75aaea67bd8037f64782c4509e51fa59b42` when this ran) is 705 commits ahead of `origin/main` (`292c894142a0efaccb483f978c1ab54a3587a1e5`). I pushed nothing. The workflow's `push` trigger has a `paths` filter, so a later push whose commits do not touch `packages/web/**`, `packages/platform/**` or the harness files creates no run for that sha. The step names the dispatch command for that case.

### Real output (today, before any push)

```
$ git rev-parse main
ad73d75aaea67bd8037f64782c4509e51fa59b42
$ gh run list --workflow e2e-web.yml --commit "$(git rev-parse main)" --limit 1 --json conclusion,headSha,url --jq '.[0] | "\(.conclusion) \(.headSha) \(.url)"'
HTTP 404: workflow e2e-web.yml not found on the default branch (https://api.github.com/repos/hackerpug-ai/holocron/actions/workflows/e2e-web.yml)
exit=1
$ gh run view "$(gh run list --workflow e2e-web.yml --commit "$(git rev-parse main)" --limit 1 --json databaseId --jq '.[0].databaseId')" --json jobs --jq '.jobs[].steps[] | "\(.conclusion) \(.name)"'
HTTP 404: workflow e2e-web.yml not found on the default branch (https://api.github.com/repos/hackerpug-ai/holocron/actions/workflows/e2e-web.yml)
failed to get run: HTTP 404: Not Found (https://api.github.com/repos/hackerpug-ai/holocron/actions/runs/?exclude_pull_requests=true)
exit=1
$ git ls-remote origin refs/heads/main
292c894142a0efaccb483f978c1ab54a3587a1e5	refs/heads/main
$ git rev-list --count 292c894142a0efaccb483f978c1ab54a3587a1e5..main
705
```

---

## D7 results

**Method:** I did not copy the regexes by hand. The check script pulls the live function out of the verifier and runs it: `eval "$(sed -n '/^is_test_suite_cmd(){/,/^}/p' ~/.claude/skills/kb-run-human-tests/references/verify-gate-evidence.sh)"`. The sha256 of the extracted function text is `51ea7682c4430d3f3c15559717c223b8a25eceddf42663cb384f73c3665dc170`. Each command was checked exactly as it appears in the step text. The old spellings were included as controls.

| ID | Command | D7 |
|---|---|---|
| OLD9 | `pnpm test:integration` | FLAGGED (test-runner-invocation) |
| OLD26 | `pnpm --filter @holocron/web exec playwright test e2e/document-body-golden.spec.ts --grep 'preserves safe image metadata'` | FLAGGED (test-runner-invocation) |
| OLD32 | `pnpm e2e:web` | clean (see note) |
| OLD33 | `E2E_BASE_URL=http://127.0.0.1:9999 pnpm e2e:web` | clean (see note) |
| 9 | `HOLO_VERIFY_BASE_URL=http://127.0.0.1:4111 bin/holo cutover:verify-article --baseline … --base-url http://127.0.0.1:4111 --json` | clean |
| 26a | `curl -s -o .tmp/share-e2e-figures.html -w '%{http_code}\n' http://127.0.0.1:8788/d/share-e2e-figures` | clean |
| 26b | `perl -0ne '…<figure…' .tmp/share-e2e-figures.html \| perl -pe '…' \| sed -f <(psql "$DATABASE_URL" -Atc "SELECT 's#' \|\| f.id …") \| diff - <(grep '^<figure' packages/web/e2e/golden/document-body/share-e2e-figures.html) && echo "figures identical to golden: …"` | clean |
| 26c | `diff <(perl -0ne '…<img … src…' … \| while read -r src; do … curl -s -o .tmp/figure.bin "$url"; file -b .tmp/figure.bin \| …; done) <(grep -oE 'golden-intrinsic: …' …) && echo "intrinsic dimensions identical to golden: …"` | clean |
| 26d | `perl -0ne 'print "$1\n" while /(<img\b[^>]*>)/g' .tmp/share-e2e-figures.html \| awk '/ (width\|height\|title)=/{n++} END{…}'` | clean |
| 32a | `pnpm install --frozen-lockfile` | clean |
| 32b | `DATABASE_URL=… E2E_BASE_URL=http://127.0.0.1:18788 E2E_ORIGIN_URL=http://127.0.0.1:14111 node scripts/e2e-web.mjs --hold` | clean |
| 32c | `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:18788/d/share-e2e-figures` | clean |
| 32d | `curl -s http://127.0.0.1:18788/d/share-e2e-figures \| grep -o '<figure' \| wc -l` | clean |
| 32e | `lsof -nP -iTCP:18788 -sTCP:LISTEN \| wc -l` | clean |
| 33a | `python3 -m http.server 19999 --bind 127.0.0.1` | clean |
| 33p | `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:19999/` | clean |
| 33b | `E2E_BASE_URL=http://127.0.0.1:19999 /usr/bin/time -p node scripts/e2e-web.mjs; echo "exit=$?"` | clean |
| 34a | `lsof -nP -iTCP:14111 -sTCP:LISTEN \| wc -l` | clean |
| 34b | `env -u DATABASE_URL E2E_ORIGIN_MODE=external … node scripts/e2e-web.mjs > .tmp/origin-down.log 2>&1; echo "exit=$?"; cat …; awk …` | clean |
| 35a | `gh run list --workflow e2e-web.yml --commit "$(git rev-parse main)" --limit 1 --json conclusion,headSha,url --jq …` | clean |
| 35b | `gh run view "$(gh run list … --json databaseId --jq '.[0].databaseId')" --json jobs --jq …` | clean |
| 35c | `gh workflow run e2e-web.yml --ref main` | clean |

**Judged by what each command does, not only by the regex.** Passing the regex is not the test. None of the new commands runs a test suite:

- **Step 9** runs a production operator CLI that sends one HTTP request.
- **Step 32(b)** boots the stack and waits. It never reaches the Playwright gate.
- **Steps 33 and 34** invoke the harness only to watch it refuse before any spec. Refusing a wrong target is the product behavior WEB-009 ships.
- **Step 35** reads GitHub's record and runs nothing.
- **Step 26** fetches one page and its images with `curl`, and compares them with a committed file using `diff` and `file`. No spec file is loaded and no test runner starts.

The step-26 rows above are shortened with `…` to fit the table. D7 ran on the full commands, taken from `SPRINT.md` itself. The same extraction also confirmed that the step-26 commands in `SPRINT.md` and in `ROADMAP.md` are byte-identical to the commands proven above (`cmp` exit 0, 4 commands each).

**Note: the old steps 32 and 33 pass the regex.** D7's package-manager pattern needs `test`, `run …test`, `run …e2e` or `run …spec` right after `pnpm`, so the bare script name `pnpm e2e:web` slips through. The 2026-09-03 run caught those steps by planner judgment, not by the regex. This is a gap in the verifier under `~/.claude/skills/`, outside this repository. It is recorded here and not changed; the team-lead is handling it separately.

## Open items

1. **Step 35 needs a push.** It cannot pass until the operator pushes `main` to GitHub (and dispatches the workflow if the pushed commits miss its `paths` filter).
2. **`pnpm install` exits 1 on this machine** because the shared git config has `core.hooksPath = --worktree`. That fails step 32(a) and step 1 until the value is unset (`git config --unset-all --local core.hooksPath`, then `lefthook install`). The team-lead reported on 2026-09-12 that they are fixing it.
3. ~~**Step 26 still names a spec runner.**~~ Resolved in the follow-up: step 26 is now the headless golden-file comparison above, proven with negative controls.

No product, test or harness code was changed, and no task file was needed: every observable already exists in the shipped code.
